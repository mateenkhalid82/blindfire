import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildArena, ARENA_INFO, canvasTex, setAniso } from './arenas.js';
import * as sfx from './sfx.js';
import * as chal from './challenges.js';

const $ = id => document.getElementById(id);
const SQ3 = Math.sqrt(3), RADIUS = 5, CAGE_R = 1.5 * RADIUS + 3.2, GUN_Y = 0.72;
const hexPos = (q, r) => new THREE.Vector3(SQ3 * (q + r / 2), 0, 1.5 * r);
const hexDist = (q, r) => (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
const key = (q, r) => `${q},${r}`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rand = (a, b) => a + Math.random() * (b - a);

// ---------- renderer, scene, post-processing ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);
setAniso(renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 400);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.45, 0.4, 0.92);
composer.addPass(bloom);
composer.addPass(new OutputPass());
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
});

// ---------- arena ----------
let arena = null, arenaId = null;
function setArena(id) {
  if (id === arenaId) return;
  if (arena) scene.remove(arena.group);
  arenaId = id;
  arena = buildArena(id, { CAGE_R });
  scene.add(arena.group);
  scene.fog = new THREE.FogExp2(arena.fog[0], arena.fog[1]);
  scene.background = new THREE.Color(arena.bg);
  renderer.toneMappingExposure = arena.exposure;
  sfx.setArena(id);
  buildBoard(tiles.size ? [...tiles.keys()] : fullBoard());
}

// ---------- shared textures ----------
const glowMap = canvasTex(64, (g, s) => {
  const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, s, s);
}, 1, false);
// Hand-painted X for tiles that will fall.
const crossMap = canvasTex(256, (g, s) => {
  g.clearRect(0, 0, s, s); g.lineCap = 'round'; g.strokeStyle = '#ffffff';
  for (const [a, b, c, d] of [[50, 54, 206, 200], [204, 50, 54, 208]]) {
    g.lineWidth = 30; g.beginPath(); g.moveTo(a, b); g.quadraticCurveTo(s / 2 + rand(-12, 12), s / 2 + rand(-12, 12), c, d); g.stroke();
    for (let i = 0; i < 5; i++) { g.lineWidth = rand(2, 6); g.beginPath(); g.moveTo(c + rand(-6, 6), d); g.lineTo(c + rand(-10, 10), d + rand(10, 30)); g.stroke(); }
  }
}, 1, false);
// Paint splat.
const splatMap = canvasTex(256, (g, s) => {
  g.clearRect(0, 0, s, s); g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(s / 2, s / 2, 62, 0, 7); g.fill();
  for (let i = 0; i < 16; i++) { const a = rand(0, 7), r = rand(50, 105); g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, rand(8, 24), 0, 7); g.fill(); }
  for (let i = 0; i < 26; i++) { const a = rand(0, 7), r = rand(90, 122); g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, rand(2, 6), 0, 7); g.fill(); }
}, 1, false);

// ---------- floor tiles ----------
const tileGeo = new THREE.CylinderGeometry(0.97, 0.97, 0.5, 6); tileGeo.translate(0, -0.25, 0);
const edgeGeo = new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.95, 0.95, 0.001, 6));
const markGeo = new THREE.PlaneGeometry(1.3, 1.3).rotateX(-Math.PI / 2);
const hlGeo = new THREE.CircleGeometry(0.8, 6).rotateZ(Math.PI / 6).rotateX(-Math.PI / 2); // hexagon lined up with the tile
const tiles = new Map(); // key -> { mesh, edge, mark, hl, q, r, fall }
const tileGroup = new THREE.Group(); scene.add(tileGroup);

function fullBoard() {
  const out = [];
  for (let q = -RADIUS; q <= RADIUS; q++) for (let r = -RADIUS; r <= RADIUS; r++) if (hexDist(q, r) <= RADIUS) out.push(key(q, r));
  return out;
}

