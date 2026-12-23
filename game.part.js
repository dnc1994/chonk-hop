(function () {
'use strict';
const $ = id => document.getElementById(id);
const hud = $('hud');
function fail() { $('err').style.display = 'flex'; $('title').style.display = 'none'; $('hint').style.display = 'none'; }
if (!window.THREE || !THREE.GLTFLoader) { fail(); return; }

// ---------- helpers ----------
const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const damp = (a, b, l, dt) => a + (b - a) * (1 - Math.exp(-l * dt));
const outBack = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const outCubic = x => 1 - Math.pow(1 - x, 3);
const pick = a => a[Math.floor(Math.random() * a.length)];
const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} };
const RAINBOW = ['#ff4d6d', '#ff9f1c', '#ffd23f', '#74d354', '#4fc3f7', '#b388ff'];

// ---------- sound (all synthesised) ----------
let AC = null, master = null, muted = false, chargeOsc = null, chargeGain = null;
function audioOn() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination); } catch (e) { AC = null; } }
  if (AC && AC.state === 'suspended') AC.resume().catch(() => {});
}
function tone(type, f0, f1, dur, vol, delay) {
  if (!AC || muted) return;
  const t = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.03);
}
let noiseBuf = null;
function noise(f0, f1, dur, vol, delay) {
  if (!AC || muted) return;
  if (!noiseBuf) { noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const t = AC.currentTime + (delay || 0), s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = 'bandpass'; f.Q.value = 0.8; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.03);
}
const sfx = {
  chargeStart() {
    if (!AC || muted) return; sfx.chargeStop();
    chargeOsc = AC.createOscillator(); chargeGain = AC.createGain(); chargeOsc.type = 'triangle';
    chargeOsc.frequency.setValueAtTime(150, AC.currentTime); chargeOsc.frequency.linearRampToValueAtTime(620, AC.currentTime + 1.35);
    chargeGain.gain.value = 0.06; chargeOsc.connect(chargeGain); chargeGain.connect(master); chargeOsc.start();
  },
  chargeStop() { if (chargeOsc) { try { chargeOsc.stop(); } catch (e) {} chargeOsc = null; } },
  jump(d) { tone('square', 180, 90, 0.09, 0.12); tone('sine', 260 + d * 30, 620 + d * 60, 0.22, 0.18, 0.03); },
  land(heavy) { tone('sine', 150 - heavy * 6, 55, 0.16, 0.3); noise(900, 300, 0.1, 0.12); },
  perfect(n) { const b = 740 * Math.pow(1.122, Math.min(n, 8)); tone('triangle', b, 0, 0.14, 0.16); tone('triangle', b * 1.5, 0, 0.2, 0.16, 0.08); },
  slurp() { noise(500, 2600, 0.12, 0.2); noise(2600, 400, 0.16, 0.2, 0.12); },
  gulp() { tone('sine', 420, 160, 0.12, 0.2, 0.26); },
  burp() { tone('sawtooth', 150, 48, 0.36, 0.26); tone('square', 75, 38, 0.32, 0.14, 0.02); noise(300, 120, 0.25, 0.12); },
  pfft() { noise(700, 300, 0.12, 0.1); },
  squeak() { tone('sine', 1100, 1900, 0.09, 0.2); tone('sine', 1900, 900, 0.16, 0.18, 0.09); },
  boing() { tone('sine', 160, 720, 0.28, 0.25); tone('triangle', 240, 1080, 0.3, 0.12, 0.02); },
  chomp() { noise(2400, 500, 0.08, 0.5); tone('square', 130, 50, 0.18, 0.3); },
  splash() { noise(1800, 250, 0.55, 0.5); tone('sine', 200, 60, 0.3, 0.2); },
  bubble() { tone('sine', 300, 700, 0.08, 0.1); tone('sine', 400, 900, 0.07, 0.08, 0.11); },
  ribbit() { tone('square', 95, 80, 0.07, 0.07); tone('square', 120, 90, 0.11, 0.08, 0.1); },
  hat() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, 0, 0.16, 0.15, i * 0.07)); },
  draft() { [392, 523, 659].forEach((f, i) => tone('triangle', f, 0, 0.2, 0.14, i * 0.06)); },
  take() { tone('triangle', 659, 0, 0.1, 0.16); tone('triangle', 988, 0, 0.22, 0.16, 0.08); },
  zoom() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone('square', f, 0, 0.1, 0.08, i * 0.05)); },
  rescue() { tone('sine', 300, 900, 0.25, 0.2); noise(3000, 6000, 0.2, 0.15, 0.05); },
  sad() { [392, 370, 349, 262].forEach((f, i) => tone('sawtooth', f, f * 0.97, i === 3 ? 0.6 : 0.22, 0.09, 0.5 + i * 0.22)); },
};
// a small looping tune: bass, arpeggio and a tick, scheduled a little ahead of time
const music = { on: false, step: 0, next: 0 };
const midi = n => 130.81 * Math.pow(2, n / 12);
setInterval(() => {
  if (!AC || muted || !music.on || AC.state !== 'running') { music.next = 0; return; }
  if (music.next < AC.currentTime) music.next = AC.currentTime + 0.05;
  const spb = 60 / (G_zoom() ? 150 : 112) / 2;
  while (music.next < AC.currentTime + 0.14) {
    const s = music.step, root = [0, -3, 5, 7][Math.floor(s / 8) % 4], t = music.next - AC.currentTime, k = s % 8;
    const minor = root === -3, arp = minor ? [0, 3, 7, 12, 7, 3, 10, 7] : [0, 4, 7, 12, 7, 4, 9, 7];
    if (k === 0 || k === 3 || k === 6) { tone('triangle', midi(root), 0, 0.24, 0.09, t); tone('sine', midi(root - 12), 0, 0.24, 0.12, t); }
    if (k % 2 === 1) noise(7000, 9000, 0.03, 0.02, t);
    if (Math.random() < 0.82) tone('triangle', midi(root + arp[k] + 12), 0, 0.15, 0.04, t);
    music.step++; music.next += spb;
  }
}, 40);
let G_zoom = () => false;
$('mute').addEventListener('click', () => { muted = !muted; $('mute').textContent = muted ? 'Sound off' : 'Sound on'; if (muted) sfx.chargeStop(); else audioOn(); });

// ---------- renderer ----------
const canvas = $('stage');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { fail(); return; }
if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 200);
const CAM_OFF = new THREE.Vector3(0, 7.4, 9.2);
const camT = new THREE.Vector3(0, 0, 1.5);
function resize() {
  const w = window.innerWidth, h = window.innerHeight, asp = w / h;
  renderer.setSize(w, h, false);
  camera.aspect = asp;
  const hf = THREE.MathUtils.degToRad(asp < 1 ? 24 : 42);
  camera.fov = clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hf / 2) / asp)), 30, 64);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

Object.assign(sfx, {
  thunder() { noise(260, 50, 1.3, 0.4, 0.12); noise(900, 120, 0.25, 0.25, 0.1); },
  beat() { tone('sine', 70, 45, 0.12, 0.3); },
  crack() { noise(3200, 900, 0.12, 0.4); noise(1400, 300, 0.2, 0.25, 0.06); },
  skip() { [659, 880, 1175].forEach((f, i) => tone('triangle', f, 0, 0.12, 0.16, i * 0.05)); },
  tow() { tone('sawtooth', 190, 210, 1.6, 0.05); tone('sine', 500, 900, 0.3, 0.12); },
  slip() { noise(2500, 5000, 0.28, 0.1); },
});

// ---------- environments ----------
// each one has its own palette, its own pads and one rule that changes how you judge a hop
const PAL = {
  pond:   { haze: '#bfeaf0', wA: '#2f9fb3', wB: '#54c2cf', sky: '#e9fbff', gnd: '#3f9a8a', sun: '#fff3d9', sunI: 0.9,  hemI: 0.72 },
  rapids: { haze: '#cdeedd', wA: '#23917f', wB: '#7ad9c2', sky: '#f2fff6', gnd: '#3d8b6e', sun: '#fff6dd', sunI: 0.95, hemI: 0.72 },
  ice:    { haze: '#e4f2fb', wA: '#4f97bf', wB: '#a5d4ea', sky: '#ffffff', gnd: '#8fb8d6', sun: '#f4fbff', sunI: 0.8,  hemI: 0.86 },
  storm:  { haze: '#6d7f88', wA: '#28505c', wB: '#47767d', sky: '#b9c8cf', gnd: '#2e4a4a', sun: '#dfe9f0', sunI: 0.5,  hemI: 0.72 },
  night:  { haze: '#0e1838', wA: '#0b1a3c', wB: '#173a66', sky: '#8fa4ff', gnd: '#0a1430', sun: '#b9c8ff', sunI: 0.2,  hemI: 0.3 },
  pool:   { haze: '#d6f5ff', wA: '#16b0e6', wB: '#72dcff', sky: '#ffffff', gnd: '#58c8f0', sun: '#fff1c9', sunI: 1.0,  hemI: 0.78 },
};
const PKEYS = ['haze', 'wA', 'wB', 'sky', 'gnd', 'sun'];
for (const k in PAL) PKEYS.forEach(c => { PAL[k][c] = new THREE.Color(PAL[k][c]); });
const BIOMES = {
  pond:   { name: 'Lily Pond',     chip: 'Pond',   easy: 'lily',     types: { lily: 34, lotus: 12, log: 10, turtle: 11, duck: 8, hippo: 9, shroom: 9, croc: 8 }, decor: ['reed', 'reed', 'rock'], spk: 0.07 },
  rapids: { name: 'Rapids',        chip: 'Rapids', easy: 'log',      types: { log: 46, croc: 14, turtle: 16, lily: 14, shroom: 10 }, decor: ['rock', 'rock', 'reed'], spk: 0.16, flow: 1.7, drift: true },
  ice:    { name: 'Frozen Pond',   chip: 'Ice',    easy: 'floe',     types: { floe: 76, walrus: 16, log: 8 }, decor: ['ice_chunk'], spk: 0.1, snow: 1 },
  storm:  { name: 'Storm Marsh',   chip: 'Storm',  easy: 'lily',     types: { lily: 36, lotus: 8, log: 16, turtle: 12, hippo: 10, croc: 8, shroom: 10 }, decor: ['reed', 'reed', 'reed', 'rock'], spk: 0.05, rain: 1, wind: true },
  night:  { name: 'Night Swamp',   chip: 'Night',  easy: 'lily',     types: { lily: 34, lotus: 12, log: 14, hippo: 10, croc: 12, shroom: 12, turtle: 6 }, decor: ['reed', 'rock'], spk: 0.04, dark: 1 },
  pool:   { name: 'Backyard Pool', chip: 'Pool',   easy: 'mattress', types: { mattress: 30, donut: 24, duck: 24, ball: 22 }, decor: ['noodle'], spk: 0.12, grid: 1 },
};
const ORDER = ['pond', 'rapids', 'ice', 'storm', 'night', 'pool'], STRETCH = 14;
const pal = { sunI: 0.9, hemI: 0.72 }; PKEYS.forEach(c => { pal[c] = PAL.pond[c].clone(); });
const env = { rain: 0, snow: 0, dark: 0, grid: 0, flow: 0, spk: 0.07, flash: 0, boltT: 5 };
scene.background = pal.haze;

