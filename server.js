// Blindfire game server. No dependencies: node server.js, then open http://localhost:3000
// Server -> browser: Server-Sent Events (/events). Browser -> server: small JSON POSTs.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const L = require('./logic');

const PORT = Number(process.env.PORT) || 3000;
const REVEAL_MS = 6000, OVER_MS = 9000, MAX_ROUNDS = 15, MAX_PLAYERS = 12, MAX_BOTS = 7, MAX_ROOMS = 200;
const joinsByIp = new Map(); // ip -> recent join times, for a simple rate limit on a public server
setInterval(() => joinsByIp.clear(), 10 * 60000).unref(); // keep it from growing forever
const TIMERS = [10, 15, 20, 30];
const COLORS = ['#d7263d', '#1b998b', '#f4a11d', '#2e5eaa', '#8e44ad', '#e8662a', '#3c8d2f', '#c2185b', '#00838f', '#6d4c41', '#5c6bc0', '#9e9d24'];
const BOT_NAMES = ['Lucky Lou', 'Big Marge', 'Pip', 'Dutch', 'Rosie', 'Hank', 'Tilly', 'Mo', 'Clem', 'Dot'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

const rooms = new Map();   // code -> room
const players = new Map(); // id -> player (humans and bots)

function newRoom(solo) {
  let code;
  do code = Array.from({ length: 4 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join(''); while (rooms.has(code));
  const room = { code, solo, hostId: null, members: [], settings: { arena: 'fairground', timer: 20, bots: solo ? 3 : 0, difficulty: 'normal' }, g: null, timers: new Set() };
  resetGame(room);
  rooms.set(code, room);
  return room;
}

function resetGame(room) {
  room.g = { phase: 'lobby', round: 0, tiles: L.makeBoard(), doomed: [], deadline: 0, shots: [], hits: [], falls: [], dropped: [], winnerId: null, lastSeen: {}, startCount: 0 };
}

function later(room, ms, fn) {
  const t = setTimeout(() => { room.timers.delete(t); fn(); }, ms);
  room.timers.add(t);
}
function clearTimers(room) { room.timers.forEach(clearTimeout); room.timers.clear(); }

const members = room => room.members.map(id => players.get(id)).filter(Boolean);
const humans = room => members(room).filter(p => !p.bot);

function view(room, me) {
  const g = room.g, hidden = g.phase === 'aim';
  return {
    code: room.code, solo: room.solo, hostId: room.hostId, settings: room.settings,
    phase: g.phase, round: g.round, deadline: g.deadline, now: Date.now(), moveRange: L.MOVE_RANGE,
    tiles: [...g.tiles], doomed: g.doomed, dropped: g.phase === 'reveal' ? g.dropped : [], me: me.id,
    // During aiming, other players' positions and angles never leave the server.
    players: members(room).map(p => ({
      id: p.id, name: p.name, color: p.color, alive: p.alive, bot: !!p.bot,
      ...(!hidden || p === me ? { q: p.q, r: p.r, angle: p.angle } : {}),
      ...(p === me ? { homeQ: p.homeQ, homeR: p.homeR } : {}),
    })),
    shots: g.phase === 'reveal' ? g.shots : [], hits: g.phase === 'reveal' ? g.hits : [],
    falls: g.phase === 'reveal' ? g.falls : [], winnerId: g.winnerId, startCount: g.startCount,
  };
}

function broadcast(room) {
  for (const p of humans(room)) if (p.res) p.res.write(`data: ${JSON.stringify(view(room, p))}\n\n`);
}

function usedColor(room) { const used = new Set(members(room).map(p => p.color)); return COLORS.find(c => !used.has(c)) || COLORS[0]; }

function startGame(room) {
  resetGame(room);
  const g = room.g, s = room.settings;
  const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
  for (let i = 0; i < s.bots && room.members.length < MAX_PLAYERS; i++) {
    const id = 'bot-' + crypto.randomUUID();
    players.set(id, { id, name: names[i % names.length], color: usedColor(room), bot: true, room: room.code });
    room.members.push(id);
  }
  const spots = [...g.tiles].filter(k => L.dist(...L.parse(k)) >= 2).sort(() => Math.random() - 0.5);
  members(room).forEach((p, i) => {
    [p.q, p.r] = L.parse(spots[i % spots.length]);
    p.angle = Math.random() * Math.PI * 2;
    p.alive = true;
  });
  g.startCount = room.members.length;
  startRound(room);
}

function startRound(room) {
  const g = room.g, s = room.settings;
  g.round++;
  g.phase = 'aim';
  g.shots = []; g.hits = []; g.falls = []; g.dropped = [];
  g.doomed = L.pickDoomed(g.tiles, L.ARENAS[s.arena].pattern);
  for (const p of members(room)) { p.homeQ = p.q; p.homeR = p.r; }
  const ms = s.timer * 1000;
  g.deadline = Date.now() + ms;
  for (const b of members(room).filter(p => p.bot && p.alive)) {
    later(room, ms * (0.25 + Math.random() * 0.6), () => {
      if (g.phase !== 'aim' || !b.alive) return;
      const opponents = members(room).filter(o => o !== b && o.alive).map(o => ({ last: g.lastSeen[o.id] || null }));
      Object.assign(b, L.botThink({ q: b.homeQ, r: b.homeR }, { tiles: g.tiles, doomed: new Set(g.doomed), opponents, difficulty: s.difficulty }));
    });
  }
  later(room, ms, () => resolveRound(room));
  broadcast(room);
}

function resolveRound(room) {
  const g = room.g, alive = members(room).filter(p => p.alive);
  g.shots = alive.map(p => ({ id: p.id, q: p.q, r: p.r, angle: p.angle }));
  for (const p of alive) g.lastSeen[p.id] = { q: p.q, r: p.r };
  g.hits = L.resolveShots(alive);
  for (const h of g.hits) players.get(h.target).alive = false;
  g.dropped = g.doomed;
  const gone = new Set(g.dropped);
  g.dropped.forEach(k => g.tiles.delete(k));
  for (const p of members(room)) if (p.alive && gone.has(L.key(p.q, p.r))) { p.alive = false; g.falls.push(p.id); }
  g.doomed = [];
  g.phase = 'reveal';
  broadcast(room);
  later(room, REVEAL_MS, () => afterReveal(room));
}

function afterReveal(room) {
  const g = room.g, left = members(room).filter(p => p.alive);
  if (left.length > 1 && g.round < MAX_ROUNDS) return startRound(room);
  g.phase = 'over';
  g.winnerId = left.length === 1 ? left[0].id : null; // null = draw
  broadcast(room);
  later(room, OVER_MS, () => backToLobby(room));
}

function backToLobby(room) {
  for (const p of members(room).filter(p => p.bot)) players.delete(p.id);
  room.members = room.members.filter(id => players.has(id));
  for (const p of members(room)) p.alive = false;
  resetGame(room);
  broadcast(room);
}

function removePlayer(id) {
  const p = players.get(id);
  if (!p) return;
  players.delete(id);
  const room = rooms.get(p.room);
  if (!room) return;
  room.members = room.members.filter(m => m !== id);
  if (!humans(room).length) {
    clearTimers(room);
    for (const b of room.members) players.delete(b);
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === id) room.hostId = humans(room)[0].id;
  broadcast(room);
}

// ---- HTTP ----
const STATIC = {
  '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/game.js': ['game.js', 'text/javascript'],
  '/sfx.js': ['sfx.js', 'text/javascript'], '/arenas.js': ['arenas.js', 'text/javascript'], '/challenges.js': ['challenges.js', 'text/javascript'],
};

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', c => { body += c; if (body.length > 2048) { reject(new Error('too big')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch (e) { reject(e); } });
  });
}

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };

