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

// time of day: the pond drifts from day to dusk to night as the run goes on
const PAL = {
  day:   { haze: '#bfeaf0', wA: '#2f9fb3', wB: '#54c2cf', sky: '#e9fbff', gnd: '#3f9a8a', sun: '#fff3d9', sunI: 0.9,  hemI: 0.72, night: 0 },
  dusk:  { haze: '#ffc7a8', wA: '#7a5aa8', wB: '#ef8d7c', sky: '#ffdcc6', gnd: '#6b4a8a', sun: '#ffb37a', sunI: 0.85, hemI: 0.68, night: 0.2 },
  night: { haze: '#1b2a52', wA: '#11244c', wB: '#1f4d80', sky: '#a9bcff', gnd: '#0f1c3a', sun: '#cfdcff', sunI: 0.62, hemI: 0.62, night: 1 },
};
const PKEYS = ['haze', 'wA', 'wB', 'sky', 'gnd', 'sun'];
for (const k in PAL) PKEYS.forEach(c => { PAL[k][c] = new THREE.Color(PAL[k][c]); });
const TOD = [[0, 'day'], [12, 'day'], [18, 'dusk'], [24, 'night'], [38, 'night'], [44, 'dusk'], [50, 'day']];
const pal = { sunI: 0.9, hemI: 0.72, night: 0 }; PKEYS.forEach(c => { pal[c] = PAL.day[c].clone(); });
const palTmp = new THREE.Color();
scene.background = pal.haze;

const hemi = new THREE.HemisphereLight('#e9fbff', '#3f9a8a', 0.72); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3d9', 0.9);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
const sc = sun.shadow.camera; sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 40;
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

const waterU = { t: { value: 0 }, cA: { value: pal.wA }, cB: { value: pal.wB }, cFog: { value: pal.haze }, cen: { value: new THREE.Vector3() } };
const water = new THREE.Mesh(new THREE.PlaneGeometry(260, 260), new THREE.ShaderMaterial({
  uniforms: waterU,
  vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
  fragmentShader: `
    uniform float t; uniform vec3 cA, cB, cFog, cen; varying vec3 vW;
    float wave(vec2 p){ return sin(p.x*1.3+t*0.8+sin(p.y*0.7+t*0.5)*1.5)*sin(p.y*1.1-t*0.6+sin(p.x*0.9-t*0.4)*1.5); }
    void main(){
      vec2 p = vW.xz;
      float w = wave(p)*0.5+0.5;
      float sp = smoothstep(0.80,0.86, wave(p*1.9+3.0)*0.5+0.5);
      vec3 col = mix(cA, cB, w*0.55) + sp*0.07;
      col = mix(col, cFog, smoothstep(13.0, 42.0, length(p-cen.xz)));
      gl_FragColor = vec4(col,1.0);
      #include <encodings_fragment>
    }`
}));
water.rotation.x = -Math.PI / 2; scene.add(water);

// ---------- models ----------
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
const DUCK_TOP = 0.655, HIPPO_TOP = 0.40, SHROOM_TOP = 1.05, CROC_TOP = 0.31;