function buildBoard(keys) {
  for (const t of tiles.values()) tileGroup.remove(t.mesh);
  tiles.clear();
  if (!arena) return;
  for (const k of keys) {
    const [q, r] = k.split(',').map(Number);
    const mesh = new THREE.Mesh(tileGeo, arena.tileMaterial());
    mesh.position.copy(hexPos(q, r)); mesh.rotation.y = Math.floor(rand(0, 6)) * Math.PI / 3; // vary the grain
    mesh.castShadow = mesh.receiveShadow = true; mesh.userData.key = k;
    const edge = new THREE.LineSegments(edgeGeo, new THREE.LineBasicMaterial({ color: '#f1e6cf', transparent: true, opacity: 0.12 }));
    edge.position.y = 0.01; mesh.add(edge);
    const mark = new THREE.Mesh(markGeo, new THREE.MeshBasicMaterial({ map: crossMap, color: arena.paint, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    mark.position.y = 0.012; mark.rotation.y = rand(-0.3, 0.3); mark.visible = false; mesh.add(mark);
    // Painted highlight for tiles I can step to: its own colour, so it reads on dark wood and bright ice alike.
    const hl = new THREE.Mesh(hlGeo, new THREE.MeshBasicMaterial({ color: '#e3a12f', transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    hl.position.y = 0.011; hl.visible = false; mesh.add(hl);
    tileGroup.add(mesh);
    tiles.set(k, { mesh, edge, mark, hl, q, r, fall: null });
  }
}

// ---------- peg-doll players ----------
const avatars = new Map();
const pegProfile = [[0, 0.1], [0.3, 0.12], [0.33, 0.26], [0.29, 0.5], [0.24, 0.72], [0.17, 0.86], [0.1, 0.92], [0, 0.94]].map(([x, y]) => new THREE.Vector2(x, y));
const pegGeo = new THREE.LatheGeometry(pegProfile, 32);
const woodHead = new THREE.MeshStandardMaterial({ color: '#e2b98a', roughness: 0.55 });
const darkWood = new THREE.MeshStandardMaterial({ color: '#3b2516', roughness: 0.6 });
const inkMat = new THREE.MeshStandardMaterial({ color: '#1f1a14', roughness: 0.4 });
const corkMat = new THREE.MeshStandardMaterial({ color: '#c9a26b', roughness: 0.9 });

function tagLabel(text, color) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160;
  const g = c.getContext('2d');
  g.font = '64px "Alfa Slab One", Georgia, serif';
  const w = Math.min(480, g.measureText(text).width + 60);
  g.fillStyle = '#f1e6cf'; g.strokeStyle = '#1f1a14'; g.lineWidth = 8;
  g.beginPath(); g.roundRect(256 - w / 2, 22, w, 104, 10); g.fill(); g.stroke();
  g.fillStyle = color; g.fillRect(256 - w / 2 + 4, 26, 16, 96);
  g.fillStyle = '#1f1a14'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256 + 8, 78, w - 50);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(1.9, 0.6, 1); s.position.y = 1.95; return s;
}

function makeAvatar(p) {
  const color = new THREE.Color(p.color), group = new THREE.Group(), body = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.36, 0.1, 24), darkWood); base.position.y = 0.05;
  const peg = new THREE.Mesh(pegGeo, paint);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 20), woodHead); head.position.y = 1.12;
  const eyeGeo = new THREE.SphereGeometry(0.03, 8, 8);
  const e1 = new THREE.Mesh(eyeGeo, inkMat); e1.position.set(0.2, 1.15, 0.08);
  const e2 = e1.clone(); e2.position.z = -0.08;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.03, 24), inkMat); brim.position.y = 1.29;
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.17, 24), inkMat); crown.position.y = 1.39;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.05, 24), paint); band.position.y = 1.33;
  const gun = new THREE.Group();
  const stock = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.12, 0.08), darkWood); stock.position.x = 0.08;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.5, 12), inkMat); barrel.rotation.z = Math.PI / 2; barrel.position.x = 0.42;
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.07, 12), corkMat); cork.rotation.z = Math.PI / 2; cork.position.x = 0.69;
  gun.add(stock, barrel, cork); gun.position.set(0.12, GUN_Y, 0.2);
  [base, peg, head, crown, brim, stock, barrel].forEach(m => { m.castShadow = true; });
  body.add(base, peg, head, e1, e2, brim, crown, band, gun);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.54, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.015;
  group.add(body, ring, tagLabel(p.name, p.color));
  scene.add(group);
  return { group, body, ring, color, paint, dead: false, dying: false, pop: 0, angle: 0, target: null };
}

// My aim line while hiding: a dotted chalk line.
const aimMat = new THREE.LineDashedMaterial({ color: '#fff3d6', dashSize: 0.35, gapSize: 0.22, transparent: true, opacity: 0.85 });
const aimGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
const aimLine = new THREE.Line(aimGeo, aimMat);
const aimEnd = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.24, 24), new THREE.MeshBasicMaterial({ color: '#fff3d6', side: THREE.DoubleSide, transparent: true, depthWrite: false }));
aimEnd.rotation.x = -Math.PI / 2;
scene.add(aimLine, aimEnd);

function rangeToCage(o, dx, dz) {
  const b = o.x * dx + o.z * dz, c = o.x * o.x + o.z * o.z - CAGE_R * CAGE_R;
  return -b + Math.sqrt(Math.max(0, b * b - c));
}

// ---------- effects: confetti, debris, tracers, splats ----------
const MAX_P = 2500;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(MAX_P * 3).fill(-999), pCol = new Float32Array(MAX_P * 3), pVel = new Float32Array(MAX_P * 3), pLife = new Float32Array(MAX_P);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const confetti = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.13, vertexColors: true }));
confetti.frustumCulled = false; scene.add(confetti);
let pNext = 0;
const CONFETTI = ['#d7263d', '#f4a11d', '#1b998b', '#2e5eaa', '#f1e6cf'].map(c => new THREE.Color(c));

function burst(pos, color, n = 160, speed = 6, mixConfetti = true) {
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    const j = pNext++ % MAX_P, col = mixConfetti && Math.random() < 0.5 ? CONFETTI[i % CONFETTI.length] : c;
    const th = rand(0, Math.PI * 2), up = rand(0.3, 1), v = speed * rand(0.4, 1);
    pPos.set([pos.x, pos.y, pos.z], j * 3);
    pVel.set([Math.cos(th) * v * (1 - up * 0.5), up * v + 2, Math.sin(th) * v * (1 - up * 0.5)], j * 3);
    pCol.set([col.r, col.g, col.b], j * 3);
    pLife[j] = rand(1.2, 2.6);
  }
}