const hemi = new THREE.HemisphereLight('#e9fbff', '#3f9a8a', 0.72); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3d9', 0.9);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera; sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
// two warm lamps stand in for firefly swarms after dark: one over the next pad, one over the frog
const lampA = new THREE.PointLight('#ffe9a0', 0, 8, 1.6), lampB = new THREE.PointLight('#ffe9a0', 0, 5.5, 1.6);
scene.add(lampA, lampB);

const waterU = { t: { value: 0 }, cA: { value: pal.wA }, cB: { value: pal.wB }, cFog: { value: pal.haze }, cen: { value: new THREE.Vector3() },
  flow: { value: new THREE.Vector2() }, grid: { value: 0 }, spk: { value: 0.07 } };
const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.ShaderMaterial({
  uniforms: waterU,
  vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader: `
    uniform float t, grid, spk; uniform vec2 flow; uniform vec3 cA, cB, cFog, cen; varying vec3 vW;
    float wave(vec2 p){ return sin(p.x*1.3+t*0.8+sin(p.y*0.7+t*0.5)*1.5)*sin(p.y*1.1-t*0.6+sin(p.x*0.9-t*0.4)*1.5); }
    void main(){
      vec2 p = vW.xz - flow*t;
      float w = wave(p)*0.5+0.5;
      float sp = smoothstep(0.80,0.86, wave(p*1.9+3.0)*0.5+0.5);
      vec3 col = mix(cA, cB, w*0.55) + sp*spk;
      vec2 q = vW.xz*0.5 + 0.06*vec2(w, sp);
      float g = max(smoothstep(0.45,0.5,abs(fract(q.x)-0.5)), smoothstep(0.45,0.5,abs(fract(q.y)-0.5)));
      col = mix(col, col*0.8, g*grid);
      col = mix(col, cFog, smoothstep(13.0, 42.0, length(vW.xz-cen.xz)));
      gl_FragColor = vec4(col,1.0);
      #include <encodings_fragment>
    }`
}));
water.rotation.x = -Math.PI / 2; scene.add(water);

// ---------- models ----------
const META = /*META*/{};
const b64 = $('glb').textContent.trim();
const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
new THREE.GLTFLoader().parse(bin.buffer, '', start, fail);

function start(gltf) {
const MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 });
const MAT_WING = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, transparent: true, opacity: 0.6, depthWrite: false });
gltf.scene.traverse(o => {
  if (o.isMesh) { o.material = (o.material && o.material.name === 'wing') ? MAT_WING : MAT; o.castShadow = o.material === MAT; o.receiveShadow = false; }
});
const M = n => gltf.scene.getObjectByName(n);
const TOP = k => META[k + '_top'];

// landing surfaces, in each model's own space with the landing spot at the origin.
// sink: seconds before it goes under by itself. cap: how much chonk it can carry.
const disc = (R, top, fall) => (x, z) => { const r2 = x * x + z * z; return r2 <= R * R ? top - fall * r2 : null; };
const lilySurf = (x, z) => { const r2 = x * x + z * z; return r2 <= 0.87 ? 0.06 + 0.03 * r2 : null; };
const INF = Infinity;
const TYPES = {
  lily:     { model: 'pad_lily',     R: 0.93, sink: INF, cap: 7,   from: 0, off: [0, 0],     surf: lilySurf },
  lotus:    { model: 'pad_lotus',    R: 0.93, sink: INF, cap: 7,   from: 0, off: [0, 0],     surf: lilySurf },
  log:      { model: 'pad_log',      R: 1.10, sink: INF, cap: INF, from: 0, off: [0, 0],     long: 1.3, surf: (x, z) => (Math.abs(x) <= 1.12 && Math.abs(z) <= 0.36) ? 0.04 + Math.sqrt(0.1764 - z * z) : null },
  turtle:   { model: 'pad_turtle',   R: 0.60, sink: 2.8, cap: 5,   from: 3, off: [0, -0.05], surf: (x, z) => { const e = (x / 0.8) * (x / 0.8) + (z / 0.92) * (z / 0.92); return e <= 0.5 ? 0.14 + 0.5 * Math.sqrt(1 - e) : null; } },
  duck:     { model: 'pad_duck',     R: 0.50, sink: INF, cap: 3,   from: 3, off: [0, -0.1],  surf: disc(0.5, TOP('duck'), 0.3) },
  hippo:    { model: 'pad_hippo',    R: 0.68, sink: 3.4, cap: INF, from: 3, off: [0, 0.1],   surf: disc(0.68, TOP('hippo'), 0.12) },
  shroom:   { model: 'pad_shroom',   R: 0.70, sink: INF, cap: INF, from: 4, off: [0, 0],     bounce: true, surf: disc(0.72, TOP('shroom'), 0.4) },
  croc:     { model: 'pad_croc',     R: 0.82, sink: 2.6, cap: INF, from: 6, off: [0, 0],     long: 2.0, surf: (x, z) => (Math.abs(x) <= 0.84 && Math.abs(z) <= 0.36) ? TOP('croc') - 0.6 * z * z : null },
  floe:     { model: 'pad_floe',     R: 0.98, sink: 4.5, cap: 8,   from: 0, off: [0, 0],     slide: true, surf: disc(0.98, TOP('floe'), 0) },
  walrus:   { model: 'pad_walrus',   R: 0.60, sink: 3.4, cap: INF, from: 3, off: [0, -0.05], surf: disc(0.6, TOP('walrus'), 0.2) },
  ball:     { model: 'pad_ball',     R: 0.60, sink: INF, cap: INF, from: 3, off: [0, 0],     bounce: true, surf: disc(0.62, TOP('ball'), 0.5) },
  mattress: { model: 'pad_mattress', R: 1.15, sink: INF, cap: 10,  from: 0, off: [0, 0],     long: 1.45, surf: (x, z) => (Math.abs(x) <= 1.18 && Math.abs(z) <= 0.62) ? TOP('mattress') : null },
  donut:    { model: 'pad_donut',    R: 0.85, sink: INF, cap: 5,   from: 0, off: [0, 0],     surf: (x, z) => { const r = Math.hypot(x, z); return r <= 0.9 ? (r < 0.3 ? 0.16 : TOP('donut')) : null; } },
};
const DEATHS = {
  short: ['Commitment issues.', 'Believed in itself slightly too little.', 'A hop, technically.', 'Skill issue (amphibian).'],
  long: ['Ambition.', 'Overshot it like a quarterly forecast.', 'Too much leg day.', 'Frog was, in fact, not built different.'],
  burp: ['Burped at the wrong moment.', 'Hit the brakes over open water.'],
  fish: ['Fish.', 'Became lunch.', 'The circle of life, abridged.', 'Was delicious, apparently.'],
  chased: ['Hesitated.', 'The pike does not hesitate.', 'Was caught thinking.', 'Stopped to admire the view.'],
  slide: ['Slid off with total confidence.', 'Ice: 1. Frog: 0.', 'Forgot that ice is slippery.'],
  heavy: ['Exceeded the weight limit.', 'The pad did the maths.', 'Too chonky to float.'],
  roll: ['Rolled off a log.', 'The log rolled. Physics won.'],
  floe: ['The ice had one job.', 'Cracked under pressure.'],
  lily: ['The lily pad could not support this lifestyle.'], lotus: ['Stopped to smell the flower.'], log: ['Outstayed its welcome on a log.'],
  turtle: ['The turtle had somewhere to be.', 'Trusted a turtle.'],
  duck: ['The duck was never load-bearing.'],
  hippo: ['The hippo has boundaries.', 'Stood on a hippo. On purpose.'],
  walrus: ['The walrus was not consulted.', 'Mistook a walrus for furniture.'],
  croc: ['That was not a log.', 'Trusted a log with eyes.', 'Checked for teeth slightly too late.'],
  mattress: ['Deflated expectations.'], donut: ['Fell through the hole in the plan.'],
};
const HATS = [[3, 'hat_party', 'Party hat'], [8, 'hat_cowboy', 'Cowboy hat'], [14, 'hat_cone', 'Traffic cone'], [22, 'hat_propeller', 'Propeller beanie'],
  [32, 'hat_viking', 'Viking helmet'], [45, 'hat_wizard', 'Wizard hat'], [60, 'hat_crown', 'Crown']];
const PERKS = [
  { id: 'sticky',   name: 'Sticky Toes',      desc: 'Landing spots are 20% bigger, and you slide less on ice.', max: 3 },
  { id: 'vest',     name: 'Pool Floaties',    desc: 'Survive one splash. Dignity not included.', max: 2 },
  { id: 'sweet',    name: 'Sweet Tooth',      desc: 'More flies, and each one is worth double.', max: 2 },
  { id: 'light',    name: 'Hollow Bones',     desc: 'Things that sink under you take 50% longer.', max: 2 },
  { id: 'laser',    name: 'Laser Pointer',    desc: 'Always see where you will land.', max: 1 },
  { id: 'bullseye', name: 'Big Bullseye',     desc: 'The perfect zone doubles in size.', max: 2 },
  { id: 'snack',    name: 'Emergency Snacks', desc: 'Gain 3 chonk right now. That is 3 burps.', max: 99 },
  { id: 'tongue',   name: 'Long Tongue',      desc: 'Also snag the fly on the next pad over.', max: 1 },
  { id: 'gold',     name: 'Gold Rush',        desc: 'Golden flies show up four times as often.', max: 1 },
  { id: 'sugar',    name: 'Sugar Rush',       desc: 'Zoomies last twice as long.', max: 1 },
  { id: 'repel',    name: 'Fish Repellent',   desc: 'The pike behind you swims 20% slower.', max: 2 },
];

// ---------- frog rig ----------
const frogNode = M('frog');
const F = {
  root: new THREE.Group(), sq: new THREE.Group(), tilt: new THREE.Group(), inner: new THREE.Group(),
  body: M('frog_body'), open: M('frog_body_open'), ring: M('frog_ring'),
  eyes: [M('frog_eyeL'), M('frog_eyeR')], pupils: [M('frog_pupilL'), M('frog_pupilR')], xeyes: [M('frog_xeyeL'), M('frog_xeyeR')],
  legs: [M('frog_legL'), M('frog_legR')], arms: [M('frog_armL'), M('frog_armR')],
  hats: HATS.map(h => M(h[1])), blades: M('hat_propeller_blades'),
  x: 0, z: 0, y: 0, heading: 0, headingT: 0, pad: null, standH: 0, jump: null, slide: null, chargeStart: 0, c: 0,
  landT: -9, gulpT: -9, wobT: -9, croakT: 3, hat: -1, hatT: -9, dead: null, look: [{ x: 0, y: 0, tx: 0, ty: 0, n: 0 }, { x: 0, y: 0, tx: 0, ty: 0, n: 0 }],
};
const tongueShaft = M('frog_tongue'), tongueTip = M('frog_tongue_tip');
scene.add(F.root); F.root.add(F.sq); F.sq.add(F.tilt); F.tilt.position.y = 0.42; F.tilt.add(F.inner); F.inner.position.y = -0.42; F.inner.add(frogNode);
frogNode.position.set(0, 0, 0);
[tongueShaft, tongueTip].forEach(o => { o.removeFromParent(); o.position.set(0, 0, 0); o.visible = false; o.castShadow = false; scene.add(o); });
const MOUTH = new THREE.Vector3(0, 0.40, 0.50);
F.hats.forEach(h => { h.visible = false; }); F.blades.visible = false; F.ring.visible = false;
F.xeyes.forEach(x => { x.visible = false; });
F.open.visible = false;
const legBase = F.legs.map(l => l.rotation.clone());
const fish = M('fish').clone(); fish.visible = false; scene.add(fish);
const fishEvt = { on: false, t: 0, gulped: false };
// the pike that follows you: the same fish, riding low so only its fin shows
const chaseFish = M('fish').clone(); chaseFish.visible = false; chaseFish.scale.setScalar(1.5); scene.add(chaseFish);
const chase = { s: -10, i: 0, wakeT: 0, beatT: 0 };
// one dragonfly, reused for every ride
const dfly = new THREE.Group(); dfly.visible = false; scene.add(dfly);
dfly.add(M('dfly_body').clone());
const dwings = [[1, 0.03, 0.25], [-1, 0.03, 0.25], [1, -0.1, -0.3], [-1, -0.1, -0.3]].map(([side, z, sweep]) => {
  const w = M('dfly_wing').clone(); w.position.set(0, 0.07, z); w.rotation.y = (side < 0 ? Math.PI : 0) + sweep * side; w.userData.side = side; dfly.add(w); return w;
});
dfly.scale.setScalar(2.1);
const ride = { state: 'hidden', pad: null, t: 0 };
const star = M('star').clone(); star.visible = false; star.scale.setScalar(1.5); scene.add(star);
star.userData = { pad: null, live: false, fadeT: -9 };
// a dotted gold arc from the frog to the star, so the star reads as "you can jump straight here"
const trail = [], trailGeo = new THREE.SphereGeometry(0.075, 8, 6), trailMat = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.92, depthTest: false });
for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(trailGeo, trailMat); m.visible = false; m.renderOrder = 6; scene.add(m); trail.push(m); }

