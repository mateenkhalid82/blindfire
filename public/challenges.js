// Challenges + lifetime stats, saved in this browser (localStorage).
const KEY = 'blindfire.progress.v1';

export const CHALLENGES = [
  { id: 'first', title: 'First Blood', desc: 'Hit an opponent.', target: 1, stat: 'hits' },
  { id: 'win', title: 'Top of the Bill', desc: 'Win a match.', target: 1, stat: 'wins' },
  { id: 'regular', title: 'Regular', desc: 'Play 10 matches.', target: 10, stat: 'matches' },
  { id: 'marksman', title: 'Marksman', desc: 'Land 25 hits in total.', target: 25, stat: 'hits' },
  { id: 'survivor', title: 'Survivor', desc: 'Survive 5 rounds in one match.', target: 5, stat: 'bestRounds' },
  { id: 'longshot', title: 'Long Shot', desc: 'Hit someone 8 or more tiles away.', target: 1, stat: 'longshots' },
  { id: 'twobirds', title: 'Two Birds', desc: 'Hit two players with a single shot.', target: 1, stat: 'doubles' },
  { id: 'statue', title: 'Statue', desc: 'Win a match without moving once.', target: 1, stat: 'statueWins' },
  { id: 'ringmaster', title: 'Ringmaster', desc: 'Win against Hard bots.', target: 1, stat: 'hardWins' },
  { id: 'crowd', title: 'Crowd Favourite', desc: 'Win a match with 5 or more opponents.', target: 1, stat: 'bigWins' },
  { id: 'tour', title: 'Grand Tour', desc: 'Win on all three arenas.', target: 3, stat: 'arenaWins' },
  { id: 'lasttile', title: 'Last Tile Standing', desc: 'Win once the floor is down to 7 tiles.', target: 1, stat: 'tinyWins' },
];

const blank = () => ({ matches: 0, wins: 0, hits: 0, falls: 0, bestRounds: 0, longshots: 0, doubles: 0, statueWins: 0, hardWins: 0, bigWins: 0, tinyWins: 0, arenas: {}, done: {} });

export function load() {
  try { return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return blank(); }
}
function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode: progress just won't persist */ } }

const value = (p, c) => c.stat === 'arenaWins' ? Object.keys(p.arenas).length : p[c.stat] || 0;
export const progressOf = (p, c) => Math.min(c.target, value(p, c));

// Apply a change, return the challenges it newly completed.
function update(fn) {
  const p = load();
  fn(p);
  const fresh = CHALLENGES.filter(c => !p.done[c.id] && value(p, c) >= c.target);
  fresh.forEach(c => { p.done[c.id] = Date.now(); });
  save(p);
  return fresh;
}

// One reveal, from my point of view. Pure counts; game.js works out who hit whom.
export function recordReveal({ hits, longshots, doubles, fell }) {
  return update(p => { p.hits += hits; p.longshots += longshots; p.doubles += doubles; p.falls += fell ? 1 : 0; });
}

export function recordMatch({ won, roundsSurvived, moved, difficulty, bots, opponents, arena, tilesLeft }) {
  return update(p => {
    p.matches++;
    p.bestRounds = Math.max(p.bestRounds, roundsSurvived);
    if (!won) return;
    p.wins++;
    if (!moved) p.statueWins++;
    if (difficulty === 'hard' && bots > 0) p.hardWins++;
    if (opponents >= 5) p.bigWins++;
    if (tilesLeft <= 7) p.tinyWins++;
    p.arenas[arena] = (p.arenas[arena] || 0) + 1;
  });
}
