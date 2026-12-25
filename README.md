# Armory Yard

<p align="center">
  <img src="docs/banner.png" alt="Armory Yard banner: real gameplay screenshots of the multiplayer arena, a phone fight with the Healing Staff cast, and a realistic armoured hero, with the Armory Yard title in navy and gold" width="100%">
</p>

A real-time multiplayer .io weapons arena in the browser. One big open arena, seven legendary weapons in your pocket (including a healing staff), AI bots that fill the yard so you always have someone to fight, and glowing lightning pickups that speed up your next move. Open a link, type a name, and fight friends on phone or desktop.

Built with Vite, React, TypeScript, Three.js and a Node WebSocket server. Fighters are realistic rigged humans from a free CC0 pack (Universal Base Characters + Universal Animation Library by Quaternius), dressed in armour built in code; two weapons are CC0 models, the rest of the weapons, the whole arena and every texture are generated in code, and every sound is synthesized with the Web Audio API. See [docs/ASSETS.md](docs/ASSETS.md) for sources and licences.

## Play now

**Live:** https://marvel-weapons-io.onrender.com/

The game runs on Render's free plan with HTTPS and WebSockets (`wss://marvel-weapons-io.onrender.com/ws`). The free plan sleeps after 15 minutes without visitors, so the first open can take 30 to 60 seconds. Add `?room=your-room` to the link to open a private room.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/mohammadHarrisBin/marvel-weapons-io)

To host your own copy, click the button above, sign in with GitHub, and apply the blueprint in [`render.yaml`](render.yaml).

## Screenshots

All shots are from the current Round 9 build (realistic rigged heroes, merged outfits and hair, distance LOD, Healing Staff, phone controls).

<p align="center">
  <img src="docs/screenshots/entry-desktop.png" alt="Armory Yard join screen on desktop: navy and gold UI, name field, seven weapon cards including the Healing Staff, Play button and Performance mode toggle" width="100%">
</p>

| Phone: join screen | Phone: fight with Healing Staff cast |
| --- | --- |
| ![Phone join screen with seven weapon cards, Healing Staff included](docs/screenshots/entry-phone.png) | ![Phone fight: Healing Staff cast with the heal ring on the floor and HEALING on the HUD](docs/screenshots/arena-phone-fight.png) |

| Healing Staff in a fight (desktop) | Landscape phone layout |
| --- | --- |
| ![Healing Staff raised in a fight, heal ring on the floor, green healing HUD](docs/screenshots/healer-fight.png) | ![Landscape phone controls beside the seven-weapon dock](docs/screenshots/arena-landscape.png) |

| Phone: open arena | Hero close-up: Raider |
| --- | --- |
| ![Phone arena with a realistic rigged hero and orbiting golden rings](docs/screenshots/arena-phone.png) | ![Raider hero close-up: long hair, beard, chest plates, belt, boots and red cape](docs/screenshots/hero-raider.png) |

| Hero: Warden | Hero: Sentinel |
| --- | --- |
| ![Warden: beard, chest plates, quilted sleeves, belt and boots](docs/screenshots/hero-warden.png) | ![Sentinel: bun hair, quilted armour and metal plates](docs/screenshots/hero-sentinel.png) |

## What is in the game

