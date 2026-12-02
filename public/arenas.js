// The three arenas: scenery, floor material, lighting. Each build() returns what game.js needs.
import * as THREE from 'three';

export const ARENA_INFO = {
  fairground: { name: 'The Fairground', rule: 'The outer ring falls every round.', swatch: 'linear-gradient(160deg,#3b2346 0%,#c8372d 55%,#e3a12f 100%)' },
  rooftop: { name: 'Rooftop at Dusk', rule: 'A whole wedge of roof caves in.', swatch: 'linear-gradient(160deg,#2b3a67 0%,#c86b5a 60%,#f3b46b 100%)' },
  frozen: { name: 'Frozen Lake', rule: 'Ice cracks in random patches.', swatch: 'linear-gradient(160deg,#9fb8c8 0%,#e9eef1 60%,#ffffff 100%)' },
};

let maxAniso = 4;
export function setAniso(n) { maxAniso = n; }

export function canvasTex(size, draw, repeat = 1, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat);
  t.anisotropy = maxAniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const rand = (a, b) => a + Math.random() * (b - a);

function skyDome(stops) {
  const tex = canvasTex(32, (g, s) => {
    const gr = g.createLinearGradient(0, 0, 0, s);
    stops.forEach(([at, c]) => gr.addColorStop(at, c));
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
}

function octagon(R) {
  return Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return new THREE.Vector3(Math.cos(a) * R, 0, Math.sin(a) * R); });
}

function lights(group, { hemi, key, keyPos, keyPower, rims }) {
  group.add(new THREE.HemisphereLight(hemi[0], hemi[1], hemi[2]));
  const k = new THREE.SpotLight(key, keyPower, 90, Math.PI / 4.2, 0.55, 1.2);
  k.position.copy(keyPos); k.castShadow = true;
  k.shadow.mapSize.set(2048, 2048); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.03;
  group.add(k, k.target);
  for (const [c, i, p] of rims) { const d = new THREE.DirectionalLight(c, i); d.position.copy(p); group.add(d); }
}

// Wooden post + rail fence shared by the fairground and the lake.
function woodPosts(group, pts, mat, h) {
  for (const p of pts) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, h, 10), mat);
    post.position.set(p.x, h / 2 - 0.55, p.z); post.castShadow = true; group.add(post);
  }
}
function rail(group, a, b, y, r, mat) {
  const len = a.distanceTo(b), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  m.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2); m.lookAt(b.x, y, b.z); m.rotateX(Math.PI / 2); m.castShadow = true;
  group.add(m);
  return m;
}

