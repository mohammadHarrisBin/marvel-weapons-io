// Real WebSocket clients against the authoritative arena server.
// Run with: npm run test:mp
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.mjs';
import balance from '../shared/balance.json' with { type: 'json' };
import { playerObstacles, resolveCircle, isFree, pointBlocked } from '../shared/world.mjs';
import { Predictor } from '../shared/netcode.mjs';
import { Arena } from '../server/arena.mjs';
import { readFileSync } from 'node:fs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WEAPON_IDS = Object.keys(balance.weapons);
const ARENA = balance.arena;
const OBS = balance.obstacles;
const PLAYER_R = balance.playerRadius;
const PLAYER_OBS = playerObstacles(OBS);

class Client {
  constructor(url, name, weapon, room) {
    this.name = name;
    this.weapon = weapon;
    this.room = room;
    this.messages = [];
    this.listeners = new Set();
    this.id = '';
    this.info = new Map();
    this.meMsg = null;
    this.ws = new WebSocket(url);
    this.ws.on('message', (data) => {
      const raw = JSON.parse(data.toString());
      if (raw.t === 'me') {
        // Own status (cooldowns, swap pause, respawn countdown, position ack) lives outside the snapshots.
        this.meMsg = raw;
        this.meAt = Date.now();
        this.patchMe();
        return;
      }
      const msg = raw.t === 's' ? this.decodeState(raw) : raw;
      msg._i = this.messages.length;
      this.messages.push(msg);
      for (const l of [...this.listeners]) l(msg);
    });
    this.ws.on('error', (err) => {
      for (const l of [...this.listeners]) l({ t: '__error', err });
    });
  }

  /** Turn the compact server snapshot [id, x, z, facing, hp, flags, weaponIdx?, kills?, deaths?, score?, name?] into full player objects. */
  decodeState(raw) {
    const players = [];
    for (const tup of raw.p ?? []) {
      const id = String(tup[0]);
      const flags = Number(tup[5]);
      if (tup.length >= 11) {
        this.info.set(id, {
          weapon: WEAPON_IDS[Number(tup[6])],
          kills: Number(tup[7]),
          deaths: Number(tup[8]),
          score: Number(tup[9]),
          name: String(tup[10]),
          bot: (flags & 8) !== 0,
        });
      }
      const info = this.info.get(id);
      if (!info) continue;
      players.push({
        id,
        name: info.name,
        weapon: info.weapon,
        bot: info.bot,
        x: Number(tup[1]),
        z: Number(tup[2]),
        facing: Number(tup[3]),
        hp: Number(tup[4]),
        alive: (flags & 1) !== 0,
        blocking: (flags & 2) !== 0,
        prot: (flags & 4) !== 0,
        kills: info.kills,
        deaths: info.deaths,
        score: info.score,
        cd: 0,
        cds: WEAPON_IDS.map(() => 0),
        swap: 0,
        respawnIn: 0,
      });
    }
    const state = { t: 'state', now: raw.n, players, _raw: raw };
    this.applyMe(state);
    return state;
  }

  applyMe(state) {
    const m = this.meMsg;
    if (!m) return;
    const local = state.players.find((p) => p.id === this.id);
    if (!local) return;
    // Timers were true when the message was sent; tick them down to the moment this state arrived.
    const el = Math.max(0, Date.now() - (this.meAt ?? Date.now()));
    local.cd = Math.max(0, m.cd - el);
    local.cds = m.cds.map((v) => Math.max(0, v - el));
    local.swap = Math.max(0, m.sw - el);
    local.respawnIn = Math.max(0, m.r - el / 1000);
  }

  patchMe() {
    const st = this.latestState();
    if (st) this.applyMe(st);
  }

  async open() {
    if (this.ws.readyState === 1) return;
    await new Promise((resolve, reject) => {
      this.ws.once('open', resolve);
      this.ws.once('error', reject);
    });
  }

  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }

  waitFor(pred, { timeout = 5000, label = 'message', since = 0 } = {}) {
    const found = this.messages.find((m) => m._i >= since && pred(m));
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.listeners.delete(listener);
        reject(new Error(`[${this.name}] timeout waiting for ${label}`));
      }, timeout);
      const listener = (m) => {
        if (m._i !== undefined && m._i >= since && pred(m)) {
          clearTimeout(timer);
          this.listeners.delete(listener);
          resolve(m);
        }
      };
      this.listeners.add(listener);
    });
  }

  async join() {
    await this.open();
    this.send({ t: 'join', name: this.name, weapon: this.weapon, room: this.room });
    const welcome = await this.waitFor((m) => m.t === 'welcome', { label: 'welcome' });
    this.id = welcome.id;
    this.name = welcome.name;
    this.welcome = welcome;
    this.info.set(this.id, {
      weapon: welcome.player.weapon,
      kills: welcome.player.kills,
      deaths: welcome.player.deaths,
      score: welcome.player.score,
      name: welcome.player.name,
      bot: false,
    });
    this.meMsg = { cd: welcome.player.cd, cds: welcome.player.cds, sw: welcome.player.swap, r: welcome.player.respawnIn };
    this.meAt = Date.now();
    return welcome;
  }

  latestState() {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      if (this.messages[i].t === 'state') return this.messages[i];
    }
    return null;
  }

  waitState(pred, { timeout = 5000, label = 'state' } = {}) {
    const latest = this.latestState();
    if (latest && pred(latest)) return Promise.resolve(latest);
    const since = this.messages.length;
    return this.waitFor((m) => m.t === 'state' && pred(m), { timeout, label, since }).then((m) => m);
  }

  me(state) {
    return state.players.find((p) => p.id === this.id);
  }

  /** Active pickups as this client knows them (welcome list + pickup events). */
  activePickups() {
    const map = new Map();
    for (const pk of this.welcome?.pickups ?? []) map.set(pk.id, { id: pk.id, x: pk.x, z: pk.z });
    for (const m of this.messages) {
      if (m.t === 'event' && m.k === 'pickup' && m.id) map.delete(m.id);
      if (m.t === 'event' && m.k === 'pickupReady' && m.id) map.set(m.id, { id: m.id, x: m.x, z: m.z });
    }
    return [...map.values()];
  }

  close() {
    this.ws.close();
  }
}

const results = [];
function pass(label) {
  results.push(label);
  console.log(`  ok - ${label}`);
}

// Close-quarters spawn ring and fixed pickup spots for the deterministic tests.
const TEST_SPAWNS = [
  [0, 9],
  [3, 9],
  [-3, 9],
];
const TEST_PICKUPS = [
  [5, 11],
  [-5, 11],
  [8, 10],
  [-8, 10],
  [0, 13],
  [7, 13],
  [-7, 13],
  [11, 9],
  [-11, 9],
  [2, 15],
  [-2, 15],
  [12, 12],
  [14, 12],
  [-14, 12],
  [4, 18],
];

// A handful of real spawn points near the middle, used only by the bots test so the fight starts quickly.
const BOT_SPAWNS = [
  [0, 14],
  [14, 0],
  [-14, 0],
  [0, -14],
  [28, -28],
  [-28, 28],
  [28, 30],
  [-30, -28],
  [44, 14],
  [-44, -16],
];

function segmentHitsBox(x1, z1, x2, z2, x, z, w, d) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  let t0 = 0;
  let t1 = 1;
  for (const [p, dp, lo, hi] of [
    [x1, dx, x - w / 2, x + w / 2],
    [z1, dz, z - d / 2, z + d / 2],
  ]) {
    if (Math.abs(dp) < 1e-9) {
      if (p < lo || p > hi) return false;
    } else {
      let ta = (lo - p) / dp;
      let tb = (hi - p) / dp;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
  }
  return t1 >= 0 && t0 <= 1;
}