- **Shared real-time arena.** Everyone in a room fights in the same 3D arena. Names and health bars float above fighters. Snapshots stream at 20 Hz from an authoritative 30 Hz server loop.
- **Smooth movement on phone data.** Your own fighter is predicted on the client, so your input moves you at once and the server never yanks you back: its small position acks only ease a correction over the next few frames. Other fighters are interpolated between snapshots. Input is sent at a steady 20 Hz with sequence numbers, and snapshots are compact: each fighter is a short tuple and slow fields (name, weapon, kills, deaths, score) are sent only when they change. Cooldowns, swap pause and respawn timer go to each human separately. A 150 ms round trip with 10% input loss still walks smoothly (checked in the test suite).
- **A big open world.** The arena is 152 × 152 units (double each side of round 3, four times the floor area). The middle is a wide open forge plaza (at least 16 units across, with eight clear units around the forge itself) and four landmark zones sit far apart: the Asgard Spire at 58 units north, the Xandar Ruins at 56 east, the Vibranium Pit at 56 west and the Portal Bazaar at 58 south. Gate walls leave 12-unit openings and the ruin walls leave 28-unit gaps. Pillars, broken ruins, walls, crates and crystals give cover and block ranged attacks, so you can break line of sight and pick your fights.
- **No more stuck or blocked movement.** The player collision circle is only 0.42 units wide, walls and props push the circle out along the shallowest side so you slide along them at full speed, and corners cannot trap you. If a player ever ends up inside an obstacle, the unstuck rule moves them to the nearest free spot. All 20 spawn points are open ground with at least 0.9 units of clearance, and a test checks that.
- **Bright and easy to read.** The yard is a bright dusk, not a dark cave: strong ambient, hemisphere and key lights, a lit sky dome, lighter fog and mid-bright stone, plus a light UI vignette, so the arena reads clearly on a phone screen outdoors while keeping its mood.
- **Bots to fight alone.** Server-side AI fighters fill any room to six fighters (five bots when you are alone, at least two bots even in a busy room). They have names like *Bot Mjolnir* and *Bot Repulsor*, walk the arena, switch weapons, take cover behind walls, shoot and respawn. They count on the leaderboard and in the kill feed, and they leave when the last human leaves.
- **All seven weapons, switch any time.** You carry every weapon for the whole match. Swap mid-fight with keys `1`–`7`, `Q`/`E`, right-click or the dock, but each swap takes a short pause (0.48 s) and every weapon keeps its own cooldown. No firing every weapon at once.
- **Lightning pickups.** Fourteen glowing gold lightning bolts float around the arena. Walk over one and it cuts 2.6 s off every cooldown, with a gold burst and a chime. The pickup then moves to a new random spot and comes back 12 seconds later.
- **Navigation map.** A live minimap sits in the top corner on phone and desktop. It shows the arena, walls and cover, your arrow and facing, rivals, bots and lightning pickups.
- **Seven weapons, seven play styles.** Each weapon has its own model, animation, range, cooldown, effect and counterplay, including a Healer that heals you and nearby allies. See the table below.
- **.io flow.** Type a name on first load (2 to 14 characters), pick your first weapon, and enter. The game remembers your name and weapon in `localStorage`.
- **Rooms and sharing.** The default room is Yard 01. `?room=your-room` opens a private room name, and the **Share** button sends the link via the native share sheet, clipboard or a copy prompt. Up to 12 humans per room plus bots.
- **Kill feed and scoreboard.** The live leaderboard sorts by kills, then score. Score is damage dealt plus 100 per kill. Kill credit always goes to the weapon that landed the last hit.
- **Respawn.** Fall and you respawn after 2 seconds with 2 seconds of spawn protection. Attacking removes your protection.
- **Clean, de-crammed HUD.** One font family and one palette (deep navy with gold, teal and violet accents) across the game. On a phone the screen keeps only what you need: a small health + weapon card, the minimap, a collapsible ranks panel, a thin fading kill feed, and the seven-weapon dock (two rows of 4 + 3 on a phone held upright, one row on its side). The weapon info panel folds into the dock on small screens, and the action button shows the cooldown time. All controls are at least 44 px, safe-area insets are respected, and the layout is checked at 360 x 640, 390 x 844, a landscape phone and desktop with no overlap or sideways scroll.
- **Phone first.** The left pad moves, drag the yard to look, tap the yard or a rival to aim and attack, and use the round action button (tap or hold to charge). **NEXT**, **BLOCK** and the bottom dock switch or guard. Sound, copy-link and a compact controls reminder sit under the ranks panel. Desktop uses WASD, mouse and keyboard.
- **No accounts, no payments, no database.** One process serves the client and WebSocket endpoint.

## The arena

Stand at the centre and look around: every zone has its own colour and silhouette, and the ground carries matching emblems.

