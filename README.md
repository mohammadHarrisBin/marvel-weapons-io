# Armory Yard

A real-time multiplayer .io weapons arena in the browser. One big open arena, six legendary weapons in your pocket, AI bots that fill the yard so you always have someone to fight, and glowing lightning pickups that speed up your next move. Open a link, type a name, and fight friends on phone or desktop.

Built with Vite, React, TypeScript, Three.js and a Node WebSocket server. Every 3D model is built from simple shapes and every sound is synthesized with the Web Audio API. There are no image, model or audio files.

## Play now

**Live:** https://marvel-weapons-io.onrender.com/

The game runs on Render's free plan with HTTPS and WebSockets (`wss://marvel-weapons-io.onrender.com/ws`). The free plan sleeps after 15 minutes without visitors, so the first open can take 30 to 60 seconds. Add `?room=your-room` to the link to open a private room.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/mohammadHarrisBin/marvel-weapons-io)

To host your own copy, click the button above, sign in with GitHub, and apply the blueprint in [`render.yaml`](render.yaml).

## Screenshots

| Join screen | Open arena: bots, pickups, minimap, 1v1 |
| --- | --- |
| ![Join screen](docs/screenshots/entry-desktop.png) | ![Open arena with bots, lightning pickups and minimap](docs/screenshots/arena-live.png) |

| Phone: open arena | Phone: shield, BLOCK and respawn |
| --- | --- |
| ![Phone with minimap and six-weapon dock](docs/screenshots/arena-phone.png) | ![Phone combat with shield and BLOCK](docs/screenshots/arena-phone-shield.png) |

## What is in the game

- **Shared real-time arena.** Everyone in a room fights in the same 3D arena. Names and health bars float above fighters. Snapshots stream at 20 Hz from an authoritative 30 Hz server loop.
- **Smooth movement on phone data.** Your own fighter is predicted on the client, so your input moves you at once and the server never yanks you back: its small position acks only ease a correction over the next few frames. Other fighters are interpolated between snapshots. Input is sent at a steady 20 Hz with sequence numbers, and snapshots are compact: each fighter is a short tuple and slow fields (name, weapon, kills, deaths, score) are sent only when they change. Cooldowns, swap pause and respawn timer go to each human separately. A 150 ms round trip with 10% input loss still walks smoothly (checked in the test suite).
- **A big open world.** The arena is 152 × 152 units (double each side of round 3, four times the floor area). The middle is a wide open forge plaza (at least 16 units across, with eight clear units around the forge itself) and four landmark zones sit far apart: the Asgard Spire at 58 units north, the Xandar Ruins at 56 east, the Vibranium Pit at 56 west and the Portal Bazaar at 58 south. Gate walls leave 12-unit openings and the ruin walls leave 28-unit gaps. Pillars, broken ruins, walls, crates and crystals give cover and block ranged attacks, so you can break line of sight and pick your fights.
- **No more stuck or blocked movement.** The player collision circle is only 0.42 units wide, walls and props push the circle out along the shallowest side so you slide along them at full speed, and corners cannot trap you. If a player ever ends up inside an obstacle, the unstuck rule moves them to the nearest free spot. All 20 spawn points are open ground with at least 0.9 units of clearance, and a test checks that.
- **Bright and easy to read.** The yard is a bright dusk, not a dark cave: strong ambient, hemisphere and key lights, a lit sky dome, lighter fog and mid-bright stone, plus a light UI vignette, so the arena reads clearly on a phone screen outdoors while keeping its mood.
- **Bots to fight alone.** Server-side AI fighters fill any room to six fighters (five bots when you are alone, at least two bots even in a busy room). They have names like *Bot Mjolnir* and *Bot Repulsor*, walk the arena, switch weapons, take cover behind walls, shoot and respawn. They count on the leaderboard and in the kill feed, and they leave when the last human leaves.
- **All six weapons, switch any time.** You carry every weapon for the whole match. Swap mid-fight with keys `1`–`6`, `Q`/`E`, right-click or the dock, but each swap takes a short pause (0.48 s) and every weapon keeps its own cooldown. No firing every weapon at once.
- **Lightning pickups.** Fourteen glowing gold lightning bolts float around the arena. Walk over one and it cuts 2.6 s off every cooldown, with a gold burst and a chime. The pickup then moves to a new random spot and comes back 12 seconds later.
- **Navigation map.** A live minimap sits in the top corner on phone and desktop. It shows the arena, walls and cover, your arrow and facing, rivals, bots and lightning pickups.
- **Six weapons, six play styles.** Each weapon has its own model, animation, range, cooldown, effect and counterplay. See the table below.
- **.io flow.** Type a name on first load (2 to 14 characters), pick your first weapon, and enter. The game remembers your name and weapon in `localStorage`.
- **Rooms and sharing.** The default room is Yard 01. `?room=your-room` opens a private room name, and the **Share** button sends the link via the native share sheet, clipboard or a copy prompt. Up to 12 humans per room plus bots.
- **Kill feed and scoreboard.** The live leaderboard sorts by kills, then score. Score is damage dealt plus 100 per kill. Kill credit always goes to the weapon that landed the last hit.
- **Respawn.** Fall and you respawn after 3 seconds with 2 seconds of spawn protection. Attacking removes your protection.
- **Phone first.** The left pad moves, drag the yard to look, tap the yard or a rival to aim and attack, and use the round action button (tap or hold to charge). **NEXT**, **BLOCK** and the bottom dock switch or guard, and the minimap and ranks sit in the top-right corner. Ping and fighter count stay visible at the top. Desktop uses WASD, mouse and keyboard.
- **No accounts, no payments, no database.** One process serves the client and WebSocket endpoint.