/** Walk a client to a point with straight steering; returns true when it arrives. */
async function walkTo(client, x, z, { timeout = 8000, stopAt = 0.7 } = {}) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const st = client.latestState();
    if (!st) {
      await sleep(50);
      continue;
    }
    const me = client.me(st);
    if (!me.alive) {
      await sleep(100);
      continue;
    }
    const dx = x - me.x;
    const dz = z - me.z;
    const d = Math.hypot(dx, dz);
    if (d <= stopAt) {
      client.send({ t: 'input', mx: 0, my: 0, ax: dx / (d || 1), az: dz / (d || 1) });
      return true;
    }
    client.send({ t: 'input', mx: dx / d, my: dz / d, ax: dx / d, az: dz / d });
    await sleep(60);
  }
  return false;
}

// ------------------------------------------------------------------ Layout and collision checks (shared world data)

function layoutChecks() {
  console.log('Armory Yard layout and collision test (spawns, gaps, slide, unstuck)');

  // Arena is big and the middle is open for fights.
  const side = ARENA.xMax - ARENA.xMin;
  assert.ok(side >= 150, `arena should be at least 150 units wide, got ${side}`);
  assert.equal(balance.version, 8);
  assert.ok(PLAYER_R <= 0.45, `player collision radius should be small, got ${PLAYER_R}`);

  // Round 8: the healing staff is the 7th weapon, with a two-row phone dock for 7 slots.
  assert.equal(WEAPON_IDS.length, 7);
  assert.ok(WEAPON_IDS.includes('staff'), 'balance list includes the healing staff');
  const staff = balance.weapons.staff;
  assert.equal(staff.cooldownMs, 15000);
  assert.equal(staff.castMs, 3000);
  assert.equal(staff.tickMs, 1000);
  assert.equal(staff.healPerTick, 12);
  assert.equal(staff.radius, 4.5);
  assert.ok(staff.slow > 0 && staff.slow < 1, 'healer is slowed while casting');
  assert.equal(balance.bots.healBelow, 0.45);
  const dockCss = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(dockCss, /\.touch \.dock \{[^}]*display: grid;[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/, 'touch dock wraps the 7 slots into two rows of 4');
  const landCss = dockCss.slice(dockCss.indexOf('@media (max-height: 560px) and (orientation: landscape)'));
  assert.match(landCss, /\.touch \.dock \{[^}]*display: flex;[^}]*justify-content: center;/, 'landscape dock overrides the grid back to a single flex row');
  assert.match(landCss, /\.touch \.dock-btn \{[^}]*width: 54px;/, 'landscape dock buttons stay 54px wide so all 7 fit one row');
  pass('healing staff is slot 7 in the balance list and the phone dock lays out 7 buttons (2 rows portrait, 1 row landscape)');
  for (let ring = 4; ring <= 8; ring += 1) {
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      assert.equal(pointBlocked(Math.cos(a) * ring, Math.sin(a) * ring, 0, OBS), false, 'centre plaza must be open');
    }
  }
  pass(`arena is ${side} x ${side} units with an open centre (clear ring up to 8 units)`);

  // Every spawn point is open ground with room to move.
  for (const [x, z] of balance.spawns) {
    assert.ok(isFree(x, z, PLAYER_R + 0.5, OBS, ARENA), `spawn ${x},${z} must be clear of obstacles and inside the arena`);
  }
  assert.ok(balance.spawns.length >= 16, 'the big arena has plenty of spawn points');
  pass(`all ${balance.spawns.length} spawn points are in open ground (at least 0.9 units clear of every prop)`);

  // Wall lines have real gaps (no sealed pockets, lanes at least 12 units wide).
  const wallAt = (x, z) => OBS.find((o) => o.kind === 'wall' && Math.abs(o.x - x) < 0.01 && Math.abs(o.z - z) < 0.01);
  const northL = wallAt(-11, -34);
  const northR = wallAt(11, -34);
  assert.ok(northL && northR, 'north gate walls exist');
  const northGap = northR.x - northR.w / 2 - (northL.x + northL.w / 2);
  assert.ok(northGap >= 10, `north gate gap should be wide, got ${northGap}`);
  const southL = wallAt(-11, 38);
  const southR = wallAt(11, 38);
  const southGap = southR.x - southR.w / 2 - (southL.x + southL.w / 2);
  assert.ok(southGap >= 10, `south gate gap should be wide, got ${southGap}`);
  const eastT = OBS.find((o) => o.kind === 'wall' && o.x === 38 && o.z === -22);
  const eastB = OBS.find((o) => o.kind === 'wall' && o.x === 38 && o.z === 22);
  const eastGap = eastB.z - eastB.d / 2 - (eastT.z + eastT.d / 2);
  assert.ok(eastGap >= 20, `east gap should be wide, got ${eastGap}`);
  pass(`walls leave wide lanes: north gate ${northGap}, south gate ${southGap}, east gap ${eastGap} units`);

  // Slide: walk diagonally into the long east wall; the circle stops at its face but keeps sliding along it.
  const wall = { x: 38, z: -22, w: 1.4, d: 16, h: 3.4, kind: 'wall' };
  const faceX = wall.x - wall.w / 2 - PLAYER_R;
  const pos = { x: 31, z: -24 };
  const dir = { x: Math.SQRT1_2, z: -Math.SQRT1_2 };
  const dt = 1 / 60;
  let touched = false;
  let maxX = -Infinity;
  for (let step = 0; step < 180; step++) {
    const next = { x: pos.x + dir.x * balance.moveSpeed * dt, z: pos.z + dir.z * balance.moveSpeed * dt };
    resolveCircle(next, PLAYER_R, OBS, ARENA, 4);
    pos.x = next.x;
    pos.z = next.z;
    assert.equal(pointBlocked(pos.x, pos.z, PLAYER_R - 0.02, OBS), false, 'player circle never sinks into a wall');
    if (pos.z > wall.z - wall.d / 2 - 0.1 && pos.z < wall.z + wall.d / 2 + 0.1) {
      maxX = Math.max(maxX, pos.x);
      if (Math.abs(pos.x - faceX) < 0.05) touched = true;
    }
  }
  assert.ok(touched, 'the player reached the wall face');
  assert.ok(maxX <= faceX + 0.02, `player never pushed through the wall (max x ${maxX.toFixed(2)}, face ${faceX.toFixed(2)})`);
  assert.ok(pos.z < -32, `player slid along the wall instead of stopping (ended at z ${pos.z.toFixed(2)})`);
  pass(`diagonal walk into a wall slides along it: stopped at x=${maxX.toFixed(2)} and kept moving to z=${pos.z.toFixed(2)}`);

  // Corner: pushing into the arena corner leaves the player on the boundary, never outside.
  const corner = { x: ARENA.xMax - 3, z: ARENA.zMin + 3 };
  for (let step = 0; step < 120; step++) {
    corner.x += 0.09;
    corner.z -= 0.09;
    resolveCircle(corner, PLAYER_R, OBS, ARENA, 4);
  }
  assert.ok(corner.x <= ARENA.xMax - PLAYER_R + 1e-6 && corner.z >= ARENA.zMin + PLAYER_R - 1e-6);
  assert.ok(corner.x > ARENA.xMax - PLAYER_R - 0.01 && corner.z < ARENA.zMin + PLAYER_R + 0.01, 'player stays pressed in the corner, not bounced away');
  pass('pushing into a corner keeps the player on the boundary, never trapped outside');

  // Unstuck: a player placed inside a ruin or wall is moved to the nearest free spot.
  for (const [x, z] of [
    [56, -10],
    [38, -22],
    [0, 0],
  ]) {
    const p = resolveCircle({ x, z }, PLAYER_R, OBS, ARENA, 4);
    assert.ok(isFree(p.x, p.z, PLAYER_R - 1e-3, OBS, ARENA), `resolveCircle must free a player placed at ${x},${z}`);
    const moved = Math.hypot(p.x - x, p.z - z);
    assert.ok(moved < 6, `unstuck moves to a nearby spot, moved ${moved.toFixed(2)}`);
  }
  pass('player placed inside an obstacle is moved to the nearest free spot');
}

