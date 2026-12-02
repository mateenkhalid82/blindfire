// How players reach the match engine (host.js).
// solo:   the engine runs in this page.
// create: the engine runs in this page and friends connect to it peer-to-peer (PeerJS, global `Peer`).
// join:   this page connects to the room creator's page by room code.
import { createHost } from './host.js';

const PREFIX = 'blindfire-mk82-v1-'; // namespaces our room codes on the shared PeerJS server
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const randomCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const PEER_OPTS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };

function openPeer(id) {
  return new Promise((resolve, reject) => {
    if (typeof Peer === 'undefined') return reject(new Error('Could not load the connection library. Check your internet.'));
    const peer = id ? new Peer(id, PEER_OPTS) : new Peer(PEER_OPTS);
    const fail = e => { peer.destroy(); reject(e); };
    peer.once('open', () => { peer.off('error', fail); resolve(peer); });
    peer.once('error', fail);
  });
}

// Start a session. onMsg receives { type: 'state', state } | { type: 'error', msg } | { type: 'closed', msg }.
// Resolves to { send(msg), leave() }.
export async function start(mode, name, code, onMsg) {
  if (mode === 'solo') {
    const host = createHost({ code: 'SOLO', solo: true });
    const id = host.join(name, onMsg);
    return {
      send: msg => { const err = host.handle(id, msg); if (err) onMsg({ type: 'error', msg: err }); },
      leave: () => host.close(),
    };
  }

  if (mode === 'create') {
    let peer, roomCode;
    for (let tries = 0; !peer; tries++) {
      roomCode = randomCode();
      try { peer = await openPeer(PREFIX + roomCode); } catch (e) {
        if (e.type !== 'unavailable-id' || tries > 5) throw new Error(e.type === 'unavailable-id' ? 'Could not open a room, try again' : 'Could not reach the connection service. Check your internet.');
      }
    }
    const host = createHost({ code: roomCode, solo: false });
    const myId = host.join(name, onMsg);
    peer.on('disconnected', () => { if (!peer.destroyed) peer.reconnect(); }); // keep the code reachable for late joiners
    peer.on('connection', conn => {
      let pid = null;
      conn.on('data', d => {
        if (!pid) {
          if (!d || d.t !== 'hello') return;
          try {
            pid = host.join(d.name, m => { if (conn.open) conn.send(m); });
          } catch (e) { conn.send({ type: 'error', msg: e.message }); setTimeout(() => conn.close(), 500); }
          return;
        }
        const err = host.handle(pid, d);
        if (err && conn.open) conn.send({ type: 'error', msg: err });
      });
      conn.on('close', () => { if (pid) host.leave(pid); pid = null; });
      conn.on('error', () => { if (pid) host.leave(pid); pid = null; });
    });
    return {
      send: msg => { const err = host.handle(myId, msg); if (err) onMsg({ type: 'error', msg: err }); },
      leave: () => { host.close(); peer.destroy(); },
    };
  }

  // join
  const target = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (target.length !== 4) throw new Error('Room codes are 4 letters');
  const peer = await openPeer(null).catch(() => { throw new Error('Could not reach the connection service. Check your internet.'); });
  const conn = await new Promise((resolve, reject) => {
    const c = peer.connect(PREFIX + target, { reliable: true, serialization: 'json' });
    const timer = setTimeout(() => reject(new Error('Could not reach that room. Check the code, or the host’s network may block direct connections.')), 12000);
    peer.once('error', e => { clearTimeout(timer); reject(new Error(e.type === 'peer-unavailable' ? 'No room with that code' : 'Connection failed, try again')); });
    c.once('open', () => { clearTimeout(timer); resolve(c); });
  }).catch(e => { peer.destroy(); throw e; });

  let leaving = false;
  conn.on('data', d => onMsg(d));
  conn.on('close', () => { if (!leaving) onMsg({ type: 'closed', msg: 'The host closed the room.' }); });
  conn.send({ t: 'hello', name });
  return {
    send: msg => { if (conn.open) conn.send(msg); },
    leave: () => { leaving = true; peer.destroy(); },
  };
}
