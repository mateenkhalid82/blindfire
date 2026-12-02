// Synthesized fairground sound set (Web Audio). Everything is generated live: no audio files.
let ctx, master, dry, reverb, bed = null, arena = 'fairground', volume = 0.8;
const NB = {};

function noise(sec = 1) {
  if (NB[sec]) return NB[sec];
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * sec), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (NB[sec] = b);
}
function impulse(sec, decay) {
  const len = ctx.sampleRate * sec, b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return b;
}

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  ctx = new AudioContext();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4;
  master = ctx.createGain(); master.gain.value = volume;
  master.connect(comp).connect(ctx.destination);
  dry = ctx.createGain(); dry.connect(master);
  reverb = ctx.createConvolver(); reverb.buffer = impulse(2.2, 3.2);
  const wet = ctx.createGain(); wet.gain.value = 0.3; reverb.connect(wet).connect(master);
  setArena(arena);
}

export function setVolume(v) { volume = v; if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }

function out(node, pan = 0, wet = 0.4) {
  const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
  node.connect(p); p.connect(dry);
  const s = ctx.createGain(); s.gain.value = wet; p.connect(s).connect(reverb);
}
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function osc(type, hz, t, dur, peak, { to, pan = 0, wet = 0.4, a = 0.004 } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(hz, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, a, peak, dur); o.connect(g); out(g, pan, wet); o.start(t); o.stop(t + a + dur + 0.05);
}
function hiss(t, dur, peak, { type = 'bandpass', f = 1000, to, q = 1, pan = 0, wet = 0.4, a = 0.002 } = {}) {
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise(3); fl.type = type; fl.Q.value = q; fl.frequency.setValueAtTime(f, t); if (to) fl.frequency.exponentialRampToValueAtTime(to, t + dur);
  env(g, t, a, peak, dur); s.connect(fl).connect(g); out(g, pan, wet); s.start(t); s.stop(t + a + dur + 0.05);
}

// Background bed per arena: a soft crowd murmur and organ at the fair, wind and traffic on the roof, cold wind on the lake.
export function setArena(id) {
  arena = id;
  if (!ctx) return;
  if (bed) { const old = bed; old.g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.4); setTimeout(() => old.nodes.forEach(n => n.stop()), 2500); }
  const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.setTargetAtTime(1, ctx.currentTime, 0.8);
  out(g, 0, 0.6);
  const nodes = [];
  const loopNoise = (type, f, q, vol, lfoHz = 0, lfoAmt = 0) => {
    const s = ctx.createBufferSource(); s.buffer = noise(2); s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const v = ctx.createGain(); v.gain.value = vol;
    if (lfoHz) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = lfoHz; lg.gain.value = lfoAmt; l.connect(lg).connect(fl.frequency); l.start(); nodes.push(l); }
    s.connect(fl).connect(v).connect(g); s.start(); nodes.push(s);
  };
  if (id === 'fairground') {
    loopNoise('bandpass', 700, 0.8, 0.05, 0.3, 200); // distant crowd murmur
    // Wheezy band-organ chord with a slow tremolo.
    const trem = ctx.createGain(); trem.gain.value = 0.012;
    const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 5.5; lg.gain.value = 0.005; l.connect(lg).connect(trem.gain); l.start(); nodes.push(l);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    for (const hz of [196, 246.9, 293.7, 392]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = Math.random() * 10 - 5; o.connect(lp); o.start(); nodes.push(o); }
    lp.connect(trem).connect(g);
  } else if (id === 'rooftop') {
    loopNoise('lowpass', 160, 0.7, 0.18);                 // traffic rumble far below
    loopNoise('bandpass', 500, 2, 0.06, 0.12, 300);       // gusting wind
  } else {
    loopNoise('bandpass', 1400, 4, 0.05, 0.08, 700);      // thin icy wind
    loopNoise('lowpass', 250, 0.5, 0.05);
  }
  bed = { g, nodes };
}

export function click() { if (!ctx) return; const t = ctx.currentTime; osc('square', 1800, t, 0.03, 0.06, { wet: 0.1 }); }

