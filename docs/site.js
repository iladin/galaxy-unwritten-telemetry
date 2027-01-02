{
const $ = id => document.getElementById(id);
const F = REPLAY.frames, T0 = F[0].t, T1 = F.at(-1).t + 4, START = 126;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const make = (tag, text = "") => { const e = document.createElement(tag); e.textContent = text; return e; };
let t = calm ? 145.7 : START, playing = !calm, shown = -1;

// ---- fixed parts
const bars = ["shield", "armor", "hull"].map(k => {
  const d = make("div"), s = make("span", k[0].toUpperCase() + k.slice(1)), b = make("b"), i = make("i"), u = make("u");
  d.className = "bar"; s.append(b); i.append(u); d.append(s, i); $("bars").append(d); return [k, b, u];
});
const leds = Array.from({ length: 32 }, () => $("leds").appendChild(make("i")));
const keys = ["Shield", "Hull", "Hostiles", "Nearest", "Ships here", "Missiles"].map(name => {
  const d = make("div"), b = make("b"); d.append(b, make("span", name)); $("deck").append(d); return [d, b];
});
const chips = {};
for (const n of ["shield_hit", "armor_hit", "hull_hit", "hostiles_near", "hostiles_gone", "ship_lost", "ship_boarded", "ship_changed", "docked", "undocked", "sector_entered", "credits_changed"])
  $("events").append(chips[n] = make("li", n));
for (const f of F) if (f.ev.length) { const m = make("i"); m.style.left = 100 * (f.t - T0) / (T1 - T0) + "%"; $("marks").append(m); }
$("seek").min = T0; $("seek").max = T1;

// ---- what one reading looks like
const nearest = f => f.ships.filter(s => REPLAY.ships[s[0]][3] === "hostile").sort((a, b) => a[3] - b[3])[0];
function describe(f) {
  const e = f.ev.at(-1);
  if (e) {
    if (e.name === "ship_boarded") return `Aboard a new ship, a ${e.class}`;
    if (e.name === "ship_lost") return `${e.class} lost`;
    if (e.to != null) return f.ev.map(x => `${x.name.split("_")[0]} ${x.from} to ${x.to}%`).join(", ").replace(/^./, c => c.toUpperCase());
  }
  if (!f.ship) return "No ship";
  const n = nearest(f);
  return n ? `${f.foes} hostiles, nearest at ${n[3]} km` : "All quiet";
}
function show(i) {
  shown = i;
  const f = F[i], s = f.ship, n = nearest(f), pct = v => v == null ? "–" : v + "%";
  for (const [k, b, u] of bars) { b.textContent = pct(s?.[k]); u.style.transform = `scaleX(${(s?.[k] ?? 0) / 100})`; }
  $("say").textContent = describe(f);
  const hurt = s && s.hull < 100;
  $("raid").className = !s ? "lost" : hurt || s.shield < 100 ? "hit" : n && n[3] < 1.5 ? "near" : "calm";
  $("leds").className = !s ? "" : hurt ? "hull" : "shield";
  leds.forEach((l, j) => l.className = s && j < leds.length * s.shield / 100 ? "on" : "");
  const vals = [pct(s?.shield), pct(s?.hull), s ? f.foes : "–", n ? n[3] + " km" : "–", s ? f.total : "–", pct(s?.missiles)];
  const bad = [s && s.shield < 50, hurt, f.foes > 0, n && n[3] < 1.5];
  keys.forEach(([d, b], j) => { b.textContent = vals[j]; d.className = bad[j] ? "bad" : ""; });
  const fired = new Set(f.ev.map(e => e.name));
  for (const k in chips) chips[k].className = fired.has(k) ? "on" : "";
  const doc = { connected: true, status: "live", game: { game_time: f.t, credits: f.credits, ship: s && {
    name: s.name, hull: s.hull, armor: s.armor, shield: s.shield, missiles: s.missiles, docked: s.docked, speed_ms: s.speed_ms, position_km: s.position_km },
    sector: s && { name: f.sector.name, owner: f.sector.owner }, ships_total: f.total } };
  $("json").textContent = JSON.stringify(doc, null, 2);
}

// ---- the scope: true positions, distance on a log scale so 1 km and 100 km both fit
const cv = $("scope"), c = cv.getContext("2d");
let W = 0, H = 0, cx, cy, R, stars = [];
const TILT = .62, reach = d => R * Math.log(1 + d / .5) / Math.log(1 + 110 / .5);
function size() {
  const dpr = Math.min(devicePixelRatio || 1, 2), narrow = innerWidth <= 860;
  W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const top = narrow ? document.querySelector("#raid header").offsetTop + document.querySelector("#raid header").offsetHeight : 60, bottom = $("panel").offsetTop;
  cx = narrow ? W / 2 : W * .7; cy = (top + bottom) / 2;
  R = Math.min(narrow ? W * .56 : W * .37, (bottom - top) / 2 / TILT * (narrow ? .98 : 1.04));
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  stars = Array.from({ length: Math.round(W * H / 5200) }, () => [rnd() * W, rnd() * H, .4 + rnd() * 1.1, .15 + rnd() * .55]);
  draw();
}
const centre = i => { for (; i >= 0; i--) if (F[i].ship) return F[i].ship.position_km; };
function place(x, y, o) {
  const dx = x - o.x, dy = y - o.y, d = Math.hypot(dx, dy) || 1e-6, r = reach(d);
  return [cx + dx / d * r, cy - dy / d * r * TILT];
}
function dart(x, y, a, s, fill) {
  c.save(); c.translate(x, y); c.rotate(a);
  c.beginPath(); c.moveTo(s, 0); c.lineTo(-s * .8, s * .62); c.lineTo(-s * .4, 0); c.lineTo(-s * .8, -s * .62); c.closePath();
  c.fillStyle = fill; c.fill();
  c.beginPath(); c.moveTo(s, 0); c.lineTo(-s * .8, s * .62); c.lineTo(-s * .4, 0); c.closePath(); c.fillStyle = "#0004"; c.fill(); c.restore();
}
function draw() {
  let i = F.length - 1; while (i > 0 && F[i].t > t) i--;
  if (i !== shown) show(i);
  const f = F[i], g = F[i + 1], same = g && f.ship && g.ship && f.ship.id === g.ship.id;
  const k = same ? Math.min(1, (t - f.t) / (g.t - f.t)) : 0, a = centre(i), b = same ? g.ship.position_km : a;
  const o = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  c.clearRect(0, 0, W, H);
  for (const [x, y, r, v] of stars) { c.globalAlpha = v; c.fillStyle = "#f4ead9"; c.fillRect(x, y, r, r); }
  c.globalAlpha = 1;
  // planet below the plane
  const pr = R * 1.5, px = cx + R * .72, py = cy + pr * 1.02;
  const pg = c.createLinearGradient(px - pr, py - pr, px + pr * .3, py); pg.addColorStop(0, "#f0b98a"); pg.addColorStop(.32, "#b5563a"); pg.addColorStop(.75, "#3f2024");
  c.beginPath(); c.arc(px, py, pr, 0, 7); c.fillStyle = pg; c.fill();
  c.save(); c.clip(); c.globalAlpha = .2; c.lineWidth = pr * .05; c.strokeStyle = "#ffe2bd";
  for (let j = 0; j < 5; j++) { c.beginPath(); c.ellipse(px, py - pr * (.86 - j * .17), pr * 1.1, pr * .16, -.16, 0, 7); c.stroke(); }
  c.restore();
  // shade behind the readouts
  const top = $("panel").offsetTop, sg = c.createLinearGradient(0, top - 70, 0, top + 30); sg.addColorStop(0, "#061c1e00"); sg.addColorStop(1, "#061c1ecc");
  c.fillStyle = sg; c.fillRect(0, top - 70, W, H);
  c.beginPath(); c.ellipse(cx, cy, R, R * TILT, 0, 0, 7); c.fillStyle = "#061c1e77"; c.fill();
  c.font = "600 13px 'Instrument Sans',sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
  for (const d of [1, 3, 10, 30, 100]) {
    const r = reach(d); c.beginPath(); c.ellipse(cx, cy, r, r * TILT, 0, 0, 7); c.strokeStyle = "#f4ead944"; c.lineWidth = 1; c.stroke();
    c.fillStyle = "#f4ead9cc"; c.fillText(d + " km", cx + r * .5, cy + r * TILT * .866 + 10);
  }
  if (f.ship) for (const [name, x, y] of f.st) {
    if (Math.hypot(x - o.x, y - o.y) > 110) continue;
    const [sx, sy] = place(x, y, o); c.fillStyle = "#a5e3d8"; c.fillRect(sx - 4, sy - 4, 8, 8);
    if (W > 860) { c.textAlign = sx > cx ? "right" : "left"; c.fillText(name, sx + (sx > cx ? -10 : 10), sy); c.textAlign = "center"; }
  }
  const crowd = f.ship ? f : F.slice(0, i).findLast(x => x.ship), next = same ? new Map(g.ships.map(s => [s[0], s])) : new Map();
  c.globalAlpha = f.ship ? 1 : .35;
  for (const s of crowd.ships) {
    const foe = REPLAY.ships[s[0]][3] === "hostile", n = next.get(s[0]) || s;
    const x = s[1] + (n[1] - s[1]) * k, y = s[2] + (n[2] - s[2]) * k;
    if (Math.hypot(x - o.x, y - o.y) > 110) continue;
    const [sx, sy] = place(x, y, o), colour = foe ? "#ff5436" : "#a5e3d8", past = [];
    for (let j = i; j > Math.max(0, i - 9) && f.ship; j--) { const p = F[j].ships.find(q => q[0] === s[0]); if (!p) break; past.push(place(p[1], p[2], o)); }
    if (past.length > 1) { c.beginPath(); c.moveTo(sx, sy); past.forEach(p => c.lineTo(...p)); c.strokeStyle = foe ? "#ff543688" : "#a5e3d866"; c.lineWidth = 2; c.stroke(); }
    const q = past.findLast(p => Math.hypot(p[0] - sx, p[1] - sy) > 2);
    dart(sx, sy, q ? Math.atan2(sy - q[1], sx - q[0]) : Math.atan2(cy - sy, cx - sx), foe ? 10 : 7, colour);
  }
  c.globalAlpha = 1;
  if (f.ship) {
    if (f.ship.shield) { c.beginPath(); c.arc(cx, cy, 25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f.ship.shield / 100); c.strokeStyle = "#a5e3d8"; c.lineWidth = 3; c.stroke(); }
    dart(cx, cy, -Math.PI / 2, 16, "#f4ead9");
  } else {
    const lost = F.find(x => x.ev.some(e => e.name === "ship_lost")), age = t - lost.t;
    for (let j = 0; j < 3; j++) { const r = (age - j * .5) * R * .2; if (r > 0) { c.beginPath(); c.ellipse(cx, cy, r, r * TILT, 0, 0, 7); c.globalAlpha = Math.max(0, 1 - age / 5); c.strokeStyle = "#ffb27a"; c.lineWidth = 5 - j; c.stroke(); } }
    c.globalAlpha = 1;
  }
  $("seek").value = t; $("clock").textContent = Math.floor(t - T0) + " s";
}
let before = 0, seen = false;
function tick(now) {
  if (!playing || !seen) return;
  t += Math.min(.1, (now - before) / 1000 || 0); before = now;
  if (t >= T1) t = START;
  draw(); requestAnimationFrame(tick);
}
function setPlay(on) { playing = on; $("toggle").textContent = on ? "Pause" : "Play"; if (on && seen) { before = performance.now(); requestAnimationFrame(tick); } }
$("toggle").onclick = () => setPlay(!playing);
$("seek").oninput = e => { t = +e.target.value; if (!playing) draw(); };
size();
new ResizeObserver(size).observe(cv);
document.fonts?.ready.then(size);
setPlay(playing);
new IntersectionObserver(([x]) => { if (x.isIntersecting !== seen) { seen = x.isIntersecting; setPlay(playing); } }).observe($("raid"));

// ---- code samples
const code = {
Python: [`import json, urllib.request

with urllib.request.urlopen("http://127.0.0.1:8642/stream") as stream:
    kind = None
    for line in stream:
        line = line.decode().rstrip()
        if line.startswith("event: "):
            kind = line[7:]
        elif line.startswith("data: ") and kind == "event":
            event = json.loads(line[6:])
            if event["name"] == "shield_hit":
                print("Shield down to", event["to"], "%")  # flash your lights here`, "Uses only what comes with Python."],
"Node.js": [`const reply = await fetch("http://127.0.0.1:8642/stream");
let text = "";
for await (const part of reply.body.pipeThrough(new TextDecoderStream())) {
  const blocks = (text += part).split("\\n\\n");
  text = blocks.pop();
  for (const block of blocks) {
    const [kind, data] = block.split("\\n");
    if (kind !== "event: event") continue;
    const event = JSON.parse(data.slice(6));
    if (event.name === "shield_hit") console.log("Shield down to", event.to, "%");
  }
}`, "Save it as a .mjs file. Needs Node 18 or newer."],
PowerShell: [`while ($true) {
    $game = (Invoke-RestMethod http://127.0.0.1:8642/telemetry).game
    if ($game.ship) { "Shield $($game.ship.shield)%  Hostiles $(@($game.hostiles).Count)" }
    Start-Sleep 1
}`, "The simplest way in: ask for the latest reading once a second."] };
const tabs = document.querySelector(".tabs");
function pick(name) {
  $("snippet").textContent = code[name][0]; $("codenote").textContent = code[name][1]; $("copy").textContent = "Copy";
  for (const b of tabs.children) b.setAttribute("aria-selected", b.textContent === name);
}
for (const name in code) { const b = make("button", name); b.type = "button"; b.setAttribute("role", "tab"); b.onclick = () => pick(name); tabs.append(b); }
pick("Python");
$("copy").onclick = async () => {
  try { await navigator.clipboard.writeText($("snippet").textContent); $("copy").textContent = "Copied"; }
  catch { getSelection().selectAllChildren($("snippet")); $("copy").textContent = "Selected"; }
};
}