const debris = [];
function shatter(av) {
  const at = av.group.position.clone();
  const parts = [[new THREE.SphereGeometry(0.23, 16, 12), woodHead, 1.1], [new THREE.CylinderGeometry(0.19, 0.19, 0.17, 16), inkMat, 1.4], [new THREE.CylinderGeometry(0.3, 0.33, 0.5, 16), av.paint, 0.5], [new THREE.CylinderGeometry(0.34, 0.36, 0.1, 16), darkWood, 0.05]];
  for (const [geo, mat, y] of parts) {
    const m = new THREE.Mesh(geo, mat); m.position.copy(at).add(new THREE.Vector3(0, y, 0)); m.castShadow = true; scene.add(m);
    debris.push({ m, v: new THREE.Vector3(rand(-4, 4), rand(4, 8), rand(-4, 4)), w: new THREE.Vector3(rand(-8, 8), rand(-8, 8), rand(-8, 8)), life: 5 });
  }
  for (let i = 0; i < 10; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(rand(.05, .12), rand(.05, .12), rand(.05, .12)), av.paint); m.position.copy(at).add(new THREE.Vector3(0, 0.6, 0)); m.castShadow = true; scene.add(m);
    debris.push({ m, v: new THREE.Vector3(rand(-6, 6), rand(3, 7), rand(-6, 6)), w: new THREE.Vector3(rand(-10, 10), rand(-10, 10), 0), life: 4 });
  }
}

function splat(tileKey, color) {
  const tl = tiles.get(tileKey);
  if (!tl) return;
  const m = new THREE.Mesh(markGeo, new THREE.MeshStandardMaterial({ map: splatMap, color, transparent: true, depthWrite: false, roughness: 0.25, polygonOffset: true, polygonOffsetFactor: -3 }));
  m.position.y = 0.014; m.rotation.y = rand(0, 6); m.scale.setScalar(rand(1.1, 1.5));
  tl.mesh.add(m);
}

const tracers = [];
const flashLights = Array.from({ length: 6 }, () => { const l = new THREE.PointLight('#ffd9a0', 0, 7, 2); scene.add(l); return l; });
let flashIdx = 0;
function fireTracer(from, angle, color) {
  const dx = Math.cos(angle), dz = Math.sin(angle), len = rangeToCage(from, dx, dz);
  const grp = new THREE.Group();
  const streak = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, len, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6), transparent: true }));
  streak.rotation.z = Math.PI / 2; streak.position.x = len / 2;
  const corkBall = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 10), corkMat);
  grp.add(streak, corkBall);
  grp.position.copy(from); grp.rotation.y = -angle; streak.scale.y = 0.001;
  scene.add(grp);
  tracers.push({ grp, streak, corkBall, len, t: 0 });
  const l = flashLights[flashIdx++ % flashLights.length]; l.position.copy(from); l.intensity = 25;
  burst(from, '#fff3d6', 14, 2, false);
}

// ---------- network + state ----------
let S = null, myId = null, clockSkew = 0, lastPhaseKey = '', es = null, leaving = false;
const me = { q: 0, r: 0, angle: 0, homeQ: 0, homeR: 0 };
let revealT0 = 0, revealEvents = [], feedIds = new Set(), lastTick = -1, match = null;

async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

const myPlayer = () => S && S.players.find(p => p.id === myId);
const isHost = () => S && S.hostId === myId;
const SCREENS = ['menu', 'friends', 'lobby', 'challenges'];
function screen(name) {
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== name);
  $('hud').classList.toggle('hidden', name !== 'hud');
  $('dim').style.opacity = name === 'hud' ? 0 : 1;
  if (name !== 'hud') $('banner').classList.add('hidden');
  if (name === 'challenges') renderChallenges();
  if (name === 'menu') renderMenu();
}

function nameValue() {
  const n = $('name').value.trim();
  if (!n) { $('menuErr').textContent = 'Write your name on the ticket first.'; $('name').focus(); screen('menu'); return null; }
  localStorage.setItem('blindfire.name', n);
  return n;
}

async function joinRoom(mode, code, errEl) {
  sfx.initAudio(); sfx.click();
  const name = nameValue(); if (!name) return;
  errEl.textContent = '';
  try {
    const r = await post('/join', { name, mode, code });
    myId = r.id; leaving = false; connect();
  } catch (e) { errEl.textContent = e.message; }
}

function connect() {
  if (es) es.close();
  es = new EventSource(`/events?id=${encodeURIComponent(myId)}`);
  es.onmessage = ev => onState(JSON.parse(ev.data));
  es.onerror = () => {
    if (es.readyState === EventSource.CLOSED && !leaving) { leaveToMenu(); $('menuErr').textContent = 'Lost the connection to the game.'; }
  };
}

function leaveToMenu() {
  leaving = true;
  if (es) es.close();
  es = null; S = null; myId = null; lastPhaseKey = ''; match = null;
  for (const a of avatars.values()) scene.remove(a.group);
  avatars.clear();
  buildBoard(fullBoard());
  screen('menu');
}