// Woodblock tick for the countdown.
export function tick(urgent = false) {
  if (!ctx) return;
  const t = ctx.currentTime;
  osc('sine', urgent ? 1050 : 800, t, 0.08, urgent ? 0.4 : 0.22, { wet: 0.2 });
  hiss(t, 0.02, 0.15, { f: 2500, q: 3, wet: 0.1 });
}

export function step() {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (arena === 'frozen') { hiss(t, 0.12, 0.25, { f: 4000, q: 1.5 }); osc('sine', 2400, t, 0.05, 0.06, { to: 1800 }); }
  else if (arena === 'rooftop') { hiss(t, 0.08, 0.35, { type: 'lowpass', f: 900 }); osc('sine', 120, t, 0.08, 0.3, { to: 70 }); }
  else { osc('sine', 180, t, 0.12, 0.4, { to: 90, wet: 0.2 }); hiss(t, 0.06, 0.2, { f: 1200, q: 2 }); }
}

// Drumroll into a cymbal crash: the lights come on.
export function reveal() {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (let i = 0; i < 18; i++) { const at = t + i * 0.035; hiss(at, 0.05, 0.08 + i * 0.012, { f: 1800, q: 0.8, wet: 0.2 }); }
  hiss(t + 0.65, 1.8, 0.45, { type: 'highpass', f: 5000, wet: 0.6 });
  osc('sine', 90, t + 0.65, 0.5, 0.7, { to: 45, wet: 0.3 });
}

// Gunshot: supersonic crack, overdriven muzzle blast, low boom, wall echo, then brass casings on the floor.
let drive = null;
function saturator() {
  if (drive) return drive;
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 4); }
  return (drive = curve);
}
export function shot(pan = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + Math.random() * 0.04, v = 0.85 + Math.random() * 0.3; // no two shots identical
  // 1. Crack: a few milliseconds of bright noise.
  hiss(t, 0.008, 1.0 * v, { type: 'highpass', f: 3000, pan, wet: 0.2, a: 0.0005 });
  // 2. Muzzle blast: noise through a falling low-pass, pushed into distortion for punch.
  const s = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain(), sh = ctx.createWaveShaper(), post = ctx.createGain();
  s.buffer = noise(3); lp.type = 'lowpass'; lp.Q.value = 0.8;
  lp.frequency.setValueAtTime(9000, t); lp.frequency.exponentialRampToValueAtTime(260, t + 0.3);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(2.2 * v, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
  sh.curve = saturator(); post.gain.value = 0.55;
  s.connect(lp).connect(g).connect(sh).connect(post); out(post, pan, 0.55); s.start(t); s.stop(t + 0.45);
  // 3. Boom you feel in your chest.
  osc('sine', 160, t, 0.28, 0.95 * v, { to: 38, pan, wet: 0.25, a: 0.001 });
  // 4. Echo slapping back off the arena walls, from the other side.
  hiss(t + 0.12 + Math.random() * 0.03, 0.4, 0.16 * v, { type: 'lowpass', f: 2000, to: 250, pan: -pan * 0.6, wet: 0.9 });
  hiss(t + 0.27, 0.5, 0.07 * v, { type: 'lowpass', f: 1200, to: 200, pan: pan * 0.3, wet: 1 });
  // 5. Spent brass casing bouncing.
  [0.42, 0.53, 0.6, 0.65].forEach((d, i) => osc('sine', rand(3600, 4600) + i * 150, t + d + Math.random() * 0.02, 0.06, 0.035 / (i + 1), { pan, wet: 0.25, a: 0.001 }));
}

// Paint splat + the shooting-gallery bell.
export function hit(pan = 0) {
  if (!ctx) return;
  const t = ctx.currentTime;
  hiss(t, 0.25, 0.6, { type: 'lowpass', f: 3000, to: 300, pan, wet: 0.3 });
  osc('sine', 140, t, 0.2, 0.5, { to: 60, pan, wet: 0.2 });
  for (const [hz, v] of [[1568, 0.22], [2093, 0.14], [3136, 0.05]]) osc('sine', hz, t + 0.05, 1.4, v, { pan, wet: 0.6, a: 0.002 });
  // A small "ooooh" from the crowd: two formant-filtered voices sliding down.
  for (const f0 of [220, 277]) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * 1.2, t + 0.15); o.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + 1.1);
    f.type = 'bandpass'; f.frequency.value = 600; f.Q.value = 4;
    g.gain.setValueAtTime(0.0001, t + 0.15); g.gain.exponentialRampToValueAtTime(0.05, t + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    o.connect(f).connect(g); out(g, 0, 0.8); o.start(t + 0.15); o.stop(t + 1.3);
  }
}