## The arena

Stand at the centre and look around: every zone has its own colour and silhouette, and the ground carries matching emblems.

| Zone | Where | Landmark | Palette |
| --- | --- | --- | --- |
| The Forge | Centre (0, 0) | Glowing forge on a wide gold ringed plaza, four fire pillars | Gold / ember orange |
| Asgard Spire | North (0, -58) | 17-unit spire with a cyan crystal crown, gate walls with a 12-unit opening and pillars | Cyan |
| Xandar Ruins | East (56, 0) | Broken towers, long walls with a 28-unit gap and crystal clusters | Amber |
| Vibranium Pit | West (-56, 0) | Obelisk, ruined blocks and violet crystals | Violet |
| Portal Bazaar | South (0, 58) | Orange crystal monolith, twin walls and market crates | Orange |

Boundary walls with corner beacon towers enclose the yard. Light dusk fog hides the far edge, shadows are off and geometry is simple primitives, so the bigger world stays cheap to draw on a phone. The sky is a lit dusk gradient, the ground is bright slate, and the lights are raised for outdoor phone screens.

The collision boxes and line-of-sight rules for every wall, pillar, ruin, crate, crystal and spire live in [`shared/balance.json`](shared/balance.json), so the server, the client prediction and the minimap all agree. The slide, push-out and unstuck maths live in [`shared/world.mjs`](shared/world.mjs) and are imported by the server, the browser client and the tests. Prediction and reconciliation live in [`shared/netcode.mjs`](shared/netcode.mjs).

## Controls

### Desktop

| Input | Action |
| --- | --- |
| `W A S D` / arrow keys | Move around the arena |
| Click / tap the yard | Attack at the cursor |
| Hold click or `Space` (Mjolnir, Repulsor) | Charge, release for lightning or the unibeam |
| Drag | Look around |
| Hold `F` (Shield) | Block stance |
| `1` – `6`, `Q` / `E`, right-click | Swap weapon (0.48 s pause) |

### Phone

| Input | Action |
| --- | --- |
| Left pad | Move around the arena |
| Tap rival / FIRE button | Attack (tap the yard to aim) |
| Hold FIRE | Charge Mjolnir or the unibeam |
| Drag the yard | Look around |
| Hold BLOCK | Guard with the shield (70% less damage, slower movement) |
| Dock buttons / NEXT | Swap weapon (0.48 s pause) |
| Gold lightning | Walk over it to cut every cooldown by 2.6 s |