// ------------------------------------------------------------------ Latency + packet loss simulation (real server, delayed socket)

async function latencyCheck(url) {
  console.log('\nArmory Yard latency test (150 ms round trip, 10% input loss, client prediction)');

  const ONE_WAY = 75; // ms each way → 150 ms round trip
  const LOSS = 0.1;
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.once('open', resolve);
    ws.once('error', reject);
  });
  let meAlive = false;
  let lastAck = null;
  const acks = [];
  const sendDelayed = (obj, drop = false) => {
    if (drop) return false;
    setTimeout(() => {
      if (ws.readyState === 1) ws.send(JSON.stringify(obj));
    }, ONE_WAY);
    return true;
  };
  ws.on('message', (data) => {
    const m = JSON.parse(data.toString());
    if (m.t === 'welcome') meAlive = true;
    if (m.t === 'me') {
      setTimeout(() => {
        if (m.a === 1) acks.push(m);
      }, ONE_WAY);
    }
  });
  sendDelayed({ t: 'join', name: 'Laggy', weapon: 'rings', room: 'latency-yard' });
  for (let i = 0; i < 100 && acks.length === 0; i++) await sleep(30);
  assert.ok(meAlive && acks.length > 0, 'delayed client joined and got its first ack');

  const start = acks[0];
  const pos = { x: start.x, z: start.z };
  const predictor = new Predictor();
  predictor.reset(pos.x, pos.z);
  let seq = 0;
  let lastSent = 0;
  let sendAcc = 0.05;
  let ackIdx = 0;
  let dropped = 0;
  let sent = 0;
  let frames = 0;
  let maxExcess = 0; // biggest single-frame step above the normal walking step
  let prev = { x: pos.x, z: pos.z };

  const stepFrame = async (mx, my, dt) => {
    // 1. Immediate local movement from input, with the same shared collision as the server.
    const next = { x: pos.x + mx * balance.moveSpeed * dt, z: pos.z + my * balance.moveSpeed * dt };
    resolveCircle(next, PLAYER_R, OBS, ARENA, 4);
    pos.x = next.x;
    pos.z = next.z;
    // 2. Ease any pending server correction over the next frames.
    const corr = predictor.step(dt);
    if (corr.dx !== 0 || corr.dz !== 0) {
      const c = { x: pos.x + corr.dx, z: pos.z + corr.dz };
      resolveCircle(c, PLAYER_R, OBS, ARENA, 4);
      pos.x = c.x;
      pos.z = c.z;
    }
    predictor.noteFrame(lastSent, pos.x, pos.z);
    // 3. Steady 20 Hz input stream with packet loss; each input carries its sequence number.
    sendAcc += dt;
    if (sendAcc >= 0.05) {
      sendAcc -= 0.05;
      seq++;
      lastSent = seq;
      sent++;
      if (!sendDelayed({ t: 'input', s: seq, mx: Math.round(mx * 1000) / 1000, my: Math.round(my * 1000) / 1000, ax: 1, az: 0 }, Math.random() < LOSS)) {
        dropped++;
      }
    }
    // 4. Server acknowledgements arrive 75 ms late: reconcile.
    while (ackIdx < acks.length) {
      const a = acks[ackIdx++];
      lastAck = a;
      const res = predictor.onAck(a.s, a.x, a.z);
      if (res.snap) {
        // A real teleport would snap here; in normal walking this must never happen.
        pos.x = res.snapX;
        pos.z = res.snapZ;
        predictor.reset(pos.x, pos.z);
      }
    }
    const stepLen = Math.hypot(pos.x - prev.x, pos.z - prev.z);
    prev = { x: pos.x, z: pos.z };
    maxExcess = Math.max(maxExcess, stepLen - balance.moveSpeed * dt);
    frames++;
    await sleep(16);
  };

  // Walk a 3.6 s course: diagonal, turn, stop, then walk again. One extra frame after each to keep the clock steady.
  const t0 = Date.now();
  let last = Date.now();
  while (Date.now() - t0 < 3600) {
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const t = now - t0;
    let mx = 0.8;
    let my = 0.6;
    if (t < 1100) {
      mx = 0.8;
      my = 0.6;
    } else if (t < 2100) {
      mx = -0.6;
      my = 0.8;
    } else if (t < 2600) {
      mx = 0;
      my = 0;
    } else {
      mx = 0.6;
      my = -0.8;
    }
    await stepFrame(mx, my, dt);
  }
  // Stop and let the last inputs and acks drain so the eased correction can settle.
  const settleStart = Date.now();
  let lastSettle = Date.now();
  while (Date.now() - settleStart < 900) {
    const now = Date.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastSettle) / 1000));
    lastSettle = now;
    await stepFrame(0, 0, dt);
  }

  assert.ok(frames >= 120, `expected many frames, got ${frames}`);
  assert.ok(sent >= 55, `input stream should be steady at about 20 Hz, sent ${sent}`);
  assert.ok(dropped >= 2, `packet loss should have dropped a few inputs, dropped ${dropped}`);
  assert.ok(ackIdx >= 20, `expected many acks, got ${ackIdx}`);
  assert.ok(lastAck, 'got a final server ack');
  const finalError = Math.hypot(pos.x - lastAck.x, pos.z - lastAck.z);
  assert.ok(finalError < 0.45, `prediction should settle close to the server position, off by ${finalError.toFixed(2)}`);
  assert.equal(predictor.snaps, 0, 'no hard snaps while walking with 150 ms latency');
  assert.ok(maxExcess < 0.12, `no visible jumps: worst frame step was ${maxExcess.toFixed(3)} units above normal walking`);
  const travelled = Math.hypot(pos.x - start.x, pos.z - start.z);
  assert.ok(travelled > 2, `the local player should still move freely, travelled ${travelled.toFixed(2)}`);
  pass(
    `150 ms latency + ${Math.round(LOSS * 100)}% input loss: ${frames} frames, ${dropped}/${sent} inputs dropped, ${predictor.corrections} eased corrections, 0 snaps, worst extra step ${maxExcess.toFixed(3)} units, final gap ${finalError.toFixed(2)}`,
  );
  ws.close();
}

// --------------------------------------------------------------- Healer checks (in-process Arena with a mock clock)
function fakeConn(out) {
  const ws = {
    readyState: 1,
    isAlive: true,
    send: (s) => out.push(JSON.parse(s)),
    on() {},
  };
  return { ws, player: null };
}