// landing surfaces, in each model's own space with the landing spot at the origin
const disc = (R, top, fall) => (x, z) => { const r2 = x * x + z * z; return r2 <= R * R ? top - fall * r2 : null; };
const lilySurf = (x, z) => { const r2 = x * x + z * z; return r2 <= 0.87 ? 0.06 + 0.03 * r2 : null; };
const TYPES = {
  lily:   { model: 'pad_lily',   R: 0.93, sink: 6.5, w: 34, from: 0, off: [0, 0],     surf: lilySurf },
  lotus:  { model: 'pad_lotus',  R: 0.93, sink: 6.5, w: 12, from: 0, off: [0, 0],     surf: lilySurf },
  log:    { model: 'pad_log',    R: 1.10, sink: 8.0, w: 10, from: 3, off: [0, 0],     surf: (x, z) => (Math.abs(x) <= 1.12 && Math.abs(z) <= 0.36) ? 0.04 + Math.sqrt(0.1764 - z * z) : null },
  turtle: { model: 'pad_turtle', R: 0.60, sink: 2.8, w: 11, from: 3, off: [0, -0.05], surf: (x, z) => { const e = (x / 0.8) * (x / 0.8) + (z / 0.92) * (z / 0.92); return e <= 0.5 ? 0.14 + 0.5 * Math.sqrt(1 - e) : null; } },
  duck:   { model: 'pad_duck',   R: 0.50, sink: 5.0, w: 8,  from: 3, off: [0, -0.1],  surf: disc(0.5, DUCK_TOP, 0.3) },
  hippo:  { model: 'pad_hippo',  R: 0.68, sink: 3.4, w: 9,  from: 3, off: [0, 0.1],   surf: disc(0.68, HIPPO_TOP, 0.12) },
  shroom: { model: 'pad_shroom', R: 0.70, sink: 99,  w: 9,  from: 4, off: [0, 0],     surf: disc(0.72, SHROOM_TOP, 0.4) },
  croc:   { model: 'pad_croc',   R: 0.82, sink: 2.6, w: 8,  from: 6, off: [0, 0],     surf: (x, z) => (Math.abs(x) <= 0.84 && Math.abs(z) <= 0.36) ? CROC_TOP - 0.6 * z * z : null },
};
const DEATHS = {
  short: ['Commitment issues.', 'Believed in itself slightly too little.', 'A hop, technically.', 'Skill issue (amphibian).'],
  long: ['Ambition.', 'Overshot it like a quarterly forecast.', 'Too much leg day.', 'Frog was, in fact, not built different.'],
  burp: ['Burped at the wrong moment.', 'Hit the brakes over open water.'],
  fish: ['Fish.', 'Became lunch.', 'The circle of life, abridged.', 'Was delicious, apparently.'],
  lily: ['The lily pad could not support this lifestyle.', 'Loitering.', 'The lily pad filed a complaint.'],
  lotus: ['Stopped to smell the flower.', 'The lily pad could not support this lifestyle.'],
  log: ['Outstayed its welcome on a log.'],
  turtle: ['The turtle had somewhere to be.', 'Trusted a turtle.'],
  duck: ['The duck was never load-bearing.'],
  hippo: ['The hippo has boundaries.', 'Stood on a hippo. On purpose.'],
  croc: ['That was not a log.', 'Trusted a log with eyes.', 'Checked for teeth slightly too late.'],
};
const HATS = [[3, 'hat_party', 'Party hat'], [8, 'hat_cowboy', 'Cowboy hat'], [14, 'hat_cone', 'Traffic cone'], [22, 'hat_propeller', 'Propeller beanie'],
  [32, 'hat_viking', 'Viking helmet'], [45, 'hat_wizard', 'Wizard hat'], [60, 'hat_crown', 'Crown']];
const PERKS = [
  { id: 'sticky',   name: 'Sticky Toes',      desc: 'Every landing spot gets 20% bigger.', max: 3 },
  { id: 'vest',     name: 'Pool Floaties',    desc: 'Survive one splash. Dignity not included.', max: 2 },
  { id: 'sweet',    name: 'Sweet Tooth',      desc: 'More flies, and each one is worth double.', max: 2 },
  { id: 'light',    name: 'Hollow Bones',     desc: 'Pads take 50% longer to sink.', max: 2 },
  { id: 'laser',    name: 'Laser Pointer',    desc: 'Always see where you will land.', max: 1 },
  { id: 'bullseye', name: 'Big Bullseye',     desc: 'The perfect zone doubles in size.', max: 2 },
  { id: 'snack',    name: 'Emergency Snacks', desc: 'Gain 3 chonk right now. That is 3 burps.', max: 99 },
  { id: 'tongue',   name: 'Long Tongue',      desc: 'Also snag the fly on the next pad over.', max: 1 },
  { id: 'gold',     name: 'Gold Rush',        desc: 'Golden flies show up four times as often.', max: 1 },
  { id: 'sugar',    name: 'Sugar Rush',       desc: 'Zoomies last twice as long.', max: 1 },
];

