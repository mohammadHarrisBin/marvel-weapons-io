// Two real WebSocket clients against the authoritative arena server.
// Run with: npm run test:mp
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { startServer } from '../server/index.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Client {
  constructor(url, name, weapon, room) {
    this.name = name;
    this.weapon = weapon;
    this.room = room;
    this.messages = [];
    this.listeners = new Set();
    this.id = '';
    this.ws = new WebSocket(url);
    this.ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      msg._i = this.messages.length;
      this.messages.push(msg);
      for (const l of [...this.listeners]) l(msg);
    });
    this.ws.on('error', (err) => {
      for (const l of [...this.listeners]) l({ t: '__error', err });
    });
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

  async untilState(pred, opts = {}) {
    return this.waitState(pred, opts);
  }

  me(state) {
    return state.players.find((p) => p.id === this.id);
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

async function main() {
  const server = await startServer({ port: 0, host: '127.0.0.1', dev: false });
  const url = `ws://127.0.0.1:${server.port}/ws`;
  const room = 'test-yard';
  const clients = [];

  try {
    console.log('Armory Yard multiplayer test');

    // 1. Join two clients into the same room.
    const a = new Client(url, 'Alpha', 'rings', room);
    const b = new Client(url, 'Bravo', 'shield', room);
    clients.push(a, b);
    const welcomeA = await a.join();
    const welcomeB = await b.join();
    assert.equal(welcomeA.room, room);
    assert.equal(welcomeB.name, 'Bravo');
    pass('two clients joined the same room');

    const stateA = await a.waitState((s) => s.players.length === 2 && s.players.some((p) => p.id === b.id), {
      label: 'A sees B',
    });
    const stateB = await b.waitState((s) => s.players.length === 2 && s.players.some((p) => p.id === a.id), {
      label: 'B sees A',
    });
    assert.equal(stateA.players.find((p) => p.id === b.id).name, 'Bravo');
    assert.equal(stateB.players.find((p) => p.id === a.id).name, 'Alpha');
    pass('both clients see each other in snapshots');

    // 2. Server-authoritative movement: A walks toward B, B sees A move.
    const a0 = a.me(stateA);
    const b0 = a.me(stateA) && stateA.players.find((p) => p.id === b.id);
    const startX = a0.x;
    const startZ = a0.z;
    let dx = b0.x - a0.x;
    let dz = b0.z - a0.z;
    const len = Math.hypot(dx, dz) || 1;
    dx = (dx / len) * 0.7;
    dz = (dz / len) * 0.7;
    a.send({ t: 'input', mx: dx, my: dz, ax: b0.x - a0.x, az: b0.z - a0.z });
    const movedB = await b.waitState((s) => {
      const pa = s.players.find((p) => p.id === a.id);
      return pa && Math.hypot(pa.x - startX, pa.z - startZ) > 1.0;
    }, { timeout: 2000, label: 'B sees A move' });
    a.send({ t: 'input', mx: 0, my: 0, ax: b0.x - a0.x, az: b0.z - a0.z });
    const movedA = movedB.players.find((p) => p.id === a.id);
    assert.ok(Math.hypot(movedA.x - startX, movedA.z - startZ) > 1.0);
    pass('movement is server-authoritative and visible to the other client');

    // Wait for A to stop moving.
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
    await a.waitState((s) => {
      const pa = a.me(s);
      return pa && pa.cd === 0;
    }, { timeout: 2500, label: 'A rings cooldown' });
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

    // 5. Mjolnir charged throw: last hit is Mjolnir, so the kill is credited to Mjolnir.
    a.send({ t: 'switch', weapon: 'mjolnir' });
    await a.waitState((s) => s.players.find((p) => p.id === a.id)?.weapon === 'mjolnir', { label: 'A switched to mjolnir' });
    await a.waitState((s) => {
      const pa = a.me(s);
      return pa && pa.weapon === 'mjolnir' && pa.cd === 0;
    }, { timeout: 2500, label: 'mjolnir ready' });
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
    const afterKill = await a.waitState((s) => {
      const pa = s.players.find((p) => p.id === a.id);
      const pb = s.players.find((p) => p.id === b.id);
      return pa.kills === 1 && pb.alive === false && pb.deaths === 1 && pb.hp === 0;
    }, { label: 'state after kill' });
    assert.equal(afterKill.players.find((p) => p.id === b.id).alive, false);
    assert.equal(afterKill.players.find((p) => p.id === a.id).kills, 1);
    pass('charged Mjolnir landed the last hit and got the kill credit');

    // 6. Respawn after the short delay with full HP and spawn protection.
    const respawnSince = b.messages.length;
    const respawnEvent = await b.waitFor((m) => m.t === 'event' && m.k === 'respawn' && m.id === b.id, {
      timeout: 5000,
      label: 'respawn event',
      since: respawnSince,
    });
    assert.ok(Number.isFinite(respawnEvent.x) && Number.isFinite(respawnEvent.z));
    const afterRespawn = await b.waitState((s) => {
      const pb = s.players.find((p) => p.id === b.id);
      return pb.alive === true && pb.hp === 100;
    }, { timeout: 1500, label: 'B respawned with 100 hp' });
    const bAfter = afterRespawn.players.find((p) => p.id === b.id);
    assert.equal(bAfter.hp, 100);
    assert.equal(bAfter.prot, true);
    const aAfter = afterRespawn.players.find((p) => p.id === a.id);
    assert.equal(aAfter.kills, 1);
    assert.equal(bAfter.deaths, 1);
    pass('dead player respawned after 3s with full health and spawn protection');

    // 7. Rooms are isolated and duplicate names get a suffix.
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

    // 8. Sling ring is delayed and lands AoE damage at the portal point.
    const fresh = a.latestState();
    const bPos = fresh.players.find((p) => p.id === b.id);
    c.send({ t: 'input', mx: 0, my: 0, ax: 1, az: 0 });
    // Join the same room as a second attacker for the sling test.
    d.close();
    await a.waitFor((m) => m.t === 'event' && m.k === 'leave' && m.id === welcomeD.id, { label: 'D left' });
    const e = new Client(url, 'Echo', 'sling', room);
    clients.push(e);
    await e.join();
    await e.waitState((s) => s.players.length === 3 && s.players.every((p) => p.id !== d.id), { label: 'Echo in room' });
    const eState = e.latestState();
    const ePos = eState.players.find((p) => p.id === e.id);
    await b.waitState((s) => {
      const pb = s.players.find((p) => p.id === b.id);
      return pb && pb.alive && pb.prot === false;
    }, { timeout: 3000, label: 'B spawn protection expired' });
    const targetP = e.latestState().players.find((p) => p.id === b.id);
    const sinceBoomE = e.messages.length;
    const sinceBoomB = b.messages.length;
    const sincePortalA = a.messages.length;
    e.send({ t: 'attack', aimX: targetP.x, aimZ: targetP.z, charge: 0 });
    const portalFx = await a.waitFor((m) => m.t === 'fx' && m.k === 'portal' && m.by === e.id, {
      label: 'portal fx',
      since: sincePortalA,
    });
    assert.ok(Math.hypot(portalFx.tx - targetP.x, portalFx.tz - targetP.z) < 0.01);
    const boom = await b.waitFor((m) => m.t === 'fx' && m.k === 'portalBoom' && m.by === e.id, {
      timeout: 2500,
      label: 'portalBoom fx',
      since: sinceBoomB,
    });
    assert.ok(boom.hits.some((h) => h.id === b.id && h.dmg === 42 || (h.id === b.id && Math.round(h.dmg) === 42)));
    await a.waitFor((m) => m.t === 'fx' && m.k === 'portalBoom' && m.by === e.id, {
      label: 'portalBoom on A',
      since: sincePortalA,
    });
    const afterBoom = await b.waitState((s) => {
      const pb = s.players.find((p) => p.id === b.id);
      return pb.hp <= 100 - 42 || pb.alive === false;
    }, { timeout: 1500, label: 'B took sling damage' });
    const bBoom = afterBoom.players.find((p) => p.id === b.id);
    assert.ok(bBoom.hp <= 58 || bBoom.alive === false);
    await e.waitFor((m) => m.t === 'fx' && m.k === 'portalBoom', { label: 'portalBoom on Echo', since: sinceBoomE });
    pass('Sling Ring portal fires after a delay and lands AoE damage');

    // 9. Health endpoint responds.
    const res = await fetch(`http://127.0.0.1:${server.port}/health`);
    const health = await res.json();
    assert.equal(health.ok, true);
    assert.ok(health.players >= 4);
    pass('health endpoint responds with live player count');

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
