import balance from '../shared/balance.json' with { type: 'json' };
import { playerObstacles, pointBlocked, resolveCircle, segmentBlocked } from '../shared/world.mjs';

const W = balance.weapons;
const A = balance.arena;
const O = balance.obstacles;
const P = balance.pickups;
const B = balance.bots;
const WEAPON_IDS = Object.keys(W);
const PLAYER_R = balance.playerRadius;

const BOT_NAMES = [
  'Bot Mjolnir',
  'Bot Ten Rings',
  'Bot Nova',
  'Bot Slinger',
  'Bot Vibranium',
  'Bot Repulsor',
  'Bot Snap',
  'Bot Storm',
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round2 = (v) => Math.round(v * 100) / 100;
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const rand = (a, b) => a + Math.random() * (b - a);

function sanitizeName(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 14);
}

function sanitizeRoom(value) {
  const id = String(value ?? 'main')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 12);
  return id || 'main';
}

function uniqueName(room, wanted) {
  const taken = new Set([...room.players.values()].map((p) => p.name.toLowerCase()));
  if (!taken.has(wanted.toLowerCase())) return wanted;
  for (let n = 2; n < 100; n++) {
    const suffix = ` ${n}`;
    const candidate = wanted.slice(0, 14 - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return wanted.slice(0, 11) + ' x';
}

// ---------------------------------------------------------------- World geometry
// Collision, push-out and line of sight live in shared/world.mjs so the server,
// the browser prediction and the tests all use the same rules.
const blockedAt = (x, z, margin) => pointBlocked(x, z, margin, O);
const blockedSegment = (x1, z1, x2, z2) => segmentBlocked(x1, z1, x2, z2, O);
// Fighters slide around walls, ruins, pillars and landmarks; small crates and crystals never block movement.
const O_PLAYER = playerObstacles(O);
const slide = (pos, r) => resolveCircle(pos, r, O_PLAYER, A);

/** A random open point that is clear of obstacles, far from fighters and other pickups. */
function randomOpenPoint(room, bound, clearance = 1.8) {
  for (let i = 0; i < 50; i++) {
    const x = rand(-bound, bound);
    const z = rand(-bound, bound);
    if (blockedAt(x, z, clearance)) continue;
    let bad = false;
    for (const p of room.players.values()) {
      if (p.alive && dist2(p.x, p.z, x, z) < 5) {
        bad = true;
        break;
      }
    }
    if (bad) continue;
    for (const pk of room.pickups.values()) {
      if (dist2(pk.x, pk.z, x, z) < 6) {
        bad = true;
        break;
      }
    }
    if (bad) continue;
    return { x: round2(x), z: round2(z) };
  }
  return { x: 0, z: 9 };
}

/**
 * Authoritative arena rooms. The server owns positions, health, cooldowns,
 * weapon swaps, pickups, bots, projectiles with a delay (sling ring) and all
 * kill credit.
 */
export class Arena {
  constructor({ now = Date.now, bots = true, spawns = null, pickupSpots = null } = {}) {
    this.now = now;
    this.rooms = new Map();
    this.nextId = 1;
    this.lastTick = now();
    this.botsEnabled = bots !== false;
    // Tests can pin the spawn ring and pickup spots; normal play uses the shared world.
    this.spawns = spawns && spawns.length ? spawns : balance.spawns;
    this.pickupSpots = pickupSpots && pickupSpots.length ? pickupSpots : null;
    this.nextSpot = 0;
  }

  pickupSpot() {
    if (!this.pickupSpots) return randomOpenPoint(this.spotRoom, P.spawnBound, 1.7);
    const s = this.pickupSpots[this.nextSpot % this.pickupSpots.length];
    this.nextSpot++;
    return { x: s[0], z: s[1] };
  }

  humanCount(room) {
    let n = 0;
    for (const p of room.players.values()) if (!p.isBot) n++;
    return n;
  }

  botTotal() {
    let n = 0;
    for (const room of this.rooms.values()) {
      for (const p of room.players.values()) if (p.isBot) n++;
    }
    return n;
  }

  playerCount() {
    let n = 0;
    for (const room of this.rooms.values()) n += this.humanCount(room);
    return n;
  }

  attach(ws) {
    const conn = { ws, player: null };
    ws.isAlive = true;
    ws.on('message', (data) => {
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg && typeof msg === 'object') this.onMessage(conn, msg);
    });
    ws.on('pong', () => {
      ws.isAlive = true;
    });
    ws.on('close', () => this.onClose(conn));
    ws.on('error', () => {});
  }

  send(ws, msg) {
    if (!ws || ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket closed while sending */
    }
  }

  broadcast(room, msg) {
    const payload = JSON.stringify(msg);
    for (const p of room.players.values()) {
      if (!p.ws || p.ws.readyState !== 1) continue;
      try {
        p.ws.send(payload);
      } catch {
        /* socket closed while sending */
      }
    }
  }

  onMessage(conn, msg) {
    switch (msg.t) {
      case 'join':
        this.join(conn, msg);
        break;
      case 'input':
        if (conn.player) this.onInput(conn.player, msg);
        break;
      case 'attack':
        if (conn.player) this.onAttack(conn.player, msg);
        break;
      case 'block':
        if (conn.player) {
          const p = conn.player;
          p.blocking = !!msg.on && p.weapon === 'shield' && p.alive;
        }
        break;
      case 'switch':
        if (conn.player) this.onSwitch(conn.player, msg);
        break;
      case 'ping':
        this.send(conn.ws, { t: 'pong', ts: msg.ts });
        break;
      default:
        break;
    }
  }

  onClose(conn) {
    const p = conn.player;
    if (!p) return;
    conn.player = null;
    const room = p.room;
    if (room.players.get(p.id) !== p) return;
    room.players.delete(p.id);
    this.broadcast(room, { t: 'event', k: 'leave', id: p.id, name: p.name });
    if (this.humanCount(room) === 0) {
      this.rooms.delete(room.id);
      return;
    }
    this.fillBots(room, this.now());
    this.broadcastState(this.now());
  }

  createRoom(id) {
    const room = { id, players: new Map(), pending: [], pickups: new Map(), nextPickupId: 1 };
    for (let i = 0; i < P.count; i++) this.createPickup(room);
    return room;
  }

  createPickup(room) {
    this.spotRoom = room;
    const spot = this.pickupSpots ? this.pickupSpot() : randomOpenPoint(room, P.spawnBound, 1.7);
    const id = `u${room.nextPickupId++}`;
    room.pickups.set(id, { id, x: spot.x, z: spot.z, active: true, respawnAt: 0 });
    return room.pickups.get(id);
  }

  makePlayer(room, name, weapon, isBot, now) {
    const spawn = this.chooseSpawn(room);
    const pos = slide({ x: spawn[0], z: spawn[1] }, PLAYER_R);
    const x = pos.x;
    const z = pos.z;
    const id = isBot ? `b${this.nextId++}` : `p${this.nextId++}`;
    const p = {
      id,
      name,
      ws: null,
      conn: null,
      room,
      isBot,
      weapon,
      x,
      z,
      facing: Math.atan2(-x, -z),
      moveX: 0,
      moveZ: 0,
      seq: 0,
      sig: '',
      hp: balance.maxHp,
      alive: true,
      blocking: false,
      kills: 0,
      deaths: 0,
      score: 0,
      respawnAt: 0,
      spawnProtectUntil: 0,
      swapUntil: 0,
      cooldowns: Object.fromEntries(WEAPON_IDS.map((w) => [w, 0])),
      lastInputAt: now,
      lastHurtAt: 0,
      joinedAt: now,
      warmupUntil: isBot ? 0 : now + 20000,
      channel: null,
      bot: null,
    };
    if (isBot) {
      p.bot = {
        thinkAt: now + rand(0, 200),
        targetId: null,
        reactionUntil: now + rand(B.reactionMs * 0.6, B.reactionMs * 1.5),
        nextAttackAt: now + rand(B.reactionMs, B.reactionMs * 2),
        switchAt: now + rand(4000, 9000),
        strafe: Math.random() < 0.5 ? -1 : 1,
        strafeAt: now + rand(650, 1500),
        waypoint: null,
        detour: null,
        stuckAt: now + 550,
        lastX: x,
        lastZ: z,
        guardUntil: 0,
      };
    }
    return p;
  }

  join(conn, msg) {
    if (conn.player) return;
    const weapon = WEAPON_IDS.includes(msg.weapon) ? msg.weapon : 'rings';
    const wanted = sanitizeName(msg.name);
    if (wanted.length < 2) {
      this.send(conn.ws, { t: 'error', message: 'Pick a name with 2 to 14 characters.' });
      return;
    }
    const roomId = sanitizeRoom(msg.room);
    let room = this.rooms.get(roomId);
    if (!room) {
      room = this.createRoom(roomId);
      this.rooms.set(roomId, room);
    }
    if (this.humanCount(room) >= balance.maxPlayersPerRoom) {
      this.send(conn.ws, { t: 'error', message: 'This arena is full. Ask a friend for a fresh room link.' });
      return;
    }

    const now = this.now();
    const name = uniqueName(room, wanted);
    const p = this.makePlayer(room, name, weapon, false, now);
    p.ws = conn.ws;
    p.conn = conn;
    conn.player = p;
    room.players.set(p.id, p);
    // A newcomer has not seen any earlier snapshot, so resend every fighter's slow fields once.
    for (const q of room.players.values()) q.sig = '';
    this.fillBots(room, now);

    this.send(conn.ws, {
      t: 'welcome',
      id: p.id,
      room: roomId,
      name,
      player: this.serializePlayer(p, now),
      arena: A,
      pickups: [...room.pickups.values()].filter((pk) => pk.active).map((pk) => ({ id: pk.id, x: pk.x, z: pk.z })),
      now,
    });
    this.broadcast(room, { t: 'event', k: 'join', id: p.id, name });
    this.broadcastState(now);
  }

  // ---------------------------------------------------------------- Bots

  fillBots(room, now) {
    if (!this.botsEnabled) return;
    const humans = this.humanCount(room);
    if (humans === 0) return;
    const want = clamp(B.fillTo - humans, B.minBots, B.maxBots);
    const bots = [...room.players.values()].filter((p) => p.isBot);
    while (bots.length < want) {
      const bot = this.addBot(room, now);
      if (!bot) break;
      bots.push(bot);
    }
    while (bots.length > want) {
      const bot = bots.pop();
      room.players.delete(bot.id);
    }
    if (bots.length !== want) this.broadcastState(now);
  }

  addBot(room, now) {
    const used = new Set([...room.players.values()].map((p) => p.name.toLowerCase()));
    const free = BOT_NAMES.filter((n) => !used.has(n.toLowerCase()));
    let name = free.length ? free[Math.floor(Math.random() * free.length)] : 'Bot Yard';
    name = uniqueName(room, name);
    const weapon = WEAPON_IDS[Math.floor(Math.random() * WEAPON_IDS.length)];
    const bot = this.makePlayer(room, name, weapon, true, now);
    room.players.set(bot.id, bot);
    return bot;
  }

  botPickTarget(room, p) {
    const now = this.now();
    let best = null;
    let bestScore = Infinity;
    for (const v of room.players.values()) {
      if (v === p || !v.alive) continue;
      const d = dist2(p.x, p.z, v.x, v.z);
      // Spread bots across targets: a victim already chased by another bot is less attractive,
      // so a solo player is not swarmed by the whole yard at once.
      let pressure = 0;
      for (const o of room.players.values()) {
        if (o !== p && o.isBot && o.bot && o.bot.targetId === v.id) pressure++;
      }
      // humans are the preferred prey; bots fight bots only when nobody else is near
      const score =
        d * (v.isBot ? 1.6 : 1) + (v.spawnProtectUntil > now ? 6 : 0) + pressure * (v.isBot ? 2.5 : 8);
      if (score < bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  botPreferredRange(weapon) {
    switch (weapon) {
      case 'gauntlet':
        return 2.3;
      case 'sling':
        return 8.5;
      case 'shield':
        return 6.2;
      case 'rings':
        return 7.5;
      case 'mjolnir':
        return 9.0;
      case 'repulsor':
        return 10.5;
      case 'staff':
        return 8;
      default:
        return 8;
    }
  }

  botAttackRange(weapon) {
    switch (weapon) {
      case 'gauntlet':
        return 4.8;
      case 'sling':
        return 13;
      case 'shield':
        return 12;
      case 'rings':
        return 12;
      case 'mjolnir':
        return 13;
      case 'repulsor':
        return 15;
      case 'staff':
        return 0;
      default:
        return 12;
    }
  }

  /** A hurt bot that is out of a fight pulls out the staff and heals, like a human would. */
  botWantsHeal(p, dist) {
    if (p.hp > balance.maxHp * B.healBelow) return false;
    if ((p.cooldowns.staff || 0) > 500) return false;
    return dist > B.healCalm;
  }

  botChooseWeapon(p, target, dist) {
    const ready = (id) => (p.cooldowns[id] || 0) < 500;
    if (this.botWantsHeal(p, dist) && p.weapon !== 'staff') return 'staff';
    if (target && target.hp <= 70 && dist < 4.8 && ready('gauntlet')) return 'gauntlet';
    if (p.hp <= B.blockHp && dist < 9 && ready('shield')) return 'shield';
    const pool = WEAPON_IDS.filter((id) => id !== p.weapon && id !== 'gauntlet' && id !== 'staff' && ready(id));
    if (!pool.length) return null;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  botTick(room, p, dt, now) {
    const b = p.bot;
    let target = b.targetId ? room.players.get(b.targetId) : null;
    if (!target || !target.alive) {
      target = this.botPickTarget(room, p);
      b.targetId = target ? target.id : null;
      if (target) {
        b.reactionUntil = now + rand(B.reactionMs * 0.6, B.reactionMs * 1.4);
        b.nextAttackAt = Math.max(b.nextAttackAt, b.reactionUntil);
      }
    }
    if (now >= b.thinkAt) {
      b.thinkAt = now + B.thinkMs + rand(0, 90);
      const nt = this.botPickTarget(room, p);
      if (nt && nt.id !== b.targetId) {
        b.targetId = nt.id;
        target = nt;
        b.reactionUntil = now + rand(B.reactionMs * 0.7, B.reactionMs * 1.5);
        b.nextAttackAt = Math.max(b.nextAttackAt, b.reactionUntil);
      }
    }

    const speed = balance.moveSpeed * B.moveFactor * (p.channel ? W.staff.slow : 1);
    let mx = 0;
    let mz = 0;
    let dist = Infinity;
    if (target) {
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      dist = Math.hypot(dx, dz) || 1e-3;
      const ux = dx / dist;
      const uz = dz / dist;
      p.facing = Math.atan2(ux, uz);
      const pref = this.botPreferredRange(p.weapon);
      if (now >= b.strafeAt) {
        b.strafeAt = now + rand(700, 1600);
        b.strafe = Math.random() < 0.5 ? -1 : 1;
      }
      let radial = 0;
      if (dist > pref + 1.5) radial = 1;
      else if (dist < pref - 1.8) radial = -1;
      const side = radial >= 0 ? 0.55 : 0.85;
      mx = ux * radial + -uz * b.strafe * side;
      mz = uz * radial + ux * b.strafe * side;
    } else {
      if (!b.waypoint || now >= b.waypoint.until || dist2(b.waypoint.x, b.waypoint.z, p.x, p.z) < 1.3) {
        const spot = randomOpenPoint(room, 58, 1.5);
        b.waypoint = { x: spot.x, z: spot.z, until: now + rand(3500, 6500) };
      }
      const dx = b.waypoint.x - p.x;
      const dz = b.waypoint.z - p.z;
      const d = Math.hypot(dx, dz) || 1e-3;
      mx = dx / d;
      mz = dz / d;
      p.facing = Math.atan2(mx, mz);
    }

    // Stuck? Sidestep toward a detour point for a moment.
    if (now >= b.stuckAt) {
      const moved = dist2(p.x, p.z, b.lastX, b.lastZ);
      if (moved < 0.35 && (Math.abs(mx) > 0.01 || Math.abs(mz) > 0.01)) {
        const tx = -mz * b.strafe;
        const tz = mx * b.strafe;
        const spot = { x: p.x + mx * 2.2 + tx * 4.5, z: p.z + mz * 2.2 + tz * 4.5 };
        const pos = slide({ x: spot.x, z: spot.z }, PLAYER_R);
        b.detour = { x: pos.x, z: pos.z, until: now + rand(700, 1200) };
        b.strafe = -b.strafe;
      }
      b.lastX = p.x;
      b.lastZ = p.z;
      b.stuckAt = now + 550;
    }
    if (b.detour && now < b.detour.until) {
      const dx = b.detour.x - p.x;
      const dz = b.detour.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.5) {
        mx = dx / d;
        mz = dz / d;
      }
    }

    // While the staff channels, step away from the nearest rival instead of fighting.
    if (p.channel && target) {
      const dx = p.x - target.x;
      const dz = p.z - target.z;
      const d = Math.hypot(dx, dz) || 1e-3;
      mx = dx / d;
      mz = dz / d;
    }
    const ml = Math.hypot(mx, mz);
    if (ml > 1e-3) {
      mx /= ml;
      mz /= ml;
    } else {
      mx = 0;
      mz = 0;
    }
    const pos = { x: p.x + mx * speed * dt, z: p.z + mz * speed * dt };
    slide(pos, PLAYER_R);
    p.x = pos.x;
    p.z = pos.z;
    p.moveX = mx;
    p.moveZ = mz;
    p.lastInputAt = now;

    // Pull out the staff at once when hurt and out of a fight (above movement already applied).
    if (p.weapon !== 'staff' && now >= p.swapUntil && this.botWantsHeal(p, dist)) {
      this.onSwitch(p, { weapon: 'staff' });
    }

    // Weapon choice with the same swap delay a human has.
    if (now >= b.switchAt && now >= p.swapUntil) {
      b.switchAt = now + rand(5000, 10000);
      const choice = this.botChooseWeapon(p, target, dist);
      if (choice && choice !== p.weapon) this.onSwitch(p, { weapon: choice });
    }

    // Shield bots turtle for a moment after taking damage at low health.
    if (p.weapon === 'shield' && target && p.hp <= B.blockHp && dist < 11 && now - p.lastHurtAt < 900) {
      p.blocking = true;
      b.guardUntil = now + 650;
    } else if (now >= b.guardUntil && p.blocking) {
      p.blocking = false;
    }

    if (p.weapon === 'staff') {
      // Channel the heal while the yard is calm around the bot.
      if (!p.channel && now >= p.swapUntil && (p.cooldowns.staff || 0) <= 0.5 && dist > 5.5) {
        p.blocking = false;
        this.onAttack(p, {});
      }
      return;
    }
    if (!target || p.blocking) return;
    if (now < b.reactionUntil || now < b.nextAttackAt || now < p.swapUntil) return;
    if ((p.cooldowns[p.weapon] || 0) > 0.5) return;
    const w = W[p.weapon];
    if (dist > this.botAttackRange(p.weapon)) return;
    if (dist > 1.8 && blockedSegment(p.x, p.z, target.x, target.z)) return;

    // Warm-up: for a player's first 20 seconds bots shoot slower and miss more, so the first kill comes easy.
    const warm = !target.isBot && now < (target.warmupUntil || 0);
    const jitter = B.aimJitter * (0.35 + Math.min(1.2, dist / 14)) * (warm ? 3.2 : 1);
    let tx = target.x + rand(-jitter, jitter);
    let tz = target.z + rand(-jitter, jitter);
    if (p.weapon === 'sling') {
      tx += target.moveX * (w.delayMs / 1000) * 0.7;
      tz += target.moveZ * (w.delayMs / 1000) * 0.7;
      const t = this.clampPortalTarget(p, tx, tz, w.castRange);
      tx = t.x;
      tz = t.z;
    }
    let charge = 0;
    if (p.weapon === 'mjolnir' && dist > 5 && Math.random() < 0.4) charge = rand(0.45, 1);
    if (p.weapon === 'repulsor' && dist > 6 && Math.random() < 0.3) charge = rand(0.4, 1);
    p.blocking = false;
    this.onAttack(p, { aimX: tx, aimZ: tz, charge });
    b.nextAttackAt = now + B.attackGapMs * rand(0.7, 1.6) * (warm ? 1.9 : 1);
  }

  // ---------------------------------------------------------------- Input and actions

  chooseSpawn(room) {
    let best = this.spawns[0];
    let bestScore = -1;
    for (const s of this.spawns) {
      let nearest = Infinity;
      for (const p of room.players.values()) {
        if (!p.alive) continue;
        nearest = Math.min(nearest, dist2(p.x, p.z, s[0], s[1]));
      }
      const score = nearest + Math.random() * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = s;
      }
    }
    return best;
  }

  onInput(p, msg) {
    const now = this.now();
    const mx = Number(msg.mx);
    const my = Number(msg.my);
    if (Number.isFinite(mx) && Number.isFinite(my)) {
      let x = mx;
      let y = my;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      p.moveX = Math.abs(x) < 1e-4 ? 0 : x;
      p.moveZ = Math.abs(y) < 1e-4 ? 0 : y;
    }
    const ax = Number(msg.ax);
    const az = Number(msg.az);
    if (Number.isFinite(ax) && Number.isFinite(az) && ax * ax + az * az > 1e-4) {
      p.facing = Math.atan2(ax, az);
    }
    if (Number.isFinite(Number(msg.s))) p.seq = Number(msg.s);
    p.lastInputAt = now;
  }

  onSwitch(p, msg) {
    const weapon = msg.weapon;
    if (!WEAPON_IDS.includes(weapon) || p.weapon === weapon) return;
    const now = this.now();
    if (now < p.swapUntil) return; // one swap at a time
    if (p.channel) this.endChannel(p);
    p.weapon = weapon;
    p.blocking = false;
    p.swapUntil = now + balance.swapMs;
  }

  aimVector(p, aimX, aimZ) {
    let dx = aimX - p.x;
    let dz = aimZ - p.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.001) {
      dx = Math.sin(p.facing);
      dz = Math.cos(p.facing);
    } else {
      dx /= len;
      dz /= len;
    }
    return { x: dx, z: dz };
  }

  hasLineOfSight(room, p, v) {
    if (dist2(p.x, p.z, v.x, v.z) < 1.9) return true;
    return !blockedSegment(p.x, p.z, v.x, v.z);
  }

  /** Closest rival to the aim point; falls back to the best target in the aim cone. Hits need line of sight. */
  pickByAim(room, p, aimX, aimZ, range, radius, coneCos) {
    const now = this.now();
    const dir = this.aimVector(p, aimX, aimZ);
    let near = null;
    let nearD = Infinity;
    let cone = null;
    let coneScore = -Infinity;
    for (const v of room.players.values()) {
      if (v === p || !v.alive) continue;
      if (v.spawnProtectUntil > now) continue;
      const dx = v.x - p.x;
      const dz = v.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > range || d < 0.001) continue;
      const dot = (dx * dir.x + dz * dir.z) / d;
      if (!this.hasLineOfSight(room, p, v)) continue;
      const aimD = Math.hypot(v.x - aimX, v.z - aimZ);
      if (aimD <= radius && dot > 0.05 && aimD < nearD) {
        nearD = aimD;
        near = v;
      }
      const score = dot * 3 - d * 0.04;
      if (dot >= coneCos && score > coneScore) {
        coneScore = score;
        cone = v;
      }
    }
    return near || cone;
  }

  clampPortalTarget(p, aimX, aimZ, castRange) {
    let dx = aimX - p.x;
    let dz = aimZ - p.z;
    const len = Math.hypot(dx, dz);
    if (len > castRange) {
      dx *= castRange / len;
      dz *= castRange / len;
    }
    const pos = slide(
      {
        x: clamp(p.x + dx, A.xMin + 0.4, A.xMax - 0.4),
        z: clamp(p.z + dz, A.zMin + 0.4, A.zMax - 0.4),
      },
      0.6,
    );
    return { x: round2(pos.x), z: round2(pos.z) };
  }

  onAttack(p, msg) {
    if (!p.alive) return;
    const now = this.now();
    const room = p.room;
    const weapon = p.weapon;
    const w = W[weapon];
    if (now < p.swapUntil) {
      this.send(p.ws, { t: 'deny', weapon, swap: Math.round(p.swapUntil - now) });
      return;
    }
    let aimX = Number(msg.aimX);
    let aimZ = Number(msg.aimZ);
    if (!Number.isFinite(aimX) || !Number.isFinite(aimZ)) {
      aimX = p.x + Math.sin(p.facing) * 5;
      aimZ = p.z + Math.cos(p.facing) * 5;
    }
    aimX = clamp(aimX, A.xMin - 2, A.xMax + 2);
    aimZ = clamp(aimZ, A.zMin - 2, A.zMax + 2);
    const charge = clamp(Number(msg.charge) || 0, 0, 1);

    let heavy = false;
    let cdMs = w.cooldownMs;
    if (weapon === 'repulsor') {
      heavy = charge >= w.heavyThreshold;
      cdMs = heavy ? w.beamCooldownMs : w.palmCooldownMs;
    } else if (weapon === 'mjolnir') {
      heavy = charge >= w.heavyThreshold;
    }

    if ((p.cooldowns[weapon] || 0) > 0.5) {
      this.send(p.ws, { t: 'deny', weapon, cd: Math.round(p.cooldowns[weapon]) });
      return;
    }
    p.cooldowns[weapon] = Math.round(cdMs * (p.isBot ? B.cooldownFactor : 1));
    p.blocking = false;
    p.spawnProtectUntil = 0; // attacking gives up spawn protection

    if (weapon === 'staff') {
      if (p.channel) this.endChannel(p);
      p.channel = { startedAt: now, until: now + w.castMs, nextTickAt: now + w.tickMs };
      this.broadcast(room, {
        t: 'fx',
        k: 'heal',
        by: p.id,
        x: round2(p.x),
        z: round2(p.z),
        radius: w.radius,
        castMs: w.castMs,
        tickMs: w.tickMs,
        amount: w.healPerTick,
        hits: [],
      });
      return;
    }

    const fx = this.resolveAttack(room, p, weapon, w, aimX, aimZ, charge, heavy, now);
    if (fx) this.broadcast(room, fx);
  }

  resolveAttack(room, p, weapon, w, aimX, aimZ, charge, heavy, now) {
    const hits = [];
    const dir = this.aimVector(p, aimX, aimZ);
    const base = { t: 'fx', by: p.id, x: round2(p.x), z: round2(p.z), aimX: round2(aimX), aimZ: round2(aimZ) };

    if (weapon === 'rings') {
      const candidates = [];
      const nowT = this.now();
      for (const v of room.players.values()) {
        if (v === p || !v.alive || v.spawnProtectUntil > nowT) continue;
        const dx = v.x - p.x;
        const dz = v.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > w.range || d < 0.001) continue;
        const dot = (dx * dir.x + dz * dir.z) / d;
        if (dot < w.coneCos) continue;
        if (!this.hasLineOfSight(room, p, v)) continue;
        const aimD = Math.hypot(v.x - aimX, v.z - aimZ);
        candidates.push({ v, score: aimD + (1 - dot) * 6 + d * 0.02 });
      }
      const primary = this.pickByAim(room, p, aimX, aimZ, w.range, w.aimRadius, w.coneCos);
      if (primary && !candidates.some((c) => c.v === primary)) {
        candidates.unshift({ v: primary, score: -1 });
      }
      candidates.sort((a, b) => a.score - b.score);

      let remaining = w.rings;
      let idx = 0;
      while (remaining > 0) {
        while (idx < candidates.length && !candidates[idx].v.alive) idx++;
        if (idx >= candidates.length) break;
        const target = candidates[idx].v;
        const res = this.damage(room, p, target, w.ringDamage, 'rings');
        remaining--;
        if (res) {
          hits.push(res);
          if (!target.alive) idx++;
        } else {
          idx++;
        }
      }
      return { ...base, k: 'rings', charge: 0, hits };
    }

    if (weapon === 'mjolnir') {
      let primaryId = null;
      const target = this.pickByAim(room, p, aimX, aimZ, w.range, w.aimRadius, w.coneCos);
      if (target) {
        const res = this.damage(room, p, target, w.throwDamage, 'mjolnir');
        if (res) {
          hits.push(res);
          primaryId = target.id;
        }
      }
      if (heavy) {
        const lx = clamp(aimX, A.xMin, A.xMax);
        const lz = clamp(aimZ, A.zMin, A.zMax);
        const ldmg = w.lightningBase + w.lightningScale * charge;
        for (const v of [...room.players.values()]) {
          if (v === p || !v.alive) continue;
          if (dist2(v.x, v.z, lx, lz) <= w.lightningRadius) {
            const res = this.damage(room, p, v, ldmg, 'mjolnir');
            if (res) hits.push(res);
          }
        }
      }
      return {
        ...base,
        k: 'mjolnir',
        charge: heavy ? round2(charge) : 0,
        heavy,
        primaryId,
        hits,
      };
    }

    if (weapon === 'shield') {
      const first = this.pickByAim(room, p, aimX, aimZ, w.range, w.aimRadius, w.coneCos);
      const chain = [];
      if (first) {
        chain.push(first);
        let current = first;
        for (let i = 1; i < w.bounces; i++) {
          let next = null;
          let best = Infinity;
          for (const v of room.players.values()) {
            if (v === p || !v.alive || chain.includes(v)) continue;
            const d = dist2(v.x, v.z, current.x, current.z);
            if (d <= w.chainRange && d < best && !blockedSegment(current.x, current.z, v.x, v.z)) {
              best = d;
              next = v;
            }
          }
          if (!next) break;
          chain.push(next);
          current = next;
        }
        for (const t of chain) {
          const res = this.damage(room, p, t, w.damage, 'shield');
          if (res) hits.push(res);
        }
      }
      return { ...base, k: 'shield', targets: chain.map((t) => t.id), hits };
    }

    if (weapon === 'repulsor') {
      if (heavy) {
        for (const v of [...room.players.values()]) {
          if (v === p || !v.alive) continue;
          const dx = v.x - p.x;
          const dz = v.z - p.z;
          const proj = dx * dir.x + dz * dir.z;
          if (proj <= 0 || proj > w.beamRange) continue;
          const perp = Math.abs(dx * dir.z - dz * dir.x);
          if (perp <= w.beamRadius && !blockedSegment(p.x, p.z, v.x, v.z)) {
            const res = this.damage(room, p, v, w.beamBase + w.beamScale * charge, 'repulsor');
            if (res) hits.push(res);
          }
        }
        return { ...base, k: 'unibeam', charge: round2(charge), hits };
      }
      const target = this.pickByAim(room, p, aimX, aimZ, w.palmRange, w.palmAimRadius, w.palmConeCos);
      if (target) {
        const res = this.damage(room, p, target, w.palmDamage, 'repulsor');
        if (res) hits.push(res);
      }
      return { ...base, k: 'palm', charge: 0, hits };
    }

    if (weapon === 'gauntlet') {
      for (const v of [...room.players.values()]) {
        if (v === p || !v.alive) continue;
        if (dist2(v.x, v.z, p.x, p.z) <= w.radius) {
          const res = this.damage(room, p, v, w.damage, 'gauntlet');
          if (res) hits.push(res);
        }
      }
      return { ...base, k: 'snap', charge: 0, hits };
    }

    if (weapon === 'sling') {
      const t = this.clampPortalTarget(p, aimX, aimZ, w.castRange);
      room.pending.push({
        at: now + w.delayMs,
        kind: 'portalBoom',
        casterId: p.id,
        tx: t.x,
        tz: t.z,
        radius: w.radius,
        damage: w.damage,
      });
      return { ...base, k: 'portal', tx: round2(t.x), tz: round2(t.z), hits: [] };
    }

    return null;
  }

  /** Stop a staff channel early (weapon swap or death) and tell the clients to fade the aura. */
  endChannel(p) {
    if (!p.channel) return;
    p.channel = null;
    this.broadcast(p.room, { t: 'fx', k: 'healEnd', by: p.id, x: round2(p.x), z: round2(p.z), hits: [] });
  }

  /**
   * Staff channel: every tick heals the caster and every other living human within the radius.
   * Bots only heal themselves, because every bot is a rival in a free-for-all.
   */
  tickHeal(room, p, now) {
    const ch = p.channel;
    if (!ch) return;
    if (!p.alive || p.weapon !== 'staff') {
      this.endChannel(p);
      return;
    }
    const w = W.staff;
    while (p.channel && now >= ch.nextTickAt && now < ch.until + w.tickMs) {
      ch.nextTickAt += w.tickMs;
      const healed = [];
      for (const v of room.players.values()) {
        if (!v.alive) continue;
        if (v !== p && (v.isBot || p.isBot)) continue;
        if (dist2(v.x, v.z, p.x, p.z) > w.radius) continue;
        const before = v.hp;
        v.hp = Math.min(balance.maxHp, v.hp + w.healPerTick);
        const gain = v.hp - before;
        if (gain > 0) healed.push({ id: v.id, amount: gain, hp: v.hp, x: round2(v.x), z: round2(v.z) });
      }
      this.broadcast(room, {
        t: 'fx',
        k: 'healTick',
        by: p.id,
        x: round2(p.x),
        z: round2(p.z),
        radius: w.radius,
        amount: w.healPerTick,
        heal: healed,
        hits: [],
      });
      if (now >= ch.until) break;
    }
    if (now >= ch.until) this.endChannel(p);
  }

  damage(room, attacker, victim, amount, weaponId) {
    if (!victim.alive) return null;
    const now = this.now();
    if (victim.spawnProtectUntil > now) return null;
    let dmg = amount * (attacker.isBot ? B.damageFactor : 1);
    if (attacker.isBot && !victim.isBot && now < (victim.warmupUntil || 0)) dmg *= 0.55;
    if (victim.blocking && victim.weapon === 'shield') {
      dmg *= 1 - W.shield.blockReduction;
    }
    dmg = Math.max(1, Math.round(dmg));
    victim.hp = Math.max(0, victim.hp - dmg);
    victim.lastHurtAt = now;
    attacker.score += dmg;
    const killed = victim.hp <= 0;
    // Small knockback so hits have weight: push the victim away from the attacker,
    // more for heavy weapons, and slide along walls so nobody is pushed into props.
    if (!killed) {
      const kb = weaponId === 'mjolnir' || weaponId === 'gauntlet' || weaponId === 'sling' ? 0.62 : weaponId === 'rings' ? 0.16 : 0.36;
      const dx = victim.x - attacker.x;
      const dz = victim.z - attacker.z;
      const len = Math.hypot(dx, dz);
      if (len > 0.05) {
        const pos = { x: victim.x + (dx / len) * kb, z: victim.z + (dz / len) * kb };
        slide(pos, PLAYER_R);
        victim.x = pos.x;
        victim.z = pos.z;
      }
    }
    const hit = { id: victim.id, dmg, killed, x: round2(victim.x), z: round2(victim.z) };
    if (killed) this.killPlayer(room, attacker, victim, weaponId);
    return hit;
  }

  killPlayer(room, attacker, victim, weaponId) {
    const now = this.now();
    victim.alive = false;
    victim.hp = 0;
    victim.deaths++;
    victim.blocking = false;
    victim.moveX = 0;
    victim.moveZ = 0;
    victim.respawnAt = now + balance.respawnMs;
    victim.spawnProtectUntil = 0;
    if (victim.channel) this.endChannel(victim);
    attacker.kills++;
    attacker.score += balance.killBonus;
    this.broadcast(room, {
      t: 'kill',
      killer: { id: attacker.id, name: attacker.name },
      victim: { id: victim.id, name: victim.name },
      weapon: weaponId,
      x: round2(victim.x),
      z: round2(victim.z),
    });
  }

  detonatePortal(room, item, now) {
    const caster = room.players.get(item.casterId);
    if (!caster) return;
    const hits = [];
    for (const v of [...room.players.values()]) {
      if (v === caster || !v.alive) continue;
      if (dist2(v.x, v.z, item.tx, item.tz) <= item.radius) {
        const res = this.damage(room, caster, v, item.damage, 'sling');
        if (res) hits.push(res);
      }
    }
    this.broadcast(room, {
      t: 'fx',
      k: 'portalBoom',
      by: caster.id,
      x: round2(item.tx),
      z: round2(item.tz),
      tx: round2(item.tx),
      tz: round2(item.tz),
      hits,
    });
  }

  respawn(room, p, now) {
    const spawn = this.chooseSpawn(room);
    const pos = slide({ x: spawn[0], z: spawn[1] }, PLAYER_R);
    const x = pos.x;
    const z = pos.z;
    p.x = x;
    p.z = z;
    p.hp = balance.maxHp;
    p.alive = true;
    p.blocking = false;
    p.respawnAt = 0;
    p.swapUntil = 0;
    p.channel = null;
    p.moveX = 0;
    p.moveZ = 0;
    p.spawnProtectUntil = now + balance.spawnProtectMs;
    p.facing = Math.atan2(-x, -z);
    for (const w of WEAPON_IDS) p.cooldowns[w] = 0;
    if (p.bot) {
      p.bot.targetId = null;
      p.bot.waypoint = null;
      p.bot.detour = null;
      p.bot.nextAttackAt = now + rand(B.reactionMs, B.reactionMs * 2);
      p.bot.reactionUntil = p.bot.nextAttackAt;
      p.bot.stuckAt = now + 550;
      p.bot.lastX = x;
      p.bot.lastZ = z;
    }
    this.broadcast(room, { t: 'event', k: 'respawn', id: p.id, name: p.name, x, z });
  }

  // ---------------------------------------------------------------- Pickups

  updatePickups(room, now) {
    this.spotRoom = room;
    for (const pk of room.pickups.values()) {
      if (!pk.active && now >= pk.respawnAt) {
        const spot = this.pickupSpots ? this.pickupSpot() : randomOpenPoint(room, P.spawnBound, 1.7);
        pk.x = spot.x;
        pk.z = spot.z;
        pk.active = true;
        pk.respawnAt = 0;
        this.broadcast(room, { t: 'event', k: 'pickupReady', id: pk.id, x: pk.x, z: pk.z });
      }
    }
    for (const p of room.players.values()) {
      if (p.isBot || !p.alive) continue;
      for (const pk of room.pickups.values()) {
        if (!pk.active) continue;
        if (dist2(p.x, p.z, pk.x, pk.z) > P.radius) continue;
        const cut = P.cooldownCutMs;
        for (const w of WEAPON_IDS) p.cooldowns[w] = Math.max(0, p.cooldowns[w] - cut);
        p.swapUntil = Math.max(0, p.swapUntil - cut);
        const takenX = pk.x;
        const takenZ = pk.z;
        const spot = this.pickupSpots ? this.pickupSpot() : randomOpenPoint(room, P.spawnBound, 1.7);
        pk.x = spot.x;
        pk.z = spot.z;
        pk.active = false;
        pk.respawnAt = now + P.respawnMs;
        this.broadcast(room, {
          t: 'event',
          k: 'pickup',
          id: pk.id,
          by: p.id,
          byName: p.name,
          x: pk.x,
          z: pk.z,
          takenX: round2(takenX),
          takenZ: round2(takenZ),
          cut,
          respawnMs: P.respawnMs,
        });
        break;
      }
    }
  }

  // ---------------------------------------------------------------- Tick

  tick(now = this.now()) {
    const dtMs = clamp(now - this.lastTick, 0, 100);
    this.lastTick = now;
    const dt = dtMs / 1000;
    for (const room of this.rooms.values()) {
      for (const p of [...room.players.values()]) {
        for (const w of WEAPON_IDS) {
          if (p.cooldowns[w] > 0) p.cooldowns[w] = Math.max(0, p.cooldowns[w] - dtMs);
        }
        if (p.alive) {
          if (p.channel) this.tickHeal(room, p, now);
          if (p.isBot) {
            this.botTick(room, p, dt, now);
          } else {
            const moving = now - p.lastInputAt < 1600;
            if (moving && (p.moveX !== 0 || p.moveZ !== 0)) {
              let slow = p.blocking && p.weapon === 'shield' ? W.shield.blockSlow : 1;
              if (p.channel) slow = Math.min(slow, W.staff.slow);
              const speed = balance.moveSpeed * slow;
              const pos = { x: p.x + p.moveX * speed * dt, z: p.z + p.moveZ * speed * dt };
              slide(pos, PLAYER_R);
              p.x = pos.x;
              p.z = pos.z;
            }
          }
        } else if (p.respawnAt > 0 && now >= p.respawnAt) {
          this.respawn(room, p, now);
        }
      }
      for (let i = room.pending.length - 1; i >= 0; i--) {
        const item = room.pending[i];
        if (item.at <= now) {
          room.pending.splice(i, 1);
          this.detonatePortal(room, item, now);
        }
      }
      this.updatePickups(room, now);
    }
    for (const [id, room] of this.rooms) {
      if (this.humanCount(room) === 0) this.rooms.delete(id);
    }
  }

  serializePlayer(p, now = this.now()) {
    return {
      id: p.id,
      name: p.name,
      bot: p.isBot,
      weapon: p.weapon,
      x: round2(p.x),
      z: round2(p.z),
      facing: round2(p.facing),
      hp: p.hp,
      alive: p.alive,
      blocking: p.blocking,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      cd: Math.round(p.cooldowns[p.weapon] || 0),
      cds: WEAPON_IDS.map((w) => Math.round(p.cooldowns[w] || 0)),
      swap: p.alive ? Math.max(0, Math.round(p.swapUntil - now)) : 0,
      respawnIn: p.alive ? 0 : Math.max(0, Math.round(((p.respawnAt - now) / 1000) * 100) / 100),
      prot: p.alive && p.spawnProtectUntil > now,
    };
  }

  /**
   * Small, light snapshots. Every fighter is a short tuple:
   *   [id, x, z, facing, hp, flags, weaponIdx?, kills?, deaths?, score?, name?]
   * flags: 1 alive, 2 blocking, 4 spawn protected, 8 bot.
   * The slow fields (weapon, kills, deaths, score, name) are appended only when
   * they changed since the last snapshot for that fighter.
   * Cooldowns, swap pause and respawn countdown go to each human separately in
   * broadcastMe() so they are never repeated for every fighter on every tick.
   */
  stateTuple(p, now) {
    const flags =
      (p.alive ? 1 : 0) |
      (p.blocking ? 2 : 0) |
      (p.alive && p.spawnProtectUntil > now ? 4 : 0) |
      (p.isBot ? 8 : 0);
    const tuple = [p.id, round2(p.x), round2(p.z), round2(p.facing), p.hp, flags];
    const extras = [WEAPON_IDS.indexOf(p.weapon), p.kills, p.deaths, p.score, p.name];
    const sig = extras.join('|');
    if (p.sig !== sig) {
      p.sig = sig;
      for (const e of extras) tuple.push(e);
    }
    return tuple;
  }

  broadcastState(now = this.now()) {
    for (const room of this.rooms.values()) {
      if (room.players.size === 0) continue;
      const tuples = [];
      for (const p of room.players.values()) tuples.push(this.stateTuple(p, now));
      const payload = JSON.stringify({ t: 's', n: now, p: tuples });
      for (const p of room.players.values()) {
        if (!p.ws || p.ws.readyState !== 1) continue;
        try {
          p.ws.send(payload);
        } catch {
          /* socket closed while sending */
        }
      }
    }
  }

  /** Per-human status: own cooldowns, swap pause, respawn countdown and movement ack. */
  broadcastMe(now = this.now()) {
    for (const room of this.rooms.values()) {
      for (const p of room.players.values()) {
        if (p.isBot || !p.ws || p.ws.readyState !== 1) continue;
        const msg = {
          t: 'me',
          cd: Math.round(p.cooldowns[p.weapon] || 0),
          cds: WEAPON_IDS.map((w) => Math.round(p.cooldowns[w] || 0)),
          sw: p.alive ? Math.max(0, Math.round(p.swapUntil - now)) : 0,
          r: p.alive ? 0 : Math.max(0, Math.round(((p.respawnAt - now) / 1000) * 100) / 100),
          s: p.seq || 0,
          x: round2(p.x),
          z: round2(p.z),
          a: p.alive ? 1 : 0,
          bl: p.blocking ? 1 : 0,
        };
        this.send(p.ws, msg);
      }
    }
  }
}