## Weapons (PvP balance)

All numbers live in [`shared/balance.json`](shared/balance.json) and are used by both the server and the client. Every weapon has its own cooldown, so a swap never resets the weapon you just used.

| Weapon | Attack | Cooldown | Key PvP numbers |
| --- | --- | --- | --- |
| Ten Rings | Ring barrage in a forward cone | 1.2 s | 10 rings × 6 damage, range 16, cone 0.86 |
| Mjolnir | Throw hammer; hold to charge a lightning strike | 1.7 s | 38 throw damage; charged lightning 25 + 25 × charge, radius 3.2 |
| Captain's Shield | Ricochet disc that chains to up to 3 targets; hold to block | 1.3 s | 26 damage per target, chain range 12, block cuts damage 70% and slows movement to 55% |
| Repulsor | Palm blasts; hold to charge the unibeam | 0.32 s palm / 2.8 s beam | 14 palm damage; beam 34 + 14 × charge, radius 1.15, range 20 |
| Infinity Gauntlet | Close-range snap | 10 s | 60 damage in radius 5.5 around the caster |
| Sling Ring | Portal strike at a target point | 2.2 s | 42 damage, radius 3, lands 550 ms after cast, cast range 16 |

Arena rules: 100 HP, move speed 5.6, player collision radius 0.42, swap pause 0.48 s, respawn 3 s, spawn protection 2 s, kill bonus 100. The gauntlet only hits nearby rivals, the sling portal lands after a short delay so targets can step out, and the shield block turns a 60-damage ring barrage into 20.

Bots use the same weapons and rules with small handicaps: 0.85 × damage, 1.3 × cooldown, 0.88 × speed and a random aim spread of about 1 unit. Shield bots guard for a moment when they are hurt at low health.

Pickups: 14 on the map at once, 12 s respawn, each one cuts 2.6 s from every weapon cooldown. Only human players collect them.

## Run locally

Requires Node.js 20.10 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. `npm run dev` starts one process: Vite middleware plus the WebSocket server on `/ws`.

Production build:

```bash
npm run build
npm start
```

Open http://localhost:3000 and share your LAN or public URL. The server reads `PORT` and `HOST` (defaults `3000` and `0.0.0.0`) and exposes `GET /health` with live human, bot, room and uptime counts.

Multiplayer test with real WebSocket clients:

```bash
npm run test:mp
```

It runs 26 checks in four groups:

- **Layout and collision (6):** arena size and open centre, every spawn point clear of props, wide gaps in wall lines, diagonal walk into a wall slides along it, corners never trap the player, and a player placed inside an obstacle is moved to the nearest free spot.
- **Live multiplayer (13):** joining, the pickup list, room isolation, seeing each other, server-authoritative movement, ring damage, shield block reduction, the weapon swap delay, per-weapon cooldowns, charged Mjolnir kill credit, respawn with protection, sling portal delay, lightning pickup cooldown cut and relocation, and the health endpoint. Then a live wall-slide check over WebSocket.
- **Latency and packet loss:** a real client socket delayed by 75 ms each way (150 ms round trip) with 10% of inputs dropped walks a 3.6 s course using the shared prediction code; it checks steady 20 Hz input, eased corrections, zero hard snaps, no visible frame jump, and that prediction settles close to the server position.
- **Bots (5):** a solo player sees five bots, bots move and attack, the solo player gets a kill credited against a bot, the kill counts on the scoreboard, the bot respawns, and bots leave with the last human.

## Deploy permanent hosting

### Render (recommended, free plan)