// ---------- world ----------
const G = { state: 'idle', started: false, score: 0, best: 0, chonk: 0, flies: 0, combo: 0, streak: 0, hops: 0, cur: 0, t: 0, rt: 0, overAt: 0, shake: 0,
  zoom: 0, zoomMax: 1, freeze: 0, paused: false, pendingDraft: false, nextDraft: 4, perks: {}, bestAtStart: 0, newBest: false, camK: 1,
  mode: 'tour', env: 'pond', wind: 0, windT: 0, windN: 2, spawned: 0, path: [], danger: 0 };
const S = { burpTaught: false, burpHintUntil: -1, heavyTaught: false, chaseTaught: false, skipTaught: false, force: [], noChase: false, forceInline: false, forceRide: false };   // outlive one run
G_zoom = () => G.zoom > 0;
try { const m = localStorage.getItem('chonkhop-mode'); if (m === 'tour' || BIOMES[m]) G.mode = m; } catch (e) {}
const perk = id => G.perks[id] || 0;
const biomeAt = i => G.mode === 'tour' ? ORDER[Math.floor(i / STRETCH) % ORDER.length] : G.mode;
let pads = [], decor = [];
const shadowGeo = new THREE.CircleGeometry(1, 28);
const shadowMat = new THREE.MeshBasicMaterial({ color: '#0b3f52', transparent: true, opacity: 0.26, depthWrite: false });
const glowMat = new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
const glowGeo = new THREE.SphereGeometry(0.2, 10, 8);
const noodleMats = ['#ff5fa2', '#3ddc97', '#ffd23f', '#7c4dff'].map(c => { const m = MAT.clone(); m.color.set(c); return m; });

function makeFly(gold) {
  const g = new THREE.Group();
  const body = M(gold ? 'flyg_body' : 'fly_body').clone(), wl = M('fly_wingL').clone(), wr = M('fly_wingR').clone();
  g.add(body, wl, wr); g.scale.setScalar(gold ? 2.3 : 1.9); g.userData.wings = [wl, wr];
  if (gold) { const gl = new THREE.Mesh(glowGeo, glowMat); g.add(gl); g.userData.glow = gl; }
  return g;
}
function makePad(i, type, x, z, yaw, scale) {
  const T = TYPES[type], g = new THREE.Group(), m = M(T.model).clone();
  m.traverse(o => { if (o.isMesh) { o.receiveShadow = true; } });
  m.position.set(-T.off[0] * scale, 0, -T.off[1] * scale); m.scale.setScalar(scale);
  g.add(m);
  const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.012;
  const sr = (T.R + 0.25) * scale * 1.12; sh.scale.set(T.long ? T.long * scale : sr, T.long ? (type === 'mattress' ? 0.85 : 0.6) * scale : sr, 1);
  const shHold = new THREE.Group(); shHold.add(sh); scene.add(shHold);
  g.position.set(x, -2, z); g.rotation.y = yaw; scene.add(g);
  const p = { i, type, T, g, m, shHold, x, z, x0: x, z0: z, yaw, scale, R: T.R * scale, y: -2, phase: rand(0, 6.28), dip: 0, dipV: 0, press: 0, born: G.t,
    timer: INF, sinking: false, sinkOff: 0, leaving: false, fly: null, move: null, bounceT: -9, jaw: null, snapT: -9,
    a: 0, d: 0, inline: false, ride: false, rode: false, used: false, heavy: false, roll: 0 };
  if (type === 'croc') p.jaw = m.getObjectByName('pad_croc_jaw');
  shHold.position.set(x, 0, z); shHold.rotation.y = yaw;
  return p;
}
function posAt(p, t) {
  if (!p.move) return [p.x0, p.z0];
  const o = Math.sin(t * p.move.sp + p.move.ph) * p.move.amp;
  return [p.x0 + p.move.ax * o, p.z0 + p.move.az * o];
}
function addFly(p) {
  const gold = Math.random() < (perk('gold') ? 0.32 : 0.08) && p.i > 3;
  const f = makeFly(gold); scene.add(f);
  p.fly = { g: f, ph: rand(0, 6.28), eaten: false, gold };
}
function surfAt(p, wx, wz) {
  if (!p || p.sinkOff < -0.25 || p.leaving) return null;
  const dx = wx - p.x, dz = wz - p.z, c = Math.cos(p.yaw), s = Math.sin(p.yaw), k = p.scale * (1 + 0.2 * perk('sticky'));
  const h = p.T.surf((dx * c - dz * s) / k, (dx * s + dz * c) / k);
  return h === null ? null : h * p.scale;
}
function chooseType(i, prev, biome) {
  if (S.force.length) return S.force.shift();
  const B = BIOMES[biome];
  if (i < 3 || biomeAt(i - 1) !== biome || prev.ride) return B.easy;
  const calm = prev.T.bounce;
  const timed = k => k === 'duck' || k === 'turtle' || k === 'croc' || k === 'walrus';
  let tot = 0; const ok = [];
  for (const k in B.types) {
    const T = TYPES[k];
    if (i < T.from) continue;
    if (calm && (T.bounce || timed(k))) continue;
    if (timed(k) && timed(prev.type)) continue;
    ok.push(k); tot += B.types[k];
  }
  let r = Math.random() * tot;
  for (const k of ok) { r -= B.types[k]; if (r <= 0) return k; }
  return B.easy;
}
function spawnPad(i) {
  const prev = pads[i - 1], biome = biomeAt(i), B = BIOMES[biome];
  const type = chooseType(i, prev, biome), T = TYPES[type];
  const hard = clamp(i / 45, 0, 1);
  let scale = 1;
  if (type === 'lily' || type === 'lotus') scale = rand(1.05, 1.3) - 0.2 * hard;
  else if (type === 'floe') scale = rand(1.12, 1.38) - 0.15 * hard;
  else if (!T.long) scale = rand(1.0, 1.15);
  let a = (Math.random() < 0.5 ? -1 : 1) * rand(0.26, 0.45), inline = false;
  let d = Math.min(6.4, prev.R + T.R * scale + rand(0.7, 1.5 + 1.4 * hard));
  if (prev.ride) d = rand(9.6, 11);                         // a gap only the dragonfly can cross
  else if (i >= 4 && !prev.inline && !B.drift && !prev.T.bounce && (S.forceInline || Math.random() < 0.3)) {
    const d2 = prev.R + T.R * scale + rand(0.5, 0.9);       // lined up beyond the previous pad: a skip chance
    if (prev.d + d2 <= 7.1) { a = prev.a; d = d2; inline = true; }
  }
  const x = prev.x0 + Math.sin(a) * d, z = prev.z0 + Math.cos(a) * d;
  let yaw;
  if (T.long) yaw = Math.atan2(-Math.cos(a), Math.sin(a)) + (type === 'croc' && Math.random() < 0.5 ? Math.PI : 0);
  else if (type === 'lily' || type === 'lotus' || type === 'shroom' || type === 'floe' || type === 'ball' || type === 'donut') yaw = rand(0, 6.28);
  else yaw = rand(-0.55, 0.55);
  const p = makePad(i, type, x, z, yaw, scale);
  p.a = a; p.d = d; p.inline = inline;
  pads[i] = p; G.spawned = i + 1;
  G.path[i] = { x, z, cum: G.path[i - 1].cum + d };
  const still = type === 'lily' || type === 'lotus' || prev.ride;
  if (B.drift && i >= 3 && !still) p.move = { ax: 1, az: 0, amp: rand(1.1, 1.9), sp: rand(0.6, 0.95), ph: (i % 2 ? 0 : Math.PI) + rand(-0.7, 0.7) };
  else if ((type === 'turtle' || type === 'duck') && i >= 8 && !prev.T.bounce && !inline && Math.random() < 0.6)
    p.move = { ax: Math.cos(a), az: -Math.sin(a), amp: rand(0.45, 0.85), sp: rand(1.1, 1.7), ph: rand(0, 6.28) };
  const roomy = type === B.easy || type === 'log' || type === 'lotus';
  if ((i >= 7 || S.forceRide) && roomy && !inline && !prev.ride && !p.move && ride.state === 'hidden' && biomeAt(i + 1) === biome && (S.forceRide || Math.random() < 0.12)) {
    p.ride = true; ride.state = 'wait'; ride.pad = p; ride.t = 0;
  }
  const flyOk = (type === 'lily' || type === 'lotus' || type === 'log' || type === 'hippo' || type === 'floe' || type === 'mattress' || type === 'donut') && !p.ride;
  if ((i === 2 && flyOk) || (i > 2 && flyOk && Math.random() < 0.38 + 0.2 * perk('sweet'))) addFly(p);
  for (let k = 0; k < 2; k++) {
    if (Math.random() < 0.7) {
      const side = Math.random() < 0.5 ? -1 : 1, dx = side * rand(B.drift ? 4.6 : 3.2, 7.5), dz = rand(-2, 2);
      const name = pick(B.decor), o = M(name).clone(), hold = new THREE.Group();
      hold.position.set(x + dx, name === 'rock' ? 0.02 : 0, z + dz); o.rotation.y = rand(0, 6.28);
      o.scale.setScalar(name === 'reed' ? rand(0.8, 1.3) : (name === 'ice_chunk' ? rand(0.9, 2.4) : rand(0.7, 1.5)));
      if (name === 'noodle') o.material = pick(noodleMats);
      hold.add(o); hold.userData.reed = name === 'reed'; scene.add(hold); decor.push(hold);
    }
  }
  decor = decor.filter(o => {
    const near = Math.hypot(o.position.x - x, o.position.z - z) < 3.4;
    const old = o.position.z < F.z - 14;
    if (near || old) { scene.remove(o); return false; }
    return true;
  });
  return p;
}
function removePad(p) { scene.remove(p.g); scene.remove(p.shHold); if (p.fly) scene.remove(p.fly.g); }

