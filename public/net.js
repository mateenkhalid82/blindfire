// How players reach the match engine (host.js).
// solo:   the engine runs in this page.
// create: the engine runs in this page; friends connect peer-to-peer through Trystero, which finds peers via
//         several public Nostr relays at once, so one relay being down doesn't stop rooms.
// join:   this page connects to the room creator's page by room code.
import { createHost } from './host.js';

const TRYSTERO = 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm';
const APP_ID = 'blindfire-mk82-v2';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const randomCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');

async function openRoom(code) {
  // Loaded only for online play, so solo still works if the CDN or relays are unreachable.
  const { joinRoom } = await import(TRYSTERO).catch(() => { throw new Error('Could not load the connection library. Check your internet.'); });
  // identity 'none': every tab is its own player (the default would merge tabs of one browser into one user).
  const room = joinRoom({ appId: APP_ID, identity: 'none', relayConfig: { redundancy: 5, warnOnRelayFailure: false } }, code);
  const action = room.makeAction('m');
  return { room, send: (data, peerId) => action.send(data, { target: peerId }).catch(() => {}), onMessage: fn => action.onMessage(fn) };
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
    // shortcut: a fresh random code is assumed free (331,776 codes); add a "room taken" check if rooms get busy.
    const roomCode = randomCode();
    const net = await openRoom(roomCode);
    const host = createHost({ code: roomCode, solo: false });
    const myId = host.join(name, onMsg);
    const byPeer = new Map(); // peerId -> player id in the engine
    net.room.onPeerJoin(({ peerId }) => net.send({ type: 'host' }, peerId)); // tell newcomers who runs the room
    net.onMessage((d, { peerId }) => {
      if (!d || typeof d !== 'object') return;
      if (!byPeer.has(peerId)) {
        if (d.t !== 'hello') return;
        try { byPeer.set(peerId, host.join(d.name, m => net.send(m, peerId))); } catch (e) { net.send({ type: 'error', msg: e.message }, peerId); }
        return;
      }
      const err = host.handle(byPeer.get(peerId), d);
      if (err) net.send({ type: 'error', msg: err }, peerId);
    });
    net.room.onPeerLeave(({ peerId }) => { if (byPeer.has(peerId)) host.leave(byPeer.get(peerId)); byPeer.delete(peerId); });
    return {
      send: msg => { const err = host.handle(myId, msg); if (err) onMsg({ type: 'error', msg: err }); },
      leave: () => { host.close(); net.room.leave(); },
    };
  }

  // join
  const target = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (target.length !== 4) throw new Error('Room codes are 4 letters');
  const net = await openRoom(target);
  let hostPeer = null, leaving = false;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { net.room.leave(); reject(new Error('No room with that code, or the host can’t be reached. Check the code and try again.')); }, 20000);
    net.onMessage((d, { peerId }) => {
      if (!hostPeer && d && d.type === 'host') {
        hostPeer = peerId; clearTimeout(timer);
        net.send({ t: 'hello', name }, hostPeer);
        resolve();
        return;
      }
      if (peerId === hostPeer) onMsg(d); // other guests are in the mesh too; only the host speaks for the room
    });
  });
  net.room.onPeerLeave(({ peerId }) => { if (peerId === hostPeer && !leaving) onMsg({ type: 'closed', msg: 'The host closed the room.' }); });
  return {
    send: msg => net.send(msg, hostPeer),
    leave: () => { leaving = true; net.room.leave(); },
  };
}