| Zone | Where | Landmark | Palette |
| --- | --- | --- | --- |
| The Forge | Centre (0, 0) | Glowing anvil on an ember bed, lava veins across the gold ringed plaza, four fire pillars | Gold / ember orange |
| Asgard Spire | North (0, -58) | 17-unit spire with a cyan crown, a floating rock above it, four gold light beams and standing stones | Cyan / gold |
| Xandar Ruins | East (56, 0) | Ring of broken columns, fallen column drums, amber crystal clusters, long walls with a 28-unit gap | Amber |
| Vibranium Pit | West (-56, 0) | Purple crystal clusters, drifting violet mist and a slow rune ring | Violet |
| Portal Bazaar | South (0, 58) | Glowing ring arch, strands of hanging orange lanterns, striped market awnings and walls | Orange |

Boundary walls with corner beacon towers and swaying zone banners enclose the yard. Grass tufts, rubble piles and floating motes are decoration only: they never block. Every zone has its own landmark and colour, and the ground carries matching emblems. Surfaces use small procedural canvas textures (ashlar stone with grime and cracks, brushed metal, iron, wood, cloth banners, runes) generated in code, with soft fake contact shadows under units and props, so the yard has detail while shadow maps stay off. A warm key light, cool rim light and lit sky gradient match the fog colour, so the yard reads clearly outdoors on a phone.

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
| `1` – `7`, `Q` / `E`, right-click | Swap weapon (0.48 s pause) |

### Phone

| Input | Action |
| --- | --- |
| Left thumb (anywhere on the left half) | A floating stick appears under your thumb. Move the knob to walk. |
| Right side: drag | Aim. A gold line on the floor shows where you will throw. Release to fire there. |
| Right side: tap | Fire at the nearest rival in front (soft lock cone, auto-face) |
| BLAST button | Fire at the locked rival while you keep moving with the left thumb |
| Hold BLAST (Mjolnir, Repulsor) | Charge, release for lightning or the unibeam |
| Hold BLOCK (Shield) | Guard (70% less damage, slower movement) |
| Dock buttons | Tap to swap weapon at once (0.48 s pause), name + cooldown shown |
| Gold lightning | Walk over it to cut every cooldown by 2.6 s |

The first spawn shows a short "How to fight" card that you can skip with **Got it**; it never shows again.

## Weapons (PvP balance)

All numbers live in [`shared/balance.json`](shared/balance.json) and are used by both the server and the client. Every weapon has its own cooldown, so a swap never resets the weapon you just used.

| Weapon | Attack | Cooldown | Key PvP numbers |
| --- | --- | --- | --- |
| Ten Rings | Ring barrage in a forward cone | 1.4 s | 10 rings × 6 damage, range 16, cone 0.86 |
| Mjolnir | Throw hammer; hold to charge a lightning strike | 1.9 s | 38 throw damage; charged lightning 25 + 25 × charge, radius 3.2 |
| Captain's Shield | Ricochet disc that chains to up to 3 targets; hold to block | 1.5 s | 26 damage per target, chain range 12, block cuts damage 70% and slows movement to 55% |
| Repulsor | Palm blasts; hold to charge the unibeam | 0.38 s palm / 3.2 s beam | 14 palm damage; beam 34 + 14 × charge, radius 1.15, range 20 |
| Infinity Gauntlet | Close-range snap | 12 s | 60 damage in radius 5.5 around the caster |
| Sling Ring | Portal strike at a target point | 2.6 s | 42 damage, radius 3, lands 550 ms after cast, cast range 16 |
| Healing Staff | Channel a heal ring around you | 15 s | +12 HP per second for 3 s (36 HP) to you and allies within 4.5 units; you move at 45% speed while casting; cancelled on weapon swap or death |

