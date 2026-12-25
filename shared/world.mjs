// Shared world collision helpers used by the server, the browser client
// (prediction) and the tests, so movement agrees everywhere.

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Obstacles that block fighters. Small props (crates, crystals) are walked through; only walls and tall props block. */
const SMALL_PROPS = new Set(['crate', 'crystal']);
export function playerObstacles(obstacles) {
  return obstacles.filter((o) => !SMALL_PROPS.has(o.kind));
}

/** True when a circle of radius `margin` centred on (x,z) touches any obstacle box (round corners, same test as colliding). */
export function pointBlocked(x, z, margin, obstacles) {
  for (const o of obstacles) {
    const dx = Math.max(0, Math.abs(x - o.x) - o.w / 2);
    const dz = Math.max(0, Math.abs(z - o.z) - o.d / 2);
    if (dx * dx + dz * dz < margin * margin) return true;
    if (margin === 0 && dx === 0 && dz === 0) return true;
  }
  return false;
}

/** True when a wall, pillar, ruin or crate stands between two points. */
export function segmentBlocked(x1, z1, x2, z2, obstacles) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  for (const o of obstacles) {
    const minX = o.x - o.w / 2 - 0.2;
    const maxX = o.x + o.w / 2 + 0.2;
    const minZ = o.z - o.d / 2 - 0.2;
    const maxZ = o.z + o.d / 2 + 0.2;
    let t0 = 0;
    let t1 = 1;
    if (Math.abs(dx) < 1e-9) {
      if (x1 < minX || x1 > maxX) continue;
    } else {
      let ta = (minX - x1) / dx;
      let tb = (maxX - x1) / dx;
      if (ta > tb) {
        const t = ta;
        ta = tb;
        tb = t;
      }
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) continue;
    }
    if (Math.abs(dz) < 1e-9) {
      if (z1 < minZ || z1 > maxZ) continue;
    } else {
      let ta = (minZ - z1) / dz;
      let tb = (maxZ - z1) / dz;
      if (ta > tb) {
        const t = ta;
        ta = tb;
        tb = t;
      }
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) continue;
    }
    if (t1 >= 0 && t0 <= 1) return true;
  }
  return false;
}

/** A point is free when its circle (centre x,z, radius r) touches nothing and stays inside the arena. */
export function isFree(x, z, r, obstacles, arena) {
  if (x < arena.xMin + r || x > arena.xMax - r || z < arena.zMin + r || z > arena.zMax - r) return false;
  return !pointBlocked(x, z, r, obstacles);
}

/** Nearest open spot to (x,z) for a circle of radius r. Used when a player somehow ends up inside an obstacle. */
export function nearestFreeSpot(x, z, r, obstacles, arena) {
  const cx = clamp(x, arena.xMin + r, arena.xMax - r);
  const cz = clamp(z, arena.zMin + r, arena.zMax - r);
  if (isFree(cx, cz, r, obstacles, arena)) return { x: cx, z: cz };
  const step = Math.max(0.25, r * 0.5);
  for (let radius = step; radius <= 16; radius += step) {
    const points = Math.max(12, Math.ceil((2 * Math.PI * radius) / step));
    for (let i = 0; i < points; i++) {
      const a = (i / points) * Math.PI * 2;
      const nx = clamp(x + Math.cos(a) * radius, arena.xMin + r, arena.xMax - r);
      const nz = clamp(z + Math.sin(a) * radius, arena.zMin + r, arena.zMax - r);
      if (isFree(nx, nz, r, obstacles, arena)) return { x: nx, z: nz };
    }
  }
  return { x: 0, z: 14 };
}

/**
 * Slide a circle out of every obstacle box it overlaps, keep it inside the
 * arena, and as a last resort move it to the nearest free spot.
 * Push-out along the shallowest axis lets movement continue along walls.
 */
export function resolveCircle(pos, r, obstacles, arena, iterations = 4) {
  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (const o of obstacles) {
      const minX = o.x - o.w / 2;
      const maxX = o.x + o.w / 2;
      const minZ = o.z - o.d / 2;
      const maxZ = o.z + o.d / 2;
      const cx = clamp(pos.x, minX, maxX);
      const cz = clamp(pos.z, minZ, maxZ);
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const push = r - d + 1e-4;
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      } else {
        const left = pos.x - minX;
        const right = maxX - pos.x;
        const top = pos.z - minZ;
        const bottom = maxZ - pos.z;
        const m = Math.min(left, right, top, bottom);
        if (m === left) pos.x = minX - r;
        else if (m === right) pos.x = maxX + r;
        else if (m === top) pos.z = minZ - r;
        else pos.z = maxZ + r;
      }
      moved = true;
    }
    pos.x = clamp(pos.x, arena.xMin + r, arena.xMax - r);
    pos.z = clamp(pos.z, arena.zMin + r, arena.zMax - r);
    if (!moved) break;
  }
  if (!isFree(pos.x, pos.z, r, obstacles, arena)) {
    const free = nearestFreeSpot(pos.x, pos.z, r, obstacles, arena);
    pos.x = free.x;
    pos.z = free.z;
  }
  return pos;
}
