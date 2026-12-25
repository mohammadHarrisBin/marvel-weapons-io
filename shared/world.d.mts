export interface WorldBox {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  kind: string;
}

export interface WorldArena {
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

export interface WorldPoint {
  x: number;
  z: number;
}

export function clamp(v: number, lo: number, hi: number): number;
export function pointBlocked(x: number, z: number, margin: number, obstacles: WorldBox[]): boolean;
export function segmentBlocked(x1: number, z1: number, x2: number, z2: number, obstacles: WorldBox[]): boolean;
export function isFree(x: number, z: number, r: number, obstacles: WorldBox[], arena: WorldArena): boolean;
export function nearestFreeSpot(x: number, z: number, r: number, obstacles: WorldBox[], arena: WorldArena): WorldPoint;
export function playerObstacles<T>(obstacles: T[]): T[];
export function resolveCircle(
  pos: WorldPoint,
  r: number,
  obstacles: WorldBox[],
  arena: WorldArena,
  iterations?: number,
): WorldPoint;