Arena rules: 100 HP, move speed 5.6, player collision radius 0.42, swap pause 0.48 s, respawn 2 s, spawn protection 2 s, kill bonus 100. New humans get a 20 s warm-up: bots aim wider, shoot slower and deal 55% damage to them. Crates and crystals never block movement; only walls and pillars do. Hits push the victim back a little (more for heavy weapons), and cooldowns were lengthened in round 5 so a fight lasts a few seconds instead of one shot. The gauntlet only hits nearby rivals, the sling portal lands after a short delay so targets can step out, and the shield block turns a 60-damage ring barrage into 20.

Bots use the same weapons and rules with small handicaps: 0.85 × damage, 1.3 × cooldown, 0.88 × speed and a random aim spread of about 1 unit. Shield bots guard for a moment when they are hurt at low health. When a bot drops below 45% HP and its target is more than 9 units away, it swaps to the Healing Staff, backs off and channels a heal on itself (bots only heal themselves). A healer can never out-heal focused fire: the staff gives 36 HP over 3 s while a shield barrage does 20-60 in about a second, and while casting the healer is slowed to 45% speed and glows, so it can be punished. Bots prefer a target that no other bot is already chasing, so the whole yard does not swarm one player. Spawn points are picked as far as possible from living fighters, so respawns land away from a fight.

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

It runs 31 checks in five groups:

- **Layout and collision (7):** arena size and open centre, the Healing Staff is slot 7 with the two-row / one-row dock rules, every spawn point clear of props, wide gaps in wall lines, diagonal walk into a wall slides along it, corners never trap the player, and a player placed inside an obstacle is moved to the nearest free spot.
- **Live multiplayer (13):** joining, the pickup list, room isolation, seeing each other, server-authoritative movement, ring damage, shield block reduction, the weapon swap delay, per-weapon cooldowns, charged Mjolnir kill credit, respawn with protection, sling portal delay, lightning pickup cooldown cut and relocation, and the health endpoint. Then a live wall-slide check over WebSocket.
- **Latency and packet loss:** a real client socket delayed by 75 ms each way (150 ms round trip) with 10% of inputs dropped walks a 3.6 s course using the shared prediction code; it checks steady 20 Hz input, eased corrections, zero hard snaps, no visible frame jump, and that prediction settles close to the server position.
- **Bots (5):** a solo player sees five bots, bots move and attack, the solo player gets a kill credited against a bot, the kill counts on the scoreboard, the bot respawns, and bots leave with the last human.
- **Healer (4, in-process Arena with a mock clock):** a heal cast gives 3 ticks x 12 HP to the caster and allies within 4.5 units only, with 15 s cooldown and a 45% slow while casting; the heal caps at 100 HP and still spends the cooldown; a second cast on cooldown is refused; a bot below 45% HP away from the fight switches to the staff and heals itself.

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
  App.tsx               Join flow, de-crammed HUD, collapsible ranks, kill feed, dock, touch controls
  components/
    EntryScreen.tsx     Name entry, weapon art cards, Play button, copy link, sound, how-to-play toggle
    Minimap.tsx         Live SVG navigation map (arena, blips, pickups)
    Icons.tsx           Inline SVG weapon icons, preview art and UI icons
  game/
    MultiplayerGame.ts  WebSocket client, prediction, camera, pickups, input, weapon FX
    assets.ts           Lazy loader for the CC0 GLB pack, HeroRig (AnimationMixer, tints, bone mounts, look picking)
    armour.ts           Procedural armour: chest plates, shoulder caps, sleeves, belt, boots, cape (PBR)
    props.ts            Procedural fallback fighter, sculpted weapon models, prop models
    textures.ts         Procedural canvas textures: stone, grime, metal, wood, banners, shadows
    yard.ts             Open arena scene: zones, landmarks, decor, obstacles, lights, fog, sky
    fx.ts               Particle pools, glow sprite and beam helpers
    audio.ts            Synthesized sound effects
    types.ts            Shared client types and weapon metadata
  styles.css            Full-screen game UI styles
tests/
  multiplayer.test.mjs  End-to-end WebSocket tests (npm run test:mp)
