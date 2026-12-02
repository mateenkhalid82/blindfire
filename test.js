// Run: node test.js
import assert from 'node:assert';
import * as L from './public/logic.js';
import { createHost } from './public/host.js';

// Seeded random so the tests are repeatable.
const seeded = (s = 42) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;

assert.strictEqual(L.makeBoard(5).size, 91, 'radius-5 hex board has 91 tiles');

// Shots: hit what's in line, miss what's beside or behind, everyone fires at once.
const p = (id, q, r, angle = 0) => ({ id, q, r, angle, alive: true });
let hits = L.resolveShots([p('a', 0, 0, 0), p('east', 2, 0, Math.PI), p('north', 0, -2, Math.PI / 2), p('west', -2, 0, Math.PI / 2)]);
assert.deepStrictEqual(hits.filter(h => h.shooter === 'a').map(h => h.target), ['east']);
assert.ok(hits.some(h => h.shooter === 'east' && h.target === 'a'));
assert.strictEqual(L.resolveShots([p('x', 0, 0, 0), p('y', 3, 0, Math.PI)]).length, 2, 'mutual hit');
assert.strictEqual(L.resolveShots([p('x', 0, 0, 0), { ...p('dead', 2, 0), alive: false }]).length, 0, 'dead are ignored');
assert.strictEqual(L.resolveShots([p('s1', 1, 1, 0), p('s2', 1, 1, 2)]).length, 2, 'stacked players hit each other');
hits = L.resolveShots([p('a', -3, 0, 0), p('b', 0, 0, 2), p('c', 3, 0, 2)]);
assert.deepStrictEqual(hits.filter(h => h.shooter === 'a').map(h => h.target).sort(), ['b', 'c'], 'one shot can pass through two players');

// Floor patterns: every pattern shrinks the floor down to exactly 7 tiles, never below, never the centre.
for (const pattern of ['ring', 'chunks', 'scatter']) {
  const rng = seeded(7), tiles = L.makeBoard();
  let rounds = 0;
  for (;;) {
    const doomed = L.pickDoomed(tiles, pattern, rng);
    if (!doomed.length) break;
    assert.ok(!doomed.includes('0,0'), `${pattern} never drops the centre`);
    doomed.forEach(k => { assert.ok(tiles.has(k)); tiles.delete(k); });
    assert.ok(++rounds < 40, `${pattern} terminates`);
  }
  assert.strictEqual(tiles.size, L.MIN_TILES, `${pattern} stops at ${L.MIN_TILES} tiles`);
}
assert.strictEqual(L.pickDoomed(L.makeBoard(), 'ring').length, 30, 'ring drops the whole outer ring');

// Bots: always pick a legal tile, never a doomed one (normal/hard), and hard bots find a sitting duck.
const tiles = L.makeBoard(), rng = seeded(3);
const doomed = new Set(L.pickDoomed(tiles, 'ring', rng));
for (const difficulty of L.DIFFICULTIES) for (let i = 0; i < 50; i++) {
  const bot = { q: 4, r: 0 };
  const d = L.botThink(bot, { tiles, doomed, opponents: [{ last: { q: -2, r: 0 } }, { last: null }], difficulty }, rng);
  assert.ok(tiles.has(L.key(d.q, d.r)) && L.dist(d.q - 4, d.r) <= L.MOVE_RANGE, `${difficulty} bot moves legally`);
  assert.ok(Number.isFinite(d.angle));
  if (difficulty !== 'easy') assert.ok(!doomed.has(L.key(d.q, d.r)), `${difficulty} bot avoids doomed tiles`);
}
// An opponent boxed into a corner where only one safe tile is reachable: hard should hit it every time.
const tiny = new Set(['0,0', '1,0', '-1,0', '0,1', '0,-1', '1,-1', '-1,1']);
let aimed = 0, missed = 0;
for (let i = 0; i < 30; i++) {
  const d = L.botThink({ q: -1, r: 0 }, { tiles: tiny, doomed: new Set(['0,0', '0,1', '0,-1', '1,-1', '-1,1']), opponents: [{ last: { q: 1, r: 0 } }], difficulty: 'hard' }, rng);
  if (d.q === 1 && d.r === 0) continue; // bot walked onto the target's tile: point blank, a hit anyway
  if (L.shotHits(d.q, d.r, d.angle, 1, 0)) aimed++; else missed++;
}
assert.ok(aimed > 0 && missed === 0, `hard bot always covers the only safe tile (aimed ${aimed}, missed ${missed})`);

// ---- Match engine (host.js) with a fake clock so a whole match runs instantly ----
const queue = [];
globalThis.setTimeout = (fn, ms) => { const t = { fn, at: (queue.now || 0) + ms }; queue.push(t); return t; };
globalThis.clearTimeout = t => { const i = queue.indexOf(t); if (i >= 0) queue.splice(i, 1); };
const runAll = (limit = 2000) => { while (queue.length && limit--) { queue.sort((a, b) => a.at - b.at); const t = queue.shift(); queue.now = t.at; t.fn(); } };

const inbox = { a: [], b: [] };
const host = createHost({ code: 'TEST', solo: false });
const a = host.join('Alice', m => inbox.a.push(m)), b = host.join('Bob<script>', m => inbox.b.push(m));
const last = who => inbox[who].at(-1).state;
assert.strictEqual(last('b').players.find(p => p.id === b).name, 'Bobscript', 'names are cleaned');
assert.strictEqual(last('a').hostId, a, 'first player hosts');
assert.match(host.handle(b, { t: 'start' }), /Only the host/, 'guests cannot start');
assert.match(host.handle(b, { t: 'settings', bots: 3 }), /Only the host/, 'guests cannot change settings');
assert.strictEqual(host.handle(a, { t: 'settings', bots: 3, difficulty: 'hard', timer: 10, arena: 'frozen' }), null);
assert.deepStrictEqual(last('b').settings, { arena: 'frozen', timer: 10, bots: 3, difficulty: 'hard' });
assert.strictEqual(host.handle(a, { t: 'start' }), null);
let v = last('b');
assert.strictEqual(v.phase, 'aim');
assert.strictEqual(v.players.length, 5, '2 people + 3 bots');
assert.ok(v.players.filter(p => p.id !== b).every(p => p.q === undefined && p.angle === undefined), 'others are hidden while aiming');
const mine = v.players.find(p => p.id === b);
assert.strictEqual(host.handle(b, { t: 'input', q: mine.q + 5, r: mine.r, angle: 1 }), null, 'bad moves are ignored, not errors');
runAll();
const end = last('a');
assert.strictEqual(end.phase, 'lobby', 'match finished and returned to the lobby');
assert.strictEqual(end.players.length, 2, 'bots leave after the match');
assert.ok(inbox.a.some(m => m.state.phase === 'reveal') && inbox.a.some(m => m.state.phase === 'over'), 'went through reveal and the end screen');
host.leave(a);
assert.strictEqual(last('b').hostId, b, 'host passes on when the host leaves');

console.log('all logic and match tests passed');
