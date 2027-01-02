// The flyable demo at the top of the page. A toy, not the game: but the lights and the event feed
// follow the same rules as telemetry.py (one reading a second, events from what changed between two).
{
const $ = id => document.getElementById(id), box = $("fly");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const leds = Array.from({ length: 40 }, () => $("strip").appendChild(document.createElement("i")));
const fail = () => { box.classList.add("flat"); $("helm").hidden = true; };
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas: $("gl"), antialias: true }); } catch { fail(); }
if (renderer) start();

function start() {
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const NOSE = V(0, 0, -1), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .1, 6000);
const hud = $("marks2d"), h = hud.getContext("2d");
scene.background = new THREE.Color("#04191c");
scene.add(new THREE.HemisphereLight("#8fd6cf", "#1d0f12", .9));
const sun = new THREE.DirectionalLight("#ffe0b4", 3.2); sun.position.set(-5, 3.5, 2); scene.add(sun);

// ---- sky: stars, nebula, a ringed giant, a carrier and rocks
function paint(w, hh, fn) { const c = document.createElement("canvas"); c.width = w; c.height = hh; fn(c.getContext("2d"), w, hh); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
const soft = paint(128, 128, c => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "#fff"); g.addColorStop(.25, "#ffffff90"); g.addColorStop(1, "#fff0"); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
const glow = (colour, size, opacity = 1) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false })); s.scale.setScalar(size); return s; };
const sky = new THREE.Group(); scene.add(sky);
{
  const at = [], tint = [], c = new THREE.Color();
  for (let i = 0; i < 2600; i++) { const v = V().randomDirection().multiplyScalar(4000); at.push(v.x, v.y, v.z); c.set(["#f4ead9", "#a5e3d8", "#ffc59a", "#ffffff"][i % 4]).multiplyScalar(rnd(.25, 1)); tint.push(c.r, c.g, c.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
  sky.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true })));
  for (const [x, y, z, colour, size, o] of [[-2400, 500, -2600, "#1f8f86", 3600, .5], [1500, -300, -3200, "#b5482c", 3400, .42], [2800, 900, 1200, "#1f8f86", 3800, .4], [-600, -700, 3300, "#b5482c", 3600, .35], [-3300, -200, 400, "#d98a4f", 2400, .22]]) { const s = glow(colour, size, o); s.position.set(x, y, z); sky.add(s); }
  const star = glow("#ffe6bf", 900); star.position.set(-3000, 2100, 1200); sky.add(star);
  const bands = paint(16, 512, (c, w, hh) => { for (let y = 0; y < hh; y++) { const v = Math.sin(y * .05) * .5 + Math.sin(y * .13 + 2) * .3 + Math.sin(y * .31) * .2; c.fillStyle = `hsl(${20 + v * 9} ${58 + v * 12}% ${52 + v * 15}%)`; c.fillRect(0, y, w, 1); } });
  const giant = new THREE.Mesh(new THREE.SphereGeometry(760, 64, 48), new THREE.MeshStandardMaterial({ map: bands, roughness: 1 }));
  giant.position.set(1250, -260, -2700); giant.rotation.z = .35; sky.add(giant);
  const ringTex = paint(512, 4, (c, w) => { for (let x = 0; x < w; x++) { c.fillStyle = `rgba(244,214,176,${(.25 + .5 * Math.abs(Math.sin(x * .07) * Math.sin(x * .023 + 1))) * Math.min(1, x / 40, (w - x) / 40)})`; c.fillRect(x, 0, 1, 4); } });
  const rg = new THREE.RingGeometry(980, 1650, 128, 1), p = rg.attributes.position, uv = rg.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (Math.hypot(p.getX(i), p.getY(i)) - 980) / 670, .5);
  const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
  ring.position.copy(giant.position); ring.rotation.set(-1.28, .3, 0); sky.add(ring);
}
const metal = (colour, rough = .55) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: .35, flatShading: true });
function part(group, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); group.add(m); return m; }
const block = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const far = new THREE.Group(); scene.add(far);   // follows the player loosely, so it stays in reach of the eye
{
  const grey = metal("#4d6667"), dark = metal("#25393b"), lit = new THREE.MeshBasicMaterial({ color: "#ffdca8" }), ship = new THREE.Group();
  part(ship, block(34, 20, 230), grey); part(ship, block(62, 9, 120), dark, 0, -4, 30); part(ship, block(18, 26, 44), grey, 0, 20, 50); part(ship, block(30, 6, 16), dark, 0, 34, 46);
  part(ship, new THREE.ConeGeometry(19, 70, 4), grey, 0, 0, -148, -Math.PI / 2, 0, 0).scale.set(1, 1, .6);
  for (let i = 0; i < 46; i++) part(ship, block(.8, .8, 3), lit, i % 2 ? 17.3 : -17.3, rnd(-7, 7), rnd(-100, 105));
  for (const x of [-20, 0, 20]) { part(ship, new THREE.CylinderGeometry(7, 9, 16, 12), dark, x, -2, 120, Math.PI / 2); const g = glow("#7ff0e0", 46); g.position.set(x, -2, 132); ship.add(g); }
  ship.position.set(-330, 70, -560); ship.rotation.y = 1.05; far.add(ship);
}
const rocks = [];
for (let i = 0; i < 46; i++) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, seen = {};
  for (let j = 0; j < p.count; j++) { const v = V().fromBufferAttribute(p, j), k = v.toArray().map(n => n.toFixed(2)).join(); v.multiplyScalar(seen[k] ??= rnd(.72, 1.25)); p.setXYZ(j, v.x, v.y, v.z); }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, metal(i % 3 ? "#6d5a50" : "#8a6a56", 1)); m.scale.set(rnd(2, 11), rnd(2, 9), rnd(2, 11)); m.position.set(rnd(-420, 420), rnd(-200, 200), rnd(-420, 420)); m.spin = rnd(-.25, .25); scene.add(m); rocks.push(m);
}