export function crumble() {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (arena === 'frozen') {
    for (let i = 0; i < 10; i++) { const at = t + i * 0.06 + Math.random() * 0.05; osc('square', 3000 + Math.random() * 2000, at, 0.03, 0.08, { to: 800, pan: Math.random() * 2 - 1 }); hiss(at, 0.05, 0.2, { type: 'highpass', f: 3000, pan: Math.random() * 2 - 1 }); }
    hiss(t + 0.2, 1.2, 0.25, { type: 'lowpass', f: 800, to: 200, wet: 0.7 });
  } else if (arena === 'rooftop') {
    for (let i = 0; i < 16; i++) hiss(t + i * 0.05 + Math.random() * 0.04, 0.1, 0.25, { f: rand(400, 1800), q: 3, pan: Math.random() * 2 - 1 });
    hiss(t, 2.6, 0.8, { type: 'lowpass', f: 300, to: 60, a: 0.3, wet: 0.8 });
  } else {
    // Creaking timber, then a crash.
    osc('sawtooth', 90, t, 0.5, 0.08, { to: 140, wet: 0.3 });
    for (let i = 0; i < 8; i++) hiss(t + 0.35 + i * 0.07, 0.12, 0.3, { f: rand(300, 1200), q: 5, pan: Math.random() * 2 - 1 });
    hiss(t + 0.35, 1.6, 0.6, { type: 'lowpass', f: 500, to: 80, wet: 0.7 });
  }
}
const rand = (a, b) => a + Math.random() * (b - a);

export function splash(pan = 0) {
  if (!ctx) return;
  const t = ctx.currentTime;
  hiss(t, 0.5, 0.5, { type: 'lowpass', f: 2500, to: 400, pan, wet: 0.5 });
  for (let i = 0; i < 6; i++) osc('sine', rand(600, 1400), t + 0.05 + i * 0.05, 0.08, 0.06, { to: rand(1400, 2400), pan });
}

export function fall(pan = 0) {
  if (!ctx) return;
  osc('sine', 700, ctx.currentTime, 1.2, 0.15, { to: 120, pan, wet: 0.6 }); // cartoon whistle down
}

// Brass-band win, sad trombone loss.
export function fanfare(win) {
  if (!ctx) return;
  const t = ctx.currentTime, lp = (node) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200; node.connect(f); return f; };
  const notes = win ? [[392, 0], [523, .14], [659, .28], [784, .42], [1047, .62]] : [[392, 0], [370, .45], [349, .9], [330, 1.35]];
  notes.forEach(([hz, at], i) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), last = i === notes.length - 1;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(hz, t + at);
    if (!win && last) o.frequency.linearRampToValueAtTime(hz * 0.92, t + at + 1.2);
    const v = ctx.createOscillator(), vg = ctx.createGain(); v.frequency.value = 5.5; vg.gain.value = win ? 3 : 6; v.connect(vg).connect(o.frequency); v.start(t + at); v.stop(t + at + 2);
    env(g, t + at, 0.03, 0.12, last ? 1.3 : 0.35);
    lp(o).connect(g); out(g, 0, 0.5); o.start(t + at); o.stop(t + at + 2);
  });
}

export function achievement() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [[1319, 0], [1760, 0.12]].forEach(([hz, at]) => osc('sine', hz, t + at, 0.9, 0.2, { wet: 0.6 }));
}