// ---------- effects ----------
const ripples = [];
const ringGeo = new THREE.RingGeometry(0.9, 1.0, 40);
for (let i = 0; i < 18; i++) {
  const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); ripples.push({ m, t: 1, dur: 1, s0: 1, s1: 2 });
}
let ripI = 0;
function ripple(x, z, s0, s1, dur, delay) {
  const r = ripples[ripI++ % ripples.length]; r.m.position.set(x, 0.02, z); r.s0 = s0; r.s1 = s1; r.dur = dur; r.t = -(delay || 0); r.m.visible = true;
}
const drops = [];
const dropGeo = new THREE.SphereGeometry(0.09, 8, 6), dropMat = new THREE.MeshBasicMaterial({ color: '#e8fbff' });
for (let i = 0; i < 50; i++) { const m = new THREE.Mesh(dropGeo, dropMat); m.visible = false; scene.add(m); drops.push({ m, v: new THREE.Vector3(), on: false }); }
function splash(x, z, n, power) {
  let k = 0;
  for (const d of drops) {
    if (d.on) continue; if (k++ >= n) break;
    const a = rand(0, 6.28), sp = rand(0.6, 2.2) * power;
    d.m.position.set(x + Math.cos(a) * 0.3, 0.05, z + Math.sin(a) * 0.3); d.v.set(Math.cos(a) * sp, rand(3, 6.5) * power, Math.sin(a) * sp);
    d.m.scale.setScalar(rand(0.6, 1.5)); d.on = true; d.m.visible = true;
  }
}
const bits = [];
const bitGeo = new THREE.BoxGeometry(0.11, 0.11, 0.03), starGeo = new THREE.OctahedronGeometry(0.085);
for (let i = 0; i < 110; i++) {
  const m = new THREE.Mesh(i % 2 ? bitGeo : starGeo, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  m.visible = false; scene.add(m); bits.push({ m, v: new THREE.Vector3(), life: 0, max: 1, g: 10, spin: 0 });
}
let bitI = 0;
function burst(x, y, z, n, cols, sp, up, g, life) {
  for (let k = 0; k < n; k++) {
    const b = bits[bitI++ % bits.length], a = rand(0, 6.28), s = rand(0.3, 1) * sp;
    b.m.position.set(x, y, z); b.v.set(Math.cos(a) * s, rand(0.4, 1) * up, Math.sin(a) * s);
    b.m.material.color.set(pick(cols)); b.life = b.max = life * rand(0.7, 1.2); b.g = g; b.spin = rand(-10, 10); b.m.visible = true;
  }
}
const marker = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.36, 28), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false }));
marker.rotation.x = -Math.PI / 2; marker.visible = false; marker.renderOrder = 5; scene.add(marker);
// drifting specks: fireflies after dark, snow over the ice
const FF = 60, ffPos = new Float32Array(FF * 3), ffSeed = [];
for (let i = 0; i < FF; i++) ffSeed.push([rand(-9, 9), rand(0.5, 3.2), rand(-12, 6), rand(0, 6.28), rand(0.4, 1.1)]);
const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
const ffCan = document.createElement('canvas'); ffCan.width = ffCan.height = 32;
const ffCtx = ffCan.getContext('2d'), ffGrad = ffCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
ffGrad.addColorStop(0, 'rgba(255,255,255,1)'); ffGrad.addColorStop(0.35, 'rgba(255,255,255,0.55)'); ffGrad.addColorStop(1, 'rgba(255,255,255,0)');
ffCtx.fillStyle = ffGrad; ffCtx.fillRect(0, 0, 32, 32);
const ffMat = new THREE.PointsMaterial({ color: '#fff7a8', size: 0.42, map: new THREE.CanvasTexture(ffCan), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const fireflies = new THREE.Points(ffGeo, ffMat); fireflies.frustumCulled = false; scene.add(fireflies);
const FF_GOLD = new THREE.Color('#fff7a8'), FF_WHITE = new THREE.Color('#ffffff');
// rain
const RN = 170, rainPos = new Float32Array(RN * 6), rainSeed = [];
for (let i = 0; i < RN; i++) rainSeed.push([rand(-9, 9), rand(0, 9), rand(-13, 6), rand(11, 16)]);
const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rainMat = new THREE.LineBasicMaterial({ color: '#d5ebf7', transparent: true, opacity: 0, depthWrite: false });
const rain = new THREE.LineSegments(rainGeo, rainMat); rain.frustumCulled = false; rain.visible = false; scene.add(rain);

const v3 = new THREE.Vector3();
function pop(text, x, y, z, cls) {
  v3.set(x, y, z).project(camera);
  const el = document.createElement('div'); el.className = 'pop ' + (cls || ''); el.textContent = text;
  const px = clamp((v3.x * 0.5 + 0.5) * window.innerWidth, 70, window.innerWidth - 70), py = (-v3.y * 0.5 + 0.5) * window.innerHeight;
  el.style.transform = 'translate(' + px + 'px,' + py + 'px) translate(-50%,-50%)';
  hud.appendChild(el); setTimeout(() => el.remove(), 1050);
}
let toastTimer = 0;
function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2100); }
function setHint(text) { $('hint').firstElementChild.textContent = text; hud.classList.remove('hint-off'); }
function gain(n) { n *= G.zoom > 0 ? 2 : 1; G.score += n; return n; }
function setScore() {
  $('score').textContent = G.score;
  $('best').textContent = G.best ? 'Best ' + G.best : '';
  const c = $('chonk');
  if (G.chonk > 0) { c.textContent = 'Chonk ×' + G.chonk; c.classList.add('on'); } else c.classList.remove('on');
  for (let i = HATS.length - 1; i >= 0; i--) {
    if (G.score >= HATS[i][0]) { if (F.hat < i) giveHat(i); break; }
  }
  if (!G.newBest && G.bestAtStart > 0 && G.score > G.bestAtStart) {
    G.newBest = true; toast('New best!'); burst(F.x, F.y + 1.2, F.z, 36, RAINBOW, 3.2, 6.5, 9, 1.5);
  }
  F.ring.visible = perk('vest') > 0;
}
function setPerks() {
  const el = $('perks'); el.textContent = '';
  PERKS.forEach(p => { const n = perk(p.id); if (n > 0 && p.id !== 'snack') { const s = document.createElement('span'); s.textContent = p.name + (n > 1 ? ' ×' + n : ''); el.appendChild(s); } });
}
function giveHat(i) {
  F.hat = i; F.hatT = G.t;
  F.hats.forEach((h, k) => { h.visible = k === i; }); F.blades.visible = HATS[i][1] === 'hat_propeller';
  toast('New hat: ' + HATS[i][2]); sfx.hat(); burst(F.x, F.y + 1.3, F.z, 18, RAINBOW, 2.4, 5, 9, 1.1);
}
function startZoom(sec) {
  sec *= perk('sugar') ? 2 : 1;
  G.zoom = Math.max(G.zoom, sec); G.zoomMax = G.zoom; $('zoom').classList.add('on'); sfx.zoom(); buzz(40);
}

// ---------- environment picker ----------
const bestKey = () => 'chonkhop-best-' + G.mode;
function loadBest() { G.best = 0; try { G.best = parseInt(localStorage.getItem(bestKey()) || (G.mode === 'tour' ? localStorage.getItem('chonkhop-best') : '') || '0', 10) || 0; } catch (e) {} }
const modesEl = $('modes');
['tour'].concat(ORDER).forEach(id => {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.mode = id;
  b.textContent = id === 'tour' ? 'Tour' : BIOMES[id].chip;
  b.addEventListener('click', () => { audioOn(); G.mode = id; try { localStorage.setItem('chonkhop-mode', id); } catch (e) {} reset(); });
  modesEl.appendChild(b);
});
function showMode() {
  Array.from(modesEl.children).forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === G.mode ? 'true' : 'false'));
  $('modenote').textContent = G.mode === 'tour' ? 'Tour visits every pond, ' + STRETCH + ' pads each.' : BIOMES[G.mode].name + ' only.';
}

// ---------- mutations ----------
function openDraft() {
  G.pendingDraft = false; G.paused = true; sfx.chargeStop();
  const pool = PERKS.filter(p => perk(p.id) < p.max), picks = [];
  while (picks.length < 3 && pool.length) picks.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  const box = $('choices'); box.textContent = '';
  picks.forEach(p => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'perk';
    const n = perk(p.id);
    b.innerHTML = '<b></b><span></span>' + (n > 0 && p.max < 99 ? '<small>You have ' + n + '</small>' : '');
    b.firstChild.textContent = p.name; b.children[1].textContent = p.desc;
    b.addEventListener('click', () => takePerk(p));
    box.appendChild(b);
  });
  $('toast').classList.remove('on'); $('draft').classList.add('on'); sfx.draft();
}
function takePerk(p) {
  if (!G.paused) return;
  G.perks[p.id] = perk(p.id) + 1;
  if (p.id === 'snack') G.chonk += 3;
  G.paused = false; G.nextDraft += 6; $('draft').classList.remove('on');
  F.landT = G.t; if (F.pad && F.pad.timer !== INF) F.pad.timer += 1.2;
  chase.s -= 2;
  toast(p.name); sfx.take(); burst(F.x, F.y + 1.2, F.z, 16, RAINBOW, 2.2, 5, 9, 1);
  setScore(); setPerks();
}

// ---------- tongue ----------
const tongue = { on: false, t: 0, pad: null, queue: [] };
const mouthW = new THREE.Vector3(), flyW = new THREE.Vector3(), tipW = new THREE.Vector3();
function queueTongue(p) { if (p && p.fly && !p.fly.eaten) { p.fly.eaten = true; tongue.queue.push(p); } }

