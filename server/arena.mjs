import balance from '../shared/balance.json' with { type: 'json' };

const W = balance.weapons;
const A = balance.arena;
const WEAPON_IDS = Object.keys(W);

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round2 = (v) => Math.round(v * 100) / 100;
const dist2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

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

/**
 * Authoritative arena rooms. The server owns positions, health, cooldowns,
 * projectiles with a delay (sling ring) and all kill credit.
 */
export class Arena {
  constructor({ now = Date.now } = {}) {
    this.now = now;
    this.rooms = new Map();
    this.nextId = 1;
    this.lastTick = now();
  }

  playerCount() {
    let n = 0;
    for (const room of this.rooms.values()) n += room.players.size;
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
    if (ws.readyState !== 1) return;
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket closed while sending */
    }
  }

  broadcast(room, msg) {
    const payload = JSON.stringify(msg);
    for (const p of room.players.values()) {
      if (p.ws.readyState === 1) {
        try {
          p.ws.send(payload);
        } catch {
          /* socket closed while sending */
        }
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
    if (room.players.size === 0) {
      this.rooms.delete(room.id);
    } else {
      this.broadcastState(this.now());
    }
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
      room = { id: roomId, players: new Map(), pending: [] };
      this.rooms.set(roomId, room);
    }
    if (room.players.size >= balance.maxPlayersPerRoom) {
      this.send(conn.ws, { t: 'error', message: 'This yard is full. Ask a friend for a fresh room link.' });
      return;
    }

    const now = this.now();
    const name = uniqueName(room, wanted);
    const id = `p${this.nextId++}`;
    const [x, z] = this.chooseSpawn(room);
    const p = {
      id,
      name,
      ws: conn.ws,
      conn,
      room,
      weapon,
      x,
      z,
      facing: Math.atan2(-x, -5.4 - z),
      moveX: 0,
      moveZ: 0,
      hp: balance.maxHp,
      alive: true,
      blocking: false,
      kills: 0,
      deaths: 0,
      score: 0,
      respawnAt: 0,
      spawnProtectUntil: 0,
      cooldowns: Object.fromEntries(WEAPON_IDS.map((w) => [w, 0])),
      lastInputAt: now,
      joinedAt: now,
    };
    conn.player = p;
    room.players.set(id, p);

    this.send(conn.ws, {
      t: 'welcome',
      id,
      room: roomId,
      name,
      player: this.serializePlayer(p, now),
      arena: A,
      now,
    });
    this.broadcast(room, { t: 'event', k: 'join', id, name });
    this.broadcastState(now);
  }

  chooseSpawn(room) {
    let best = balance.spawns[0];
    let bestScore = -1;
    for (const s of balance.spawns) {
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
    p.lastInputAt = now;
  }

  onSwitch(p, msg) {
    const weapon = msg.weapon;
    if (!WEAPON_IDS.includes(weapon) || p.weapon === weapon) return;
    p.weapon = weapon;
    p.blocking = false;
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

  /** Closest rival to the aim point; falls back to the best target in the aim cone. */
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
    return {
      x: clamp(p.x + dx, A.xMin + 0.4, A.xMax - 0.4),
      z: clamp(p.z + dz, A.zMin + 0.4, A.zMax - 0.4),
    };
  }

  onAttack(p, msg) {
    if (!p.alive) return;
    const now = this.now();
    const room = p.room;
    const weapon = p.weapon;
    const w = W[weapon];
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
    p.cooldowns[weapon] = cdMs;
    p.blocking = false;
    p.spawnProtectUntil = 0; // attacking gives up spawn protection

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
            if (d <= w.chainRange && d < best) {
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
          if (perp <= w.beamRadius) {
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

  damage(room, attacker, victim, amount, weaponId) {
    if (!victim.alive) return null;
    const now = this.now();
    if (victim.spawnProtectUntil > now) return null;
    let dmg = amount;
    if (victim.blocking && victim.weapon === 'shield') {
      dmg *= 1 - W.shield.blockReduction;
    }
    dmg = Math.max(1, Math.round(dmg));
    victim.hp = Math.max(0, victim.hp - dmg);
    attacker.score += dmg;
    const killed = victim.hp <= 0;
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
    const [x, z] = this.chooseSpawn(room);
    p.x = x;
    p.z = z;
    p.hp = balance.maxHp;
    p.alive = true;
    p.blocking = false;
    p.respawnAt = 0;
    p.moveX = 0;
    p.moveZ = 0;
    p.spawnProtectUntil = now + balance.spawnProtectMs;
    p.facing = Math.atan2(-x, -5.4 - z);
    for (const w of WEAPON_IDS) p.cooldowns[w] = 0;
    this.broadcast(room, { t: 'event', k: 'respawn', id: p.id, name: p.name, x, z });
  }

  tick(now = this.now()) {
    const dtMs = clamp(now - this.lastTick, 0, 100);
    this.lastTick = now;
    const dt = dtMs / 1000;
    for (const room of this.rooms.values()) {
      for (const p of room.players.values()) {
        for (const w of WEAPON_IDS) {
          if (p.cooldowns[w] > 0) p.cooldowns[w] = Math.max(0, p.cooldowns[w] - dtMs);
        }
        if (p.alive) {
          const moving = now - p.lastInputAt < 1600;
          if (moving && (p.moveX !== 0 || p.moveZ !== 0)) {
            const slow = p.blocking && p.weapon === 'shield' ? W.shield.blockSlow : 1;
            const speed = balance.moveSpeed * slow;
            p.x = clamp(p.x + p.moveX * speed * dt, A.xMin, A.xMax);
            p.z = clamp(p.z + p.moveZ * speed * dt, A.zMin, A.zMax);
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
    }
    for (const [id, room] of this.rooms) {
      if (room.players.size === 0) this.rooms.delete(id);
    }
  }

  serializePlayer(p, now = this.now()) {
    return {
      id: p.id,
      name: p.name,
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
      respawnIn: p.alive ? 0 : Math.max(0, Math.round(((p.respawnAt - now) / 1000) * 100) / 100),
      prot: p.alive && p.spawnProtectUntil > now,
    };
  }

  broadcastState(now = this.now()) {
    for (const room of this.rooms.values()) {
      if (room.players.size === 0) continue;
      const players = [...room.players.values()].map((p) => this.serializePlayer(p, now));
      const payload = JSON.stringify({ t: 'state', now, players });
      for (const p of room.players.values()) {
        if (p.ws.readyState === 1) {
          try {
            p.ws.send(payload);
          } catch {
            /* socket closed while sending */
          }
        }
      }
    }
  }
}