function healChecks() {
  console.log('\nArmory Yard healer test (mock clock, no sockets: heal amount, cooldown, radius, slow, bots)');
  const clock = { t: 5_000_000 };
  const step = (arena, ms) => {
    const end = clock.t + ms;
    while (clock.t < end) {
      clock.t = Math.min(end, clock.t + 33);
      arena.tick(clock.t);
    }
  };
  const B = balance;
  const W = balance.weapons;

  // --- Humans: Healer (staff), Pal (close ally) and Far (outside the ring).
  const arena = new Arena({ now: () => clock.t, bots: false, spawns: [[0, 9], [3, 9], [-3, 9]], pickupSpots: [] });
  const mk = (name, weapon) => {
    const o = [];
    const c = fakeConn(o);
    arena.onMessage(c, { t: 'join', name, weapon, room: 'heal-yard' });
    return { c, o };
  };
  const H = mk('Healer', 'rings');
  const P = mk('Pal', 'shield');
  const F = mk('Far', 'rings');
  const healer = H.c.player;
  const pal = P.c.player;
  const far = F.c.player;
  const out = H.o; // fx from the healer's own socket (one copy of each broadcast)
  assert.ok(healer && pal && far, 'three players joined the yard');
  // Put everyone on known open ground around the test spawn: Pal 3 units away, Far 6 units away.
  healer.x = 0; healer.z = 9;
  pal.x = 3; pal.z = 9;
  far.x = 0; far.z = 30; // well outside the 4.5 unit ring, even after the caster walks
  healer.hp = 60; pal.hp = 50; far.hp = 50;

  // Swap to the staff, wait out the swap pause.
  arena.onMessage(H.c, { t: 'switch', weapon: 'staff' });
  step(arena, 700);
  assert.equal(healer.weapon, 'staff');
  assert.equal(healer.cooldowns.staff, 0);

  const mark = out.length;
  arena.onMessage(H.c, { t: 'attack', aimX: 0, aimZ: 0 });
  const cast = out.slice(mark).find((m) => m.t === 'fx' && m.k === 'heal' && m.by === healer.id);
  assert.ok(cast, 'staff cast broadcasts a heal fx');
  assert.equal(cast.radius, W.staff.radius);
  assert.equal(cast.castMs, 3000);
  assert.equal(cast.tickMs, 1000);
  assert.equal(cast.amount, 12);
  assert.ok(healer.cooldowns.staff >= 14500 && healer.cooldowns.staff <= 15000, `cooldown starts near 15 s, got ${healer.cooldowns.staff}`);
  assert.ok(healer.channel, 'the caster is channelling');

  const s = B.moveSpeed * W.staff.slow;
  assert.ok(Math.abs(s - 2.52) < 0.05);

  // Caster is slowed while casting: 1 s of held movement covers about 45% of normal speed.
  const z0 = healer.z;
  for (let i = 0; i < 30; i += 1) {
    arena.onMessage(H.c, { t: 'input', mx: 0, my: 1 });
    step(arena, 33);
  }
  const slowMove = healer.z - z0;
  assert.ok(Math.abs(slowMove - s) < 0.35, `while casting, 1 s of walking covers ${slowMove.toFixed(2)} units (expected ~${s.toFixed(2)})`);

  // Stop walking, then let the remaining ticks land: caster and close ally heal 12 each per tick; the far player stays untouched.
  arena.onMessage(H.c, { t: 'input', mx: 0, my: 0 });
  step(arena, 2100);
  const ticks = out.filter((m) => m.t === 'fx' && m.k === 'healTick' && m.by === healer.id);
  assert.equal(ticks.length, 3, `three heal ticks in 3 s, got ${ticks.length}`);
  for (const tick of ticks) {
    const ids = tick.heal.map((h) => h.id);
    assert.ok(ids.includes(healer.id), 'caster heals self');
    assert.ok(ids.includes(pal.id), 'ally within 4.5 units is healed');
    assert.ok(!ids.includes(far.id), 'player outside the 4.5 unit ring is not healed');
    for (const h of tick.heal) assert.equal(h.amount, 12);
  }
  assert.equal(pal.hp, 50 + 36, 'ally gained 3 x 12 HP from the heal-over-time (not out-healing sustained damage)');
  assert.equal(healer.hp, 60 + 36);
  assert.equal(far.hp, 50);
  const endFx = out.find((m) => m.t === 'fx' && m.k === 'healEnd' && m.by === healer.id);
  assert.ok(endFx, 'channel ends with a healEnd fx');
  assert.equal(healer.channel, null);
  assert.ok(healer.cooldowns.staff > 10500 && healer.cooldowns.staff < 13000, `remaining cooldown after a 3 s cast is about 12 s, got ${healer.cooldowns.staff}`);
  pass(`heal cast: 3 ticks x 12 HP to caster and allies within ${W.staff.radius} units only (healer ${healer.hp}, pal ${pal.hp}, far ${far.hp}), 15 s cooldown, caster slowed to ${slowMove.toFixed(2)} u/s`);

  // --- Heal cap: at full health the ticks stop at 100 and the cooldown is still spent.
  healer.hp = 95; pal.hp = 95;
  healer.cooldowns.staff = 0;
  arena.onMessage(H.c, { t: 'attack', aimX: 0, aimZ: 0 });
  step(arena, 3200);
  assert.equal(healer.hp, B.maxHp);
  assert.equal(pal.hp, B.maxHp);
  assert.ok(healer.cooldowns.staff > 11000, 'a capped heal still spends the full cooldown');
  pass('heal caps at max HP and still spends the full 15 s cooldown');

  // --- Cooldown gate: a second cast right after the first is refused with a deny.
  const denyMark = out.length;
  arena.onMessage(H.c, { t: 'attack', aimX: 0, aimZ: 0 });
  assert.equal(healer.channel, null, 'no second channel while the staff is cooling down');
  assert.ok(out.slice(denyMark).some((m) => m.t === 'deny' && m.weapon === 'staff'), 'attack during cooldown is denied');
  pass('a second heal is refused while the staff is on cooldown');

  // --- Bots: a hurt bot far from its target switches to the staff and heals itself.
  const botClock = { t: 9_000_000 };
  const botArena = new Arena({ now: () => botClock.t, bots: true, spawns: BOT_SPAWNS, pickupSpots: [] });
  const botOut = [];
  const human = fakeConn(botOut);
  botArena.onMessage(human, { t: 'join', name: 'Tester', weapon: 'rings', room: 'bot-heal' });
  const bstep = (ms) => {
    const end = botClock.t + ms;
    while (botClock.t < end) {
      botClock.t = Math.min(end, botClock.t + 33);
      botArena.tick(botClock.t);
    }
  };
  bstep(120);
  const bRoom = [...botArena.rooms.values()][0];
  const bots = [...bRoom.players.values()].filter((p) => p.isBot);
  assert.ok(bots.length >= 2, 'bots filled the room');
  // Keep the human far away so the bot counts as "out of a fight" and calm enough to heal.
  human.player.x = 70; human.player.z = 70;
  for (const other of bots) {
    other.bot.targetId = null;
  }
  const patient = bots[0];
  const startHp = 30;
  patient.hp = startHp;
  assert.ok(patient.hp <= B.maxHp * B.bots.healBelow, 'bot is below the 45% heal threshold');
  patient.bot.targetId = human.player.id;
  // Keep every other bot busy thinking about the human far away so they do not brawl with the patient.
  for (const other of bots.slice(1)) {
    other.x = 60 + Math.random() * 6;
    other.z = 60 + Math.random() * 6;
    other.bot.targetId = human.player.id;
    other.weapon = 'shield';
    other.hp = 100;
  }
  let botCast = null;
  let botHealed = false;
  for (let i = 0; i < 130 && !botHealed; i += 1) {
    bstep(50);
    if (!botCast) botCast = botOut.find((m) => m.t === 'fx' && m.k === 'heal' && m.by === patient.id);
    if (patient.hp > startHp && botCast) botHealed = true;
  }
  assert.ok(botCast, 'the hurt bot casts the healing staff');
  assert.equal(botCast.amount, 12);
  assert.equal(botCast.radius, W.staff.radius);
  assert.ok(patient.hp >= startHp + 12, `hurt bot healed itself from ${startHp} to ${patient.hp}`);
  const botTick = botOut.find((m) => m.t === 'fx' && m.k === 'healTick' && m.by === patient.id);
  assert.ok(botTick && botTick.heal.some((h) => h.id === patient.id), 'bot heal tick includes the bot itself');
  assert.ok(botTick.heal.every((h) => h.id === patient.id), 'bot heals do not heal other bots');
  pass(`bot below 45% HP (${startHp} HP) switched to the staff away from the fight and healed to ${patient.hp} HP (${botTick.heal.length} target in radius)`);
}