// ---------- game flow ----------
function reset() {
  pads.forEach(p => p && removePad(p)); decor.forEach(o => scene.remove(o)); pads = []; decor = [];
  Object.assign(G, { state: 'idle', started: false, score: 0, chonk: 0, flies: 0, combo: 0, streak: 0, hops: 0, cur: 0, shake: 0, zoom: 0, freeze: 0,
    paused: false, pendingDraft: false, nextDraft: 4, perks: {}, newBest: false, camK: 1, wind: 0, windT: 0, windN: 2, spawned: 0, path: [], danger: 0, overAt: 0 });
  loadBest(); G.bestAtStart = G.best; G.env = biomeAt(0);
  Object.assign(F, { x: 0, z: 0, y: 0, jump: null, slide: null, c: 0, landT: -9, gulpT: -9, wobT: -9, hat: -1, dead: null });
  F.root.visible = true; fish.visible = false; fishEvt.on = false; fishEvt.gulped = false; S.burpHintUntil = -1;
  chaseFish.visible = false; chase.s = -10; chase.i = 0; dfly.visible = false; ride.state = 'hidden'; ride.pad = null; star.visible = false; star.userData.live = false; star.userData.pad = null; star.userData.fadeT = -9; G.skipOk = false;
  F.hats.forEach(h => { h.visible = false; }); F.blades.visible = false;
  F.xeyes.forEach(x => { x.visible = false; }); F.pupils.forEach(x => { x.visible = true; });
  F.tilt.rotation.set(0, 0, 0); tongue.on = false; tongue.queue = []; tongueShaft.visible = tongueTip.visible = false;
  const B = BIOMES[G.env];
  const p0 = makePad(0, B.easy, 0, 0, B.easy === 'lily' || B.easy === 'floe' ? 2.4 : Math.PI / 2, TYPES[B.easy].long ? 1 : 1.4); p0.y = 0; p0.born = -9; pads[0] = p0;
  p0.a = 0; p0.d = 0; G.path[0] = { x: 0, z: 0, cum: 0 }; G.spawned = 1;
  F.pad = p0; F.standH = surfAt(p0, 0, 0);
  spawnPad(1); spawnPad(2);
  const n = pads[1]; F.heading = F.headingT = Math.atan2(n.x, n.z);
  camT.set((F.x + n.x) / 2, 0, (F.z + n.z) / 2 + 0.6);
  PKEYS.forEach(k => pal[k].copy(PAL[G.env][k])); pal.sunI = PAL[G.env].sunI; pal.hemI = PAL[G.env].hemI;
  ['rain', 'snow', 'dark', 'grid', 'flow'].forEach(k => { env[k] = B[k] || 0; }); env.spk = B.spk;
  hud.classList.remove('playing'); $('over').classList.remove('on'); $('draft').classList.remove('on'); $('toast').classList.remove('on'); $('zoom').classList.remove('on');
  $('danger').style.opacity = 0; $('wind').classList.remove('on');
  setHint('Hold anywhere to charge. Let go to hop.');
  music.on = false;
  setScore(); setPerks(); showMode();
}
function press() {
  if (G.paused || G.pendingDraft) return;
  audioOn();
  if (G.state === 'air') { burpBrake(); return; }
  if (G.state !== 'idle') return;
  G.state = 'charge'; F.chargeStart = performance.now(); sfx.chargeStart();
  if (!G.started) { G.started = true; hud.classList.add('playing'); music.on = true; }
}
// where a hop of length D lands. It leads a moving pad, and the wind stretches or shortens it.
function aim(D) {
  const nxt = pads[G.cur + 1], T = 0.44 + 0.06 * D;
  const [tx, tz] = posAt(nxt, G.t + T);
  let dx = tx - F.x, dz = tz - F.z; const need = Math.hypot(dx, dz) || 1; dx /= need; dz /= need;
  const Dw = D * (1 + 0.2 * G.wind);
  return { dx, dz, need, T, D: Dw, x1: F.x + dx * Dw, z1: F.z + dz * Dw };
}
function launch(D, opts) {
  const o = opts || {}, a = aim(D);
  if (o.auto) { const n = pads[G.cur + 1]; a.x1 = n.x; a.z1 = n.z; a.D = Math.hypot(n.x - F.x, n.z - F.z) || 1; a.dx = (n.x - F.x) / a.D; a.dz = (n.z - F.z) / a.D; a.need = a.D; }
  F.jump = Object.assign({ x0: F.x, z0: F.z, y0: F.y, x1: a.x1, z1: a.z1, D: a.D, need: a.need, T: a.T, H: 0.9 + 0.24 * a.D, t: 0,
    flip: a.D > 3.3 && !RM, dir: Math.atan2(a.dx, a.dz), quick: G.hops > 0 && G.t - F.landT < 0.85, brake: null, noGas: false }, o);
  F.headingT = F.heading = F.jump.dir;
  if (F.pad) { F.pad.dipV += 1.6; F.pad.press = 0; F.pad.roll = 0; }
  F.pad = null; F.slide = null; G.state = 'air';
  F.jump.starPad = star.userData.live ? star.userData.pad : null; G.skipOk = false;
}
function release() {
  if (G.state !== 'charge') return;
  sfx.chargeStop();
  const held = Math.min(1.35, (performance.now() - F.chargeStart) / 1000), D = 0.6 + 5.4 * held;
  launch(D); G.hops++; sfx.jump(D);
  if (G.hops === 2 && S.burpHintUntil < 0) hud.classList.add('hint-off');
  if (S.burpHintUntil >= 0 && G.hops > S.burpHintUntil) { hud.classList.add('hint-off'); S.burpHintUntil = -1; }
}
function burpBrake() {
  const j = F.jump; if (!j || j.auto || j.brake) return;
  const u = j.t / j.T; if (u < 0.1 || u > 0.88) return;
  if (G.chonk <= 0) { if (!j.noGas) { j.noGas = true; sfx.pfft(); pop('No gas', F.x, F.y + 1.2, F.z); } return; }
  G.chonk--; j.brake = { vy: 2.5 }; j.x1 = F.x; j.z1 = F.z;
  sfx.burp(); buzz(30); pop('Burp!', F.x, F.y + 1.4, F.z, 'big');
  burst(F.x, F.y + 0.5, F.z, 12, ['#b6e36a', '#8bc34a', '#dcedc8'], 1.6, 1.2, -1.5, 0.7);
  S.burpTaught = true; if (S.burpHintUntil >= 0) { hud.classList.add('hint-off'); S.burpHintUntil = -1; }
  setScore();
}
function landingPad(x, z) {
  for (const p of [pads[G.cur + 1], pads[G.cur + 2], pads[G.cur]]) { const s = surfAt(p, x, z); if (s !== null) return [p, s]; }
  return [null, null];
}
function land() {
  const j = F.jump; F.x = j.x1; F.z = j.z1; F.jump = null; F.tilt.rotation.set(0, 0, 0);
  if (j.ride) { tongueShaft.visible = tongueTip.visible = false; ride.state = 'leave'; ride.t = 0; }
  let [p, h] = landingPad(F.x, F.z);
  if (j.auto) { p = pads[G.cur + 1]; F.x = p.x; F.z = p.z; h = surfAt(p, F.x, F.z); if (h === null) p = null; }
  if (j.starPad) {          // the star was on offer for this hop: collect it, or let it fizzle
    const su = star.userData; su.live = false; su.fadeT = p === j.starPad ? -9 : G.t;
  }
  if (!p) { die(j.brake ? 'burp' : (j.D < j.need ? 'short' : 'long')); return; }
  const T = p.T;
  G.state = 'idle'; F.pad = p; F.standH = h; F.landT = G.t;
  const slam = !!j.brake, heavy = G.chonk + (slam ? 5 : 0);
  p.dipV -= 2.2 + 0.25 * heavy; G.shake = RM ? 0 : Math.min(0.4, 0.06 + 0.025 * heavy);
  ripple(p.x, p.z, p.R * 0.9, p.R * (1.9 + 0.08 * heavy), 0.8); ripple(p.x, p.z, p.R * 0.9, p.R * 1.5, 0.8, 0.15);
  splash(F.x, F.z, 5 + heavy, slam ? 0.8 : 0.55);
  sfx.land(heavy); buzz(slam ? 35 : 12);
  if (p.type === 'duck') sfx.squeak();
  if (slam) chase.s -= 3;                                   // the shockwave knocks the pike back
  if (p.i > G.cur) {
    const skipped = p.i - G.cur - 1;
    G.cur = p.i;
    let pts = p.type === 'duck' ? 2 : 1, label = null, cls = '';
    const off = Math.hypot(F.x - p.x, F.z - p.z);
    if (j.auto) { label = j.rescue ? 'Saved' : (j.ride ? 'Wheee' : 'Boing'); if (j.ride) pts += 2; }
    else if (off < (0.24 * p.R + 0.05) * (1 + perk('bullseye'))) {
      G.combo++; G.streak++; pts += G.combo; label = G.combo > 1 ? 'Perfect ×' + G.combo : 'Perfect'; cls = 'big';
      sfx.perfect(G.combo); G.freeze = RM ? 0 : 0.07;
      burst(F.x, F.y + 0.3, F.z, 10 + Math.min(G.combo, 6) * 2, ['#ffd23f', '#fff3a0', '#ffffff'], 3, 4.5, 10, 0.8);
      if (G.streak >= 3 && G.zoom <= 0) { G.streak = 0; startZoom(7); toast('Three perfects. Zoomies!'); }
    } else {
      G.combo = 0; G.streak = 0;
      if (off > 0.8 * p.R && !T.long && !skipped) { label = 'Close one'; F.wobT = G.t; }
    }
    let tag = '';
    if (skipped) { pts += 3; tag = ' skip'; cls = 'big'; sfx.skip(); burst(F.x, F.y + 0.6, F.z, 14, ['#ffd23f', '#ffe066', '#ffffff'], 3, 5, 10, 0.9); S.skipTaught = true; }
    if (slam) { pts += 1; tag += ' slam'; }
    if (j.quick && !j.auto) { pts += 1; if (!label && !tag) tag = ' quick'; }
    const got = gain(pts);
    pop((label ? label + ' ' : '') + '+' + got + tag, F.x, F.y + 1.55, F.z, cls);
    p.timer = T.sink === INF ? INF : (p.type === 'croc' ? 2.6 : T.sink * (1 + 0.5 * perk('light')));
    const cap = T.cap * (p.type === 'lily' || p.type === 'lotus' ? p.scale : 1);
    if (G.chonk > cap) {
      p.timer = Math.min(p.timer, Math.max(0.9, 2.4 - 0.3 * (G.chonk - cap))); p.heavy = true;
      pop('Too heavy', F.x, F.y + 0.9, F.z, 'pink');
      if (!S.heavyTaught) { S.heavyTaught = true; toast('Too chonky for this pad. Burp to slim down.'); }
    }
    p.used = true;
    while (G.spawned <= G.cur + 2) spawnPad(G.spawned);
    for (let k = G.cur - 2; k >= 0 && pads[k] && !pads[k].leaving; k--) pads[k].leaving = true;
    queueTongue(p); if (perk('tongue') && !p.ride) queueTongue(pads[G.cur + 1]);
    if (G.cur >= G.nextDraft) G.pendingDraft = true;
    const e = biomeAt(G.cur);
    if (e !== G.env) { G.env = e; toast(BIOMES[e].name); }
    setScore();
  } else if (T.slide && p.used) { p.timer = Math.min(p.timer, 0.3); sfx.crack(); burst(p.x, 0.3, p.z, 10, ['#ffffff', '#bfe6f7'], 2.5, 3.5, 10, 0.7); }
  const n = pads[G.cur + 1]; F.headingT = Math.atan2(n.x - F.x, n.z - F.z);
  if (T.slide && !j.auto && !slam) {                        // ice: keep going after you land
    const s0 = (2.0 + 0.33 * j.D) * (1 + 0.04 * Math.min(G.chonk, 10)) * Math.pow(0.6, perk('sticky'));
    F.slide = { vx: Math.sin(j.dir) * s0, vz: Math.cos(j.dir) * s0 }; sfx.slip();
  }
  if (p.type === 'log' && G.chonk >= 6 && !j.auto) {        // a heavy frog off-centre sets the log rolling
    const lz = ((F.x - p.x) * Math.sin(p.yaw) + (F.z - p.z) * Math.cos(p.yaw)) / p.scale;
    if (Math.abs(lz) > 0.1) p.roll = Math.sign(lz) * (0.2 + 0.03 * (G.chonk - 6));
  }
  if (T.bounce) {
    p.bounceT = G.t; sfx.boing(); buzz(20);
    launch(0, { auto: true, T: 0.95, H: 3.0, flip: !RM, quick: false });
    burst(p.x, p.y + 1, p.z, 10, ['#ff4d6d', '#ffffff'], 2.2, 3, 9, 0.7);
  } else if (p.ride && !p.rode && p.i === G.cur) {
    p.rode = true; ride.state = 'tow'; ride.t = 0; sfx.tow();
    launch(0, { auto: true, ride: true, T: 2.0, H: 1.4, flip: false, quick: false });
  }
}
function die(why) {
  sfx.chargeStop();
  if (why !== 'croc' && why !== 'chased' && perk('vest') > 0) {     // floaties: bob back out onto the next pad
    G.perks.vest--; setPerks(); setScore();
    splash(F.x, F.z, 16, 0.9); ripple(F.x, F.z, 0.5, 2.6, 1); sfx.splash(); sfx.rescue();
    toast('Floaties saved you'); F.y = -0.4; F.pad = null; F.slide = null;
    const n = pads[G.cur + 1];
    if (n && surfAt(n, n.x, n.z) !== null) { launch(0, { auto: true, rescue: true, T: 0.8, H: 2.2, flip: !RM, quick: false }); return; }
  }
  G.state = 'dead'; music.on = false;
  F.dead = { t: 0, why, fish: false, fishAt: 0.9, stay: false }; F.pad = null; F.slide = null;
  $('zoom').classList.remove('on'); G.zoom = 0; G.pendingDraft = false; star.userData.live = false; G.skipOk = false;
  if (why === 'croc') {
    F.root.visible = false; sfx.chomp(); buzz(80);
    burst(F.x, F.y + 0.4, F.z, 14, ['#ffffff', '#74d354'], 2.5, 4, 10, 0.8);
    G.overAt = G.t + 1.1;
  } else if (why === 'chased') {
    chaseFish.visible = false; F.dead.fish = true; F.dead.fishAt = 0.02; F.dead.stay = true; G.overAt = G.t + 1.6;
  } else {
    splash(F.x, F.z, 26, 1); ripple(F.x, F.z, 0.5, 3.2, 1.1); ripple(F.x, F.z, 0.4, 2.2, 1.0, 0.2); ripple(F.x, F.z, 0.3, 1.6, 0.9, 0.4);
    sfx.splash(); buzz(60);
    F.xeyes.forEach(x => { x.visible = true; }); F.pupils.forEach(x => { x.visible = false; });
    if (why === 'short' || why === 'long' || why === 'burp') F.dead.fish = Math.random() < 0.3 + 0.05 * G.chonk;
    if (F.dead.fish) { why = 'fish'; F.dead.fishAt = 0.6; G.overAt = G.t + 2.0; } else { G.overAt = G.t + 0.9; }
  }
  sfx.sad();
  if (G.score > G.best) { G.best = G.score; try { localStorage.setItem(bestKey(), String(G.best)); } catch (e) {} }
  $('cause').textContent = pick(DEATHS[why] || DEATHS.short);
}
function showOver() {
  $('s-score').textContent = G.score; $('s-best').textContent = G.best; $('s-flies').textContent = G.flies;
  const nh = HATS.find(h => h[0] > G.score);
  $('nexthat').textContent = nh ? nh[2] + ' unlocks at ' + nh[0] + ' points.' : 'Every hat unlocked. The frog is insufferable now.';
  $('over').classList.add('on'); hud.classList.add('hint-off');
}