// ---- ships
const wing = (pts, t) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: t, bevelEnabled: false }).rotateX(Math.PI / 2);
function makeShip(foe) {
  const g = new THREE.Group(), hull = metal(foe ? "#3a2b2e" : "#efe3cf"), trim = metal(foe ? "#d23a20" : "#1f7f78"), dark = metal("#1b2829");
  const body = part(g, new THREE.CylinderGeometry(.34, .72, 3.4, 8), hull, 0, 0, 0, -Math.PI / 2); body.scale.z = .75;
  part(g, new THREE.ConeGeometry(.34, 1.7, 8), foe ? trim : hull, 0, 0, -2.55, -Math.PI / 2).scale.z = .75;
  part(g, new THREE.SphereGeometry(.36, 12, 8), new THREE.MeshStandardMaterial({ color: foe ? "#ff7a4a" : "#0e3c46", roughness: .1, metalness: .8 }), 0, .36, -.7).scale.set(.8, .75, 1.9);
  for (const s of [-1, 1]) {
    const shape = foe ? [[.4, .9], [3.1, -2.4], [2.6, .2], [1.2, 1.5], [.4, 1.5]] : [[.4, -.5], [3.4, 1.0], [3.4, 1.7], [.4, 1.6]];
    const w = part(g, wing(shape.map(([x, z]) => [x * s, z]), .1), hull, 0, foe ? .1 : 0, 0); w.material = hull.clone(); w.material.side = THREE.DoubleSide; w.rotation.z = s * (foe ? .22 : -.08);
    part(g, block(.2, .2, foe ? 1.1 : 2.1), trim, s * (foe ? 2.8 : 3.4), foe ? .65 : -.27, foe ? -1.5 : .7);
    part(g, new THREE.CylinderGeometry(.3, .38, 1.5, 10), dark, s * .75, -.05, 1.3, Math.PI / 2);
    const e = glow(foe ? "#ff6a3c" : "#7ff0e0", 1.9); e.position.set(s * .75, -.05, 2.2); g.add(e);
  }
  part(g, block(.1, .95, 1), trim, 0, .7, 1.25, -.35);
  scene.add(g); return g;
}
const me = makeShip(false), bubble = new THREE.Mesh(new THREE.SphereGeometry(3.9, 32, 24), new THREE.MeshBasicMaterial({ color: "#9ff5e4", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
me.add(bubble);

// ---- bolts and sparks, from fixed pools
const boltGeo = block(.16, .16, 6), bolts = Array.from({ length: 90 }, () => { const m = new THREE.Mesh(boltGeo, new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true })); m.visible = false; m.v = V(); scene.add(m); return m; });
function shoot(from, dir, mine, speed) {
  const b = bolts.find(b => !b.visible); if (!b) return;
  b.visible = true; b.mine = mine; b.life = 1.5; b.position.copy(from); b.v.copy(dir).multiplyScalar(speed); b.quaternion.setFromUnitVectors(NOSE, dir); b.material.color.set(mine ? "#a8fff0" : "#ff5a32");
}
const N = 900, sp = { at: new Float32Array(N * 3), c: new Float32Array(N * 3), v: new Float32Array(N * 3), life: new Float32Array(N) }; let next = 0;
const spGeo = new THREE.BufferGeometry(); spGeo.setAttribute("position", new THREE.BufferAttribute(sp.at, 3)); spGeo.setAttribute("color", new THREE.BufferAttribute(sp.c, 3));
const sparks = new THREE.Points(spGeo, new THREE.PointsMaterial({ size: 1.5, map: soft, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); sparks.frustumCulled = false; scene.add(sparks);
function burst(at, count, force) { for (let i = 0; i < count; i++) { const j = next = (next + 1) % N, d = V().randomDirection().multiplyScalar(rnd(.2, 1) * force); sp.at.set(at.toArray(), j * 3); sp.v.set(d.toArray(), j * 3); sp.life[j] = rnd(.4, 1.3); } }
const flashes = Array.from({ length: 6 }, () => { const s = glow("#ffb27a", 1); s.visible = false; scene.add(s); return s; });
function boom(at, size) { burst(at, 90, 26); const s = flashes.find(s => !s.visible) || flashes[0]; s.visible = true; s.position.copy(at); s.age = 0; s.size = size; }

// ---- sound, only after the player has taken the helm
let audio, mute = false;
function noise(kind, from, to, time, vol) {
  if (!audio || mute || mode !== "play") return;
  const o = audio.createOscillator(), g = audio.createGain(), n = audio.currentTime; o.type = kind; o.frequency.setValueAtTime(from, n); o.frequency.exponentialRampToValueAtTime(to, n + time);
  g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(.0001, n + time); o.connect(g).connect(audio.destination); o.start(); o.stop(n + time);
}

// ---- the state
let mode = "demo", foes = [], wave = 0, kills = 0, wait = 0, yaw = 0, pitch = 0, bank = 0, cool = 0, quiet = 0, shield = 100, hull = 100, dead = 0, shake = 0, flash = 0, clock = 0;
let ax = 0, ay = 0, fire = false, boost = false, side = 1, lean = 1; const keys = new Set(), fwd = V(0, 0, -1), eye = V(0, 3, 10), look = new THREE.Quaternion();
let best = 0; try { best = +localStorage.getItem("gu-best") || 0; } catch {}
function clear() { for (const f of foes) scene.remove(f.body); foes = []; for (const b of bolts) b.visible = false; }
function reset() { clear(); wave = kills = dead = 0; shield = hull = 100; wait = .6; me.visible = true; last = null; pitch = 0; }
function raid() {
  wave++;
  for (let i = 0; i < Math.min(8, 1 + wave); i++) {
    const body = makeShip(true), a = yaw + rnd(-.7, .7), d = rnd(130, 210);
    body.scale.setScalar(1.25); body.position.copy(me.position).add(V(-Math.sin(a) * d, rnd(-30, 40), -Math.cos(a) * d));
    foes.push({ body, dir: V().subVectors(me.position, body.position).normalize(), hp: 3, speed: rnd(29, 36) + wave, flee: 0, away: V(), cool: rnd(1, 2.5) });
  }
}
function hurt(amount) {
  quiet = 0; flash = 1; shake = Math.min(1, shake + .5);
  if (shield > 0) { shield = Math.max(0, shield - amount); bubble.material.opacity = .2; noise("triangle", 420, 90, .25, .12); }
  else { hull = Math.max(0, hull - amount); burst(me.position, 20, 12); noise("sawtooth", 160, 40, .35, .14); }
  if (hull <= 0 && !dead) {
    dead = .001; boom(me.position, 60); me.visible = false; noise("sawtooth", 200, 20, 1.4, .25);
    if (mode === "play") { const record = kills > best; if (record) { best = kills; try { localStorage.setItem("gu-best", best); } catch {} } $("result").textContent = `${kills} raider${kills === 1 ? "" : "s"} down, wave ${wave}.` + (record ? " Your best yet." : ` Your best: ${best}.`); }
  }
}

// ---- what telemetry would say: a reading a second, and what changed since the last one
let last = null;
const say = (name, more) => {
  const li = document.createElement("li"), b = document.createElement("b"); b.textContent = name; li.append(b, " " + Object.entries(more).map(([k, v]) => `${k} ${v}`).join(", "));
  li.className = /hit|lost|near/.test(name) ? "bad" : ""; $("feed").prepend(li); while ($("feed").children.length > 5) $("feed").lastChild.remove();
};
function reading() {
  const now = { shield: Math.round(shield), hull: Math.round(hull), foes: foes.length, ship: !dead };
  if (last) {
    if (last.ship && !now.ship) say("ship_lost", { class: "Wayfarer" });
    else if (!last.ship && now.ship) say("ship_boarded", { class: "Wayfarer" });
    else for (const k of ["shield", "hull"]) if (now[k] < last[k]) say(k + "_hit", { from: last[k], to: now[k] });
    if (!!last.foes !== !!now.foes) now.foes ? say("hostiles_near", { count: now.foes }) : say("hostiles_gone", {});
  }
  last = now;
}
let drawn = "";
function lights() {
  const key = [Math.round(shield), Math.round(hull), foes.length, kills, !!dead].join(); if (key === drawn) return; drawn = key;
  const low = hull < 100 && shield < 35; $("strip").className = dead ? "" : low ? "hull" : "shield";
  leds.forEach((l, i) => l.className = !dead && (low || i < leds.length * shield / 100) ? "on" : "");
  $("g_shield").textContent = Math.round(shield) + "%"; $("g_hull").textContent = Math.round(hull) + "%"; $("g_foes").textContent = foes.length; $("g_kills").textContent = kills;
  $("g_shield").parentNode.className = shield < 35 ? "bad" : ""; $("g_hull").parentNode.className = hull < 50 ? "bad" : ""; $("g_foes").parentNode.className = foes.length ? "bad" : "";
}

// ---- one step
const t1 = V(), t2 = V(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ");
function step(dt) {
  clock += dt; quiet += dt; cool -= dt;
  if (!dead) {
    let x = ax, y = ay, trigger = fire;
    if (mode === "demo") {
      const t = foes.slice().sort((a, b) => a.body.position.distanceTo(me.position) - b.body.position.distanceTo(me.position))[0];
      if (t) { t1.copy(t.body.position).addScaledVector(t.dir, t.speed * .25).sub(me.position).normalize().applyQuaternion(q.copy(look).invert()); x = t1.z > 0 ? Math.sign(t1.x) : clamp(t1.x * 3, -1, 1); y = clamp(-t1.y * 3, -1, 1); trigger = t1.z < -.985; }
      else { x = Math.sin(clock * .5) * .4; y = pitch; trigger = false; }
    } else {
      const kx = keys.has("ArrowRight") + keys.has("KeyD") - keys.has("ArrowLeft") - keys.has("KeyA"), ky = keys.has("ArrowDown") + keys.has("KeyS") - keys.has("ArrowUp") - keys.has("KeyW");
      if (kx || ky) { x = kx; y = ky * .8; }
    }
    yaw -= x * 1.35 * dt; pitch = clamp(pitch - y * 1.05 * dt, -1.15, 1.15); bank += (-x * .95 - bank) * ease(5, dt);
    e.set(pitch, yaw, 0); look.setFromEuler(e); fwd.copy(NOSE).applyQuaternion(look); e.set(pitch - y * .18, yaw - x * .12, bank); me.quaternion.setFromEuler(e);
    me.position.addScaledVector(fwd, (boost ? 66 : 34) * dt);
    if (trigger && cool <= 0) {
      cool = .13; side = -side; t2.set(side * 3.4, -.27, -.6).applyQuaternion(me.quaternion).add(me.position);
      t1.copy(me.position).addScaledVector(fwd, 170);
      // a little help: pull the aim onto a raider that is nearly in the sights
      let near = .035; for (const f of foes) { const d = f.body.position.distanceTo(me.position), lead = V().copy(f.body.position).addScaledVector(f.dir, f.speed * d / 300), a = lead.clone().sub(me.position).angleTo(fwd); if (a < near + 3 / d) { near = a; t1.copy(lead); } }
      shoot(t2, t1.sub(t2).normalize(), true, 300); noise("square", 900, 180, .09, .035);
    }
    if (quiet > 4) shield = Math.min(100, shield + 14 * dt);
  } else if ((dead += dt) > (mode === "demo" ? 2.5 : 1.3)) { if (mode === "demo") reset(); else if (mode === "play") over(); }

  if (!foes.length && !dead && (wait -= dt) <= 0) { raid(); wait = 2.2; }
  for (const f of foes) {
    const to = t1.subVectors(me.position, f.body.position), d = to.length(); to.normalize();
    if (f.flee > 0) f.flee -= dt; else if (d < 32) { f.flee = rnd(1.4, 2.8); f.away.randomDirection().multiplyScalar(.8).add(f.dir).normalize(); }
    f.dir.lerp(f.flee > 0 ? f.away : to, ease(f.flee > 0 ? 2.2 : 1.5, dt)).normalize();
    f.body.position.addScaledVector(f.dir, f.speed * (d > 260 ? 2.4 : 1) * dt);
    f.body.quaternion.slerp(q.setFromUnitVectors(NOSE, f.dir), ease(7, dt));
    if (!dead && f.flee <= 0 && (f.cool -= dt) <= 0 && d < 150 && f.dir.dot(to) > .95) {
      f.cool = rnd(.7, 1.9); const aim = V().copy(me.position).addScaledVector(fwd, 34 * d / 130).add(V().randomDirection().multiplyScalar(d * .05)).sub(f.body.position).normalize(); shoot(f.body.position, aim, false, 130);
    }
  }
  for (const b of bolts) {
    if (!b.visible) continue;
    b.position.addScaledVector(b.v, dt); if ((b.life -= dt) <= 0) { b.visible = false; continue; }
    const reach = b.v.length() * dt + 3, d = t2.copy(b.v).normalize();
    const hit = at => { const back = t1.subVectors(at, b.position), along = back.dot(d); return along < 3 && along > -reach && back.lengthSq() - along * along < 12; };
    if (!b.mine) { if (!dead && hit(me.position)) { b.visible = false; hurt(mode === "demo" ? 9 : 7 + Math.min(6, wave)); } continue; }
    const f = foes.find(f => hit(f.body.position)); if (!f) continue;
    b.visible = false; burst(f.body.position, 8, 14);
    if (--f.hp <= 0) { boom(f.body.position, 34); noise("sawtooth", 120, 25, .6, .2); scene.remove(f.body); foes.splice(foes.indexOf(f), 1); kills++; if (!foes.length) wait = 2.2; }
  }
  for (let j = 0; j < N; j++) {
    if (sp.life[j] <= 0) continue; sp.life[j] -= dt; const l = Math.max(0, sp.life[j]), k = j * 3;
    for (let a = 0; a < 3; a++) sp.at[k + a] += sp.v[k + a] * dt; sp.c[k] = Math.min(1, l * 2.2); sp.c[k + 1] = l * .75; sp.c[k + 2] = l * .25;
  }
  spGeo.attributes.position.needsUpdate = spGeo.attributes.color.needsUpdate = true;
  for (const s of flashes) if (s.visible) { s.age += dt; s.scale.setScalar(s.size * (.4 + s.age * 1.6)); s.material.opacity = Math.max(0, 1 - s.age * 2); if (s.age > .5) s.visible = false; }
  bubble.material.opacity *= 1 - ease(4, dt); flash *= 1 - ease(3, dt); shake *= 1 - ease(4, dt);
  for (const r of rocks) { r.rotation.y += r.spin * dt; r.rotation.x += r.spin * .6 * dt; for (const a of "xyz") { const w = a === "y" ? 200 : 420, o = r.position[a] - me.position[a]; if (o > w) r.position[a] -= w * 2; else if (o < -w) r.position[a] += w * 2; } }
}
function view(dt) {
  const want = t1.set(0, 2.7, boost ? 12.5 : 10).applyQuaternion(look).add(me.position); eye.lerp(want, dt ? ease(9, dt) : 1);
  if (eye.distanceTo(want) > 9) eye.copy(want).add(t2.subVectors(eye, want).setLength(9));
  cam.position.copy(eye); cam.quaternion.slerp(look, dt ? ease(7, dt) : 1);
  cam.position.x += (Math.random() - .5) * shake; cam.position.y += (Math.random() - .5) * shake;
  sky.position.copy(cam.position); far.position.copy(me.position).multiplyScalar(.82);
  lean += ((mode === "play" ? 0 : 1) - lean) * (dt ? ease(3, dt) : 1);
  const wide = W > 860; cam.setViewOffset(W, H, wide ? -W * .2 * lean : 0, wide ? 0 : -H * .15 * lean, W, H);
  renderer.render(scene, cam); $("glow").style.opacity = dead ? .8 : flash.toFixed(2);
  overlay();
}
function overlay() {
  h.clearRect(0, 0, W, H); if (dead) return;
  const spot = v => { const p = t2.copy(v).project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H, p.z < 1]; };
  h.lineWidth = 2; h.font = "600 13px 'Instrument Sans',sans-serif"; h.textAlign = "center";
  const [cx, cy] = spot(t1.copy(me.position).addScaledVector(fwd, 170));
  if (mode === "play") { h.strokeStyle = "#f4ead9"; h.beginPath(); h.arc(cx, cy, 15, 0, 7); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { h.moveTo(cx + a * 15, cy + b * 15); h.lineTo(cx + a * 24, cy + b * 24); } h.stroke(); }
  for (const f of foes) {
    const d = f.body.position.distanceTo(me.position), [x, y, front] = spot(f.body.position), s = clamp(1500 / d, 13, 60);
    h.strokeStyle = h.fillStyle = "#ff6a45";
    if (front && x > 20 && x < W - 20 && y > 20 && y < H - 20) {
      h.beginPath(); for (const a of [-1, 1]) for (const b of [-1, 1]) { h.moveTo(x + a * s, y + b * s * .55); h.lineTo(x + a * s, y + b * s); h.lineTo(x + a * s * .55, y + b * s); } h.stroke();
      if (mode === "play" || W > 860) h.fillText((d / 100).toFixed(1) + " km", x, y + s + 17);
    } else if (mode === "play") {
      t1.subVectors(f.body.position, me.position).applyQuaternion(q.copy(cam.quaternion).invert()); const a = Math.atan2(-t1.y, t1.x), r = Math.min(W, H) * .36;
      h.save(); h.translate(W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r); h.rotate(a); h.beginPath(); h.moveTo(12, 0); h.lineTo(-6, 8); h.lineTo(-6, -8); h.fill(); h.restore();
    }
  }
}

// ---- size, loop and controls
let W = 1, H = 1, seen = true, then = 0, second = 0, running = false;
function size() { W = box.clientWidth; H = box.clientHeight; const r = Math.min(devicePixelRatio || 1, W > 860 ? 1.75 : 1.5); renderer.setPixelRatio(r); renderer.setSize(W, H, false); hud.width = W * r; hud.height = H * r; h.setTransform(r, 0, 0, r, 0, 0); cam.aspect = W / H; cam.fov = W > H ? 62 : 76; cam.updateProjectionMatrix(); view(0); }
function frame(now) {
  if (!seen || document.hidden || (still && mode === "demo")) { running = false; return; }
  const dt = Math.min(.05, (now - then) / 1000 || 0); then = now;
  if (mode !== "over") step(dt); view(dt); lights(); if (now - second > 1000) { second = now; if (mode !== "over") reading(); }
  requestAnimationFrame(frame);
}
function go() { if (!running) { running = true; then = performance.now(); requestAnimationFrame(frame); } }
function setMode(m) { mode = m; box.dataset.mode = m; fire = boost = false; keys.clear(); ax = ay = 0; }
function fly() {
  try { audio ??= new (window.AudioContext || webkitAudioContext)(); audio.resume(); } catch {}
  box.scrollIntoView({ block: "start", behavior: "instant" }); reset(); $("feed").replaceChildren(); setMode("play"); reading(); hud.focus({ preventScroll: true }); go();
}
function over() { setMode("over"); reading(); $("again").focus({ preventScroll: true }); }
function leave() { setMode("demo"); reset(); go(); if (still) { raid(); view(0); } $("helm").focus({ preventScroll: true }); }
$("helm").onclick = $("again").onclick = fly; $("quit").onclick = $("stop").onclick = leave;
$("sound").onclick = () => { mute = !mute; $("sound").textContent = mute ? "Sound off" : "Sound on"; };
const aim = ev => { const r = box.getBoundingClientRect(), s = Math.min(r.width, r.height) * .42; ax = clamp((ev.clientX - r.left - r.width / 2) / s, -1, 1); ay = clamp((ev.clientY - r.top - r.height / 2) / s, -1, 1); if (Math.hypot(ax, ay) < .07) ax = ay = 0; };
hud.tabIndex = -1;
hud.addEventListener("pointermove", ev => { if (mode === "play") aim(ev); });
hud.addEventListener("pointerdown", ev => { if (mode === "play") { hud.setPointerCapture(ev.pointerId); aim(ev); fire = true; } });
for (const n of ["pointerup", "pointercancel"]) hud.addEventListener(n, ev => { fire = false; if (ev.pointerType === "touch") ax = ay = 0; });
addEventListener("keydown", ev => {
  if (ev.code === "Escape" && mode !== "demo") return leave();
  if (mode !== "play" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.code === "Space") { fire = true; ev.preventDefault(); } else if (ev.code.startsWith("Shift")) boost = true;
  else if (/^(Arrow|Key[WASD])/.test(ev.code)) { keys.add(ev.code); ev.preventDefault(); }
});
addEventListener("keyup", ev => { if (ev.code === "Space") { fire = false; if (mode === "play") ev.preventDefault(); } else if (ev.code.startsWith("Shift")) boost = false; else keys.delete(ev.code); });
addEventListener("blur", () => { keys.clear(); fire = boost = false; });
new IntersectionObserver(([x]) => { seen = x.isIntersecting; if (!seen && mode !== "demo") { setMode("demo"); reset(); } if (seen) go(); }, { threshold: .05 }).observe(box);
document.addEventListener("visibilitychange", go);
reset(); raid(); new ResizeObserver(size).observe(box); size(); lights(); go();
}
}
