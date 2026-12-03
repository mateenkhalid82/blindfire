# Blindfire

A multiplayer browser shooting gallery where nobody can see. Hide, aim blind, and when the lights come on everyone fires at once. Tiles marked with a red X fall away. Last one standing wins.

**Play:** https://mateenkhalid82.github.io/blindfire/

- Solo against bots (Easy, Normal, Hard), or friends in a room with a 4-letter code
- 3 arenas: The Fairground, Rooftop at Dusk, Frozen Lake (each drops the floor differently)
- 12 challenges, saved in each player's browser

## How the online play works

The site is a plain static website on GitHub Pages: free, no server to pay for.

- **Solo:** the whole match runs in your own browser.
- **With friends:** whoever clicks **Open a new room** runs the match in their browser. Friends type the room code and connect straight to that browser, peer-to-peer. Trystero finds peers through several free public relays at once, so one relay going down does not stop rooms.

Good to know:

- The person who opened the room must **keep that tab open** while you play. If they close it, the room ends. If their tab is in the background the match can stall, so keep it in front.
- Most home and mobile networks connect fine. A few strict networks (some offices, schools or mobile carriers) block direct connections; if a friend can't join, try another network.
- The host's browser holds everyone's real positions, so the host could peek with developer tools. Play with people you trust.

## Updating the live site

Every push to the `main` branch runs the tests and republishes the site automatically (see `.github/workflows/pages.yml`). It takes about a minute.

## Play or test on your own computer

```
node server.js
```

Open http://localhost:3000. Run the tests with `node test.js`.

## Files

- `public/` is the whole website: `index.html`, `style.css`, `game.js` (3D and screens), `host.js` (the match engine), `net.js` (connections), `logic.js` (rules and bots), `arenas.js`, `sfx.js`, `challenges.js`
- `test.js` tests the rules, bots and a full match
- `server.js` serves `public/` for local testing only
