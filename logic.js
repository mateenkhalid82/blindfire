// Pure game rules: hex board, shots, falling floor, bot brains. Used by server.js and test.js.
const SQ3 = Math.sqrt(3);
const RADIUS = 5;      // rings of tiles around the centre
const MIN_TILES = 7;   // the floor never shrinks below this
const HIT_R = 0.6;     // how close a shot must pass a player's centre (tile spacing is ~1.73)
const MOVE_RANGE = 2;  // tiles a player may move from where they started the round

// Each arena drops floor its own way.
const ARENAS = {
  fairground: { pattern: 'ring' },     // the outer ring falls
  rooftop: { pattern: 'chunks' },      // a whole wedge of the edge collapses
  frozen: { pattern: 'scatter' },      // random patches of ice crack anywhere but the centre
};
const DIFFICULTIES = ['easy', 'normal', 'hard'];

const dist = (q, r) => (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
const key = (q, r) => `${q},${r}`;
const parse = k => k.split(',').map(Number);
const toXY = (q, r) => ({ x: SQ3 * (q + r / 2), y: 1.5 * r });
const ringOf = k => dist(...parse(k));

function makeBoard(R = RADIUS) {
  const tiles = new Set();
  for (let q = -R; q <= R; q++)
    for (let r = -R; r <= R; r++) if (dist(q, r) <= R) tiles.add(key(q, r));
  return tiles;
}

// Does a shot from tile (sq,sr) at `angle` hit a player standing on tile (tq,tr)?
function shotHits(sq, sr, angle, tq, tr) {
  if (sq === tq && sr === tr) return true; // point blank: stacking on one tile is never safe
  const o = toXY(sq, sr), p = toXY(tq, tr), vx = p.x - o.x, vy = p.y - o.y;
  const dx = Math.cos(angle), dy = Math.sin(angle);
  return vx * dx + vy * dy > 0 && Math.abs(vx * dy - vy * dx) < HIT_R;
}

// Every alive shooter fires at once. Returns [{shooter, target}].
function resolveShots(players) {
  const alive = players.filter(p => p.alive), hits = [];
  for (const s of alive) for (const t of alive)
    if (t !== s && shotHits(s.q, s.r, s.angle, t.q, t.r)) hits.push({ shooter: s.id, target: t.id });
  return hits;
}

function shuffle(a, rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Which tiles will fall at the end of this round. Announced at the start of the round.
function pickDoomed(tiles, pattern, rng = Math.random) {
  const all = [...tiles], spare = all.length - MIN_TILES;
  if (spare <= 0) return [];
  const max = Math.max(...all.map(ringOf));
  const outerRing = all.filter(k => ringOf(k) === max && max > 1);
  let doomed;
  if (pattern === 'chunks') {
    const a0 = rng() * Math.PI * 2;
    doomed = all.filter(k => {
      if (ringOf(k) < Math.max(2, max - 1)) return false;
      const p = toXY(...parse(k)), d = Math.atan2(p.y, p.x) - a0;
      return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) < Math.PI / 3;
    });
    if (!doomed.length) doomed = outerRing;
  } else if (pattern === 'scatter') {
    doomed = shuffle(all.filter(k => ringOf(k) > 0), rng).slice(0, Math.ceil(all.length * 0.18));
  } else {
    doomed = outerRing;
  }
  return doomed.slice(0, spare);
}

// ---- bots: they only use what a human would know (positions from the last reveal + the doomed tiles) ----
const pick = (a, rng) => a[Math.floor(rng() * a.length)];

// opponents: [{ last: {q,r} | null }]
function botThink(bot, { tiles, doomed, opponents, difficulty }, rng = Math.random) {
  const reach = [...tiles].map(parse).filter(([q, r]) => dist(q - bot.q, r - bot.r) <= MOVE_RANGE);
  const safe = reach.filter(([q, r]) => !doomed.has(key(q, r)));
  let spot;
  if (difficulty === 'easy') {
    const onDoomed = doomed.has(key(bot.q, bot.r));
    spot = (onDoomed && rng() < 0.5) || rng() < 0.25 ? pick(reach, rng) : [bot.q, bot.r];
  } else {
    spot = pick(safe.length ? safe : reach, rng);
  }
  const [q, r] = spot, me = toXY(q, r);
  const known = opponents.filter(o => o.last);
  let angle;
  if (difficulty === 'easy' || !known.length) {
    angle = difficulty === 'easy' ? rng() * Math.PI * 2 : Math.atan2(-me.y, -me.x) + (rng() - 0.5) * 1.2;
  } else if (difficulty === 'normal') {
    const { last } = pick(known, rng), t = toXY(last.q, last.r);
    angle = Math.atan2(t.y - me.y, t.x - me.x) + (rng() - 0.5) * 0.5;
  } else {
    // Hard: every tile each opponent could have moved to (and wouldn't be foolish to stand on), then the
    // angle that covers the largest share of those possibilities.
    const cands = known.map(o => {
      const c = [...tiles].map(parse).filter(([a, b]) => dist(a - o.last.q, b - o.last.r) <= MOVE_RANGE && !doomed.has(key(a, b)));
      return c.length ? c : [[o.last.q, o.last.r]];
    });
    let best = -1;
    for (let i = 0; i < 144; i++) {
      const a = (i / 144) * Math.PI * 2;
      let score = 0;
      for (const c of cands) score += c.filter(([tq, tr]) => !(tq === q && tr === r) && shotHits(q, r, a, tq, tr)).length / c.length;
      if (score > best + 1e-9 || (Math.abs(score - best) < 1e-9 && rng() < 0.3)) { best = Math.max(best, score); angle = a; }
    }
  }
  return { q, r, angle };
}

module.exports = { RADIUS, MOVE_RANGE, MIN_TILES, ARENAS, DIFFICULTIES, dist, key, parse, toXY, makeBoard, shotHits, resolveShots, pickDoomed, botThink };