async function main() {
  layoutChecks();

  // ------------------------------------------------------------------ Server A: bots off
  const server = await startServer({
    port: 0,
    host: '127.0.0.1',
    dev: false,
    bots: false,
    spawns: TEST_SPAWNS,
    pickupSpots: TEST_PICKUPS,
  });
  const url = `ws://127.0.0.1:${server.port}/ws`;
  const room = 'test-yard';
  const clients = [];

  try {
    console.log('\nArmory Yard multiplayer test (bots off: combat, swapping, pickups)');

    // 1. Join two clients into the same room.
    const a = new Client(url, 'Alpha', 'rings', room);
    const b = new Client(url, 'Bravo', 'shield', room);
    clients.push(a, b);
    const welcomeA = await a.join();
    const welcomeB = await b.join();
    assert.equal(welcomeA.room, room);
    assert.equal(welcomeB.name, 'Bravo');
    assert.ok(Array.isArray(welcomeA.pickups) && welcomeA.pickups.length === balance.pickups.count);
    pass('two clients joined the same room with the pickup list');

    const stateA = await a.waitState((s) => s.players.length === 2 && s.players.some((p) => p.id === b.id), {
      label: 'A sees B',
    });
    const stateB = await b.waitState((s) => s.players.length === 2 && s.players.some((p) => p.id === a.id), {
      label: 'B sees A',
    });
    assert.equal(stateA.players.find((p) => p.id === b.id).name, 'Bravo');
    assert.equal(stateB.players.find((p) => p.id === a.id).name, 'Alpha');
    assert.ok(stateA.players.every((p) => p.bot === false));
    pass('both clients see each other in snapshots');

    // 2. Server-authoritative movement: A walks, B sees A move.
    const a0 = a.me(stateA);
    const b0 = stateA.players.find((p) => p.id === b.id);
    const startX = a0.x;
    const startZ = a0.z;
    let dx = b0.x - a0.x;
    let dz = b0.z - a0.z;
    const len = Math.hypot(dx, dz) || 1;
    dx = (dx / len) * 0.7;
    dz = (dz / len) * 0.7;
    assert.ok(Math.hypot(b0.x - a0.x, b0.z - a0.z) < 8, 'spawns are close in the test ring');
    a.send({ t: 'input', mx: dx, my: dz, ax: b0.x - a0.x, az: b0.z - a0.z });
    const movedB = await b.waitState(
      (s) => {
        const pa = s.players.find((p) => p.id === a.id);
        return pa && Math.hypot(pa.x - startX, pa.z - startZ) > 1.0;
      },
      { timeout: 2000, label: 'B sees A move' },
    );
    a.send({ t: 'input', mx: 0, my: 0, ax: b0.x - a0.x, az: b0.z - a0.z });
    const movedA = movedB.players.find((p) => p.id === a.id);
    assert.ok(Math.hypot(movedA.x - startX, movedA.z - startZ) > 1.0);
    pass('movement is server-authoritative and visible to the other client');

    await sleep(160);
    const posA = a.latestState().players.find((p) => p.id === a.id);
    const posB = a.latestState().players.find((p) => p.id === b.id);
    assert.ok(Math.hypot(posA.x - posB.x, posA.z - posB.z) < 16);

    // 3. Rings: ten rings hit B for 60 total, both clients receive the fx.
    const sinceA = a.messages.length;
    const sinceB = b.messages.length;
    a.send({ t: 'attack', aimX: posB.x, aimZ: posB.z, charge: 0 });
    const ringsFx = await b.waitFor((m) => m.t === 'fx' && m.k === 'rings' && m.by === a.id, {
      label: 'rings fx on B',
      since: sinceB,
    });
    const ringsHits = ringsFx.hits.filter((h) => h.id === b.id);
    const ringTotal = ringsHits.reduce((sum, h) => sum + h.dmg, 0);
    assert.equal(ringTotal, 60, `expected 60 ring damage, got ${ringTotal}`);
    assert.equal(ringsHits[0].killed, false);
    const afterRings = await b.waitState((s) => s.players.find((p) => p.id === b.id).hp === 40, {
      label: 'B hp 40 after rings',
    });
    assert.equal(afterRings.players.find((p) => p.id === b.id).hp, 40);
    await a.waitFor((m) => m.t === 'fx' && m.k === 'rings', { label: 'rings fx on A', since: sinceA });
    pass('Ten Rings hit the rival for 60 and both clients got the event');

    // 4. Shield block reduces the next ring barrage.
    b.send({ t: 'block', on: true });
    await a.waitState((s) => s.players.find((p) => p.id === b.id)?.blocking === true, { label: 'B blocking' });
    await a.waitState(
      (s) => {
        const pa = a.me(s);
        return pa && pa.cd === 0;
      },
      { timeout: 2500, label: 'A rings cooldown' },
    );
    await sleep(70); // the test timer estimate can reach 0 a few ms before the server cooldown does
    const stateBeforeBlocked = a.latestState();
    const aimB = stateBeforeBlocked.players.find((p) => p.id === b.id);
    assert.equal(aimB.hp, 40);
    const sinceBlock = b.messages.length;
    const sinceBlockA = a.messages.length;
    a.send({ t: 'attack', aimX: aimB.x, aimZ: aimB.z, charge: 0 });
    const blockedFx = await b.waitFor((m) => m.t === 'fx' && m.k === 'rings' && m.by === a.id, {
      label: 'blocked rings fx',
      since: sinceBlock,
    });
    const blockedTotal = blockedFx.hits.filter((h) => h.id === b.id).reduce((sum, h) => sum + h.dmg, 0);
    assert.ok(blockedTotal > 0 && blockedTotal < 60, `blocked damage should be reduced, got ${blockedTotal}`);
    const afterBlock = await b.waitState((s) => s.players.find((p) => p.id === b.id).hp === 40 - blockedTotal, {
      label: 'B hp after blocked rings',
    });
    assert.equal(afterBlock.players.find((p) => p.id === b.id).hp, 40 - blockedTotal);
    await a.waitFor((m) => m.t === 'fx' && m.k === 'rings', { label: 'blocked rings fx on A', since: sinceBlockA });
    b.send({ t: 'block', on: false });
    await a.waitState((s) => s.players.find((p) => p.id === b.id)?.blocking === false, { label: 'B block off' });
    pass(`shield block cut ring damage from 60 to ${blockedTotal}`);

    // 5. Weapon swapping has a short delay: an instant attack after a switch is refused.
    const sinceSwapB = b.messages.length;
    const posNowB = b.latestState().players.find((p) => p.id === b.id);
    b.send({ t: 'switch', weapon: 'gauntlet' });
    b.send({ t: 'attack', aimX: posNowB.x + 1, aimZ: posNowB.z, charge: 0 });
    const denySwap = await b.waitFor((m) => m.t === 'deny' && m.weapon === 'gauntlet' && (m.swap ?? 0) > 0, {
      label: 'swap deny on B',
      since: sinceSwapB,
    });
    assert.ok(denySwap.swap > 0 && denySwap.swap <= balance.swapMs);
    await b.waitState(
      (s) => {
        const pb = s.players.find((p) => p.id === b.id);
        return pb.weapon === 'gauntlet' && pb.swap === 0;
      },
      { timeout: 2000, label: 'swap finished' },
    );
    pass('switching weapons mid-fight has a short delay before the next move');

    // 6. A carries all weapons: rings stay on cooldown while Mjolnir is ready to use.
    a.send({ t: 'switch', weapon: 'mjolnir' });
    const perWeapon = await a.waitState(
      (s) => {
        const pa = a.me(s);
        return pa && pa.weapon === 'mjolnir' && pa.cds[0] > 0 && pa.cds[1] === 0 && pa.swap === 0;
      },
      { timeout: 2500, label: 'per-weapon cooldowns' },
    );
    const paCooldowns = a.me(perWeapon).cds;
    assert.ok(paCooldowns[0] > 0 && paCooldowns[1] === 0);
    pass('each weapon keeps its own cooldown after a swap');

    // 7. Charged Mjolnir throw: last hit is Mjolnir, so the kill is credited to Mjolnir.
    const aimKill = a.latestState().players.find((p) => p.id === b.id);
    const sinceKillA = a.messages.length;
    const sinceKillB = b.messages.length;
    a.send({ t: 'attack', aimX: aimKill.x, aimZ: aimKill.z, charge: 1 });
    const kill = await b.waitFor((m) => m.t === 'kill' && m.victim.id === b.id, {
      label: 'kill message on B',
      since: sinceKillB,
    });
    assert.equal(kill.killer.id, a.id);
    assert.equal(kill.victim.id, b.id);
    assert.equal(kill.weapon, 'mjolnir');
    await a.waitFor((m) => m.t === 'kill' && m.victim.id === b.id, { label: 'kill message on A', since: sinceKillA });
    const mjFx = await a.waitFor((m) => m.t === 'fx' && m.k === 'mjolnir' && m.by === a.id, {
      label: 'mjolnir fx',
      since: sinceKillA,
    });
    assert.ok(mjFx.heavy === true);
    assert.ok(mjFx.hits.some((h) => h.id === b.id && h.killed));
    const afterKill = await a.waitState(
      (s) => {
        const pa = s.players.find((p) => p.id === a.id);
        const pb = s.players.find((p) => p.id === b.id);
        return pa.kills === 1 && pb.alive === false && pb.deaths === 1 && pb.hp === 0;
      },
      { label: 'state after kill' },
    );
    assert.equal(afterKill.players.find((p) => p.id === b.id).alive, false);
    assert.equal(afterKill.players.find((p) => p.id === a.id).kills, 1);
    pass('charged Mjolnir landed the last hit and got the kill credit');

    // 8. Respawn after the short delay with full HP and spawn protection.
    const respawnSince = b.messages.length;
    const respawnEvent = await b.waitFor((m) => m.t === 'event' && m.k === 'respawn' && m.id === b.id, {
      timeout: 5000,
      label: 'respawn event',
      since: respawnSince,
    });
    assert.ok(Number.isFinite(respawnEvent.x) && Number.isFinite(respawnEvent.z));
    const afterRespawn = await b.waitState(
      (s) => {
        const pb = s.players.find((p) => p.id === b.id);
        return pb.alive === true && pb.hp === 100;
      },
      { timeout: 1500, label: 'B respawned with 100 hp' },
    );
    const bAfter = afterRespawn.players.find((p) => p.id === b.id);
    assert.equal(bAfter.hp, 100);
    assert.equal(bAfter.prot, true);
    const aAfter = afterRespawn.players.find((p) => p.id === a.id);
    assert.equal(aAfter.kills, 1);
    assert.equal(bAfter.deaths, 1);
    pass('dead player respawned after 2s with full health and spawn protection');

    // 9. Rooms are isolated and duplicate names get a suffix.
    const c = new Client(url, 'Alpha', 'sling', 'other-yard');
    clients.push(c);
    const welcomeC = await c.join();
    assert.equal(welcomeC.name, 'Alpha');
    const stateC = await c.waitState((s) => s.players.length === 1, { label: 'C sees only self' });
    assert.equal(stateC.players[0].id, c.id);
    const d = new Client(url, 'Alpha', 'gauntlet', room);
    clients.push(d);
    const welcomeD = await d.join();
    assert.equal(welcomeD.name, 'Alpha 2');
    pass('rooms are isolated and duplicate names get a suffix');

    // 10. Sling ring is delayed and lands AoE damage at the portal point.
    const fresh = a.latestState();
    const bPos = fresh.players.find((p) => p.id === b.id);
    c.send({ t: 'input', mx: 0, my: 0, ax: 1, az: 0 });
    d.close();
    await a.waitFor((m) => m.t === 'event' && m.k === 'leave' && m.id === welcomeD.id, { label: 'D left' });
    const e = new Client(url, 'Echo', 'sling', room);
    clients.push(e);
    await e.join();
    await e.waitState((s) => s.players.length === 3 && s.players.every((p) => p.id !== d.id), { label: 'Echo in room' });
    const eState = e.latestState();
    const ePos = eState.players.find((p) => p.id === e.id);
    assert.ok(Number.isFinite(ePos.x));
    await b.waitState(
      (s) => {
        const pb = s.players.find((p) => p.id === b.id);
        return pb && pb.alive && pb.prot === false;
      },
      { timeout: 3000, label: 'B spawn protection expired' },
    );
    await walkTo(e, bPos.x, bPos.z, { timeout: 3000, stopAt: 7 });
    const targetP = e.latestState().players.find((p) => p.id === b.id);
    const sinceBoomE = e.messages.length;
    const sinceBoomB = b.messages.length;
    const sincePortalA = a.messages.length;
    e.send({ t: 'attack', aimX: targetP.x, aimZ: targetP.z, charge: 0 });
    const portalFx = await a.waitFor((m) => m.t === 'fx' && m.k === 'portal' && m.by === e.id, {
      label: 'portal fx',
      since: sincePortalA,
    });
    assert.ok(Math.hypot(portalFx.tx - targetP.x, portalFx.tz - targetP.z) < 0.05);
    const boom = await b.waitFor((m) => m.t === 'fx' && m.k === 'portalBoom' && m.by === e.id, {
      timeout: 2500,
      label: 'portalBoom fx',
      since: sinceBoomB,
    });
    assert.ok(boom.hits.some((h) => h.id === b.id && Math.round(h.dmg) === 42));
    await a.waitFor((m) => m.t === 'fx' && m.k === 'portalBoom' && m.by === e.id, {
      label: 'portalBoom on A',
      since: sincePortalA,
    });
    const afterBoom = await b.waitState(
      (s) => {
        const pb = s.players.find((p) => p.id === b.id);
        return pb.hp <= 100 - 42 || pb.alive === false;
      },
      { timeout: 1500, label: 'B took sling damage' },
    );
    const bBoom = afterBoom.players.find((p) => p.id === b.id);
    assert.ok(bBoom.hp <= 58 || bBoom.alive === false);
    await e.waitFor((m) => m.t === 'fx' && m.k === 'portalBoom', { label: 'portalBoom on Echo', since: sinceBoomE });
    pass('Sling Ring portal fires after a delay and lands AoE damage');

    // 11. Lightning pickup: walking over it cuts every weapon cooldown and moves the pickup.
    // Bots roam the yard, so make sure Alpha is alive (respawn takes 2 s) before the snap.
    await a.waitState(
      (s) => {
        const pa = a.me(s);
        return pa && pa.alive;
      },
      { timeout: 8000, label: 'A alive for the gauntlet snap' },
    );
    a.send({ t: 'switch', weapon: 'gauntlet' });
    // Bots may kill the idle client mid-test; respawn takes 2 s, so retry the snap until it lands.
    let sinceSnapA = a.messages.length;
    for (let attempt = 0; attempt < 8; attempt++) {
      await a.waitState(
        (s) => {
          const pa = a.me(s);
          return pa && pa.alive && pa.weapon === 'gauntlet' && pa.swap === 0;
        },
        { timeout: 8000, label: 'A gauntlet ready to swap' },
      );
      await sleep(70);
      sinceSnapA = a.messages.length;
      const meA = a.latestState().players.find((p) => p.id === a.id);
      a.send({ t: 'attack', aimX: meA.x + 1, aimZ: meA.z, charge: 0 });
      try {
        await a.waitFor((m) => m.t === 'fx' && m.k === 'snap' && m.by === a.id, {
          label: 'gauntlet snap',
          since: sinceSnapA,
          timeout: 1200,
        });
        break;
      } catch (err) {
        if (attempt === 7) throw err;
        // died before the snap went out: wait for the respawn and try again
        await sleep(400);
      }
    }
    const snapState = await a.waitState(
      (s) => {
        const pa = a.me(s);
        return pa && pa.cds[4] > 8000;
      },
      { timeout: 1000, label: 'gauntlet on cooldown' },
    );
    const cdBefore = a.me(snapState).cds[4];
    assert.ok(cdBefore > 8000, `gauntlet cooldown should be near 10s, got ${cdBefore}`);

    const meNow = a.me(a.latestState());
    let targetPickup = null;
    let bestPickup = Infinity;
    for (const pk of a.activePickups()) {
      const d = Math.hypot(pk.x - meNow.x, pk.z - meNow.z);
      if (d > 0.2 && d < bestPickup) {
        let blocked = false;
        for (const o of OBS) {
          if (segmentHitsBox(meNow.x, meNow.z, pk.x, pk.z, o.x, o.z, o.w + 1.3, o.d + 1.3)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          bestPickup = d;
          targetPickup = pk;
        }
      }
    }
    assert.ok(targetPickup, 'a reachable pickup should exist near the plaza');
    const sincePickupA = a.messages.length;
    const sincePickupB = b.messages.length;
    const arrived = await walkTo(a, targetPickup.x, targetPickup.z, { timeout: 6000, stopAt: 0.4 });
    assert.ok(arrived, 'A reached the pickup');
    a.send({ t: 'input', mx: 0, my: 0, ax: 1, az: 0 });
    const pickupEv = await a.waitFor((m) => m.t === 'event' && m.k === 'pickup' && m.by === a.id, {
      timeout: 3000,
      label: 'pickup event on A',
      since: sincePickupA,
    });
    assert.equal(pickupEv.id, targetPickup.id);
    assert.equal(pickupEv.cut, balance.pickups.cooldownCutMs);
    assert.equal(pickupEv.respawnMs, balance.pickups.respawnMs);
    assert.ok(Math.hypot(pickupEv.takenX - targetPickup.x, pickupEv.takenZ - targetPickup.z) < 0.2);
    assert.ok(Math.hypot(pickupEv.x - targetPickup.x, pickupEv.z - targetPickup.z) > 1.0, 'pickup respawns at a new spot');
    const bSawPickup = await b.waitFor((m) => m.t === 'event' && m.k === 'pickup' && m.id === targetPickup.id, {
      timeout: 1500,
      label: 'pickup event on B',
      since: sincePickupB,
    });
    assert.equal(bSawPickup.by, a.id);
    const stateAfterPickup = await a.waitState(
      (s) => {
        const pa = a.me(s);
        return pa && pa.cds[4] < cdBefore - 1800;
      },
      { timeout: 1500, label: 'gauntlet cooldown cut' },
    );
    const cdAfter = a.me(stateAfterPickup).cds[4];
    assert.ok(cdBefore - cdAfter >= 1800, `pickup should cut about 2.6s of cooldown, got ${cdBefore} -> ${cdAfter}`);
    assert.ok(a.activePickups().every((pk) => pk.id !== targetPickup.id), 'taken pickup leaves the active map list');
    pass(`lightning pickup cut the gauntlet cooldown from ${cdBefore}ms to ${cdAfter}ms and relocates`);

    // 12. Health endpoint responds.
    const res = await fetch(`http://127.0.0.1:${server.port}/health`);
    const health = await res.json();
    assert.equal(health.ok, true);
    assert.ok(health.players >= 3);
    assert.equal(health.bots, 0);
    pass('health endpoint responds with live player count and bot count');

    // ------------------------------------------------------------------ Server C: live slide against a wall, latency, bots
    // 13. Live slide test: walk diagonally into the long east wall (x=38, z -30..-14) and keep sliding along it.
    const slideServer = await startServer({ port: 0, host: '127.0.0.1', dev: false, bots: false, spawns: [[31, -24]], pickupSpots: TEST_PICKUPS });
    const slide = new Client(`ws://127.0.0.1:${slideServer.port}/ws`, 'Slider', 'rings', 'slide-yard');
    try {
      await slide.join();
      const st0 = await slide.waitState((s) => s.players.length === 1, { label: 'slider joined' });
      const p0 = slide.me(st0);
      assert.ok(Math.abs(p0.x - 31) < 0.05 && Math.abs(p0.z + 24) < 0.05, 'slider spawns at its pinned open spawn');
      const samples = [];
      for (let i = 0; i < 32; i++) {
        // Keep steering like the real client does (a player stops moving 1.6 s after the last input).
        slide.send({ t: 'input', mx: 0.7071, my: -0.7071, ax: 1, az: 0 });
        await sleep(90);
        const s = slide.latestState();
        const me = slide.me(s);
        if (!me) continue;
        samples.push({ x: me.x, z: me.z });
        assert.equal(pointBlocked(me.x, me.z, PLAYER_R - 0.03, PLAYER_OBS), false, `live player at ${me.x},${me.z} must never be inside a wall`);
      }
      slide.send({ t: 'input', mx: 0, my: 0, ax: 1, az: 0 });
      const end = samples[samples.length - 1];
      const alongWall = samples.filter((p) => p.z > -30 && p.z < -26);
      assert.ok(alongWall.length >= 3, 'slider touched the wall face');
      const maxAlongX = Math.max(...alongWall.map((p) => p.x));
      assert.ok(maxAlongX <= 37.3 - PLAYER_R + 0.05, `slider stayed outside the wall face (max x ${maxAlongX.toFixed(2)})`);
      assert.ok(samples.some((p) => p.z < -30.5), 'slider passed the end of the wall');
      assert.ok(end.z < -32, `slider kept moving along the wall instead of stopping dead (ended at z ${end.z.toFixed(2)})`);
      assert.ok(Math.abs(end.x - 31) > 1, 'slider actually moved');
      pass(`live slide: walked into the east wall, stopped at x=${maxAlongX.toFixed(2)} and slid on to z=${end.z.toFixed(2)} in 3s`);
    } finally {
      slide.close();
      await slideServer.close();
    }

    // 14. Latency + packet loss test on a dedicated open spawn.
    const latencyServer = await startServer({ port: 0, host: '127.0.0.1', dev: false, bots: false, spawns: [[0, 14]], pickupSpots: TEST_PICKUPS });
    try {
      await latencyCheck(`ws://127.0.0.1:${latencyServer.port}/ws`);
    } finally {
      await latencyServer.close();
    }

    // ------------------------------------------------------------------ Server B: bots on
    console.log('\nArmory Yard bots test (bots on: solo player, bots move, fight and respawn)');
    const botServer = await startServer({ port: 0, host: '127.0.0.1', dev: false, bots: true, spawns: BOT_SPAWNS });
    const botUrl = `ws://127.0.0.1:${botServer.port}/ws`;
    const solo = new Client(botUrl, 'Solo', 'rings', 'solo-yard');
    clients.push(solo);
    try {
      await solo.join();
      const soloState = await solo.waitState(
        (s) => s.players.length === balance.bots.fillTo && s.players.some((p) => p.bot),
        { timeout: 3000, label: 'solo player sees bots' },
      );
      const botsInRoom = soloState.players.filter((p) => p.bot);
      assert.equal(botsInRoom.length, balance.bots.fillTo - 1);
      assert.ok(botsInRoom.every((p) => p.name.startsWith('Bot ')), 'bots have names like "Bot Mjolnir"');
      assert.equal(soloState.players.length, balance.bots.fillTo);
      const firstPos = new Map(botsInRoom.map((p) => [p.id, { x: p.x, z: p.z }]));
      const botIds = new Set(botsInRoom.map((p) => p.id));
      pass(`solo player joins a room with ${botsInRoom.length} bots (${botsInRoom.map((p) => p.name).join(', ')})`);

      // Bots walk toward the player and attack.
      const sinceBotFx = solo.messages.length;
      const botFx = await solo.waitFor((m) => m.t === 'fx' && botIds.has(m.by), {
        timeout: 18000,
        label: 'a bot attacks',
        since: sinceBotFx,
      });
      assert.ok(botIds.has(botFx.by));
      const movedState = await solo.waitState(
        (s) => {
          for (const p of s.players) {
            if (!p.bot) continue;
            const f = firstPos.get(p.id);
            if (f && Math.hypot(p.x - f.x, p.z - f.z) > 1.5) return true;
          }
          return false;
        },
        { timeout: 6000, label: 'bots move around' },
      );
      const movedBot = movedState.players.find((p) => {
        const f = firstPos.get(p.id);
        return p.bot && f && Math.hypot(p.x - f.x, p.z - f.z) > 1.5;
      });
      assert.ok(movedBot, 'at least one bot walked away from its spawn');
      pass('bots walk around the arena and attack with their weapon');

      // Solo player fights back and gets a kill on a bot.
      let killMsg = null;
      const killListener = (m) => {
        if (m.t === 'kill' && m.killer.id === solo.id) killMsg = m;
      };
      solo.listeners.add(killListener);
      const fightStart = Date.now();
      while (!killMsg && Date.now() - fightStart < 60000) {
        const st = solo.latestState();
        if (!st) {
          await sleep(60);
          continue;
        }
        const me = solo.me(st);
        const bots = st.players.filter((p) => p.bot && p.alive);
        if (!me.alive || bots.length === 0) {
          await sleep(90);
          continue;
        }
        let target = null;
        let best = Infinity;
        for (const bt of bots) {
          const d = Math.hypot(bt.x - me.x, bt.z - me.z);
          const score = d + bt.hp * 0.04;
          if (score < best) {
            best = score;
            target = bt;
          }
        }
        const dx = target.x - me.x;
        const dz = target.z - me.z;
        const dist = Math.hypot(dx, dz) || 1;
        const ux = dx / dist;
        const uz = dz / dist;
        solo.send({ t: 'input', mx: dist > 3.4 ? ux : 0, my: dist > 3.4 ? uz : 0, ax: ux, az: uz });
        let desired = me.weapon;
        if (target.hp <= 58 && me.cds[4] < 200 && dist < 5.0) desired = 'gauntlet';
        else if (me.cds[0] < 200 && dist < 11) desired = 'rings';
        else if (me.cds[1] < 200 && dist < 11) desired = 'mjolnir';
        else if (me.cds[4] < 200 && dist < 5.0) desired = 'gauntlet';
        else if (me.cds[2] < 200 && dist < 11) desired = 'shield';
        else if (me.cds[5] < 200 && dist < 12) desired = 'sling';
        if (me.swap === 0 && desired !== me.weapon) {
          solo.send({ t: 'switch', weapon: desired });
        } else if (me.swap === 0 && me.cd < 140) {
          const range = desired === 'gauntlet' ? 4.6 : desired === 'sling' ? 13 : 11.5;
          if (dist <= range) {
            solo.send({ t: 'attack', aimX: target.x, aimZ: target.z, charge: desired === 'mjolnir' ? 0.85 : 0 });
          }
        }
        await sleep(65);
      }
      solo.listeners.delete(killListener);
      assert.ok(killMsg, 'the solo player should land a kill on a bot within 60s');
      assert.ok(botIds.has(killMsg.victim.id));
      assert.ok(killMsg.weapon);
      pass(`solo player killed ${killMsg.victim.name} with ${killMsg.weapon}`);

      // The kill shows on the scoreboard and the bot respawns.
      const scored = await solo.waitState(
        (s) => {
          const me = solo.me(s);
          const victim = s.players.find((p) => p.id === killMsg.victim.id);
          return me && me.kills >= 1 && victim && victim.deaths >= 1;
        },
        { timeout: 2500, label: 'scoreboard shows the bot kill' },
      );
      const victimRow = scored.players.find((p) => p.id === killMsg.victim.id);
      assert.equal(victimRow.alive, false);
      const botRespawnSince = solo.messages.length;
      const botRespawn = await solo.waitFor((m) => m.t === 'event' && m.k === 'respawn' && m.id === killMsg.victim.id, {
        timeout: 6000,
        label: 'bot respawn event',
        since: botRespawnSince,
      });
      assert.ok(Number.isFinite(botRespawn.x) && Number.isFinite(botRespawn.z));
      const botBack = await solo.waitState(
        (s) => {
          const v = s.players.find((p) => p.id === killMsg.victim.id);
          return v && v.alive && v.hp === 100;
        },
        { timeout: 2000, label: 'bot respawned' },
      );
      assert.equal(botBack.players.find((p) => p.id === killMsg.victim.id).hp, 100);
      pass('bot kill counts on the scoreboard and the bot respawns with full health');

      // Health counts humans and bots separately.
      const botHealth = await (await fetch(`http://127.0.0.1:${botServer.port}/health`)).json();
      assert.equal(botHealth.players, 1);
      assert.equal(botHealth.bots, balance.bots.fillTo - 1);
      assert.ok(botHealth.bots >= 2);

      // When the human leaves, the room (and its bots) go away.
      solo.close();
      let cleared = false;
      for (let i = 0; i < 30; i++) {
        await sleep(150);
        const h = await (await fetch(`http://127.0.0.1:${botServer.port}/health`)).json();
        if (h.players === 0 && h.bots === 0) {
          cleared = true;
          break;
        }
      }
      assert.ok(cleared, 'bots should leave with the last human');
      pass('bots leave the room when the last human leaves');
    } finally {
      await botServer.close();
    }

    healChecks();

    console.log(`\nPASS ${results.length} checks`);
  } finally {
    for (const c of clients) {
      try {
        c.close();
      } catch {
        /* ignore */
      }
    }
    await server.close();
  }
}

main().catch((err) => {
  console.error('\nFAIL', err);
  process.exitCode = 1;
});
