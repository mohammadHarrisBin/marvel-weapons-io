import balance from '../../shared/balance.json';

export type WeaponId = 'rings' | 'mjolnir' | 'shield' | 'repulsor' | 'gauntlet' | 'sling';

export type FlashKind = 'snap' | 'thunder' | 'beam' | 'hurt' | 'death';
export type PopupKind = 'score' | 'kill' | 'combo' | 'info' | 'damage' | 'taken' | 'streak';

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
    hint: 'Click to launch ten rings. Drag to aim.',
    touchHint: 'Tap a rival to launch all ten rings.',
    desc: 'Ten homing rings in a forward cone. Fast and flashy.',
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
    hint: 'Click to throw. Hold to charge a lightning strike.',
    touchHint: 'Tap to throw. Hold to charge lightning.',
    desc: 'Throw the hammer, or hold to call lightning.',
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
    hint: 'Click to throw between rivals. Hold F to block.',
    touchHint: 'Tap to throw. Hold BLOCK to guard.',
    desc: 'Ricochet throw between rivals. Hold to block.',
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
    hint: 'Click for palm blasts. Hold to charge the unibeam.',
    touchHint: 'Tap to fire. Hold to charge the unibeam.',
    desc: 'Rapid palm blasts. Hold to charge the unibeam.',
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
    hint: 'Snap: heavy damage to rivals up close. Long cooldown.',
    touchHint: 'Snap: heavy damage up close. Long cooldown.',
    desc: 'Close-range snap with huge damage. Long cooldown.',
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
    hint: 'Open a portal. A fireball lands there after a short delay.',
    touchHint: 'Tap to open a portal. A fireball lands after a delay.',
    desc: 'Open a portal. A fireball lands there a moment later.',
    actionLabel: 'CAST',
    cooldownMs: balance.weapons.sling.cooldownMs,
    accent: '#ff8a3a',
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
  return { rings: 0, mjolnir: 0, shield: 0, repulsor: 0, gauntlet: 0, sling: 0 };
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
    ping: 0,
    playerCount: 1,
    botCount: 0,
    leaderboard: [],
    minimap: [],
    pickups: [],
  };
}
