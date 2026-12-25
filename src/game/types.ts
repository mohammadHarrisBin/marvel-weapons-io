import balance from '../../shared/balance.json';

export type WeaponId = 'rings' | 'mjolnir' | 'shield' | 'repulsor' | 'gauntlet' | 'sling' | 'staff';

export type FlashKind = 'snap' | 'thunder' | 'beam' | 'hurt' | 'death' | 'heal';
export type PopupKind = 'score' | 'kill' | 'combo' | 'info' | 'damage' | 'taken' | 'streak' | 'heal';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  short: string;
  origin: string;
  role: string;
  hint: string;
  touchHint: string;
  desc: string;
  actionLabel: string;
  cooldownMs: number;
  accent: string;
}

export const WEAPONS: WeaponDef[] = [
  {
    id: 'rings',
    name: 'Ten Rings',
    short: 'Rings',
    origin: 'The Ten Rings',
    role: 'Ring barrage',
    hint: 'Click to fire. Drag to turn the camera.',
    touchHint: 'Tap: fire · Drag: aim',
    desc: 'Ten rings in one fast throw.',
    actionLabel: 'BLAST',
    cooldownMs: balance.weapons.rings.cooldownMs,
    accent: '#ffb52e',
  },
  {
    id: 'mjolnir',
    name: 'Mjolnir',
    short: 'Mjolnir',
    origin: 'Asgard',
    role: 'Storm hammer',
    hint: 'Click to throw. Hold to charge lightning.',
    touchHint: 'Tap: throw · Hold: lightning',
    desc: 'Throw it. Hold to call lightning.',
    actionLabel: 'THROW',
    cooldownMs: balance.weapons.mjolnir.cooldownMs,
    accent: '#70d6ff',
  },
  {
    id: 'shield',
    name: "Captain's Shield",
    short: 'Shield',
    origin: 'Vibranium',
    role: 'Ricochet disc',
    hint: 'Click to throw. Hold F to block.',
    touchHint: 'Tap: throw · Hold BLOCK',
    desc: 'Bounces between rivals. Hold to block.',
    actionLabel: 'THROW',
    cooldownMs: balance.weapons.shield.cooldownMs,
    accent: '#5da9ff',
  },
  {
    id: 'repulsor',
    name: 'Repulsor',
    short: 'Repulsor',
    origin: 'Iron Man',
    role: 'Palm cannon',
    hint: 'Click: palm blast. Hold: unibeam.',
    touchHint: 'Tap: blast · Hold: beam',
    desc: 'Fast palm blasts. Hold for the beam.',
    actionLabel: 'FIRE',
    cooldownMs: balance.weapons.repulsor.palmCooldownMs,
    accent: '#58e6ff',
  },
  {
    id: 'gauntlet',
    name: 'Infinity Gauntlet',
    short: 'Gauntlet',
    origin: 'Thanos',
    role: 'Close-range snap',
    hint: 'Get close, then click. Big damage, slow reload.',
    touchHint: 'Tap up close · huge hit',
    desc: 'Huge hit up close. Slow to reload.',
    actionLabel: 'SNAP',
    cooldownMs: balance.weapons.gauntlet.cooldownMs,
    accent: '#c58bff',
  },
  {
    id: 'sling',
    name: 'Sling Ring',
    short: 'Sling Ring',
    origin: 'Doctor Strange',
    role: 'Portal strike',
    hint: 'Click to drop a portal. It lands a beat later.',
    touchHint: 'Tap: portal on a rival',
    desc: 'Portal drops a fireball a beat later.',
    actionLabel: 'CAST',
    cooldownMs: balance.weapons.sling.cooldownMs,
    accent: '#ff8a3a',
  },
  {
    id: 'staff',
    name: 'Healing Staff',
    short: 'Heal',
    origin: 'Asgard',
    role: 'Heal over time',
    hint: 'Heal +12 HP/s for 3 s. You slow down.',
    touchHint: 'Tap: heal · +12 HP/s, 3 s',
    desc: 'Heals you and nearby allies. You slow down.',
    actionLabel: 'HEAL',
    cooldownMs: balance.weapons.staff.cooldownMs,
    accent: '#4de3a8',
  },
];

export const WEAPON_BY_ID: Record<WeaponId, WeaponDef> = WEAPONS.reduce(
  (acc, w) => {
    acc[w.id] = w;
    return acc;
  },
  {} as Record<WeaponId, WeaponDef>,
);

export interface PopupData {
  id: number;
  text: string;
  sub?: string;
  x: number;
  y: number;
  kind: PopupKind;
}

export interface LeaderRow {
  id: string;
  name: string;
  kills: number;
  deaths: number;
  score: number;
  weapon: WeaponId;
  isMe: boolean;
  bot: boolean;
}

/** One fighter on the minimap. */
export interface MapBlip {
  id: string;
  x: number;
  z: number;
  facing: number;
  bot: boolean;
  isMe: boolean;
  alive: boolean;
  hp: number;
  weapon: WeaponId;
}

export interface MapPickup {
  id: string;
  x: number;
  z: number;
}

export interface ArenaHud {
  myId: string;
  name: string;
  room: string;
  weapon: WeaponId;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnIn: number;
  kills: number;
  deaths: number;
  score: number;
  cooldownMs: number;
  cooldownMaxMs: number;
  cooldowns: Record<WeaponId, number>;
  swapMs: number;
  swapping: boolean;
  ready: boolean;
  charge: number;
  charging: boolean;
  blocking: boolean;
  protected: boolean;
  /** Milliseconds left in your own staff heal channel (0 when not healing). */
  healingMs: number;
  ping: number;
  playerCount: number;
  botCount: number;
  leaderboard: LeaderRow[];
  minimap: MapBlip[];
  pickups: MapPickup[];
}

export interface FeedItem {
  id: number;
  kind: 'kill' | 'info';
  killerName?: string;
  killerId?: string;
  victimName?: string;
  victimId?: string;
  weapon?: WeaponId;
  text?: string;
}

export interface ArenaCallbacks {
  onHud: (hud: ArenaHud) => void;
  onPopup: (p: PopupData) => void;
  onFlash: (kind: FlashKind) => void;
  onFeed: (item: FeedItem) => void;
  onConnection: (connected: boolean) => void;
  onToast: (text: string) => void;
}

export function emptyCooldowns(): Record<WeaponId, number> {
  return { rings: 0, mjolnir: 0, shield: 0, repulsor: 0, gauntlet: 0, sling: 0, staff: 0 };
}

export function makeInitialHud(name: string, room: string, weapon: WeaponId): ArenaHud {
  const def = WEAPON_BY_ID[weapon];
  return {
    myId: '',
    name,
    room,
    weapon,
    hp: balance.maxHp,
    maxHp: balance.maxHp,
    alive: true,
    respawnIn: 0,
    kills: 0,
    deaths: 0,
    score: 0,
    cooldownMs: 0,
    cooldownMaxMs: def.cooldownMs,
    cooldowns: emptyCooldowns(),
    swapMs: 0,
    swapping: false,
    ready: true,
    charge: 0,
    charging: false,
    blocking: false,
    protected: false,
    healingMs: 0,
    ping: 0,
    playerCount: 1,
    botCount: 0,
    leaderboard: [],
    minimap: [],
    pickups: [],
  };
}