function roomOf(id) { const p = players.get(id); return p && !p.bot ? [p, rooms.get(p.room)] : [null, null]; }

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && STATIC[url.pathname]) {
      const [file, type] = STATIC[url.pathname];
      res.writeHead(200, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-cache' });
      return fs.createReadStream(path.join(__dirname, 'public', file)).pipe(res);
    }
    if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (req.method === 'GET' && url.pathname === '/events') {
      const [p, room] = roomOf(url.searchParams.get('id'));
      if (!p || !room) return send(res, 404, { error: 'unknown player' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' }); // proxies must not buffer live updates
      if (p.res) p.res.end();
      p.res = res;
      res.write(`data: ${JSON.stringify(view(room, p))}\n\n`);
      const ping = setInterval(() => res.write(': ping\n\n'), 15000);
      res.on('close', () => { clearInterval(ping); if (p.res === res) removePlayer(p.id); });
      return;
    }
    if (req.method !== 'POST') return send(res, 404, { error: 'not found' });
    const body = await readJson(req);

    if (url.pathname === '/join') {
      const name = String(body.name || '').replace(/[^\p{L}\p{N} _\-']/gu, '').trim().slice(0, 16);
      if (!name) return send(res, 400, { error: 'Pick a name first' });
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
      const recent = (joinsByIp.get(ip) || []).filter(at => Date.now() - at < 60000);
      if (recent.length >= 20) return send(res, 429, { error: 'Slow down a little, then try again' });
      joinsByIp.set(ip, [...recent, Date.now()]);
      if (body.mode !== 'join' && rooms.size >= MAX_ROOMS) return send(res, 503, { error: 'The fair is packed right now. Try again soon' });
      let room;
      if (body.mode === 'solo') room = newRoom(true);
      else if (body.mode === 'create') room = newRoom(false);
      else {
        room = rooms.get(String(body.code || '').toUpperCase().trim());
        if (!room || room.solo) return send(res, 404, { error: 'No room with that code' });
        if (room.members.length >= MAX_PLAYERS) return send(res, 403, { error: 'That room is full' });
      }
      const id = crypto.randomUUID();
      players.set(id, { id, name, color: usedColor(room), room: room.code, alive: false, q: 0, r: 0, homeQ: 0, homeR: 0, angle: 0, res: null });
      room.members.push(id);
      if (!room.hostId) room.hostId = id;
      later(room, 10000, () => { const p = players.get(id); if (p && !p.res) removePlayer(id); }); // joined but never connected
      return send(res, 200, { id, code: room.code });
    }

    const [p, room] = roomOf(body.id);
    if (!p || !room) return send(res, 404, { error: 'Not in a room' });

    if (url.pathname === '/settings') {
      if (room.hostId !== p.id) return send(res, 403, { error: 'Only the host can change the match' });
      if (room.g.phase !== 'lobby') return send(res, 409, { error: 'Match already running' });
      const s = room.settings;
      if (L.ARENAS[body.arena]) s.arena = body.arena;
      if (TIMERS.includes(body.timer)) s.timer = body.timer;
      if (L.DIFFICULTIES.includes(body.difficulty)) s.difficulty = body.difficulty;
      if (Number.isInteger(body.bots)) s.bots = Math.max(0, Math.min(MAX_BOTS, MAX_PLAYERS - humans(room).length, body.bots));
      broadcast(room);
      return send(res, 200, { settings: s });
    }
    if (url.pathname === '/start') {
      if (room.hostId !== p.id) return send(res, 403, { error: 'Only the host can start' });
      if (room.g.phase !== 'lobby') return send(res, 409, { error: 'Match already running' });
      if (humans(room).length + room.settings.bots < 2) return send(res, 409, { error: 'Add a bot or wait for a friend' });
      startGame(room);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/input') {
      const g = room.g;
      if (g.phase !== 'aim' || !p.alive) return send(res, 409, { error: 'not aiming' });
      if (Number.isFinite(body.angle)) p.angle = body.angle;
      const { q, r } = body;
      if (Number.isInteger(q) && Number.isInteger(r) && g.tiles.has(L.key(q, r)) && L.dist(q - p.homeQ, r - p.homeR) <= L.MOVE_RANGE) { p.q = q; p.r = r; }
      return send(res, 200, { q: p.q, r: p.r });
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, 400, { error: 'bad request' });
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Blindfire running on http://localhost:${PORT}`);
  for (const nets of Object.values(os.networkInterfaces()))
    for (const n of nets || []) if (n.family === 'IPv4' && !n.internal) console.log(`Friends on your Wi-Fi: http://${n.address}:${PORT}`);
});