let inputTimer = 0;
function sendInput(now = false) {
  if (!S || S.phase !== 'aim') return;
  const go = () => { inputTimer = 0; post('/input', { id: myId, q: me.q, r: me.r, angle: me.angle }).catch(() => {}); };
  if (now) { clearTimeout(inputTimer); go(); } else if (!inputTimer) inputTimer = setTimeout(go, 90); // throttle, not debounce
}

function onState(s) {
  S = s; clockSkew = s.now - Date.now();
  setArena(s.settings.arena);
  const phaseKey = `${s.round}:${s.phase}`, changed = phaseKey !== lastPhaseKey;
  lastPhaseKey = phaseKey;

  if (changed && (s.phase === 'lobby' || (s.phase === 'aim' && s.round === 1))) {
    buildBoard(s.tiles);
    for (const a of avatars.values()) scene.remove(a.group);
    avatars.clear();
    $('feed').innerHTML = ''; feedIds.clear();
    $('banner').classList.add('hidden');
  }
  if (changed && s.phase === 'aim') {
    for (const [k, t] of tiles) if (!s.tiles.includes(k) && !t.fall) { tileGroup.remove(t.mesh); tiles.delete(k); }
    const mine = myPlayer();
    if (mine && mine.q !== undefined) Object.assign(me, { q: mine.q, r: mine.r, angle: mine.angle, homeQ: mine.homeQ, homeR: mine.homeR });
    if (s.round === 1) match = mine && mine.alive ? { moved: false, rounds: 0, arena: s.settings.arena, difficulty: s.settings.difficulty, bots: s.settings.bots, opponents: s.startCount - 1 } : null;
    lastTick = -1;
  }
  if (changed && s.phase === 'reveal') startReveal(s);
  if (changed && s.phase === 'over') showWinner(s);

  syncAvatars();
  renderUI();
}

function syncAvatars() {
  const ids = new Set(S.players.map(p => p.id));
  for (const [id, a] of avatars) if (!ids.has(id)) { scene.remove(a.group); avatars.delete(id); }
  for (const p of S.players) {
    let a = avatars.get(p.id);
    const pending = S.phase === 'reveal' && revealEvents.some(e => e.target === p.id && !e.done);
    const showIt = p.q !== undefined && S.phase !== 'lobby' && (p.alive || pending);
    if (!showIt) { if (a && !a.dying) a.group.visible = false; continue; }
    if (!a) { a = makeAvatar(p); avatars.set(p.id, a); a.group.position.copy(hexPos(p.q, p.r)); }
    const mine = p.id === myId && S.phase === 'aim';
    a.target = hexPos(mine ? me.q : p.q, mine ? me.r : p.r);
    a.angle = mine ? me.angle : p.angle;
    if (!a.group.visible && !a.dead) { a.group.visible = true; a.pop = 0; }
  }
}

// ---------- the reveal ----------
function startReveal(s) {
  revealT0 = performance.now();
  sfx.reveal();
  flash(0.35, 0.5);
  revealEvents = [];
  for (const sh of s.shots) revealEvents.push({ at: 1.0 + rand(0, 0.12), kind: 'shot', shot: sh });
  for (const h of s.hits) revealEvents.push({ at: 1.3, kind: 'hit', shooter: h.shooter, target: h.target });
  if (s.dropped.length) revealEvents.push({ at: 2.7, kind: 'crumble' });
  for (const id of s.falls) revealEvents.push({ at: 3.2, kind: 'fall', target: id });
  for (const sh of s.shots) {
    const a = avatars.get(sh.id);
    if (a) Object.assign(a, { pop: 0, dead: false, dying: false, angle: sh.angle }), a.group.visible = true, a.group.position.copy(hexPos(sh.q, sh.r));
  }
  // Challenge bookkeeping for this round, from my point of view.
  if (match) {
    const mine = s.hits.filter(h => h.shooter === myId), myShot = s.shots.find(x => x.id === myId);
    const longshots = myShot ? mine.filter(h => { const t = s.shots.find(x => x.id === h.target); return t && hexDist(t.q - myShot.q, t.r - myShot.r) >= 8; }).length : 0;
    const still = s.players.find(p => p.id === myId);
    if (myShot && still && still.alive) match.rounds++;
    queueToasts(chal.recordReveal({ hits: mine.length, longshots, doubles: mine.length >= 2 ? 1 : 0, fell: s.falls.includes(myId) }), 3500);
  }
}

