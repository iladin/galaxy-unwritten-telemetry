"""Galaxy Unwritten telemetry: live game data for dashboards, Stream Decks, lighting and other apps.

Reads the running game through its own AI companion link (gu_modder mcp pilot), or with --export-file
through the data file of the GalaxyTelemetry mod, and serves it on this computer only. It never gives orders. Standard library only (Python 3.9+).

  GET /            a small dashboard
  GET /telemetry   the latest snapshot (JSON)
  GET /stream      the same as server-sent events: "telemetry" for snapshots, "event" for changes
"""
import argparse, ctypes, json, math, os, queue, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

GAME = r"C:\Program Files (x86)\Steam\steamapps\common\Galaxy Unwritten"
HERE = Path(__file__).resolve().parent
EXPORT = Path(os.environ.get("LOCALAPPDATA", ".")) / "GalaxyUnwritten" / "Saved" / "ModData" / "GalaxyTelemetry.json"


class LinkError(Exception):
    """The game (or its tool) could not answer; the text says why."""


class PilotLink:
    """One gu_modder MCP process, asked one thing at a time."""

    def __init__(self, tool, extra_env=None):
        env = dict(os.environ, **(extra_env or {}))
        self.proc = subprocess.Popen(
            [tool, "mcp", "pilot"], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        self.answers = queue.Queue()
        self.next_id = 0
        threading.Thread(target=self._read, daemon=True).start()
        try:
            self._request("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                         "clientInfo": {"name": "telemetry", "version": "1.0"}})
            self._send({"jsonrpc": "2.0", "method": "notifications/initialized"})
        except Exception:
            self.close()
            raise

    def _read(self):
        for line in self.proc.stdout:
            try:
                self.answers.put(json.loads(line))
            except ValueError:
                pass
        self.answers.put(None)

    def _send(self, message):
        try:
            self.proc.stdin.write(json.dumps(message).encode() + b"\n")
            self.proc.stdin.flush()
        except OSError:
            raise LinkError("gu_modder has stopped") from None

    def _request(self, method, params, timeout=30):
        self.next_id += 1
        self._send({"jsonrpc": "2.0", "id": self.next_id, "method": method, "params": params})
        end = time.monotonic() + timeout
        while True:
            try:
                answer = self.answers.get(timeout=max(0.01, end - time.monotonic()))
            except queue.Empty:
                raise LinkError("The game did not answer in time") from None
            if answer is None:
                raise LinkError("gu_modder has stopped")
            if answer.get("id") == self.next_id:
                if "error" in answer:
                    raise LinkError(answer["error"].get("message", "gu_modder refused the request"))
                return answer["result"]

    def call(self, tool, **arguments):
        result = self._request("tools/call", {"name": tool, "arguments": arguments})
        text = "".join(c.get("text", "") for c in result.get("content", []))
        try:
            data = json.loads(text)
        except ValueError:
            data = {"error": text}
        if result.get("isError") or data.get("ok") is False or "released" in data:
            raise LinkError(str(data.get("error") or data.get("released") or text)[:400])
        return data

    def close(self):
        if self.proc.poll() is None:
            self.proc.stdin.close()
            try:
                self.proc.wait(5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()


def dist(a, b):
    return math.dist((a["x"], a["y"], a["z"]), (b["x"], b["y"], b["z"]))


def shape(answer, before):
    """The game's answer as a stable document of ours. `before`: the last one, or None."""
    state = answer["state"]
    me = state.get("player_ship") or None
    place = next((p for p in state.get("places", []) if me and p["sector"]["id"] == me.get("sector")), {})
    now = {
        "game_time": state.get("time"),
        "credits": state.get("player", {}).get("credits"),
        "ship": None, "sector": None, "hostiles": [], "ships": [], "stations": [],
        "ships_total": place.get("ships_total", 0),
        "missions": state.get("missions", []),
    }
    if not me:
        return now
    doing = me.get("doing") or ""
    now["ship"] = {k: me.get(k) for k in ("id", "name", "class", "hull", "armor", "shield", "missiles", "cargo")}
    now["ship"].update(position_km={k: me[k] for k in "xyz"}, docked=doing.startswith("Docked at "),
                       doing=doing or None, speed_ms=None)
    now["sector"] = {"id": me.get("sector"), "name": me.get("sector_name"),
                     "owner": place.get("sector", {}).get("owner")}
    now["ships"] = [s for s in place.get("ships", []) if s["id"] != me["id"]]
    now["hostiles"] = [s for s in now["ships"] if s.get("stance") == "hostile"]
    now["stations"] = place.get("stations", [])
    if before and before["ship"] and before["ship"]["id"] == me["id"] and before["sector"]["id"] == me.get("sector"):
        elapsed = now["game_time"] - before["game_time"]
        if elapsed > 0:  # positions come in steps of 10 m, so this is an estimate
            now["ship"]["speed_ms"] = round(1000 * dist(me, before["ship"]["position_km"]) / elapsed)
    return now


def changes(before, now):
    """What happened between two documents, as (name, details)."""
    if not before:
        return []
    if not before["ship"] or not now["ship"]:
        if before["ship"]:
            return [("ship_lost", {"class": before["ship"]["class"]})]
        return [("ship_boarded", {"class": now["ship"]["class"]})] if now["ship"] else []
    a, b, out = before["ship"], now["ship"], []
    if a["id"] != b["id"]:
        return [("ship_changed", {"from": a["class"], "to": b["class"]})]
    for part in ("shield", "armor", "hull"):
        if b[part] is not None and a[part] is not None and b[part] < a[part]:
            out.append((part + "_hit", {"from": a[part], "to": b[part]}))
    if b["docked"] != a["docked"]:
        out.append(("docked", {"where": b["doing"][len("Docked at "):]}) if b["docked"] else ("undocked", {}))
    if before["sector"]["id"] != now["sector"]["id"]:
        out.append(("sector_entered", {"sector": now["sector"]["name"], "id": now["sector"]["id"]}))
    if bool(before["hostiles"]) != bool(now["hostiles"]):
        out.append(("hostiles_near", {"count": len(now["hostiles"])}) if now["hostiles"] else ("hostiles_gone", {}))
    if before["credits"] != now["credits"]:
        out.append(("credits_changed", {"from": before["credits"], "to": now["credits"]}))
    return out


class Hub:
    """The latest snapshot, and everybody listening to the stream."""

    def __init__(self):
        self.lock = threading.Lock()
        self.latest = {"connected": False, "status": "starting", "game": None}
        self.listeners = set()

    def publish(self, kind, data):
        with self.lock:
            if kind == "telemetry":
                self.latest = data
            for q in self.listeners:
                try:
                    q.put_nowait((kind, data))
                except queue.Full:
                    pass  # a stalled listener misses frames; the next snapshot is complete anyway

    def listen(self):
        q = queue.Queue(maxsize=100)
        with self.lock:
            q.put(("telemetry", self.latest))
            self.listeners.add(q)
        return q

    def forget(self, q):
        with self.lock:
            self.listeners.discard(q)


def explain(problem, name):
    """The game's own words, with what to do about the usual ones."""
    if "already" in problem:
        return (f"{name} is still held by another program, or by a telemetry window that was killed. "
                f"In the game: AI companions, {name}, Disconnect.")
    if "wants an AI" in problem or "no such companion" in problem or "Nobody is called" in problem:
        return f"In the game, open AI companions and take on a companion named {name}."
    return problem


def on_console_close(stop, done):
    """Windows ends the program when its window is closed; hold that until the seat is given back."""
    if os.name != "nt":
        return None
    @ctypes.WINFUNCTYPE(ctypes.c_int, ctypes.c_uint)
    def handler(kind):
        if kind == 0:  # Ctrl+C: Python's own way
            return 0
        stop.set()
        done.wait(4)
        os._exit(0)
    ctypes.windll.kernel32.SetConsoleCtrlHandler(handler, 1)
    return handler  # keep a reference as long as it may be called


def poll(hub, args, stop):
    """Takes the companion seat called args.name, then reads the state until told to stop."""
    link = None
    seated = False
    last = None
    while not stop.is_set():
        try:
            if link is None:
                link = PilotLink(args.tool, {"GU_PILOT_DIR": args.pilot_dir} if args.pilot_dir else None)
            if not seated:
                link.call("take_pilot", pilot=args.name)
                seated = True
            now = shape(link.call("state"), last)
            for name, details in changes(last, now):
                hub.publish("event", {"name": name, "game_time": now["game_time"], **details})
            last = now
            hub.publish("telemetry", {"connected": True, "status": "live", "time": time.time(), "game": now})
            stop.wait(args.interval)
        except (LinkError, OSError, KeyError, TypeError, ValueError, AttributeError) as problem:
            if link is not None:
                if seated and link.proc.poll() is None:
                    try:
                        link.call("release_pilot")
                    except (LinkError, OSError, ValueError, AttributeError):
                        pass
                link.close()
                link = None
            seated, last = False, None
            hub.publish("telemetry", {"connected": False, "status": explain(str(problem), args.name), "time": time.time(), "game": None})
            stop.wait(5)
    if link is not None:
        try:
            if seated:
                link.call("release_pilot")
        except LinkError:
            pass
        link.close()


def read_export(path, stale_after):
    """Read one complete schema-1 export; reject old or partially written files."""
    with Path(path).open("rb") as stream:
        before = os.fstat(stream.fileno())
        raw = stream.read(1024 * 1024 + 1)
        after = os.fstat(stream.fileno())
    if len(raw) > 1024 * 1024:
        raise ValueError("Telemetry export exceeds size limit")
    if before.st_mtime_ns != after.st_mtime_ns or before.st_size != after.st_size:
        raise ValueError("Telemetry export is being written")
    age = time.time() - after.st_mtime
    if age > stale_after or age < -5:
        raise ValueError("No fresh data: the game is paused or closed, or the GalaxyTelemetry mod is off")
    data = json.loads(raw)
    if data["schema"] != 1:
        raise ValueError("Unsupported telemetry export schema")
    me = data.get("ship")
    now = {"game_time": data["game_time"], "credits": data.get("credits"),
           "ship": None, "sector": None, "hostiles": [], "ships": [],
           "stations": [], "ships_total": 0, "missions": []}
    if me is not None:
        ship = {k: me.get(k) for k in ("id", "name", "class", "hull", "armor", "shield", "missiles", "cargo")}
        ship["id"] = me["id"]
        docked = me.get("docked_at") is not None
        ship.update(position_km={k: me[k] for k in "xyz"}, docked=docked,
                    doing=f"Docked at {me.get('docked_name') or me['docked_at']}" if docked else None,
                    speed_ms=me.get("speed"))
        sector = data.get("sector") or {}
        now["ship"] = ship
        now["sector"] = {"id": me["sector"], "name": sector.get("name"), "owner": sector.get("owner")}
        # the same words as the companion link uses, so that no reader has to know which one it is
        now["ships"] = [dict(s, distance=s["km"] if s.get("km") is not None else round(dist(s, me), 2),
                             stance="hostile" if s.get("hostile") else None)
                        for s in data.get("ships") or [] if s["id"] != me["id"]]
        now["hostiles"] = [s for s in now["ships"] if s["stance"] == "hostile"]
        now["ships_total"] = data.get("ships_total", len(now["ships"]))
        now["stations"] = [dict(s, distance=round(dist(s, me), 2)) for s in data.get("stations") or []]
    return now


def poll_export(hub, args, stop):
    last = None
    while not stop.is_set():
        try:
            now = read_export(args.export_file, args.stale_after)
            if last and now["game_time"] < last["game_time"]:
                last = None
            for name, details in changes(last, now):
                hub.publish("event", {"name": name, "game_time": now["game_time"], **details})
            last = now
            hub.publish("telemetry", {"connected": True, "status": "live", "time": time.time(), "game": now})
        except (OSError, ValueError, KeyError, TypeError, AttributeError) as problem:
            last = None
            why = str(problem)
            if isinstance(problem, FileNotFoundError):
                why = f"No data yet: turn on the GalaxyTelemetry mod and fly. Waiting for {args.export_file}"
            hub.publish("telemetry", {"connected": False, "status": why, "time": time.time(), "game": None})
        stop.wait(args.interval)


def make_handler(hub, port, stop):
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def _head(self, status, kind, length=None):
            self.send_response(status)
            self.send_header("Content-Type", kind)
            self.send_header("Cache-Control", "no-store")
            if length is not None:
                self.send_header("Content-Length", str(length))
            self.end_headers()

        def _body(self, status, kind, body):
            self._head(status, kind, len(body))
            self.wfile.write(body)

        def do_GET(self):
            # a web page elsewhere must not reach this through a name that points at 127.0.0.1
            if self.headers.get("Host") not in hosts:
                return self._body(403, "text/plain", b"local use only")
            path = self.path.split("?")[0]
            if path == "/":
                self._body(200, "text/html; charset=utf-8", (HERE / "dashboard.html").read_bytes())
            elif path in ("/studio", "/studio.html"):
                self._body(200, "text/html; charset=utf-8", (HERE / "docs" / "studio.html").read_bytes())
            elif path == "/telemetry":
                self._body(200, "application/json", json.dumps(hub.latest).encode())
            elif path == "/stream":
                self._stream()
            else:
                self._body(404, "text/plain", b"not found")

        def _stream(self):
            q = hub.listen()
            try:
                self._head(200, "text/event-stream")
                while not stop.is_set():
                    try:
                        kind, data = q.get(timeout=10)
                        self.wfile.write(f"event: {kind}\ndata: {json.dumps(data)}\n\n".encode())
                    except queue.Empty:
                        self.wfile.write(b": still here\n\n")
                    self.wfile.flush()
            except OSError:
                pass
            finally:
                hub.forget(q)

    return Handler


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"  # on Windows it would let a second copy share the port


def main():
    p = argparse.ArgumentParser(description="Serves Galaxy Unwritten's live data on this computer.")
    p.add_argument("--name", default="TELEMETRY", help="the companion seat to use (default: TELEMETRY)")
    p.add_argument("--port", type=int, default=8642)
    p.add_argument("--interval", type=float, default=1.0, help="seconds between readings")
    p.add_argument("--tool", default=os.path.join(GAME, "gu_modder.exe"), help="path of gu_modder.exe")
    p.add_argument("--pilot-dir", help="the game's AiPilot folder, if it is not the usual one")
    p.add_argument('--export-file', type=Path, nargs='?', const=EXPORT,
                   help="read the GalaxyTelemetry mod's data file instead of a companion (default: the game's own folder)")
    p.add_argument('--stale-after', type=float, default=10.0, help='Maximum export age in seconds')
    args = p.parse_args()
    if not math.isfinite(args.stale_after) or args.stale_after <= 0:
        p.error('--stale-after must be positive and finite')
    args.interval = max(0.25, args.interval)

    hub, stop = Hub(), threading.Event()
    try:
        server = LocalServer(("127.0.0.1", args.port), make_handler(hub, args.port, stop))
    except OSError:
        return f"Port {args.port} is in use: telemetry may be running already. Close it, or start with --port 8643."
    server.daemon_threads = True
    done = threading.Event()
    keep = on_console_close(stop, done)

    def read():
        try:
            (poll_export if args.export_file else poll)(hub, args, stop)
        finally:
            done.set()

    reader = threading.Thread(target=read)
    reader.start()
    print(f"Telemetry: http://127.0.0.1:{args.port}/  (Ctrl+C stops it)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        reader.join(40)
        server.server_close()


if __name__ == "__main__":
    sys.exit(main())
