"""Plays the packaged mod in the real game and follows the data to Studio's own address.

Game -> GalaxyTelemetry mod -> data file -> telemetry.py -> /telemetry, /stream, /studio.
Uses the mod kit's play session, which has its own Saved folder: personal saves are not touched.
Starts the game, so it is not part of the unit tests.

  python tests/live/play_check.py [--tool path\\to\\gu_modder.com] [--hold seconds]
"""
import argparse, json, os, shutil, socket, subprocess, sys, time, uuid
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from telemetry import EXPORT, GAME


def kit(tool, *args, timeout=240):
    p = subprocess.run([tool, *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    try:
        answer = json.loads(p.stdout)
    except ValueError:
        raise RuntimeError(f"{args}: no answer ({p.stdout[:300]!r})") from None
    if p.returncode or not answer.get("ok"):
        raise RuntimeError(f"{args}: {json.dumps(answer)[:1500]}")
    return answer


def until(what, read, good, timeout=40):
    end, seen = time.monotonic() + timeout, None
    while time.monotonic() < end:
        try:
            seen = read()
            if good(seen):
                print("PASS", what, flush=True)
                return seen
        except (OSError, KeyError, TypeError) as problem:
            seen = repr(problem)
        time.sleep(0.5)
    raise AssertionError(f"{what}: last seen {json.dumps(seen)[:1500]}")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--tool", default=str(Path(GAME) / "gu_modder.com"))
    p.add_argument("--port", type=int, default=0)
    p.add_argument("--hold", type=float, default=0, help="keep the game running this long at the end, to look at Studio")
    a = p.parse_args()
    if not a.port:
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            a.port = s.getsockname()[1]
    base = f"http://127.0.0.1:{a.port}"
    fixture = "GUTelemetryCheck_" + uuid.uuid4().hex[:8]
    folder = Path(a.tool).parent / "GalaxyUnwritten" / "Mods" / fixture
    exported = EXPORT.parents[2] / "Saved_ModKitPlay" / "ModData" / EXPORT.name
    service = None
    playing = False

    def read():
        with urlopen(base + "/telemetry", timeout=5) as r:
            return json.load(r)

    def live(d):
        return d["connected"] and d["game"]["ship"]

    shutil.copytree(ROOT / "mod" / "GalaxyTelemetry", folder)
    try:
        report = kit(a.tool, "validate", fixture)
        assert report.get("passed") is not False and not report.get("errors"), report
        print("PASS mod validates; warnings:", report.get("warnings"), flush=True)
        if exported.exists():
            exported.unlink()  # only ever written by this check's play session
        service = subprocess.Popen([sys.executable, str(ROOT / "telemetry.py"), "--port", str(a.port), "--interval", "0.5",
                                    "--export-file", str(exported)])
        until("no game yet, and it says so", read, lambda d: not d["connected"] and "GalaxyTelemetry mod" in d["status"])
        playing = True
        kit(a.tool, "play", "start", fixture, "--speed", "1", "--seed", "1729")
        first = until("the mod's own timer reaches the service", read, live)["game"]
        print("Live:", json.dumps({k: first[k] for k in ("game_time", "credits", "ship", "sector", "ships_total")}), flush=True)
        assert first["ship"]["hull"] is not None and first["ship"]["shield"] is not None, first["ship"]
        assert first["ship"]["speed_ms"] is not None and first["sector"]["name"], first["sector"]
        assert all(isinstance(s["distance"], (int, float)) for s in first["ships"] + first["stations"])
        print("Stations:", len(first["stations"]), "ships:", len(first["ships"]), "file bytes:", exported.stat().st_size, flush=True)
        until("it keeps running", read, lambda d: live(d) and d["game"]["game_time"] >= first["game_time"] + 4)

        before = {s["id"] for s in read()["game"]["hostiles"]}
        enemy = kit(a.tool, "play", "lua", 'return game.spawn_ship{faction="RedJackals", class="Corsair", near="player"}')["result"]
        seen = until("a hostile ship shows, with its distance", read,
                     lambda d: live(d) and any(str(s["id"]) == str(enemy) for s in d["game"]["hostiles"]))
        foe = next(s for s in seen["game"]["hostiles"] if str(s["id"]) == str(enemy))
        assert foe["id"] not in before and foe["distance"] > 0, foe
        print("Hostile:", json.dumps(foe), flush=True)

        with urlopen(base + "/studio", timeout=5) as r:
            assert b"COCKPIT STUDIO" in r.read()
        with urlopen(base + "/stream", timeout=5) as r:
            assert r.readline().strip() == b"event: telemetry"
            assert json.loads(r.readline()[6:])["game"]["ship"]["id"] == first["ship"]["id"]
        print("PASS Studio's page and live stream carry the game's ship", flush=True)
        if a.hold:
            print(f"Studio: {base}/studio for {a.hold:.0f} s", flush=True)
            time.sleep(a.hold)
        log = json.dumps(kit(a.tool, "play", "log"))
        assert "Telemetry export:" not in log, log[:1500]
        stopped = kit(a.tool, "play", "stop")
        playing = False
        assert stopped.get("passed") is True, stopped
        until("game closed, and it says so", read, lambda d: not d["connected"] and "No fresh data" in d["status"], 30)
    finally:
        if playing:
            try:
                kit(a.tool, "play", "stop")
            except Exception as problem:
                print("Could not stop the play session:", problem, flush=True)
        if service:
            service.terminate()
            service.wait(10)
        shutil.rmtree(folder)  # the copy made above
    print("PASS game to Studio")


if __name__ == "__main__":
    main()