function runReveal() {
  if (!S || S.phase !== 'reveal') return;
  const t = (performance.now() - revealT0) / 1000;
  let sounds = 0;
  for (const e of revealEvents) {
    if (e.done || t < e.at) continue;
    e.done = true;
    if (e.kind === 'shot') {
      const p = S.players.find(x => x.id === e.shot.id), color = p ? p.color : '#ffffff';
      const dx = Math.cos(e.shot.angle), dz = Math.sin(e.shot.angle), from = hexPos(e.shot.q, e.shot.r);
      from.y = GUN_Y; from.add(new THREE.Vector3(dx * 0.85 - dz * 0.2, 0, dz * 0.85 + dx * 0.2));
      fireTracer(from, e.shot.angle, color);
      const a = avatars.get(e.shot.id); if (a) a.recoil = 1;
      if (sounds++ < 6) sfx.shot(from.x / CAGE_R);
      shake = Math.max(shake, 0.08);
    } else if (e.kind === 'hit') {
      const a = avatars.get(e.target), shooter = S.players.find(x => x.id === e.shooter), victimShot = S.shots.find(x => x.id === e.target);
      if (a && !a.dead) {
        const pos = a.group.position.clone(); pos.y = 0.8;
        burst(pos, shooter ? shooter.color : '#fff', 170, 6);
        if (victimShot) splat(key(victimShot.q, victimShot.r), shooter ? shooter.color : '#c8372d');
        shatter(a); a.dead = true; a.group.visible = false;
        sfx.hit(pos.x / CAGE_R); shake = 0.45; flash(0.2, 0.2);
      }
      addFeed(e.shooter, e.target, 'shot');
    } else if (e.kind === 'crumble') {
      sfx.crumble(); shake = Math.max(shake, 0.3);
      for (const k of S.dropped) { const tl = tiles.get(k); if (tl) { tl.mark.visible = false; tl.fall = { t: 0, v: 0, spin: new THREE.Vector3(rand(-2, 2), 0, rand(-2, 2)), splashed: false }; } }
    } else if (e.kind === 'fall') {
      const a = avatars.get(e.target);
      if (a) { a.dying = true; a.fallV = 0; a.splashed = false; if (!arena.water) sfx.fall(a.group.position.x / CAGE_R); }
      addFeed(null, e.target, 'fall');
    }
  }
}

function addFeed(shooterId, targetId, how) {
  const id = `${S.round}:${shooterId}:${targetId}:${how}`;
  if (feedIds.has(id)) return; feedIds.add(id);
  const name = i => { const p = S.players.find(x => x.id === i); return p ? `<span style="color:${p.color}">${esc(p.name)}</span>` : '?'; };
  const div = document.createElement('div'); div.className = 'kill';
  const fallText = arenaId === 'frozen' ? 'went through the ice' : arenaId === 'rooftop' ? 'fell off the roof' : 'took a tumble';
  div.innerHTML = how === 'shot' ? `${name(shooterId)} tagged ${name(targetId)}` : `${name(targetId)} ${fallText}`;
  $('feed').prepend(div);
  while ($('feed').children.length > 6) $('feed').lastChild.remove();
}

function showWinner(s) {
  const winner = s.players.find(p => p.id === s.winnerId), won = s.winnerId === myId;
  let earned = [];
  if (match) earned = chal.recordMatch({ won, roundsSurvived: match.rounds, moved: match.moved, difficulty: match.difficulty, bots: match.bots, opponents: match.opponents, arena: match.arena, tilesLeft: s.tiles.length });
  const b = $('banner');
  b.innerHTML = (winner
    ? `<div class="big" style="color:${winner.color}">${won ? 'You win!' : esc(winner.name) + ' wins'}</div><div class="small">Last one standing · round ${s.round}</div>`
    : `<div class="big">Nobody wins</div><div class="small">Draw after round ${s.round}</div>`)
    + (match ? `<div class="small">You survived ${match.rounds} round${match.rounds === 1 ? '' : 's'}</div>` : '')
    + (earned.length ? `<div class="earned">Challenge done: ${earned.map(c => esc(c.title)).join(', ')}</div>` : '');
  b.classList.remove('hidden');
  if (earned.length) sfx.achievement();
  sfx.fanfare(won);
  flash(0.3, 0.6);
  match = null;
}

function queueToasts(list, delay) {
  list.forEach((c, i) => setTimeout(() => {
    const d = document.createElement('div'); d.className = 'toast';
    d.innerHTML = `<small>Challenge done</small>${esc(c.title)}`;
    $('toasts').append(d); sfx.achievement();
    setTimeout(() => d.remove(), 3500);
  }, delay + i * 600));
}

let flashUntil = 0, flashDur = 1, flashPeak = 0;
function flash(peak, dur) { flashPeak = peak; flashDur = dur; flashUntil = performance.now() + dur * 1000; }

// ---------- UI ----------
const arenaCards = $('arenaCards');
for (const [id, info] of Object.entries(ARENA_INFO)) {
  const b = document.createElement('button');
  b.className = 'arena-card'; b.dataset.arena = id;
  b.innerHTML = `<div class="swatch" style="background:${info.swatch}"></div><div class="body"><b>${info.name}</b><span>${info.rule}</span></div>`;
  b.addEventListener('click', () => { sfx.click(); setting({ arena: id }); });
  arenaCards.append(b);
}

async function setting(change) {
  if (!isHost()) return;
  try { await post('/settings', { id: myId, ...change }); } catch (e) { $('startErr').textContent = e.message; }
}