// ---------------- The Fairground ----------------
function fairground({ CAGE_R }) {
  const group = new THREE.Group(), tick = [];
  group.add(skyDome([[0, '#120d22'], [0.38, '#2c1a3a'], [0.5, '#7a3248'], [0.56, '#d9774a'], [1, '#2a1712']]));
  lights(group, { hemi: ['#ffcf9e', '#2a1a24', 0.55], key: '#ffe2b0', keyPos: new THREE.Vector3(4, 26, 6), keyPower: 1100, rims: [['#ff9a5a', 0.7, new THREE.Vector3(14, 6, 12)], ['#7a8cff', 0.45, new THREE.Vector3(-14, 7, -10)]] });

  const planks = canvasTex(512, (g, s) => {
    g.fillStyle = '#7b4f2c'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 64) {
      g.fillStyle = `hsl(${24 + rand(-4, 4)}, ${45 + rand(-8, 8)}%, ${30 + rand(-5, 6)}%)`; g.fillRect(0, y, s, 62);
      for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(40,22,10,${rand(.05, .25)})`; g.lineWidth = rand(.5, 2); g.beginPath(); const yy = y + rand(4, 58); g.moveTo(0, yy); g.bezierCurveTo(s * .3, yy + rand(-4, 4), s * .7, yy + rand(-4, 4), s, yy + rand(-3, 3)); g.stroke(); }
      g.fillStyle = '#2a170b'; g.fillRect(0, y + 62, s, 2);
      for (const x of [rand(30, 120), rand(300, 470)]) { g.fillStyle = '#3a2412'; g.beginPath(); g.arc(x, y + 10, 3, 0, 7); g.arc(x, y + 52, 3, 0, 7); g.fill(); }
    }
  }, 0.55);
  const tileMaterial = () => new THREE.MeshStandardMaterial({ map: planks, color: new THREE.Color().setHSL(0.07, 0.25, rand(0.8, 1)), roughness: 0.78, metalness: 0 });

  const wood = new THREE.MeshStandardMaterial({ color: '#5b3a22', roughness: 0.8 });
  const pts = octagon(CAGE_R);
  woodPosts(group, pts, wood, 4.8);
  const stripes = canvasTex(256, (g, s) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f1e6cf' : '#b8322a'; g.fillRect(i * s / 8, 0, s / 8, s); } g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, s - 18, s, 18); });
  const bunting = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.9, side: THREE.DoubleSide });
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd27a').multiplyScalar(2.2) });
  const bulbGeo = new THREE.SphereGeometry(0.075, 8, 8);
  pts.forEach((p, i) => {
    const n = pts[(i + 1) % 8], mid = p.clone().add(n).multiplyScalar(0.5), w = p.distanceTo(n);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.1), bunting);
    panel.position.set(mid.x, 0.0, mid.z); panel.lookAt(0, 0, 0); panel.castShadow = panel.receiveShadow = true; group.add(panel);
    rail(group, p, n, 0.58, 0.06, wood);
    // String lights sagging between post tops.
    for (let j = 0; j <= 12; j++) {
      const t = j / 12, b = new THREE.Mesh(bulbGeo, bulbMat);
      b.position.set(p.x + (n.x - p.x) * t, 4.1 - Math.sin(t * Math.PI) * 0.7, p.z + (n.z - p.z) * t);
      group.add(b);
    }
  });
  // Rim the floor sits in.
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(CAGE_R + 0.3, CAGE_R + 0.3, 0.9, 8, 1, true), new THREE.MeshStandardMaterial({ color: '#3b2516', roughness: 0.85, side: THREE.DoubleSide }));
  rim.rotation.y = Math.PI / 8; rim.position.y = -0.75; group.add(rim);

  // Ferris wheel and tents in the distance.
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(9, 0.18, 8, 64), new THREE.MeshStandardMaterial({ color: '#d9d2c3', roughness: .6 })));
  for (let i = 0; i < 12; i++) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 18, 6), new THREE.MeshStandardMaterial({ color: '#cfc6b4' }));
    spoke.rotation.z = (i / 12) * Math.PI; wheel.add(spoke);
    const a = (i / 12) * Math.PI * 2, b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? '#ffd27a' : '#ff6b5a').multiplyScalar(2.5) }));
    b.position.set(Math.cos(a) * 9, Math.sin(a) * 9, 0); wheel.add(b);
  }
  wheel.position.set(-20, 6, -34); wheel.rotation.y = 0.5; group.add(wheel);
  tick.push((dt) => { wheel.rotation.z += dt * 0.08; });
  for (const [x, z, s] of [[24, -26, 1.2], [30, -8, 1], [-30, -10, 0.9], [14, -38, 1.4]]) {
    const tent = new THREE.Group();
    tent.add(new THREE.Mesh(new THREE.CylinderGeometry(3 * s, 3 * s, 2.6 * s, 16, 1, true), bunting));
    const top = new THREE.Mesh(new THREE.ConeGeometry(3.4 * s, 2.6 * s, 16), bunting); top.position.y = 2.6 * s; tent.add(top);
    tent.position.set(x, -1, z); group.add(tent);
  }
  const ground = new THREE.Mesh(new THREE.RingGeometry(CAGE_R + 0.4, 120, 64), new THREE.MeshStandardMaterial({ color: '#2a1d14', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.2; ground.receiveShadow = true; group.add(ground);

  return { group, tileMaterial, fog: ['#2b1c26', 0.018], bg: '#1a1220', update: (dt) => tick.forEach(f => f(dt)), water: null, exposure: 1.05, paint: '#c8372d' };
}

// ---------------- Rooftop at Dusk ----------------
function rooftop({ CAGE_R }) {
  const group = new THREE.Group();
  group.add(skyDome([[0, '#1c2550'], [0.35, '#3d4378'], [0.47, '#c86b5a'], [0.52, '#f3b46b'], [1, '#2b2430']]));
  lights(group, { hemi: ['#ffd8b8', '#22263a', 0.45], key: '#ffc58a', keyPos: new THREE.Vector3(-22, 15, -10), keyPower: 520, rims: [['#5a7bd6', 0.7, new THREE.Vector3(14, 8, 14)], ['#ff8c5a', 0.4, new THREE.Vector3(0, 6, -20)]] });

  const concrete = canvasTex(512, (g, s) => {
    g.fillStyle = '#8e8a84'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 26000; i++) { const v = rand(90, 170); g.fillStyle = `rgba(${v},${v - 4},${v - 10},.25)`; g.fillRect(rand(0, s), rand(0, s), rand(1, 3), rand(1, 3)); }
    for (let i = 0; i < 14; i++) { const gr = g.createRadialGradient(0, 0, 0, 0, 0, rand(20, 90)); gr.addColorStop(0, 'rgba(50,40,30,.22)'); gr.addColorStop(1, 'rgba(50,40,30,0)'); g.save(); g.translate(rand(0, s), rand(0, s)); g.fillStyle = gr; g.fillRect(-100, -100, 200, 200); g.restore(); }
    g.strokeStyle = 'rgba(30,28,26,.5)'; g.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) { g.beginPath(); let x = rand(0, s), y = rand(0, s); g.moveTo(x, y); for (let j = 0; j < 8; j++) { x += rand(-25, 25); y += rand(-25, 25); g.lineTo(x, y); } g.stroke(); }
  }, 0.5);
  const tileMaterial = () => new THREE.MeshStandardMaterial({ map: concrete, color: new THREE.Color().setHSL(0.08, 0.05, rand(0.55, 0.7)), roughness: 0.92, metalness: 0 });

  // Chain-link fence on steel posts.
  const steel = new THREE.MeshStandardMaterial({ color: '#4a4e55', metalness: 0.8, roughness: 0.45 });
  const link = canvasTex(256, (g, s) => { g.strokeStyle = '#d6dadf'; g.lineWidth = 4; for (let i = -s; i < s * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + s, s); g.stroke(); g.beginPath(); g.moveTo(i, s); g.lineTo(i + s, 0); g.stroke(); } }, 1, false);
  const pts = octagon(CAGE_R), w = pts[0].distanceTo(pts[1]), H = 4.6;
  link.repeat.set(w / 1.1, H / 1.1);
  const fence = new THREE.MeshStandardMaterial({ color: '#9aa1a8', alphaMap: link, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.7, roughness: 0.5 });
  pts.forEach((p, i) => {
    const n = pts[(i + 1) % 8], mid = p.clone().add(n).multiplyScalar(0.5);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, H + 0.6, 10), steel); post.position.set(p.x, H / 2 - 0.6, p.z); post.castShadow = true; group.add(post);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, H), fence); panel.position.set(mid.x, H / 2 - 0.6, mid.z); panel.lookAt(0, panel.position.y, 0); panel.castShadow = true; group.add(panel);
    rail(group, new THREE.Vector3(p.x, 0, p.z), new THREE.Vector3(n.x, 0, n.z), H - 0.6, 0.05, steel);
  });
  const parapet = new THREE.Mesh(new THREE.CylinderGeometry(CAGE_R + 0.5, CAGE_R + 0.5, 1.4, 8, 1, true), new THREE.MeshStandardMaterial({ color: '#6f6a63', roughness: 0.95, side: THREE.DoubleSide }));
  parapet.rotation.y = Math.PI / 8; parapet.position.y = -0.95; group.add(parapet);
  // Roof deck around the cage + props.
  const deck = new THREE.Mesh(new THREE.RingGeometry(CAGE_R + 0.5, 24, 8, 1), new THREE.MeshStandardMaterial({ map: concrete, color: '#77736d', roughness: 0.95 }));
  deck.rotation.set(-Math.PI / 2, 0, Math.PI / 8); deck.position.y = -0.6; deck.receiveShadow = true; group.add(deck);
  const tank = new THREE.Group(), wood = new THREE.MeshStandardMaterial({ color: '#6b4a32', roughness: .85 });
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 3.4, 20), wood); barrel.position.y = 4.6; barrel.castShadow = true;
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.2, 1.3, 20), steel); cap.position.y = 6.95;
  tank.add(barrel, cap);
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3, 6), steel); leg.position.set(x, 1.5, z); tank.add(leg); }
  tank.position.set(-15, -0.6, -12); group.add(tank);
  for (const [x, z] of [[15, -10], [17, 4], [-16, 9]]) { const ac = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 1.6), steel); ac.position.set(x, 0.1, z); ac.castShadow = true; group.add(ac); }
  // Skyline with lit windows.
  const windows = canvasTex(128, (g, s) => { g.fillStyle = '#16181f'; g.fillRect(0, 0, s, s); for (let y = 6; y < s; y += 12) for (let x = 6; x < s; x += 10) { if (Math.random() < 0.35) { g.fillStyle = Math.random() < .7 ? '#ffcf7a' : '#bcd7ff'; g.fillRect(x, y, 5, 6); } } });
  for (let i = 0; i < 46; i++) {
    const a = rand(0, Math.PI * 2), r = rand(38, 75), h = rand(30, 70), bw = rand(5, 11);
    const tex = windows.clone(); tex.repeat.set(bw / 8, h / 8); tex.needsUpdate = true;
    const b = new THREE.Mesh(new THREE.BoxGeometry(bw, h, bw), new THREE.MeshStandardMaterial({ color: '#1a1c24', emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.1, roughness: .9 }));
    b.position.set(Math.cos(a) * r, h / 2 - 50 + rand(0, 12), Math.sin(a) * r); group.add(b);
  }
  return { group, tileMaterial, fog: ['#5e4a58', 0.012], bg: '#3a3448', update: () => {}, water: null, exposure: 0.95, paint: '#c8372d' };
}

// ---------------- Frozen Lake ----------------
function frozen({ CAGE_R }) {
  const group = new THREE.Group(), tick = [];
  group.add(skyDome([[0, '#8ea6b8'], [0.45, '#cbd8e1'], [0.55, '#eef2f4'], [1, '#dfe6ea']]));
  lights(group, { hemi: ['#dfeaf5', '#5d7184', 0.5], key: '#fff6ea', keyPos: new THREE.Vector3(10, 22, 12), keyPower: 380, rims: [['#9fd0ff', 0.6, new THREE.Vector3(-14, 6, -12)]] });

  const ice = canvasTex(512, (g, s) => {
    const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, '#d7eef8'); gr.addColorStop(1, '#a9d3e6');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${rand(.05, .2)})`; g.beginPath(); g.ellipse(rand(0, s), rand(0, s), rand(5, 40), rand(2, 10), rand(0, 3), 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 1.4;
    for (let i = 0; i < 9; i++) { g.beginPath(); let x = rand(0, s), y = rand(0, s); g.moveTo(x, y); for (let j = 0; j < 7; j++) { x += rand(-40, 40); y += rand(-40, 40); g.lineTo(x, y); } g.stroke(); }
  }, 0.5);
  const tileMaterial = () => new THREE.MeshStandardMaterial({ map: ice, color: new THREE.Color().setHSL(0.55, 0.45, rand(0.5, 0.62)), roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.88 });

  const water = new THREE.Mesh(new THREE.CircleGeometry(CAGE_R + 0.4, 64), new THREE.MeshStandardMaterial({ color: '#06202e', roughness: 0.05, metalness: 0.5 }));
  water.rotation.x = -Math.PI / 2; water.position.y = -1.1; group.add(water);
  const snow = new THREE.Mesh(new THREE.RingGeometry(CAGE_R + 0.4, 120, 64), new THREE.MeshStandardMaterial({ color: '#d9e1e6', roughness: 0.95 }));
  snow.rotation.x = -Math.PI / 2; snow.position.y = -0.05; snow.receiveShadow = true; group.add(snow);
  const bank = new THREE.Mesh(new THREE.TorusGeometry(CAGE_R + 0.9, 0.7, 10, 64), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 }));
  bank.rotation.x = Math.PI / 2; bank.scale.z = 0.5; bank.position.y = -0.1; group.add(bank);

  const wood = new THREE.MeshStandardMaterial({ color: '#4d3626', roughness: 0.85 }), rope = new THREE.MeshStandardMaterial({ color: '#b89b72', roughness: 1 });
  const pts = octagon(CAGE_R + 0.8);
  woodPosts(group, pts, wood, 2.4);
  pts.forEach((p, i) => { const n = pts[(i + 1) % 8]; rail(group, p, n, 1.1, 0.035, rope); rail(group, p, n, 1.7, 0.035, rope); });

  // Pines.
  const pine = new THREE.MeshStandardMaterial({ color: '#1f3b2e', roughness: 0.9 }), snowCap = new THREE.MeshStandardMaterial({ color: '#f4f7f9', roughness: 0.9 });
  for (let i = 0; i < 40; i++) {
    const a = rand(0, Math.PI * 2), r = rand(15, 55), s = rand(0.8, 1.8), tree = new THREE.Group();
    for (let j = 0; j < 3; j++) {
      const c = new THREE.Mesh(new THREE.ConeGeometry((1.8 - j * 0.45) * s, 2.4 * s, 10), pine); c.position.y = (1.6 + j * 1.3) * s; c.castShadow = true; tree.add(c);
      const cap = new THREE.Mesh(new THREE.ConeGeometry((0.7 - j * 0.15) * s, 0.8 * s, 10), snowCap); cap.position.y = (2.5 + j * 1.3) * s; tree.add(cap);
    }
    tree.position.set(Math.cos(a) * r, -0.1, Math.sin(a) * r); group.add(tree);
  }
  // Falling snow.
  const N = 1500, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) pos.set([rand(-30, 30), rand(0, 30), rand(-30, 30)], i * 3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const flakes = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 0.09, transparent: true, opacity: 0.85, depthWrite: false }));
  group.add(flakes);
  tick.push((dt, t) => {
    for (let i = 0; i < N; i++) {
      pos[i * 3 + 1] -= dt * (1 + (i % 7) * 0.15);
      pos[i * 3] += Math.sin(t + i) * dt * 0.3;
      if (pos[i * 3 + 1] < -1) pos[i * 3 + 1] = 30;
    }
    sg.attributes.position.needsUpdate = true;
  });
  return { group, tileMaterial, fog: ['#c9d5dd', 0.011], bg: '#c9d5dd', update: (dt, t) => tick.forEach(f => f(dt, t)), water: -1.1, exposure: 0.85, paint: '#c8372d' };
}

export function buildArena(id, ctx) {
  return ({ fairground, rooftop, frozen }[id] || fairground)(ctx);
}
