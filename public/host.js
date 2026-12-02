// The match engine. Runs in the browser of whoever opened the room (or in your own page for solo play).
// It is the only place that knows where everyone stands; each player gets a view with hidden players removed.
import * as L from './logic.js';

const REVEAL_MS = 6000, OVER_MS = 9000, MAX_ROUNDS = 15, MAX_PLAYERS = 12, MAX_BOTS = 7;
const TIMERS = [10, 15, 20, 30];
const COLORS = ['#d7263d', '#1b998b', '#f4a11d', '#2e5eaa', '#8e44ad', '#e8662a', '#3c8d2f', '#c2185b', '#00838f', '#6d4c41', '#5c6bc0', '#9e9d24'];
const BOT_NAMES = ['Lucky Lou', 'Big Marge', 'Pip', 'Dutch', 'Rosie', 'Hank', 'Tilly', 'Mo', 'Clem', 'Dot'];
const uid = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
export const cleanName = raw => String(raw || '').replace(/[^\p{L}\p{N} _\-']/gu, '').trim().slice(0, 16);

export function createHost({ code, solo }) {
  const players = new Map(); // id -> { id, name, color, bot, send, alive, q, r, homeQ, homeR, angle }
  const room = { code, solo, hostId: null, members: [], settings: { arena: 'fairground', timer: 20, bots: solo ? 3 : 0, difficulty: 'normal' }, g: null, timers: new Set(), closed: false };

  const members = () => room.members.map(id => players.get(id)).filter(Boolean);
  const humans = () => members().filter(p => !p.bot);
  const later = (ms, fn) => { const t = setTimeout(() => { room.timers.delete(t); if (!room.closed) fn(); }, ms); room.timers.add(t); };
  const usedColor = () => { const used = new Set(members().map(p => p.color)); return COLORS.find(c => !used.has(c)) || COLORS[0]; };

  function resetGame() {
    room.g = { phase: 'lobby', round: 0, tiles: L.makeBoard(), doomed: [], deadline: 0, shots: [], hits: [], falls: [], dropped: [], winnerId: null, lastSeen: {}, startCount: 0 };
  }
  resetGame();

  function view(me) {
    const g = room.g, hidden = g.phase === 'aim';
    return {
      code: room.code, solo: room.solo, hostId: room.hostId, settings: { ...room.settings },
      phase: g.phase, round: g.round, deadline: g.deadline, now: Date.now(), moveRange: L.MOVE_RANGE,
      tiles: [...g.tiles], doomed: g.doomed, dropped: g.phase === 'reveal' ? g.dropped : [], me: me.id,
      // While everyone hides, other players' positions and aim never leave the host.
      players: members().map(p => ({
        id: p.id, name: p.name, color: p.color, alive: !!p.alive, bot: !!p.bot,
        ...(!hidden || p === me ? { q: p.q, r: p.r, angle: p.angle } : {}),
        ...(p === me ? { homeQ: p.homeQ, homeR: p.homeR } : {}),
      })),
      shots: g.phase === 'reveal' ? g.shots : [], hits: g.phase === 'reveal' ? g.hits : [],
      falls: g.phase === 'reveal' ? g.falls : [], winnerId: g.winnerId, startCount: g.startCount,
    };
  }

  function broadcast() {
    for (const p of humans()) { try { p.send({ type: 'state', state: view(p) }); } catch { /* a closing connection; its leave() follows */ } }
  }

  function startGame() {
    resetGame();
    const g = room.g, s = room.settings, names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    for (let i = 0; i < s.bots && room.members.length < MAX_PLAYERS; i++) {
      const id = 'bot-' + uid();
      players.set(id, { id, name: names[i % names.length], color: usedColor(), bot: true });
      room.members.push(id);
    }
    const spots = [...g.tiles].filter(k => L.dist(...L.parse(k)) >= 2).sort(() => Math.random() - 0.5);
    members().forEach((p, i) => {
      [p.q, p.r] = L.parse(spots[i % spots.length]);
      p.angle = Math.random() * Math.PI * 2;
      p.alive = true;
    });
    g.startCount = room.members.length;
    startRound();
  }

  function startRound() {
    const g = room.g, s = room.settings;
    g.round++;
    g.phase = 'aim';
    g.shots = []; g.hits = []; g.falls = []; g.dropped = [];
    g.doomed = L.pickDoomed(g.tiles, L.ARENAS[s.arena].pattern);
    for (const p of members()) { p.homeQ = p.q; p.homeR = p.r; }
    const ms = s.timer * 1000;
    g.deadline = Date.now() + ms;
    for (const b of members().filter(p => p.bot && p.alive)) {
      later(ms * (0.25 + Math.random() * 0.6), () => {
        if (g.phase !== 'aim' || !b.alive) return;
        const opponents = members().filter(o => o !== b && o.alive).map(o => ({ last: g.lastSeen[o.id] || null }));
        Object.assign(b, L.botThink({ q: b.homeQ, r: b.homeR }, { tiles: g.tiles, doomed: new Set(g.doomed), opponents, difficulty: s.difficulty }));
      });
    }
    later(ms, resolveRound);
    broadcast();
  }

  function resolveRound() {
    const g = room.g, alive = members().filter(p => p.alive);
    g.shots = alive.map(p => ({ id: p.id, q: p.q, r: p.r, angle: p.angle }));
    for (const p of alive) g.lastSeen[p.id] = { q: p.q, r: p.r };
    g.hits = L.resolveShots(alive);
    for (const h of g.hits) players.get(h.target).alive = false;
    g.dropped = g.doomed;
    const gone = new Set(g.dropped);
    g.dropped.forEach(k => g.tiles.delete(k));
    for (const p of members()) if (p.alive && gone.has(L.key(p.q, p.r))) { p.alive = false; g.falls.push(p.id); }
    g.doomed = [];
    g.phase = 'reveal';
    broadcast();
    later(REVEAL_MS, afterReveal);
  }

  function afterReveal() {
    const g = room.g, left = members().filter(p => p.alive);
    if (left.length > 1 && g.round < MAX_ROUNDS) return startRound();
    g.phase = 'over';
    g.winnerId = left.length === 1 ? left[0].id : null; // null = draw
    broadcast();
    later(OVER_MS, backToLobby);
  }

  function backToLobby() {
    for (const p of members().filter(p => p.bot)) players.delete(p.id);
    room.members = room.members.filter(id => players.has(id));
    for (const p of members()) p.alive = false;
    resetGame();
    broadcast();
  }

  return {
    // Returns the new player's id; throws with a message the joiner can read.
    join(rawName, send) {
      if (room.closed) throw new Error('That room has closed');
      const name = cleanName(rawName);
      if (!name) throw new Error('Pick a name first');
      if (room.members.length >= MAX_PLAYERS) throw new Error('That room is full');
      const id = uid();
      players.set(id, { id, name, color: usedColor(), send, alive: false, q: 0, r: 0, homeQ: 0, homeR: 0, angle: 0 });
      room.members.push(id);
      if (!room.hostId) room.hostId = id;
      broadcast();
      return id;
    },

    leave(id) {
      if (!players.has(id)) return;
      players.delete(id);
      room.members = room.members.filter(m => m !== id);
      if (!humans().length) return this.close();
      if (room.hostId === id) room.hostId = humans()[0].id;
      broadcast();
    },

    // A message from a player. Returns an error message, or null when it went through.
    handle(id, msg) {
      const p = players.get(id);
      if (!p || p.bot || !msg || typeof msg !== 'object') return 'Not in this room';
      const g = room.g, s = room.settings;
      if (msg.t === 'input') {
        if (g.phase !== 'aim' || !p.alive) return null; // late inputs after the bell are simply ignored
        if (Number.isFinite(msg.angle)) p.angle = msg.angle;
        const { q, r } = msg;
        if (Number.isInteger(q) && Number.isInteger(r) && g.tiles.has(L.key(q, r)) && L.dist(q - p.homeQ, r - p.homeR) <= L.MOVE_RANGE) { p.q = q; p.r = r; }
        return null;
      }
      if (room.hostId !== id) return 'Only the host can do that';
      if (g.phase !== 'lobby') return 'Match already running';
      if (msg.t === 'settings') {
        if (L.ARENAS[msg.arena]) s.arena = msg.arena;
        if (TIMERS.includes(msg.timer)) s.timer = msg.timer;
        if (L.DIFFICULTIES.includes(msg.difficulty)) s.difficulty = msg.difficulty;
        if (Number.isInteger(msg.bots)) s.bots = Math.max(0, Math.min(MAX_BOTS, MAX_PLAYERS - humans().length, msg.bots));
        broadcast();
        return null;
      }
      if (msg.t === 'start') {
        if (humans().length + s.bots < 2) return 'Add a bot or wait for a friend';
        startGame();
        return null;
      }
      return 'Unknown request';
    },

    close() {
      room.closed = true;
      room.timers.forEach(clearTimeout);
      room.timers.clear();
    },
  };
}