function renderLobby() {
  const s = S.settings, host = isHost();
  $('lobbyTitle').textContent = S.solo ? 'Solo practice' : 'Lobby';
  $('codeBadge').classList.toggle('hidden', S.solo);
  $('roomCode').textContent = S.code;
  $('lobbyList').innerHTML = S.players.map(p => `<li><span class="chip" style="background:${p.color}"></span>${esc(p.name)}<span class="tag">${[p.id === S.hostId ? 'host' : '', p.id === myId ? 'you' : ''].filter(Boolean).join(' · ')}</span></li>`).join('');
  $('botNote').textContent = s.bots ? `+ ${s.bots} ${s.difficulty} bot${s.bots > 1 ? 's' : ''} will join when the match starts.` : (S.solo ? '' : 'Share the room code so friends can join.');
  for (const c of arenaCards.children) { c.classList.toggle('on', c.dataset.arena === s.arena); c.disabled = !host; }
  $('botsVal').textContent = s.bots;
  $('botsMinus').disabled = !host || s.bots <= 0;
  $('botsPlus').disabled = !host || s.bots >= 7;
  for (const b of $('diffSeg').children) { b.classList.toggle('on', b.dataset.v === s.difficulty); b.disabled = !host; }
  for (const b of $('timerSeg').children) { b.classList.toggle('on', Number(b.dataset.v) === s.timer); b.disabled = !host; }
  $('lobby').classList.toggle('readonly', !host);
  const total = S.players.length + s.bots;
  $('startBtn').disabled = !host || total < 2;
  $('startBtn').textContent = !host ? 'Waiting for the host…' : total < 2 ? 'Add a bot or a friend' : 'Raise the curtain';
}

function renderUI() {
  if (!S) return;
  if (S.phase === 'lobby') { screen('lobby'); renderLobby(); return; }
  screen('hud');
  const mine = myPlayer();
  $('rosterList').innerHTML = S.players.map(p => `<li class="${p.alive ? '' : 'out'}"><span class="chip" style="background:${p.color}"></span>${esc(p.name)}${p.id === myId ? ' (you)' : ''}</li>`).join('');
  $('phase').textContent = S.phase === 'aim' ? `Round ${S.round} · hide & aim` : S.phase === 'reveal' ? `Round ${S.round} · lights up` : 'Show’s over';
  const alive = mine && mine.alive;
  $('hint').innerHTML = S.phase === 'aim'
    ? (alive ? '<b>Click a lit tile</b> to step (2 max) · <b>move the mouse</b> to aim · avoid the <b>red X</b>' : 'You’re out · watching from the stands')
    : S.phase === 'reveal' ? 'Everybody fires at once…' : 'Back to the lobby in a moment';
}

function renderMenu() {
  const p = chal.load(), done = chal.CHALLENGES.filter(c => p.done[c.id]).length;
  $('chalCount').textContent = `${done} / ${chal.CHALLENGES.length} done`;
}

function renderChallenges() {
  const p = chal.load();
  $('statsRow').innerHTML = [['Matches', p.matches], ['Wins', p.wins], ['Hits', p.hits], ['Best rounds', p.bestRounds]]
    .map(([l, v]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
  $('chalGrid').innerHTML = chal.CHALLENGES.map(c => {
    const v = chal.progressOf(p, c), done = !!p.done[c.id];
    return `<div class="chal ${done ? 'done' : ''}"><b>${esc(c.title)}</b><p>${esc(c.desc)}</p><div class="bar"><i style="width:${(v / c.target) * 100}%"></i></div><span class="count">${v} / ${c.target}</span></div>`;
  }).join('');
}

// Menu wiring.
$('name').value = localStorage.getItem('blindfire.name') || '';
const vol = Number(localStorage.getItem('blindfire.volume') ?? 80);
$('volume').value = vol; sfx.setVolume(vol / 100);
$('volume').addEventListener('input', e => { sfx.initAudio(); sfx.setVolume(e.target.value / 100); localStorage.setItem('blindfire.volume', e.target.value); });
document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => {
  sfx.initAudio(); sfx.click(); $('menuErr').textContent = '';
  const go = b.dataset.go;
  if (go === 'solo') return joinRoom('solo', null, $('menuErr'));
  if (go === 'friends' && !nameValue()) return;
  screen(go);
}));
$('createRoom').addEventListener('click', () => joinRoom('create', null, $('friendsErr')));
$('joinForm').addEventListener('submit', e => { e.preventDefault(); joinRoom('join', $('code').value, $('friendsErr')); });
$('leaveLobby').addEventListener('click', () => { sfx.click(); leaveToMenu(); });
$('leaveGame').addEventListener('click', () => { sfx.click(); leaveToMenu(); });
$('startBtn').addEventListener('click', async () => {
  sfx.click(); $('startErr').textContent = '';
  try { await post('/start', { id: myId }); } catch (e) { $('startErr').textContent = e.message; }
});
$('botsMinus').addEventListener('click', () => { sfx.click(); setting({ bots: S.settings.bots - 1 }); });
$('botsPlus').addEventListener('click', () => { sfx.click(); setting({ bots: S.settings.bots + 1 }); });
for (const b of $('diffSeg').children) b.addEventListener('click', () => { sfx.click(); setting({ difficulty: b.dataset.v }); });
for (const b of $('timerSeg').children) b.addEventListener('click', () => { sfx.click(); setting({ timer: Number(b.dataset.v) }); });

// ---------- input ----------
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(), aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GUN_Y);
let hovered = null;
function canPlay() { const p = myPlayer(); return S && S.phase === 'aim' && p && p.alive; }
function reachable(t) { return hexDist(t.q - me.homeQ, t.r - me.homeR) <= (S ? S.moveRange : 2) && !t.fall; }