1. Open the [Render Blueprint page](https://render.com/deploy?repo=https://github.com/mohammadHarrisBin/marvel-weapons-io) and sign in with GitHub (the repo is already public).
2. Allow Render to see `mohammadHarrisBin/marvel-weapons-io`, then click **Apply** to use [`render.yaml`](render.yaml).
3. Render runs `npm ci && npm run build` and `npm start`, checks `/health`, and serves the app at `https://marvel-weapons-io.onrender.com/` with WebSocket support.

The free plan sleeps after 15 minutes without visitors, so the first load can take 30 to 60 seconds. Every push to `main` deploys automatically.

### Docker (any VPS or container host)

```bash
docker build -t marvel-weapons-io .
docker run -p 3000:3000 marvel-weapons-io
```

Put it behind any HTTPS reverse proxy that forwards WebSocket upgrades on `/ws` (Caddy and nginx both do this). Set `PORT` if the host requires a specific port.

## Project layout

```
server/
  index.mjs             HTTP server, static dist/ or Vite middleware, /ws WebSocket, /health
  arena.mjs             Authoritative rooms, weapons, bots, pickups, compact snapshots, per-player status
shared/
  balance.json          Arena size, obstacles, spawns, bots, pickups and weapon balance
  world.mjs             Sliding collision, push-out, unstuck rule and line of sight (server + client + tests)
  netcode.mjs           Local movement prediction and eased server reconciliation
src/
  App.tsx               Join flow, HUD, leaderboard, kill feed, dock, touch controls
  components/
    EntryScreen.tsx     Name entry, first weapon picker, room/share row, controls help
    Minimap.tsx         Live SVG navigation map (arena, blips, pickups)
    Icons.tsx           Inline SVG weapon icons
  game/
    MultiplayerGame.ts  WebSocket client, prediction, camera, pickups, input, weapon FX
    props.ts            Fighter, weapon and prop models made from primitives
    yard.ts             Open arena scene: zones, landmarks, obstacles, lights, fog
    fx.ts               Particle pools, glow sprite and beam helpers
    audio.ts            Synthesized sound effects
    types.ts            Shared client types and weapon metadata
  styles.css            Full-screen game UI styles
tests/
  multiplayer.test.mjs  End-to-end WebSocket tests (npm run test:mp)
docs/screenshots/       README screenshots
Dockerfile              Multi-stage production image
render.yaml             Render Blueprint (free plan, Singapore region)
```

## How it works

- **Server authority.** `server/arena.mjs` owns player positions, collision, health, cooldowns, weapon swaps, bots, pickups, projectiles, the delayed sling strike, kills and respawns. Clients send small intent messages (`input` with a sequence number, `attack`, `block`, `switch`).
- **Light snapshots.** Each 20 Hz snapshot is a list of short tuples `[id, x, z, facing, hp, flags]`; a fighter's weapon, kills, deaths, score and name are appended only when they changed. Every 100 ms each human also gets a private `me` message with own cooldowns, swap pause, respawn countdown and the position + input sequence ack. That keeps a six-fighter snapshot around a few hundred bytes.
- **Prediction and reconciliation.** The client moves its own fighter at once, records the predicted position for every input sequence, and compares it with the server position carried by each `me` ack. Small differences are spread over the next frames (ease factor 10/s, ignore below 0.12 units); only a real teleport such as a respawn or unstuck jump snaps. Other fighters play their snapshot samples 90 ms in the past and slide between the two surrounding samples.
- **Bots on the server.** Each room keeps its fighter count near six. Bots pick a target, steer toward their weapon's preferred range with strafing and obstacle detours, respect line of sight, fire with an aim spread and a reaction delay, swap weapons through the same swap-delay path as humans, and respawn after 3 seconds.
- **Shared world and balance.** `shared/balance.json` is imported by the server, the client, the minimap and the tests, so the arena walls, damage numbers, ranges, cooldowns, bot handicaps and pickup values cannot drift apart.
- **Weapon identity.** Each attack is resolved on the server with a weapon id. Damage events carry the attacker and weapon, and the killing blow assigns the kill and the 100-point bonus to that weapon.
- **Rendering.** Three.js renders the arena, fighters, weapons, pickups, particles and beams with fog and no shadow maps. The UI is plain React DOM on top, with an SVG minimap and a canvas overlay only for floating name tags and popups.

## Notes

- Fan-made project. No copyrighted art, models, audio files, logos or paid services are included.
- Live site: https://marvel-weapons-io.onrender.com/ (Render free plan, `render.yaml`). Health check: https://marvel-weapons-io.onrender.com/health.