public/fonts/           Barlow and Barlow Condensed woff2 (SIL OFL 1.1, see docs/ASSETS.md), served locally
public/models/          Shipped CC0 GLB models (see docs/ASSETS.md), built by scripts/build-assets.mjs
scripts/build-assets.mjs  Prunes, resizes and meshopt-compresses the CC0 source models
docs/ASSETS.md          Model sources, authors and licences (all CC0 1.0)
docs/banner.png         README banner (built from Round 9 screenshots)
docs/screenshots/       README screenshots
Dockerfile              Multi-stage production image
render.yaml             Render Blueprint (free plan, Singapore region)
```

## How it works

- **Server authority.** `server/arena.mjs` owns player positions, collision, health, cooldowns, weapon swaps, bots, pickups, projectiles, the delayed sling strike, kills and respawns. Clients send small intent messages (`input` with a sequence number, `attack`, `block`, `switch`).
- **Light snapshots.** Each 20 Hz snapshot is a list of short tuples `[id, x, z, facing, hp, flags]`; a fighter's weapon, kills, deaths, score and name are appended only when they changed. Every 100 ms each human also gets a private `me` message with own cooldowns, swap pause, respawn countdown and the position + input sequence ack. That keeps a six-fighter snapshot around a few hundred bytes.
- **Prediction and reconciliation.** The client moves its own fighter at once, records the predicted position for every input sequence, and compares it with the server position carried by each `me` ack. Small differences are spread over the next frames (ease factor 10/s, ignore below 0.12 units); only a real teleport such as a respawn or unstuck jump snaps. Other fighters play their snapshot samples 90 ms in the past and slide between the two surrounding samples.
- **Bots on the server.** Each room keeps its fighter count near six. Bots pick a target, steer toward their weapon's preferred range with strafing and obstacle detours, respect line of sight, fire with an aim spread and a reaction delay, swap weapons through the same swap-delay path as humans, and respawn after 2 seconds.
- **Shared world and balance.** `shared/balance.json` is imported by the server, the client, the minimap and the tests, so the arena walls, damage numbers, ranges, cooldowns, bot handicaps and pickup values cannot drift apart.
- **Weapon identity.** Each attack is resolved on the server with a weapon id. Damage events carry the attacker and weapon, and the killing blow assigns the kill and the 100-point bonus to that weapon.
- **Rendering.** Three.js renders the arena, rigged heroes, weapons, pickups, particles and beams with fog and no shadow maps. Fighters are skinned CC0 models animated with `AnimationMixer` (crossfade idle / run / block, one-shot attack, hit and death), with a colour tint and a ground ring per player. Weapons sit on hand-bone mounts. Materials use small procedural canvas textures plus soft contact-shadow planes, and glow is drawn with additive sprites. The UI is plain React DOM on top, with an SVG minimap and a canvas overlay only for floating name tags and popups.
- **Real models, with fallback.** The entry screen loads about 2.1 MB of compressed models (meshopt) lazily with a progress bar. If a file fails to load, the game logs a warning and uses the procedural fighter or weapon instead, so play never blocks.
- **Hit feel.** Hits spark, flash the victim, show floating damage numbers (red when you are hit), push the target back and shake the camera a little on heavy blows. Kills show a score popup, a kill sound and named streaks (Double Kill, Triple Threat, Rampage, Unstoppable, Legendary). A respawn shows a short READY popup with the spawn shield, and the death card names your killer and shows a quick tip.

## Round 9: frame rate back to Round 7 level

Round 8's realistic heroes were three times slower than Round 7 on a phone-sized viewport (about 5 fps against 15.9). Round 9 keeps the same realistic heroes, looks, outfits, hair, cape, healer, controls and HUD, and cuts the cost instead.

**Hero cost.** The whole outfit (vest, plates, trim rings, shoulder caps, sleeves, bracers, belt, pouches, buckles, trousers, boots, cape clasp) is now built once as rest-pose geometry and skinned onto the base body skeleton in **2 skinned meshes per hero**: one shared vertex-coloured cloth material and one vertex-coloured metal material with the environment map. Hair, eyebrows, beard and the short-hair cap are merged into **1 head-pinned mesh** using a 3x3 canvas atlas (six hair textures plus a white cell for the cap), so a hero is 3 skinned meshes plus the weapon instead of about 22. Outfit vertices carry 1 bone influence and the base body keeps at most 4. Distance LOD from the local player: **full** under 26 units, **low** (no cape, no hair, one mixer update every third frame while idle) from 26 to 48 units, and a tinted **silhouette sprite** past 48 units with the rig hidden and its mixer skipped. The mixer gets a clamped delta (0.0001-0.05 s) and no per-frame allocations. Weapons merge their opaque standard-material parts by material (Mjolnir 19 -> 3 meshes, gauntlet 19 -> 3, repulsor, sling and staff similar), and all 7 slots still mount on the hand/forearm bones and switch live.

**Scene cost.** Every lightning pickup draws through 4 instanced meshes (was 14 x 5 draws); the Ten Rings orbit bakes its 10 tori into 1 mesh; the 15 lanterns are static again and join the merged yard; all static yard meshes freeze `matrixAutoUpdate`, get bounding spheres and frustum-cull; the glow cloud keeps one shared shader material. Adaptive resolution starts at the base pixel ratio and steps down 0.12 when the last 2 s average is over 20 ms (floor 0.75 of base), steps up 0.08 when under 14 ms, and shows nothing in the UI. The entry screen has a **Performance mode** toggle (default off, saved in `localStorage`): base pixel ratio x 0.8, no hair meshes, half the spark particles, LOD starts closer (16 / 34 units).

**Speed (390 x 844, 6 fighters, cloud Chromium software GL, so absolute numbers are low; use them as before/after):**

| 390 x 844, 6 fighters in a fight | Round 7 | Round 8 | Round 9 | Round 9 + Performance mode |
| --- | --- | --- | --- | --- |
| Frames per second | 15.9 | ~5 (4.7-5.3) | **12.3** | **15.3** |
| Average frame | 63.0 ms | ~190-212 ms | 81.6 ms | 65.5 ms |
| p50 frame | - | - | 83.3 ms | 66.7 ms |
| p95 frame | 83.3 ms | ~250-312 ms | 100 ms | 83.4 ms |
| Worst frame | - | - | 133 ms | 117 ms |
| Scene meshes | 907 | ~1110 | **497** | 497 |
| Draw calls | 107 | 212-252 | **109** | 101 |
| Triangles | - | - | 149k | 123k |
| Shader programs | - | - | 26 | 26 |

Round 9 numbers are with the default Performance mode off; the adaptive step settled at 0.75 of base in this slow VM. What is still heavy: the yard's merged static meshes need about 31 draw calls because they use many different materials, the name tags and glow sprites add about 30, and 6 skinned heroes cost real vertex work in a software rasteriser. A real phone GPU is far less vertex- and fill-bound than this VM, but that has not been measured on a physical phone.

## Round 8: Healer and realistic human fighters

**Healer (7th dock slot: Healing Staff).** Liable short cast: +12 HP per second for 3 s (36 HP total) to you and every living human ally inside a 4.5-unit ring, with a 15 s cooldown that starts on cast. For those 3 s you move at 45% speed, the staff gems glows teal-green and a glowing ring shows the danger zone, so a healer is easy to punish. It cancels on weapon swap or death. Visuals: sculpted staff model with a glowing gem and halo ring, ground heal ring with pulsing cast arc, floating green plus particles that fly to healed heroes, a soft green glow on every healed hero, +12 floating heal numbers, a "HEALING" state on the HUD (health bar and weapon card turn green), and synthesized warm chime on cast plus soft chime on each tick. Bots use it: below 45% HP, out of a fight (target more than 9 units away), a bot swaps to the staff, backs away and heals itself.

**Realistic humans.** The chibi KayKit adventurers are replaced by the CC0 *Quaternius Universal Base Characters* (male + female, 65 bones, 1024 body textures with normal maps) animated with CC0 *Universal Animation Library 1 + 2* clips (`idle`, `run`, `throw`, `chop`, `shoot`, `spell`, `heal`, `punch`, `block`, `hit`, `death`), with CC0 hair, eyebrows and beard meshes. On top, `src/game/armour.ts` builds the outfit as geometry: a black chest rig with six round metal plates and trim rings, shoulder plates, dark quilted sleeves, leather bracers, a belt with pouches, straps and buckles, dark trousers, tall boots, and a red cape with a gold clasp for the Raider. Three looks: **Warden** (buzz cut + beard, plates), **Raider** (long hair + beard, plates + red cape), **Sentinel** (woman, bun hair, quilted armour). Each hero is tinted per player. Armour and metal parts reflect a small procedural environment map (PMREM), the yard keeps its warm key / cool rim / soft fill lighting, and a subtle vignette now sits over the 3D view. Real numbers: **2.2 MB** of models in total (hero_man 871 KB, hero_woman 900 KB, six hair/brow pieces 52-96 KB, shield 28 KB, repulsor 26 KB), well under the 12 MB cap; the merged 65-bone bodies are meshopt-compressed with 1024 px webp textures + normal maps.

**Speed (phone viewport, 6 realistic fighters, cloud Chromium software GL, so absolute numbers are low; use them as before/after):**

| 390 x 844, 6 fighters in a fight | Round 7 | Round 8 |
| --- | --- | --- |
| Frames per second | 15.9 | ~5 (4.7-5.3) |
| Average frame | 63.0 ms | ~190-210 ms |
| p95 frame | 83.3 ms | ~250-310 ms |
| Scene meshes | 907 | ~1110 |
| Draw calls | 107 | ~210-250 |

The realistic heroes cost real frame time in this software renderer: three times slower than Round 7. What was cut to limit it: environment reflection on metal only (not cloth/leather/quilt), procedural bump maps instead of extra texture fetches, no shadows at all (contact blobs only, unchanged from Round 7), hair at 512 px, armour merged per bone and material (about 15 small meshes per hero), one FX point light. Not done yet: a real distance LOD or per-look merged outfit mesh, which is the next thing to cut if this needs to be faster. On a real phone GPU this is GPU-bound far less than in the test VM, but that has not been measured here.

## Round 7: easy controls, smoother frames, a real art direction

**Controls.** Left half of the phone screen is a floating move stick: it appears where the thumb lands, has a wide dead zone and a clear knob. The right half is one gesture: drag to aim (a gold line on the floor shows the path, soft-locked to the closest rival in front), release to fire there; a tap fires at the nearest rival. A big BLAST button fires at the lock while the left thumb keeps moving. Aim assist picks the closest rival in a generous cone and the hero turns to face the aim, so a throw never goes to nothing. Desktop fires on mouse press at once for instant weapons and keeps hold-to-charge for Mjolnir and Repulsor.

**Camera.** Smooth follow with a small look-ahead toward the aim, fixed height, and a boot pass that tests the camera ray against the yard walls so the hero is not hidden by props. Crates and crystals are no longer collision obstacles (client and server use the same `playerObstacles` list from `shared/world.mjs`).

**Speed.** Measured in a cloud Chromium (software GL, so absolute numbers are low; use them as before/after):

| 390 x 844, 6 fighters in a fight | Round 6 | Round 7 |
| --- | --- | --- |
| Frames per second | 6.7 | 15.9 |
| Average frame | 148.6 ms | 63.0 ms |
| p95 frame | 200 ms | 83.3 ms |
| Worst frame | 250 ms | 116.8 ms |
| Game logic per frame | 0.91 ms | 0.84 ms |
| Scene meshes | 1927 | 907 |
| Lights | 11 | 5 |

- Static yard geometry is merged by material into 28 meshes; all static glows became one additive point cloud; shared materials for flames, cords and lanterns; no real-time shadows (contact blobs only).
- Phone pixel ratio capped at 1.25 (desktop 1.5), no antialias on phone, fog and one FX point light instead of three.
- Minimap rebuilds its dot arrays 10 times a second and the React panel only re-renders when those change; the HUD is plain DOM with no backdrop blur.
- Play is ready in about 1.6 s on the test line (models load in parallel behind the entry screen).

**UI.** One style everywhere ("Forge"): Barlow Condensed for display, Barlow for body, both self-hosted; navy and gold, sharp corners, chamfered panels, 2px outlines, hard offset shadows, no glass cards or soft gradients. New join screen (big title, name, six weapon cards with model previews, one Play button), new HUD (score strip, weapon card with HP bar, compact minimap, ranks, short kill feed, six-button dock with cooldown bars and timers, BLAST/BLOCK buttons). Copy was cut to short labels. Layout checked at 360 x 640, 390 x 844, 844 x 390 and 1280 x 800 with no overlapping panels.

## Round 6: real 3D models

- **Fighters** are five rigged humans from the CC0 *KayKit Character Pack: Adventurers* (Knight, Barbarian, Mage, Rogue, Rogue Hooded): idle, run, block, throw, cast, punch, hit and death animations, crossfaded with `AnimationMixer`. Each player gets a body, colour tint and ground ring so six fighters still read apart.
- **Weapons**: Captain's Shield is the CC0 KayKit round shield; the Repulsor is the CC0 Kenney Blaster Kit "blaster-k" arm cannon; the Mjolnir war hammer, Infinity Gauntlet (faceted stones in gold bezels), Sling Ring (engraved rune torus) and Ten Rings (metal torus rings) are rebuilt in code with real geometry and metal textures. Everything mounts on the hero's hand bones and switches weapon cleanly.
- **Payload**: 7 GLB files, about 2.1 MB in total after `gltf-transform` (12 clips kept per hero, textures resized to 256 px, meshopt compression). Loaded lazily with a progress bar on the entry screen.
- **Fallback**: a blocked or missing model logs a warning and swaps that part back to the round 5 procedural mesh. Tested with all model requests blocked.
- **Combat unchanged**: same damage, ranges, cooldowns, hitboxes and bot logic as round 5. Projectiles and effects (thrown hammer, shield, ring barrage, palm blasts, unibeam, snap, portal) stay procedural and match the new model quality.
- **Assets and licences**: [docs/ASSETS.md](docs/ASSETS.md); the build script is `scripts/build-assets.mjs` (`npm run assets -- <source-dir> public/models`).

## Round 5: look and feel

- De-crammed phone HUD: health + weapon card, minimap, collapsible ranks, thin fading kill feed, six-weapon dock, 44 px tap targets, safe areas and a dedicated landscape layout.
- New entry screen: name, six weapon cards with preview art and a one-line description, a big Play button, copy link with feedback, sound toggle and a small "How to play" toggle.
- Richer 3D: procedural stone, grime, metal, wood, banner and rune textures; warm key light, cool rim light and matching fog/sky; fake contact shadows; new fighters with six colour sets, gold pauldrons, helmet crest, cape, glowing palms and a walk cycle; more detailed hammer, shield, gauntlet, repulsor and sling ring.
- Each zone has a signature landmark and decor (lava veins and anvil, floating rock and gold beams, broken columns, violet crystals and mist, lantern arch and awnings, swaying banners, grass and rubble).
- Feel: knockback, hit flashes, damage numbers, streak names, ready popup, kill/death/ready sounds, sound toggle and copy-link feedback.

## Notes

- Fan-made project. No copyrighted art, models, audio files, logos or paid services are included. Third-party models are CC0 1.0 only: Quaternius Universal Base Characters, Universal Animation Library 1 + 2 and Hairstyles by Quaternius; KayKit Adventurers shield by Kay Lousberg; Kenney Blaster Kit by Kenney. Fonts are Barlow and Barlow Condensed under the SIL Open Font License 1.1. Details in [docs/ASSETS.md](docs/ASSETS.md).
- Version 9.0.0. Tests: `npm run test:mp` (31 checks).
- Live site: https://marvel-weapons-io.onrender.com/ (Render free plan, `render.yaml`). Health check: https://marvel-weapons-io.onrender.com/health.