// Shared by move and press, so a tap on a touchscreen (no hover first) still picks the right tile.
function pointAt(e, aim = true) {
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hit = ray.intersectObjects(tileGroup.children, false)[0];
  hovered = hit ? tiles.get(hit.object.userData.key) : null;
  const pt = new THREE.Vector3();
  if (aim && canPlay() && ray.ray.intersectPlane(aimPlane, pt)) {
    const from = hexPos(me.q, me.r);
    me.angle = Math.atan2(pt.z - from.z, pt.x - from.x);
    sendInput();
  }
}
renderer.domElement.addEventListener('pointermove', e => pointAt(e));
renderer.domElement.addEventListener('pointerdown', e => {
  sfx.initAudio();
  pointAt(e, false);
  if (!canPlay() || !hovered || !reachable(hovered) || (hovered.q === me.q && hovered.r === me.r)) return pointAt(e); // a tap elsewhere aims (touch)
  me.q = hovered.q; me.r = hovered.r;
  if (match) match.moved = true;
  sfx.step(); sendInput(true);
});

// ---------- main loop ----------
let shake = 0, last = performance.now();
const clock = new THREE.Clock();

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = clock.getElapsedTime();
  runReveal();
  if (arena) arena.update(dt, t);
  const playing = canPlay(), aiming = S && S.phase === 'aim';
  let secLeft = 99;

  if (aiming) {
    const left = Math.max(0, (S.deadline - (Date.now() + clockSkew)) / 1000); secLeft = Math.ceil(left);
    $('timer').textContent = secLeft;
    $('timer').classList.toggle('urgent', secLeft <= 3);
    if (secLeft !== lastTick && secLeft > 0) { lastTick = secLeft; sfx.tick(secLeft <= 3); }
  } else if (S && S.phase === 'reveal') { $('timer').textContent = 'Bang!'; $('timer').classList.remove('urgent'); }
  else if (S) { $('timer').textContent = '—'; $('timer').classList.remove('urgent'); }

  // Tiles: chalk outlines where I can step, red X where the floor will go, then the fall.
  const doomed = aiming ? new Set(S.doomed) : null;
  for (const [k, tl] of tiles) {
    const m = tl.mesh.material, e = tl.edge.material;
    if (tl.fall) {
      tl.fall.t += dt;
      const base = hexPos(tl.q, tl.r);
      if (tl.fall.t < 0.4) tl.mesh.position.set(base.x + rand(-0.05, 0.05), rand(-0.04, 0.02), base.z + rand(-0.05, 0.05));
      else {
        const inWater = arena.water !== null && tl.mesh.position.y < arena.water;
        if (inWater && !tl.fall.splashed) { tl.fall.splashed = true; burst(tl.mesh.position.clone().setY(arena.water), '#cfe9f5', 25, 3, false); }
        tl.fall.v = inWater ? Math.min(tl.fall.v, 2) : tl.fall.v + 20 * dt;
        tl.mesh.position.y -= tl.fall.v * dt;
        tl.mesh.rotation.x += tl.fall.spin.x * dt * (inWater ? 0.2 : 1); tl.mesh.rotation.z += tl.fall.spin.z * dt * (inWater ? 0.2 : 1);
        if (tl.mesh.position.y < (arena.water !== null ? -6 : -50)) { tileGroup.remove(tl.mesh); tiles.delete(k); }
      }
      continue;
    }
    const isMine = playing && tl.q === me.q && tl.r === me.r, can = playing && reachable(tl), hov = can && hovered === tl;
    const marked = !!(doomed && doomed.has(k));
    tl.mark.visible = marked;
    if (marked && secLeft <= 3) { const b = hexPos(tl.q, tl.r); tl.mesh.position.set(b.x + Math.sin(t * 40 + tl.q) * 0.02, 0, b.z); }
    // Ink outline + mustard paint on tiles I can step to; my own tile in teal; the hovered one brightest.
    e.color.set(hov ? '#ffffff' : can ? '#1f1a14' : '#f1e6cf');
    e.opacity = can ? 1 : 0.1;
    tl.hl.visible = can;
    if (can) {
      tl.hl.material.color.set(isMine ? '#12b5a5' : hov ? '#ffe08a' : '#ffa51f');
      // Mostly opaque: thin yellow over blue ice mixes to grey.
      tl.hl.material.opacity = isMine ? 0.85 : hov ? 0.95 : 0.72 + 0.12 * Math.sin(t * 4);
    }
    m.emissive.set('#000000');
  }

  // Players: glide, turn, pop up, recoil, fall.
  for (const a of avatars.values()) {
    if (a.dying) {
      a.fallV += 20 * dt; a.group.position.y -= a.fallV * dt; a.body.rotation.x += dt * 3;
      if (arena.water !== null && !a.splashed && a.group.position.y < arena.water) {
        a.splashed = true; a.fallV = 1.2; burst(a.group.position.clone().setY(arena.water), '#e6f4fb', 60, 4, false); sfx.splash(a.group.position.x / CAGE_R);
      }
      if (a.group.position.y < (arena.water !== null ? -5 : -50)) { a.group.visible = false; a.dying = false; a.dead = true; }
      continue;
    }
    if (!a.group.visible) continue;
    if (a.target) { a.group.position.x += (a.target.x - a.group.position.x) * Math.min(1, dt * 12); a.group.position.z += (a.target.z - a.group.position.z) * Math.min(1, dt * 12); }
    let diff = (-a.angle) - a.body.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    a.body.rotation.y += diff * Math.min(1, dt * 16);
    a.pop = Math.min(1, a.pop + dt * 3);
    const s = a.pop < 1 ? 1 + Math.sin(a.pop * Math.PI) * 0.3 : 1;
    a.body.scale.setScalar(Math.max(0.01, a.pop * s));
    a.recoil = Math.max(0, (a.recoil || 0) - dt * 5);
    a.body.position.y = Math.abs(Math.sin(t * 3 + a.color.r * 9)) * 0.025;
    a.body.rotation.z = a.recoil * 0.25;
  }

  // My dotted aim line.
  const myAv = avatars.get(myId);
  if (playing && myAv && myAv.group.visible) {
    const dx = Math.cos(me.angle), dz = Math.sin(me.angle), from = myAv.group.position.clone();
    from.y = GUN_Y; from.add(new THREE.Vector3(dx * 0.85 - dz * 0.2, 0, dz * 0.85 + dx * 0.2));
    const len = rangeToCage(from, dx, dz), end = from.clone().add(new THREE.Vector3(dx * len, 0, dz * len));
    aimGeo.setFromPoints([from, end]); aimLine.computeLineDistances();
    aimLine.visible = aimEnd.visible = true; aimEnd.position.copy(end).setY(0.03);
  } else aimLine.visible = aimEnd.visible = false;

  for (let i = tracers.length - 1; i >= 0; i--) {
    const tr = tracers[i]; tr.t += dt;
    const p = Math.max(0.001, Math.min(1, tr.t / 0.18)); // the cork flies, the streak stretches behind it
    tr.streak.scale.y = p; tr.streak.position.x = tr.len * p / 2; tr.corkBall.position.x = tr.len * p;
    tr.streak.material.opacity = Math.max(0, 1 - Math.max(0, tr.t - 0.25) * 1.2);
    if (tr.t > 1.2) { scene.remove(tr.grp); tracers.splice(i, 1); }
  }
  for (const l of flashLights) l.intensity *= Math.pow(0.001, dt);

  for (let j = 0; j < MAX_P; j++) {
    if (pLife[j] <= 0) continue;
    pLife[j] -= dt;
    if (pLife[j] <= 0) { pPos[j * 3 + 1] = -999; continue; }
    pVel[j * 3 + 1] -= 7 * dt;
    pVel[j * 3] *= 0.97; pVel[j * 3 + 2] *= 0.97; if (pVel[j * 3 + 1] < -2.5) pVel[j * 3 + 1] = -2.5; // confetti flutters
    pPos[j * 3] += pVel[j * 3] * dt + Math.sin(t * 9 + j) * 0.01; pPos[j * 3 + 1] += pVel[j * 3 + 1] * dt; pPos[j * 3 + 2] += pVel[j * 3 + 2] * dt;
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;

  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.life -= dt;
    d.v.y -= 18 * dt; d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt;
    if (tiles.has(nearestKey(d.m.position)) && d.m.position.y < 0.1 && d.v.y < 0 && d.m.position.y > -0.4) { d.m.position.y = 0.1; d.v.y *= -0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.6); }
    if (d.life <= 0 || d.m.position.y < -40) { scene.remove(d.m); debris.splice(i, 1); }
  }

  // Camera: slow orbit in menus, fitted overhead view in a match.
  shake *= Math.pow(0.02, dt);
  const inMatch = S && S.phase !== 'lobby';
  const halfV = THREE.MathUtils.degToRad(camera.fov / 2), halfH = Math.atan(Math.tan(halfV) * camera.aspect);
  const fit = 0.82 * (CAGE_R + 1.2) / Math.sin(Math.min(halfV, halfH));
  const yaw = inMatch ? Math.sin(t * 0.1) * 0.06 : t * 0.05;
  const dir = new THREE.Vector3(Math.sin(yaw), inMatch ? 1.25 : 0.55, Math.cos(yaw)).normalize();
  const target = camera.position.clone().lerp(dir.multiplyScalar(inMatch ? fit : fit * 1.15), Math.min(1, dt * 2.5));
  camera.position.copy(target).add(new THREE.Vector3(rand(-0.5, 0.5) * shake, rand(-0.5, 0.5) * shake, rand(-0.5, 0.5) * shake));
  camera.lookAt(0, inMatch ? -0.6 : 0.5, inMatch ? 0.4 : 0);

  const fl = Math.max(0, (flashUntil - now) / (flashDur * 1000));
  $('flash').style.opacity = (fl * flashPeak).toFixed(3);
  composer.render();
}

function nearestKey(p) {
  const r = p.z / 1.5, q = p.x / SQ3 - r / 2, s = -q - r;
  let rq = Math.round(q), rr = Math.round(r); const rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  return key(rq, rr);
}

setArena('fairground');
camera.position.set(0, 12, 22);
screen('menu');
frame();
window.__bf = { get state() { return S; }, get id() { return myId; }, me }; // debug hook: only what this client already knows