// ---------- frog rig ----------
const frogNode = M('frog');
const F = {
  root: new THREE.Group(), sq: new THREE.Group(), tilt: new THREE.Group(), inner: new THREE.Group(),
  body: M('frog_body'), open: M('frog_body_open'), ring: M('frog_ring'),
  eyes: [M('frog_eyeL'), M('frog_eyeR')], pupils: [M('frog_pupilL'), M('frog_pupilR')], xeyes: [M('frog_xeyeL'), M('frog_xeyeR')],
  legs: [M('frog_legL'), M('frog_legR')], arms: [M('frog_armL'), M('frog_armR')],
  hats: HATS.map(h => M(h[1])), blades: M('hat_propeller_blades'),
  x: 0, z: 0, y: 0, heading: 0, headingT: 0, pad: null, standH: 0, jump: null, chargeStart: 0, c: 0,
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

// ---------- world ----------
const G = { state: 'idle', started: false, score: 0, best: 0, chonk: 0, flies: 0, combo: 0, streak: 0, hops: 0, cur: 0, t: 0, rt: 0, overAt: 0, shake: 0,
  zoom: 0, zoomMax: 1, freeze: 0, paused: false, pendingDraft: false, nextDraft: 4, perks: {}, bestAtStart: 0, newBest: false, tod: null, camK: 1 };
const S = { burpTaught: false, burpHintUntil: -1, force: [] };   // things that outlive one run
G_zoom = () => G.zoom > 0;
try { G.best = parseInt(localStorage.getItem('chonkhop-best') || '0', 10) || 0; } catch (e) {}
const perk = id => G.perks[id] || 0;
let pads = [], decor = [];
const shadowGeo = new THREE.CircleGeometry(1, 28);
const shadowMat = new THREE.MeshBasicMaterial({ color: '#0b3f52', transparent: true, opacity: 0.26, depthWrite: false });
const glowMat = new THREE.MeshBasicMaterial({ color: '#fff3a0', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
const glowGeo = new THREE.SphereGeometry(0.2, 10, 8);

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
  const long = type === 'log' || type === 'croc';
  const sr = (T.R + 0.25) * scale * 1.12; sh.scale.set(long ? (type === 'croc' ? 2.0 : 1.3) * scale : sr, long ? 0.6 * scale : sr, 1);
  const shHold = new THREE.Group(); shHold.add(sh); scene.add(shHold);
  g.position.set(x, -2, z); g.rotation.y = yaw; scene.add(g);
  const p = { i, type, T, g, m, shHold, x, z, x0: x, z0: z, yaw, scale, R: T.R * scale, y: -2, phase: rand(0, 6.28), dip: 0, dipV: 0, press: 0, born: G.t,
    timer: Infinity, sinking: false, sinkOff: 0, leaving: false, fly: null, move: null, bounceT: -9, jaw: null, snapT: -9 };
  if (type === 'croc') p.jaw = m.getObjectByName('pad_croc_jaw');
  shHold.position.set(x, 0, z); shHold.rotation.y = yaw;
  return p;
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
function chooseType(i, prev) {
  if (S.force.length) return S.force.shift();
  if (i < 3) return 'lily';
  const calm = prev.type === 'shroom';
  let tot = 0; const ok = [];
  for (const k in TYPES) {
    const T = TYPES[k];
    if (i < T.from) continue;
    if (calm && (k === 'shroom' || k === 'croc' || k === 'turtle' || k === 'duck')) continue;
    if ((k === 'duck' || k === 'turtle' || k === 'croc') && (prev.type === 'duck' || prev.type === 'turtle' || prev.type === 'croc')) continue;
    ok.push(k); tot += T.w;
  }
  let r = Math.random() * tot;
  for (const k of ok) { r -= TYPES[k].w; if (r <= 0) return k; }
  return 'lily';
}
function spawnPad(i) {
  const prev = pads[i - 1];
  const type = chooseType(i, prev), T = TYPES[type];
  const hard = clamp(G.cur / 45, 0, 1);
  let scale = 1;
  if (type === 'lily' || type === 'lotus') scale = rand(1.05, 1.3) - 0.2 * hard;
  else if (type !== 'log' && type !== 'croc') scale = rand(1.0, 1.15);
  const a = (Math.random() < 0.5 ? -1 : 1) * rand(0.26, 0.45);
  const gap = rand(0.7, 1.5 + 1.4 * hard);
  const d = Math.min(6.4, prev.R + T.R * scale + gap);
  const x = prev.x0 + Math.sin(a) * d, z = prev.z0 + Math.cos(a) * d;
  let yaw;
  if (type === 'log' || type === 'croc') yaw = Math.atan2(-Math.cos(a), Math.sin(a)) + (type === 'croc' && Math.random() < 0.5 ? Math.PI : 0);
  else if (type === 'lily' || type === 'lotus' || type === 'shroom') yaw = rand(0, 6.28);
  else yaw = rand(-0.55, 0.55);
  const p = makePad(i, type, x, z, yaw, scale);
  pads[i] = p;
  if ((type === 'turtle' || type === 'duck') && i >= 8 && prev.type !== 'shroom' && Math.random() < 0.6) {
    p.move = { ax: Math.cos(a), az: -Math.sin(a), amp: rand(0.45, 0.85), sp: rand(1.1, 1.7), ph: rand(0, 6.28) };
  }
  const flyOk = type === 'lily' || type === 'lotus' || type === 'log' || type === 'hippo';
  if (i === 2 || (i > 2 && flyOk && Math.random() < 0.38 + 0.2 * perk('sweet'))) addFly(p);
  for (let k = 0; k < 2; k++) {
    if (Math.random() < 0.7) {
      const side = Math.random() < 0.5 ? -1 : 1, dx = side * rand(3.2, 7), dz = rand(-2, 2);
      const name = Math.random() < 0.6 ? 'reed' : 'rock', o = M(name).clone();
      o.position.set(x + dx, name === 'rock' ? 0.02 : 0, z + dz); o.rotation.y = rand(0, 6.28); o.scale.setScalar(name === 'reed' ? rand(0.8, 1.3) : rand(0.7, 1.5));
      scene.add(o); decor.push(o);
    }
  }
  decor = decor.filter(o => {
    const near = Math.hypot(o.position.x - x, o.position.z - z) < 3.4;
    const old = o.position.z < F.z - 14;
    if (near || old) { scene.remove(o); return false; }
    return true;
  });
  ripple(x, z, p.R * 0.7, p.R * 1.7, 0.7);
  return p;
}
function removePad(p) { scene.remove(p.g); scene.remove(p.shHold); if (p.fly) scene.remove(p.fly.g); }

// ---------- effects ----------
const ripples = [];
const ringGeo = new THREE.RingGeometry(0.9, 1.0, 40);
for (let i = 0; i < 16; i++) {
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
// confetti, stars and trail bits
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
// fireflies that drift in after dark
const FF = 46, ffPos = new Float32Array(FF * 3), ffSeed = [];
for (let i = 0; i < FF; i++) ffSeed.push([rand(-9, 9), rand(0.5, 3.2), rand(-12, 6), rand(0, 6.28), rand(0.4, 1.1)]);
const ffGeo = new THREE.BufferGeometry(); ffGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3));
const ffCan = document.createElement('canvas'); ffCan.width = ffCan.height = 32;
const ffCtx = ffCan.getContext('2d'), ffGrad = ffCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
ffGrad.addColorStop(0, 'rgba(255,255,255,1)'); ffGrad.addColorStop(0.35, 'rgba(255,255,255,0.55)'); ffGrad.addColorStop(1, 'rgba(255,255,255,0)');
ffCtx.fillStyle = ffGrad; ffCtx.fillRect(0, 0, 32, 32);
const ffMat = new THREE.PointsMaterial({ color: '#fff7a8', size: 0.42, map: new THREE.CanvasTexture(ffCan), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const fireflies = new THREE.Points(ffGeo, ffMat); fireflies.frustumCulled = false; scene.add(fireflies);

const v3 = new THREE.Vector3();
function pop(text, x, y, z, cls) {
  v3.set(x, y, z).project(camera);
  const el = document.createElement('div'); el.className = 'pop ' + (cls || ''); el.textContent = text;
  const px = clamp((v3.x * 0.5 + 0.5) * window.innerWidth, 70, window.innerWidth - 70), py = (-v3.y * 0.5 + 0.5) * window.innerHeight;
  el.style.transform = 'translate(' + px + 'px,' + py + 'px) translate(-50%,-50%)';
  hud.appendChild(el); setTimeout(() => el.remove(), 1050);
}
let toastTimer = 0;
function toast(text) { const t = $('toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 1900); }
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
  $('draft').classList.add('on'); sfx.draft();
}
function takePerk(p) {
  if (!G.paused) return;
  G.perks[p.id] = perk(p.id) + 1;
  if (p.id === 'snack') G.chonk += 3;
  G.paused = false; G.nextDraft += 6; $('draft').classList.remove('on');
  F.landT = G.t; if (F.pad && F.pad.timer !== Infinity) F.pad.timer += 1.2;
  toast(p.name); sfx.take(); burst(F.x, F.y + 1.2, F.z, 16, RAINBOW, 2.2, 5, 9, 1);
  setScore(); setPerks(); last = performance.now();
}

// ---------- tongue ----------
const tongue = { on: false, t: 0, pad: null, queue: [] };
const mouthW = new THREE.Vector3(), flyW = new THREE.Vector3(), tipW = new THREE.Vector3();
function queueTongue(p) { if (p && p.fly && !p.fly.eaten) { p.fly.eaten = true; tongue.queue.push(p); } }

// ---------- game flow ----------
function reset() {
  pads.forEach(p => p && removePad(p)); decor.forEach(o => scene.remove(o)); pads = []; decor = [];
  Object.assign(G, { state: 'idle', started: false, score: 0, chonk: 0, flies: 0, combo: 0, streak: 0, hops: 0, cur: 0, shake: 0, zoom: 0, freeze: 0,
    paused: false, pendingDraft: false, nextDraft: 4, perks: {}, bestAtStart: G.best, newBest: false, camK: 1 });
  Object.assign(F, { x: 0, z: 0, y: 0, jump: null, c: 0, landT: -9, gulpT: -9, wobT: -9, hat: -1, dead: null });
  F.root.visible = true; fish.visible = false; fishEvt.on = false; fishEvt.gulped = false; S.burpHintUntil = -1;
  F.hats.forEach(h => { h.visible = false; }); F.blades.visible = false;
  F.xeyes.forEach(x => { x.visible = false; }); F.pupils.forEach(x => { x.visible = true; });
  F.tilt.rotation.set(0, 0, 0); tongue.on = false; tongue.queue = []; tongueShaft.visible = tongueTip.visible = false;
  const p0 = makePad(0, 'lily', 0, 0, 2.4, 1.4); p0.y = 0; p0.born = -9; pads[0] = p0;
  F.pad = p0; F.standH = surfAt(p0, 0, 0);
  spawnPad(1);
  const n = pads[1]; F.heading = F.headingT = Math.atan2(n.x, n.z);
  camT.set((F.x + n.x) / 2, 0, (F.z + n.z) / 2 + 0.6);
  hud.classList.remove('playing'); $('over').classList.remove('on'); $('draft').classList.remove('on'); $('toast').classList.remove('on'); $('zoom').classList.remove('on');
  setHint('Hold anywhere to charge. Let go to hop.');
  music.on = false;
  setScore(); setPerks();
}
function press() {
  if (G.paused || G.pendingDraft) return;
  audioOn();
  if (G.state === 'air') { burpBrake(); return; }
  if (G.state !== 'idle') return;
  G.state = 'charge'; F.chargeStart = performance.now(); sfx.chargeStart();
  if (!G.started) { G.started = true; hud.classList.add('playing'); music.on = true; }
}
function launch(D, opts) {
  const nxt = pads[G.cur + 1];
  let dx = nxt.x - F.x, dz = nxt.z - F.z; const need = Math.hypot(dx, dz); dx /= need; dz /= need;
  if (opts && opts.auto) D = need;
  F.jump = Object.assign({ x0: F.x, z0: F.z, y0: F.y, x1: F.x + dx * D, z1: F.z + dz * D, D, need, T: 0.44 + 0.06 * D, H: 0.9 + 0.24 * D, t: 0,
    flip: D > 3.3 && !RM, dir: Math.atan2(dx, dz), quick: G.hops > 0 && G.t - F.landT < 0.85, brake: null, noGas: false }, opts || {});
  F.headingT = F.heading = F.jump.dir;
  if (F.pad) { F.pad.dipV += 1.6; F.pad.press = 0; }
  F.pad = null; G.state = 'air';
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
  for (const p of [pads[G.cur + 1], pads[G.cur]]) { const s = surfAt(p, x, z); if (s !== null) return [p, s]; }
  return [null, null];
}
function land() {
  const j = F.jump; F.x = j.x1; F.z = j.z1; F.jump = null; F.tilt.rotation.set(0, 0, 0);
  let [p, h] = landingPad(F.x, F.z);
  if (!p && j.auto) { p = pads[G.cur + 1]; F.x = p.x; F.z = p.z; h = surfAt(p, F.x, F.z); }
  if (!p) { die(j.brake ? 'burp' : (j.D < j.need ? 'short' : 'long')); return; }
  G.state = 'idle'; F.pad = p; F.standH = h; F.landT = G.t;
  const slam = !!j.brake, heavy = G.chonk + (slam ? 5 : 0);
  p.dipV -= 2.2 + 0.25 * heavy; G.shake = RM ? 0 : Math.min(0.4, 0.06 + 0.025 * heavy);
  ripple(p.x, p.z, p.R * 0.9, p.R * (1.9 + 0.08 * heavy), 0.8); ripple(p.x, p.z, p.R * 0.9, p.R * 1.5, 0.8, 0.15);
  splash(F.x, F.z, 5 + heavy, slam ? 0.8 : 0.55);
  sfx.land(heavy); buzz(slam ? 35 : 12);
  if (p.type === 'duck') sfx.squeak();
  if (p.i === G.cur + 1) {
    G.cur++;
    let pts = p.type === 'duck' ? 2 : 1, label = null, cls = '';
    const off = Math.hypot(F.x - p.x, F.z - p.z);
    if (j.auto) { label = j.rescue ? 'Saved' : 'Boing'; }
    else if (off < (0.24 * p.R + 0.05) * (1 + perk('bullseye'))) {
      G.combo++; G.streak++; pts += G.combo; label = G.combo > 1 ? 'Perfect ×' + G.combo : 'Perfect'; cls = 'big';
      sfx.perfect(G.combo); G.freeze = RM ? 0 : 0.07;
      burst(F.x, F.y + 0.3, F.z, 10 + Math.min(G.combo, 6) * 2, ['#ffd23f', '#fff3a0', '#ffffff'], 3, 4.5, 10, 0.8);
      if (G.streak >= 3 && G.zoom <= 0) { G.streak = 0; startZoom(7); toast('Three perfects. Zoomies!'); }
    } else {
      G.combo = 0; G.streak = 0;
      if (off > 0.8 * p.R && p.type !== 'log' && p.type !== 'croc') { label = 'Close one'; F.wobT = G.t; }
    }
    if (slam) pts += 1;
    if (j.quick && !j.auto) pts += 1;
    const got = gain(pts);
    pop((label ? label + ' ' : '') + '+' + got + (slam ? ' slam' : (j.quick && !j.auto && !label ? ' quick' : '')), F.x, F.y + 1.55, F.z, cls);
    if (p.type !== 'shroom') p.timer = p.type === 'croc' ? 2.6 : Math.max(2.6, p.T.sink * (1 + 0.5 * perk('light')) - 0.4 * G.chonk);
    spawnPad(G.cur + 1);
    const old = pads[G.cur - 2]; if (old) old.leaving = true;
    queueTongue(p); if (perk('tongue')) queueTongue(pads[G.cur + 1]);
    if (G.cur >= G.nextDraft) G.pendingDraft = true;
    setScore();
  }
  const n = pads[G.cur + 1]; F.headingT = Math.atan2(n.x - F.x, n.z - F.z);
  if (p.type === 'shroom') {
    p.bounceT = G.t; sfx.boing(); buzz(20);
    launch(0, { auto: true, T: 0.95, H: 3.0, flip: !RM, quick: false });
    burst(p.x, p.y + 1, p.z, 10, ['#ff4d6d', '#ffffff'], 2.2, 3, 9, 0.7);
  }
}
function die(why) {
  sfx.chargeStop();
  if (why !== 'croc' && perk('vest') > 0) {     // floaties: bob back out onto the next pad
    G.perks.vest--; setPerks(); setScore();
    splash(F.x, F.z, 16, 0.9); ripple(F.x, F.z, 0.5, 2.6, 1); sfx.splash(); sfx.rescue();
    toast('Floaties saved you'); F.y = -0.4; F.pad = null;
    const n = pads[G.cur + 1];
    if (n && surfAt(n, n.x, n.z) !== null) { launch(0, { auto: true, rescue: true, T: 0.8, H: 2.2, flip: !RM, quick: false }); return; }
  }
  G.state = 'dead'; music.on = false;
  F.dead = { t: 0, why, fish: false }; F.pad = null;
  $('zoom').classList.remove('on'); G.zoom = 0; G.pendingDraft = false;
  if (why === 'croc') {
    F.root.visible = false; sfx.chomp(); buzz(80);
    burst(F.x, F.y + 0.4, F.z, 14, ['#ffffff', '#74d354'], 2.5, 4, 10, 0.8);
    G.overAt = G.t + 1.5;
  } else {
    splash(F.x, F.z, 26, 1); ripple(F.x, F.z, 0.5, 3.2, 1.1); ripple(F.x, F.z, 0.4, 2.2, 1.0, 0.2); ripple(F.x, F.z, 0.3, 1.6, 0.9, 0.4);
    sfx.splash(); buzz(60);
    F.xeyes.forEach(x => { x.visible = true; }); F.pupils.forEach(x => { x.visible = false; });
    if (why === 'short' || why === 'long' || why === 'burp') F.dead.fish = Math.random() < 0.35 + 0.06 * G.chonk;
    if (F.dead.fish) { why = 'fish'; G.overAt = G.t + 2.5; } else { G.overAt = G.t + 1.25; }
  }
  sfx.sad();
  if (G.score > G.best) { G.best = G.score; try { localStorage.setItem('chonkhop-best', String(G.best)); } catch (e) {} }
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
  if (e.target && e.target.tagName === 'BUTTON') return;
  e.preventDefault(); if (e.repeat) return;
  if ($('over').classList.contains('on')) reset(); else press();
});
window.addEventListener('keyup', e => { if (e.code === 'Space' || e.code === 'Enter') release(); });
$('again').addEventListener('click', () => { audioOn(); reset(); });

// ---------- per-frame ----------
function updatePads(dt) {
  const calm = G.zoom > 0;
  for (const p of pads) {
    if (!p) continue;
    const age = G.t - p.born;
    const rise = age < 0.55 ? -2 * (1 - outBack(clamp(age / 0.55, 0, 1))) : 0;
    p.dipV += (-p.dip * 60 - p.dipV * 7) * dt; p.dip += p.dipV * dt;
    if (p.sinking || p.leaving) p.sinkOff -= dt * (p.leaving ? 0.9 : (p.type === 'croc' ? 2.4 : 0.75));
    const bob = Math.sin(G.t * 1.4 + p.phase) * (p.type === 'duck' ? 0.05 : 0.025);
    p.y = rise + bob + p.dip - p.press + p.sinkOff;
    if (p.move && !p.sinking && !p.leaving) {
      const o = Math.sin(G.t * p.move.sp + p.move.ph) * p.move.amp, nx = p.x0 + p.move.ax * o, nz = p.z0 + p.move.az * o;
      if (F.pad === p) { F.x += nx - p.x; F.z += nz - p.z; }
      p.x = nx; p.z = nz; p.shHold.position.set(nx, 0, nz);
    }
    p.g.position.set(p.x, p.y, p.z);
    let wob = 0;
    if (p.timer < 1.3 && !p.leaving && p.type !== 'croc') wob = Math.sin(G.t * 22) * 0.06 * (1 - Math.max(0, p.timer) / 1.3);
    p.g.rotation.z = wob + (p.type === 'duck' ? Math.sin(G.t * 1.9 + p.phase) * 0.07 : 0);
    if (p.type === 'shroom') {
      const k = G.t - p.bounceT, w = k < 0.6 ? Math.exp(-k * 7) * Math.cos(k * 24) : 0;
      p.m.scale.set(p.scale * (1 + 0.22 * w), p.scale * (1 - 0.35 * w), p.scale * (1 + 0.22 * w));
    }
    if (p.jaw) {
      let open = 0.07 + 0.05 * Math.sin(G.t * 1.7 + p.phase);
      if (p.timer !== Infinity && !p.sinking) open = 0.1 + 0.75 * Math.pow(1 - clamp(p.timer / 2.6, 0, 1), 1.6);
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
    F.y = p.y + F.standH;
    if (G.started && p.timer !== Infinity && (G.zoom <= 0 || p.type === 'croc')) {
      const before = p.timer; p.timer -= dt;
      if (before >= 1.3 && p.timer < 1.3) { sfx.bubble(); ripple(p.x, p.z, p.R, p.R * 1.5, 0.6); }
      if (p.timer <= 0 && !p.sinking) {
        p.sinking = true; p.snapT = G.t;
        if (p.type === 'croc') { die('croc'); return; }
        sfx.bubble(); ripple(p.x, p.z, p.R * 0.6, p.R * 1.6, 0.9);
      }
    }
    if (p.sinkOff < -0.32) { die(p.type); return; }
    if (G.state === 'charge') {
      const c = clamp((now - F.chargeStart) / 1350, 0, 1); F.c = c;
      sqY = 1 - 0.46 * c; sqXZ = 1 + 0.3 * c; eye = 1 + 0.55 * c; pupil = 1 - 0.45 * c; shiver = c * c * 0.035;
      p.press = damp(p.press, 0.1 * c, 20, dt);
      if (G.hops < 3 || perk('laser') || G.zoom > 0) {
        const n = pads[G.cur + 1]; let dx = n.x - F.x, dz = n.z - F.z; const L = Math.hypot(dx, dz), D = 0.6 + 5.4 * c * 1.35;
        marker.visible = true; marker.position.set(F.x + dx / L * D, 0.14, F.z + dz / L * D);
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
      F.tilt.rotation.x = j.flip ? Math.PI * 2 * (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2) : (u - 0.45) * 0.7;
      if (G.zoom > 0 || j.auto) burst(F.x, F.y + 0.4, F.z, 1, RAINBOW, 0.5, 0.6, 2, 0.6);
      if (u >= 1) { land(); if (G.state === 'dead') return; }
    }
  } else if (G.state === 'dead') {
    marker.visible = false;
    const d = F.dead; d.t += dt;
    const float = -0.36 + Math.sin(G.t * 2.2) * 0.04;
    F.y = d.t < 0.35 ? damp(F.y, -1.6, 14, dt) : damp(F.y, float, 5, dt);
    F.tilt.rotation.x = damp(F.tilt.rotation.x, Math.PI, 6, dt);
    F.tilt.rotation.z = Math.sin(G.t * 1.3) * 0.08;
    F.heading += dt * 0.35; mouthOpen = true; legA = -0.25; armA = 0.4;
    if (d.fish && !fishEvt.on && !fishEvt.gulped && d.t > 0.9) {
      fishEvt.on = true; fishEvt.t = 0; fishEvt.gulped = false; fish.visible = true; fish.scale.setScalar(1.5 + 0.07 * Math.min(G.chonk, 10));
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
function updateEnv(rdt) {
  const c = (G.tod !== null ? G.tod : G.cur) % 50;
  let i = 0; while (i < TOD.length - 2 && c >= TOD[i + 1][0]) i++;
  const A = PAL[TOD[i][1]], B = PAL[TOD[i + 1][1]], u = clamp((c - TOD[i][0]) / (TOD[i + 1][0] - TOD[i][0]), 0, 1), k = 1 - Math.exp(-1.6 * rdt);
  PKEYS.forEach(n => { palTmp.copy(A[n]).lerp(B[n], u); pal[n].lerp(palTmp, k); });
  ['sunI', 'hemI', 'night'].forEach(n => { pal[n] += ((A[n] + (B[n] - A[n]) * u) - pal[n]) * k; });
  hemi.color.copy(pal.sky); hemi.groundColor.copy(pal.gnd); hemi.intensity = pal.hemI; sun.color.copy(pal.sun); sun.intensity = pal.sunI;
  ffMat.opacity = clamp(pal.night * 1.5 - 0.5, 0, 0.95);
  if (ffMat.opacity > 0.01) {
    for (let n = 0; n < FF; n++) {
      const s = ffSeed[n], t = G.rt * s[4] + s[3];
      ffPos[n * 3] = camT.x + s[0] + Math.sin(t) * 0.8; ffPos[n * 3 + 1] = s[1] + Math.sin(t * 1.7) * 0.4; ffPos[n * 3 + 2] = camT.z + s[2] + Math.cos(t * 0.8) * 0.8;
    }
    ffGeo.attributes.position.needsUpdate = true;
  }
}
const camGoal = new THREE.Vector3();
function updateCamera(dt) {
  const n = pads[G.cur + 1];
  if (G.state === 'dead' || !n) camGoal.set(F.x, 0, F.z + 0.6);
  else camGoal.set((F.x + n.x) / 2, 0, (F.z + n.z) / 2 + 0.6);
  camT.x = damp(camT.x, camGoal.x, 3.2, dt); camT.z = damp(camT.z, camGoal.z, 3.2, dt);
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
  if (dt > 0) { G.t += dt; updatePads(dt); updateFrog(dt); updateTongue(dt); updateFish(dt); updateFx(dt); }
  updateEnv(rdt); updateCamera(rdt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
reset();
window.__chonk = { G, F, S, pads: () => pads, need: () => { const n = pads[G.cur + 1]; return (Math.hypot(n.x - F.x, n.z - F.z) - 0.6) / 5.4; },
  fire: extra => { F.chargeStart = performance.now() - (window.__chonk.need() + (extra || 0)) * 1000; release(); }, press, startZoom, setScore, setPerks };
requestAnimationFrame(frame);
}
})();