canvas.addEventListener('pointerdown', e => { e.preventDefault(); press(); });
window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);
canvas.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('keydown', e => {
  if (G.paused && e.key >= '1' && e.key <= '3') { const b = $('choices').children[+e.key - 1]; if (b) b.click(); return; }
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  if (e.target && (e.target.tagName === 'BUTTON' || e.target.tagName === 'A')) return;
  e.preventDefault(); if (e.repeat) return;
  if ($('over').classList.contains('on')) reset(); else press();
});
window.addEventListener('keyup', e => { if (e.code === 'Space' || e.code === 'Enter') release(); });
$('over').addEventListener('click', () => { audioOn(); reset(); });      // tap anywhere on the result to go again

// ---------- per-frame ----------
function updatePads(dt) {
  const calm = G.zoom > 0;
  for (const p of pads) {
    if (!p) continue;
    const age = G.t - p.born;
    const rise = age < 0.55 ? -2 * (1 - outBack(clamp(age / 0.55, 0, 1))) : 0;
    p.dipV += (-p.dip * 60 - p.dipV * 7) * dt; p.dip += p.dipV * dt;
    if (p.sinking || p.leaving) p.sinkOff -= dt * (p.leaving ? 0.9 : (p.type === 'croc' ? 2.4 : (p.type === 'floe' ? 1.6 : 0.75)));
    const bob = Math.sin(G.t * 1.4 + p.phase) * (p.type === 'duck' || p.type === 'ball' || p.type === 'donut' ? 0.05 : 0.025);
    p.y = rise + bob + p.dip - p.press + p.sinkOff;
    if (p.move && !p.sinking && !p.leaving) {
      const [nx, nz] = posAt(p, G.t);
      if (F.pad === p) { F.x += nx - p.x; F.z += nz - p.z; }
      p.x = nx; p.z = nz; p.shHold.position.set(nx, 0, nz);
    }
    p.g.position.set(p.x, p.y, p.z);
    let wob = 0;
    if (p.timer < 1.3 && !p.leaving && p.type !== 'croc') wob = Math.sin(G.t * 22) * 0.06 * (1 - Math.max(0, p.timer) / 1.3);
    p.g.rotation.z = wob + (p.type === 'duck' ? Math.sin(G.t * 1.9 + p.phase) * 0.07 : 0);
    if (p.T.bounce) {
      const k = G.t - p.bounceT, w = k < 0.6 ? Math.exp(-k * 7) * Math.cos(k * 24) : 0;
      p.m.scale.set(p.scale * (1 + 0.22 * w), p.scale * (1 - 0.35 * w), p.scale * (1 + 0.22 * w));
    }
    if (p.roll) p.m.rotation.x += p.roll * dt * 3;
    if (p.jaw) {
      let open = 0.07 + 0.05 * Math.sin(G.t * 1.7 + p.phase);
      if (p.timer !== INF && !p.sinking) open = 0.1 + 0.75 * Math.pow(1 - clamp(p.timer / 2.6, 0, 1), 1.6);
      if (p.sinking) open = Math.max(-0.03, 0.85 - (G.t - p.snapT) * 14);
      p.jaw.rotation.z = open;
    }
    p.shHold.visible = p.sinkOff > -0.3 && age > 0.3;
    if (p.fly) {
      const f = p.fly;
      if (!f.eaten) {
        f.ph += dt;
        f.g.position.set(p.x + Math.sin(f.ph * 2.3) * 0.5, p.y + 1.75 + Math.sin(f.ph * 5.1) * 0.14, p.z + Math.cos(f.ph * 1.7) * 0.4 + 0.2);
        f.g.rotation.y = Math.sin(f.ph * 2.3) * 0.8;
      }
      const fl = Math.sin(G.t * 70) * 0.7;
      f.g.userData.wings[0].rotation.z = fl; f.g.userData.wings[1].rotation.z = -fl;
      if (f.g.userData.glow) f.g.userData.glow.scale.setScalar(1 + 0.25 * Math.sin(G.t * 9));
      f.g.visible = age > 0.4;
    }
    if (p.sinkOff < -3) { removePad(p); pads[p.i] = null; }
  }
  if (calm) { G.zoom -= dt; $('zoombar').firstElementChild.style.transform = 'scaleX(' + clamp(G.zoom / G.zoomMax, 0, 1) + ')'; if (G.zoom <= 0) $('zoom').classList.remove('on'); }
}
function updateFrog(dt) {
  const now = performance.now();
  let sqY = 1, sqXZ = 1, eye = 1, pupil = 1, mouthOpen = false, legA = 0, armA = 0, shiver = 0, roll = 0;
  const breathe = Math.sin(G.t * 3.1) * 0.025;
  if (G.state === 'idle' || G.state === 'charge') {
    const p = F.pad;
    if (F.slide) {
      F.x += F.slide.vx * dt; F.z += F.slide.vz * dt;
      const k = Math.exp(-5 * dt); F.slide.vx *= k; F.slide.vz *= k;
      const h = surfAt(p, F.x, F.z);
      if (h === null) { die('slide'); return; }
      F.standH = h; armA = 0.6; roll = Math.sin(G.t * 30) * 0.12;
      if (Math.hypot(F.slide.vx, F.slide.vz) < 0.08) F.slide = null;
    }
    if (p.roll) {
      const v = p.roll * p.scale; F.x += Math.sin(p.yaw) * v * dt; F.z += Math.cos(p.yaw) * v * dt; p.roll *= 1 + 0.9 * dt;
      roll = Math.sin(G.t * 24) * 0.2; armA = 0.7;
      if (surfAt(p, F.x, F.z) === null) { die('roll'); return; }
    }
    F.y = p.y + F.standH;
    if (G.started && p.timer !== INF && (G.zoom <= 0 || p.type === 'croc' || p.heavy)) {
      const before = p.timer; p.timer -= dt;
      if (before >= 1.3 && p.timer < 1.3) { sfx.bubble(); ripple(p.x, p.z, p.R, p.R * 1.5, 0.6); }
      if (p.timer <= 0 && !p.sinking) {
        p.sinking = true; p.snapT = G.t;
        if (p.type === 'croc') { die('croc'); return; }
        if (p.type === 'floe') { sfx.crack(); burst(p.x, 0.3, p.z, 12, ['#ffffff', '#bfe6f7'], 2.5, 3.5, 10, 0.7); } else sfx.bubble();
        ripple(p.x, p.z, p.R * 0.6, p.R * 1.6, 0.9);
      }
    }
    if (p.sinkOff < -0.32) { die(p.heavy ? 'heavy' : p.type); return; }
    if (G.state === 'charge') {
      const c = clamp((now - F.chargeStart) / 1350, 0, 1); F.c = c;
      sqY = 1 - 0.46 * c; sqXZ = 1 + 0.3 * c; eye = 1 + 0.55 * c; pupil = 1 - 0.45 * c; shiver = c * c * 0.035;
      p.press = damp(p.press, 0.1 * c, 20, dt);
      if (G.hops < 3 || perk('laser') || G.zoom > 0) {
        const a = aim(0.6 + 5.4 * c * 1.35);
        marker.visible = true; marker.position.set(a.x1, 0.14, a.z1);
        marker.scale.setScalar(1 + Math.sin(G.t * 14) * 0.08);
      }
    } else {
      F.c = 0; marker.visible = false;
      const k = G.t - F.landT;
      if (k < 0.5) { const w = Math.exp(-k * 9) * Math.cos(k * 26); sqY = 1 - 0.3 * w; sqXZ = 1 + 0.2 * w; }
      const wk = G.t - F.wobT; if (wk < 0.7) { roll = Math.sin(wk * 20) * 0.3 * (1 - wk / 0.7); armA = 0.5 * (1 - wk / 0.7); }
      sqY += breathe; sqXZ -= breathe * 0.5;
      F.croakT -= dt;
      if (F.croakT <= 0) { F.croakT = rand(4, 8); F.gulpT = G.t - 0.25; if (G.started) sfx.ribbit(); }
      if (G.pendingDraft && !tongue.on && !tongue.queue.length && k > 0.18) openDraft();
    }
    F.heading = damp(F.heading, F.headingT, 9, dt);
    F.tilt.rotation.z = roll;
    // skip chance: a second pad lined up beyond the next one, within reach
    const near = pads[G.cur + 1], far = pads[G.cur + 2];
    let skipOk = false;
    if (near && far && far.inline && surfAt(far, far.x, far.z) !== null) {
      let dx = near.x - F.x, dz = near.z - F.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const vx = far.x - F.x, vz = far.z - F.z, along = vx * dx + vz * dz, perp = Math.abs(vx * dz - vz * dx);
      skipOk = along <= 7.4 && perp < 0.55 * far.R;
      if (skipOk && !S.skipTaught && G.cur >= 3) { S.skipTaught = true; toast('Gold trail: overcharge to hop straight to the star.'); }
    }
    const su = star.userData;
    if (skipOk) { su.pad = far; su.live = true; su.fadeT = -9; }
    else if (su.live) { su.live = false; su.fadeT = G.t; }
    G.skipOk = skipOk;
  } else if (G.state === 'air') {
    marker.visible = false;
    const j = F.jump; j.t += dt;
    mouthOpen = true;
    if (j.brake) {            // burped: drop like a sack of flies
      j.brake.vy -= 42 * dt; F.y += j.brake.vy * dt;
      const [p, h] = landingPad(F.x, F.z), floor = p ? p.y + h : -0.5;
      F.tilt.rotation.x = damp(F.tilt.rotation.x, 0.0, 12, dt);
      sqY = 0.8; sqXZ = 1.2; eye = 1.4; pupil = 0.5; legA = -0.3; armA = 0.9;
      if (F.y <= floor) { F.y = floor; land(); if (G.state === 'dead') return; }
    } else {
      const u = clamp(j.t / j.T, 0, 1);
      if (j.auto) { const n = pads[G.cur + 1]; if (n) { j.x1 = n.x; j.z1 = n.z; } }
      F.x = j.x0 + (j.x1 - j.x0) * u; F.z = j.z0 + (j.z1 - j.z0) * u;
      const [p, h] = landingPad(j.x1, j.z1), y1 = p ? p.y + h : -0.5;
      F.y = j.y0 + (y1 - j.y0) * u + j.H * 4 * u * (1 - u);
      const st = Math.sin(Math.PI * u);
      sqY = 1 + 0.16 * st; sqXZ = 1 - 0.08 * st; eye = 1 + 0.3 * st; pupil = 0.6; legA = st; armA = st;
      if (j.ride) { F.tilt.rotation.x = -0.35 * st; F.tilt.rotation.z = Math.sin(G.t * 5) * 0.25; legA = 0.7 + 0.3 * Math.sin(G.t * 9); armA = 0.2; }
      else F.tilt.rotation.x = j.flip ? Math.PI * 2 * (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2) : (u - 0.45) * 0.7;
      if (G.zoom > 0 || j.auto) burst(F.x, F.y + 0.4, F.z, 1, RAINBOW, 0.5, 0.6, 2, 0.6);
      if (u >= 1) { land(); if (G.state === 'dead') return; }
    }
  } else if (G.state === 'dead') {
    marker.visible = false;
    const d = F.dead; d.t += dt;
    if (!d.stay) {
      const float = -0.36 + Math.sin(G.t * 2.2) * 0.04;
      F.y = d.t < 0.35 ? damp(F.y, -1.6, 14, dt) : damp(F.y, float, 5, dt);
      F.tilt.rotation.x = damp(F.tilt.rotation.x, Math.PI, 6, dt);
      F.tilt.rotation.z = Math.sin(G.t * 1.3) * 0.08;
      F.heading += dt * 0.35; legA = -0.25; armA = 0.4;
    } else { eye = 1.5; pupil = 0.4; armA = 0.9; }
    mouthOpen = true;
    if (d.fish && !fishEvt.on && !fishEvt.gulped && d.t > d.fishAt) {
      fishEvt.on = true; fishEvt.t = 0; fish.visible = true; fish.scale.setScalar(1.5 + 0.07 * Math.min(G.chonk, 10));
      splash(F.x, F.z, 14, 1.1); sfx.splash();
    }
    if (G.overAt && G.t > G.overAt) { G.overAt = 0; showOver(); }
  }
  const gk = G.t - F.gulpT; if (gk > 0 && gk < 0.5) { const w = Math.sin(gk / 0.5 * Math.PI); sqXZ *= 1 + 0.16 * w; sqY *= 1 + 0.08 * w; }
  if (tongue.on) mouthOpen = true;

  const ch = Math.min(G.chonk, 14), cx = 1 + 0.065 * ch, cy = 1 + 0.035 * ch, cz = 1 + 0.05 * ch;
  F.root.position.set(F.x + rand(-1, 1) * shiver, F.y, F.z + rand(-1, 1) * shiver);
  F.root.rotation.y = F.heading;
  F.sq.scale.set(cx * sqXZ, cy * sqY, cz * sqXZ);
  F.body.visible = !mouthOpen; F.open.visible = mouthOpen;
  const es = eye / Math.pow((cx + cy) / 2, 0.75);
  for (let i = 0; i < 2; i++) {
    F.eyes[i].scale.setScalar(es); F.xeyes[i].scale.setScalar(es);
    const L = F.look[i]; L.n -= dt;
    if (G.state === 'charge') { L.tx = 0.25; L.ty = i === 0 ? 0.4 : -0.4; }
    else if (G.state === 'air') { L.tx = 0.3; L.ty = 0; }
    else if (L.n <= 0) { L.n = rand(0.5, 2.2); L.tx = rand(-0.35, 0.3); L.ty = rand(-0.45, 0.45); }
    L.x = damp(L.x, L.tx, 10, dt); L.y = damp(L.y, L.ty, 10, dt);
    F.pupils[i].rotation.set(L.x, L.y, 0); F.pupils[i].scale.set(es * pupil, es * pupil, es * 1.01);
    const side = i === 0 ? -1 : 1;
    F.legs[i].rotation.set(legBase[i].x - 1.75 * legA, legBase[i].y, legBase[i].z + side * 0.35 * Math.max(0, legA));
    F.legs[i].scale.set(1, 1, 1 + 0.35 * Math.max(0, legA));
    F.arms[i].rotation.set(-2.3 * armA, 0, side * -0.5 * armA);
  }
  if (F.hat >= 0) {
    const k = clamp((G.t - F.hatT) / 0.4, 0, 1), s = outBack(k) / Math.pow(cx, 0.8);
    F.hats[F.hat].scale.setScalar(s); F.blades.scale.setScalar(s);
    F.blades.rotation.y += dt * (G.state === 'air' ? 40 : 9);
  }
}
function updateTongue(dt) {
  if (F.jump && F.jump.ride) return;
  if (!tongue.on) {
    if (!tongue.queue.length || G.state === 'dead') { tongue.queue.length = 0; return; }
    if (G.t - tongue.queue[0].born < 0.7) return;
    tongue.pad = tongue.queue.shift(); tongue.on = true; tongue.t = 0; sfx.slurp();
  }
  const p = tongue.pad, f = p.fly; tongue.t += dt;
  frogNode.updateWorldMatrix(true, false); mouthW.copy(MOUTH); frogNode.localToWorld(mouthW);
  const OUT = 0.11, BACK = 0.17;
  let k;
  if (tongue.t < OUT) { k = outCubic(tongue.t / OUT); flyW.copy(f.g.position); }
  else k = 1 - clamp((tongue.t - OUT) / BACK, 0, 1);
  tipW.lerpVectors(mouthW, flyW, k);
  tongueShaft.visible = tongueTip.visible = true;
  tongueShaft.position.copy(mouthW); tongueShaft.lookAt(tipW); tongueShaft.scale.set(1, 1, Math.max(0.01, mouthW.distanceTo(tipW)));
  tongueTip.position.copy(tipW);
  if (tongue.t >= OUT) f.g.position.copy(tipW);
  if (tongue.t >= OUT + BACK) {
    tongue.on = false; tongueShaft.visible = tongueTip.visible = false;
    scene.remove(f.g); p.fly = null;
    G.chonk++; G.flies++; F.gulpT = G.t; sfx.gulp();
    const got = gain((f.gold ? 10 : 3) * (1 + perk('sweet')));
    pop((f.gold ? 'Golden chomp +' : 'Chomp +') + got, F.x, F.y + 1.9, F.z, f.gold ? 'big' : 'pink');
    if (f.gold) { startZoom(9); toast('Golden fly. Zoomies!'); burst(F.x, F.y + 1, F.z, 24, ['#ffd23f', '#fff3a0'], 3, 5, 9, 1.1); }
    if (!S.burpTaught && S.burpHintUntil < 0) { setHint('Tap while airborne to burp and drop straight down.'); S.burpHintUntil = G.hops + 5; S.burpTaught = true; }
    setScore();
  }
}
function updateFish(dt) {
  if (!fishEvt.on) return;
  fishEvt.t += dt; const u = fishEvt.t / 1.15;
  fish.position.set(F.x, -2.6 + 4.6 * Math.sin(Math.PI * clamp(u, 0, 1)), F.z);
  fish.rotation.set(-Math.PI / 2 + (u - 0.5) * 1.5, 0, Math.PI);
  if (!fishEvt.gulped && u > 0.16) { fishEvt.gulped = true; F.root.visible = false; sfx.chomp(); buzz(70); pop('Gulp', F.x, 1.6, F.z, 'big'); }
  if (u >= 1) { fishEvt.on = false; fish.visible = false; splash(F.x, F.z, 22, 1.1); ripple(F.x, F.z, 0.6, 3.4, 1.1); sfx.splash(); }
}
// the pike swims the same route you hopped, and catches up whenever you stand still
function updateChase(dt) {
  const active = G.started && G.hops > 0 && G.state !== 'dead' && !S.noChase;
  if (!active) { if (G.state !== 'dead') chaseFish.visible = false; G.danger = 0; $('danger').style.opacity = 0; return; }
  const P = G.path, fs = P[G.cur].cum;
  let v = (1.0 + 0.022 * Math.min(G.cur, 60)) * Math.pow(0.8, perk('repel'));
  if (G.zoom > 0) v = -2.5;
  chase.s = clamp(chase.s + v * dt, fs - 10, fs + 0.2);
  const gap = fs - chase.s, s = chase.s;
  let x, z, hx = 0, hz = 1;
  if (s <= 0) { x = P[0].x; z = P[0].z + s; }
  else {
    while (P[chase.i + 1] && P[chase.i + 1].cum <= s) chase.i++;
    while (chase.i > 0 && P[chase.i].cum > s) chase.i--;
    const A = P[chase.i], B = P[chase.i + 1] || A, L = (B.cum - A.cum) || 1, u = clamp((s - A.cum) / L, 0, 1);
    x = A.x + (B.x - A.x) * u; z = A.z + (B.z - A.z) * u; hx = (B.x - A.x) / L; hz = (B.z - A.z) / L;
  }
  chaseFish.visible = true; chaseFish.position.set(x, -0.5 + Math.sin(G.t * 3) * 0.05, z);
  chaseFish.rotation.set(0, Math.atan2(hx, hz) + Math.sin(G.t * 5) * 0.15, Math.sin(G.t * 5) * 0.1);
  chase.wakeT -= dt; if (chase.wakeT <= 0) { chase.wakeT = 0.28; ripple(x, z, 0.2, 0.85, 0.7); }
  G.danger = clamp(1 - gap / 4.5, 0, 1);
  $('danger').style.opacity = Math.min(1, G.danger * 1.3) * (0.78 + 0.22 * Math.sin(G.t * 9));
  if (G.danger > 0.2) { chase.beatT -= dt; if (chase.beatT <= 0) { chase.beatT = 0.6 - 0.32 * G.danger; sfx.beat(); } }
  if (!S.chaseTaught && gap < 5.5) { S.chaseTaught = true; toast('A pike is following you. Keep hopping.'); }
  if (gap <= 0.35 && (G.state === 'idle' || G.state === 'charge')) die('chased');
}
function updateStar(dt) {
  const su = star.userData, p = su.pad, fade = G.t - su.fadeT, dead = G.state === 'dead';
  if (p && !dead && (su.live || fade < 0.35)) {
    const k = su.live ? 1 : 1 - fade / 0.35;
    star.visible = true; star.scale.setScalar(1.5 * Math.max(0.02, k)); star.rotation.y += dt * (su.live ? 3 : 14);
    star.position.set(p.x, p.y + 1.5 + Math.sin(G.t * 4) * 0.12 + (su.live ? 0 : fade * 2.5), p.z);
  } else star.visible = false;
  const on = !!p && su.live && G.skipOk && (G.state === 'idle' || G.state === 'charge');
  if (on) {
    const H = 0.8, ph = (G.t * 0.9) % 1;       // kept low so it reads as a path across the water, not a loop in the air
    for (let i = 0; i < trail.length; i++) {
      const u = (i + ph) / trail.length, m = trail[i];
      m.visible = true; m.position.set(F.x + (p.x - F.x) * u, F.y + 0.5 + (p.y + 0.9 - F.y - 0.5) * u + H * 4 * u * (1 - u), F.z + (p.z - F.z) * u);
      m.scale.setScalar(0.6 + 0.6 * Math.sin(Math.PI * u));
    }
  } else for (const m of trail) m.visible = false;
}
function updateRide(dt) {
  if (ride.state === 'hidden') { dfly.visible = false; return; }
  ride.t += dt; dfly.visible = true;
  const fl = Math.sin(G.t * 55) * 0.5;
  dwings.forEach(w => { w.rotation.z = fl * w.userData.side; });
  if (ride.state === 'wait') {
    const p = ride.pad;
    if (!p || p.leaving || !pads[p.i]) { ride.state = 'hidden'; return; }
    dfly.position.set(p.x + Math.sin(G.t * 1.9) * 0.35, p.y + 2.0 + Math.sin(G.t * 3.3) * 0.12, p.z + 0.3);
    dfly.rotation.y = Math.sin(G.t * 1.9) * 0.6; dfly.visible = G.t - p.born > 0.5;
  } else if (ride.state === 'tow') {
    const j = F.jump; if (!j) return;
    dfly.position.set(F.x + Math.sin(j.dir) * 0.55, F.y + 2.0, F.z + Math.cos(j.dir) * 0.55); dfly.rotation.y = j.dir;
    frogNode.updateWorldMatrix(true, false); mouthW.copy(MOUTH); frogNode.localToWorld(mouthW);
    tipW.copy(dfly.position); tipW.y -= 0.1;
    tongueShaft.visible = tongueTip.visible = true;
    tongueShaft.position.copy(mouthW); tongueShaft.lookAt(tipW); tongueShaft.scale.set(1, 1, Math.max(0.01, mouthW.distanceTo(tipW)));
    tongueTip.position.copy(tipW);
  } else if (ride.state === 'leave') {
    dfly.position.y += dt * 5; dfly.position.x += dt * 3;
    if (ride.t > 1.3) ride.state = 'hidden';
  }
}
function updateFx(dt) {
  for (const r of ripples) {
    if (!r.m.visible) continue; r.t += dt;
    if (r.t < 0) { r.m.material.opacity = 0; continue; }
    const u = r.t / r.dur; if (u >= 1) { r.m.visible = false; continue; }
    r.m.scale.setScalar(r.s0 + (r.s1 - r.s0) * outCubic(u)); r.m.material.opacity = 0.7 * (1 - u);
  }
  for (const d of drops) {
    if (!d.on) continue;
    d.v.y -= 16 * dt; d.m.position.addScaledVector(d.v, dt);
    if (d.m.position.y < -0.05) { d.on = false; d.m.visible = false; }
  }
  for (const b of bits) {
    if (!b.m.visible) continue;
    b.life -= dt; if (b.life <= 0) { b.m.visible = false; continue; }
    b.v.y -= b.g * dt; b.m.position.addScaledVector(b.v, dt);
    b.m.rotation.x += b.spin * dt; b.m.rotation.y += b.spin * 0.7 * dt;
    b.m.scale.setScalar(Math.min(1, b.life / b.max * 2.2));
  }
}
const lampGoal = new THREE.Vector3();
function updateEnv(rdt) {
  const B = BIOMES[G.env], P = PAL[G.env], k = 1 - Math.exp(-1.8 * rdt);
  PKEYS.forEach(n => { pal[n].lerp(P[n], k); });
  pal.sunI += (P.sunI - pal.sunI) * k; pal.hemI += (P.hemI - pal.hemI) * k;
  ['rain', 'snow', 'dark', 'grid', 'flow'].forEach(n => { env[n] += ((B[n] || 0) - env[n]) * k; }); env.spk += (B.spk - env.spk) * k;
  // wind comes in gusts along the direction of travel
  if (B.wind && G.started && G.state !== 'dead') {
    if (!G.paused) { G.windN -= rdt; if (G.windN <= 0) { G.windN = rand(2.8, 4.8); G.windT = pick([0, 0.6, -0.6, 1, -1].filter(w => w !== G.windT)); } }
  } else G.windT = 0;
  G.wind = damp(G.wind, G.windT, 2.4, rdt);
  const wl = $('wind');
  if (Math.abs(G.wind) > 0.2) {
    wl.textContent = (G.wind > 0 ? 'Tailwind ' : 'Headwind ') + (G.wind > 0 ? '↓' : '↑').repeat(Math.abs(G.wind) > 0.8 ? 2 : 1);
    wl.classList.add('on');
  } else wl.classList.remove('on');
  for (const d of decor) if (d.userData.reed) d.rotation.x = G.wind * 0.3 + Math.sin(G.rt * 2 + d.position.x) * 0.03 * (1 + 3 * env.rain);
  // lightning
  env.flash = damp(env.flash, 0, 7, rdt);
  if (env.rain > 0.5 || env.dark > 0.5) {
    env.boltT -= rdt;
    if (env.boltT <= 0) { env.boltT = rand(5, 10); if (!RM) { env.flash = 1; setTimeout(() => { env.flash = 0.8; }, 140); } sfx.thunder(); }
  }
  hemi.color.copy(pal.sky); hemi.groundColor.copy(pal.gnd); hemi.intensity = pal.hemI + env.flash * 1.5; sun.color.copy(pal.sun); sun.intensity = pal.sunI + env.flash * 0.9;
  const n = pads[G.cur + 1];
  if (n) lampGoal.set(n.x, 2.4, n.z);
  lampA.position.lerp(lampGoal, 1 - Math.exp(-6 * rdt)); lampA.intensity = env.dark * 1.7;
  lampB.position.set(F.x, F.y + 2.2, F.z + 0.6); lampB.intensity = env.dark * 1.0;
  waterU.flow.value.set(env.flow, 0); waterU.grid.value = env.grid; waterU.spk.value = env.spk;
  // specks
  const snowy = env.snow > env.dark;
  ffMat.opacity = snowy ? clamp(env.snow, 0, 0.9) : clamp(env.dark * 1.5 - 0.5, 0, 0.95);
  ffMat.color.copy(snowy ? FF_WHITE : FF_GOLD); ffMat.size = snowy ? 0.24 : 0.42;
  if (ffMat.opacity > 0.01) {
    for (let i = 0; i < FF; i++) {
      const s = ffSeed[i], t = G.rt * s[4] + s[3];
      ffPos[i * 3] = camT.x + s[0] + Math.sin(t) * 0.8; ffPos[i * 3 + 2] = camT.z + s[2] + Math.cos(t * 0.8) * 0.8;
      ffPos[i * 3 + 1] = snowy ? ((s[1] * 2 - G.rt * (0.8 + s[4])) % 6.5 + 6.5) % 6.5 : s[1] + Math.sin(t * 1.7) * 0.4;
    }
    ffGeo.attributes.position.needsUpdate = true;
  }
  rain.visible = env.rain > 0.03; rainMat.opacity = env.rain * 0.55;
  if (rain.visible) {
    for (let i = 0; i < RN; i++) {
      const s = rainSeed[i]; s[1] -= s[3] * rdt; s[2] += G.wind * 5 * rdt;
      if (s[1] < 0) { s[1] += 9; s[2] = rand(-13, 6); }
      const x = camT.x + s[0], z = camT.z + s[2], o = i * 6;
      rainPos[o] = x; rainPos[o + 1] = s[1]; rainPos[o + 2] = z; rainPos[o + 3] = x; rainPos[o + 4] = s[1] + 0.7; rainPos[o + 5] = z - G.wind * 0.3;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
}
const camGoal = new THREE.Vector3();
function updateCamera(dt) {
  const n = pads[G.cur + 1];
  if (G.state === 'dead' || !n) camGoal.set(F.x, 0, F.z + 0.6);
  else camGoal.set((F.x + n.x) / 2, 0, (F.z + n.z) / 2 + 0.6);
  const rate = F.jump && F.jump.ride ? 1.6 : 3.2;
  camT.x = damp(camT.x, camGoal.x, rate, dt); camT.z = damp(camT.z, camGoal.z, rate, dt);
  G.shake = damp(G.shake, 0, 9, dt);
  G.camK = damp(G.camK, G.state === 'charge' ? 1 - 0.07 * F.c : (G.state === 'air' ? 1.04 : 1), 6, dt);
  camera.position.set(camT.x + rand(-1, 1) * G.shake, CAM_OFF.y * G.camK + rand(-1, 1) * G.shake, camT.z + CAM_OFF.z * G.camK);
  camera.lookAt(camT.x, 0.5, camT.z);
  sun.position.set(camT.x - 5, 12, camT.z + 6); sun.target.position.set(camT.x, 0, camT.z);
  water.position.set(camT.x, 0, camT.z); waterU.cen.value.copy(camT); waterU.t.value = G.rt;
}
let last = performance.now();
function frame(now) {
  const rdt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; G.rt += rdt;
  let dt = rdt;
  if (G.freeze > 0) { G.freeze -= rdt; dt = 0; }
  if (G.paused) dt = 0;
  if (dt > 0) { G.t += dt; updatePads(dt); updateFrog(dt); updateStar(dt); updateTongue(dt); updateFish(dt); updateChase(dt); updateRide(dt); updateFx(dt); }
  updateEnv(rdt); updateCamera(rdt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
reset();
// debug hook used by the headless playtests
window.__chonk = { G, F, S, env, ride, chase, star, pads: () => pads, press, release, startZoom, setScore, setPerks, reset,
  need: () => { let h = 0.5; for (let k = 0; k < 8; k++) { const a = aim(0.6 + 5.4 * h); h = clamp((a.need / (1 + 0.2 * G.wind) - 0.6) / 5.4, 0, 1.35); } return h; },
  fire: extra => { F.chargeStart = performance.now() - (window.__chonk.need() + (extra || 0)) * 1000; release(); },
  setMode: m => { G.mode = m; reset(); } };
requestAnimationFrame(frame);
}
})();
