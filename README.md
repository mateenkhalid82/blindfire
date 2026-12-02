---
title: Blindfire
emoji: 🎯
colorFrom: red
colorTo: yellow
sdk: docker
app_port: 7860
pinned: false
short_description: Multiplayer shooting gallery where nobody can see
---

# Blindfire

A multiplayer browser shooting gallery where nobody can see. Hide, aim blind, and when the lights come on everyone fires at once. Tiles marked with a red X fall away. Last one standing wins.

- Solo against bots (Easy, Normal, Hard), or friends in a room with a 4-letter code
- 3 arenas: The Fairground, Rooftop at Dusk, Frozen Lake (each drops the floor differently)
- 12 challenges, saved in each player's browser
- No dependencies: plain Node.js (version 20 or newer)

## Play on your own computer

```
node server.js
```

Open http://localhost:3000. Friends on the same Wi-Fi open the "Friends on your Wi-Fi" address the server prints.

## Put it online (free, 24/7 website)

You do steps 1 and 2 once. They need accounts in your name, so nobody can do them for you.

### 1. Put the code on GitHub

1. Sign up at https://github.com (free).
2. Click **New repository**, name it `blindfire`, choose **Public**, and click **Create repository**.
3. On the new repository page, click **uploading an existing file**.
4. Drag in **everything inside this folder** (`server.js`, `logic.js`, `test.js`, `package.json`, `render.yaml`, `README.md`, `.gitignore` and the `public` folder), then click **Commit changes**.

### 2. Turn it into a website on Render

1. Sign up at https://render.com using **Sign in with GitHub**.
2. Click **New +**, then **Web Service**, and pick the `blindfire` repository.
3. Check the settings: Runtime **Node**, Build Command `npm install`, Start Command `npm start`, Instance Type **Free**.
4. Click **Create Web Service** and wait for "Live" (a few minutes).
5. Your game is at the address Render shows, like `https://blindfire-xxxx.onrender.com`.

### 3. Play with friends

Send friends the link. One person clicks **Play with friends**, then **Open a new room**, and shares the 4-letter code. Everyone else enters the code and joins.

## Good to know

- **Free servers nap.** After 15 minutes with nobody playing, Render puts the game to sleep. The next visit wakes it in about 30 to 60 seconds.
- **Restarts end matches.** When Render restarts or redeploys, open rooms close and players rejoin. Challenge progress is safe because it lives in each browser.
- **Updating the game:** upload the changed files to the GitHub repository again. Render rebuilds the site by itself.
- **Limits:** 12 players per room, 200 rooms at once, and 20 joins per minute from one address.

## Run the rule tests

```
node test.js
```
