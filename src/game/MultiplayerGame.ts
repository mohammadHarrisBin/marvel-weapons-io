import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import balance from '../../shared/balance.json';
import { playerObstacles, resolveCircle as resolveWorldCircle } from '../../shared/world.mjs';
import { Predictor } from '../../shared/netcode.mjs';
import { AudioSynth } from './audio';
import {
  FxItem,
  ParticlePool,
  glowTexture,
  makeGlowSprite,
  spanCylinder,
  unitBeam,
  unitCylinder,
} from './fx';
import {
  GauntletModel,
  MjolnirModel,
  PlayerModel,
  RepulsorModel,
  ShieldModel,
  SlingRingModel,
  StaffModel,
  createGauntlet,
  createHeroPlayer,
  createMjolnir,
  createPlayerModel,
  createRepulsor,
  createShield,
  createSlingRing,
  createStaff,
  paletteForId,
} from './props';
import { HeroRig, pickHero, type GameAssets } from './assets';
import { metalTexture } from './textures';
import { Yard, buildYard } from './yard';
import {
  ArenaCallbacks,
  ArenaHud,
  FlashKind,
  LeaderRow,
  MapBlip,
  MapPickup,
  PopupKind,
  WEAPONS,
  WEAPON_BY_ID,
  WeaponId,
  emptyCooldowns,
} from './types';

const A = balance.arena;
const W = balance.weapons;
const WEAPON_IDS = Object.keys(W) as WeaponId[];
const OBS = balance.obstacles as { x: number; z: number; w: number; d: number; h: number; kind: string }[];
const PLAYER_R = balance.playerRadius;
const OBS_PLAYER = playerObstacles(OBS); // crates and crystals never block fighters
const SWAP_MS = balance.swapMs;
const PICK = balance.pickups;

const CHARGE_START_DELAY = 0.17;
const MJOLNIR_CHARGE_TIME = 1.1;
const REPULSOR_CHARGE_TIME = 0.95;
const MAX_HP = balance.maxHp;

export interface JoinInfo {
  name: string;
  weapon: WeaponId;
  room: string;
}

interface NetPlayer {
  id: string;
  name: string;
  weapon: WeaponId;
  x: number;
  z: number;
  facing: number;
  hp: number;
  alive: boolean;
  blocking: boolean;
  kills: number;
  deaths: number;
  score: number;
  cd: number;
  cds?: number[];
  swap?: number;
  bot?: boolean;
  respawnIn: number;
  prot: boolean;
}

type FxKind = 'rings' | 'mjolnir' | 'shield' | 'palm' | 'unibeam' | 'snap' | 'portal' | 'portalBoom' | 'heal' | 'healTick' | 'healEnd';

interface HitInfo {
  id: string;
  dmg: number;
  killed: boolean;
  x: number;
  z: number;
}

interface HealEntry {
  id: string;
  amount: number;
  hp: number;
  x: number;
  z: number;
}

interface FxMsg {
  t: 'fx';
  k: FxKind;
  by: string;
  x: number;
  z: number;
  aimX?: number;
  aimZ?: number;
  charge?: number;
  heavy?: boolean;
  primaryId?: string | null;
  targets?: string[];
  tx?: number;
  tz?: number;
  hits?: HitInfo[];
  heal?: HealEntry[];
  radius?: number;
  amount?: number;
  castMs?: number;
  tickMs?: number;
}

interface KillMsg {
  t: 'kill';
  killer: { id: string; name: string };
  victim: { id: string; name: string };
  weapon: WeaponId;
  x: number;
  z: number;
}

interface Actor {
  id: string;
  name: string;
  isLocal: boolean;
  isBot: boolean;
  weapon: WeaponId;
  root: THREE.Group;
  model: PlayerModel;
  rig: HeroRig | null;
  deathT: number;
  hammerPivot: THREE.Group;
  handHammerGlow: THREE.Sprite;
  gauntlet: GauntletModel;
  repulsor: RepulsorModel;
  sling: SlingRingModel;
  staff: StaffModel;
  staffPivot: THREE.Group;
  healGroup: THREE.Group;
  healRingMat: THREE.MeshBasicMaterial;
  healDiscMat: THREE.MeshBasicMaterial;
  healCoreMat: THREE.MeshBasicMaterial;
  healT: number;
  healDur: number;
  healScale: number;
  healGlowT: number;
  healGlow: THREE.Sprite;
  shieldMount: THREE.Group;
  shieldMountModel: ShieldModel;
  orbitGroup: THREE.Group;
  orbitRings: { mesh: THREE.Mesh; phase: number }[];
  orbitMat: THREE.MeshStandardMaterial;
  lod: number;
  sil: THREE.Sprite;
  blockDome: THREE.Group;
  domeMat: THREE.MeshBasicMaterial;
  domeWireMat: THREE.MeshBasicMaterial;
  domeRingMat: THREE.MeshBasicMaterial;
  blockT: number;
  tag: THREE.Sprite;
  tagCanvas: HTMLCanvasElement;
  tagCtx: CanvasRenderingContext2D;
  tagTex: THREE.CanvasTexture;
  tagLabel: string;
  tagHp: number;
  tagWeapon: WeaponId;
  tagAlive: boolean;
  tagBlocking: boolean;
  tagProt: boolean;

  pos: THREE.Vector3;
  targetX: number;
  targetZ: number;
  prevX: number;
  prevZ: number;
  facing: number;
  facingTarget: number;
  netSamples: { t: number; x: number; z: number; f: number }[];

  hp: number;
  alive: boolean;
  blocking: boolean;
  prot: boolean;
  respawnIn: number;
  kills: number;
  deaths: number;

  attackPulse: number;
  attackKind: 'generic' | 'unibeam' | 'snap';
  attackPulseDur: number;
  beamPoseT: number;
  orbitAngle: number;
  orbitPulse: number;
  walkPhase: number;
  moveAmt: number;
  hitFlash: number;
  spawnT: number;
  tilt: number;
  tiltVel: number;
  hammerFlights: number;
  shieldFlights: number;
}

interface AimResult {
  ground: THREE.Vector3;
  point: THREE.Vector3;
  marker: THREE.Vector3;
  target: Actor | null;
}

interface RingProj {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dest: THREE.Vector3;
  target: Actor | null;
  age: number;
  life: number;
  tiltPhase: number;
  spin: number;
  trailAcc: number;
  dead: boolean;
}

interface ShotProj {
  group: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  dest: THREE.Vector3;
  target: Actor | null;
  age: number;
  trailAcc: number;
  dead: boolean;
}

interface HammerFxInst {
  actorId: string;
  obj: MjolnirModel;
  phase: 'swing' | 'flying' | 'returning';
  t: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  p0: THREE.Vector3;
  p1: THREE.Vector3;
  p2: THREE.Vector3;
  target: Actor | null;
  aimGround: THREE.Vector3;
  speed: number;
  flyAge: number;
  flyTime: number;
  returnAge: number;
  spin: number;
}

interface ShieldFxInst {
  actorId: string;
  obj: ShieldModel;
  phase: 'out' | 'return';
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  waypoints: THREE.Vector3[];
  wpIndex: number;
  fallback: THREE.Vector3;
  age: number;
  outAge: number;
  returnAge: number;
  spin: number;
  bounces: number;
  dead: boolean;
}

interface PickupInst {
  id: string;
  x: number;
  z: number;
  slot: number;
  active: boolean;
  readyAt: number;
  phase: number;
}

interface CastOpts {
  aimX: number;
  aimZ: number;
  charge: number;
  heavy: boolean;
  target: Actor | null;
  chain: Actor[];
  tx?: number;
  tz?: number;
}

/** Soft plus-sign sprite texture for the heal effect. */
let plusTex: THREE.CanvasTexture | null = null;
function plusTexture(): THREE.CanvasTexture {
  if (plusTex) return plusTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  g.shadowColor = 'rgba(140,255,220,0.95)';
  g.shadowBlur = 10;
  g.fillStyle = '#eafff8';
  g.fillRect(24, 10, 16, 44);
  g.fillRect(10, 24, 44, 16);
  plusTex = new THREE.CanvasTexture(c);
  plusTex.colorSpace = THREE.SRGBColorSpace;
  return plusTex;
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const damp = (cur: number, target: number, lambda: number, dt: number): number =>
  cur + (target - cur) * (1 - Math.exp(-lambda * dt));
const dampAngle = (cur: number, target: number, lambda: number, dt: number): number => {
  let diff = target - cur;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return cur + diff * (1 - Math.exp(-lambda * dt));
};
const easeOutBack = (x: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const rand = (a: number, b: number): number => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const round3 = (v: number): number => Math.round(v * 1000) / 1000;

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function weaponColor(k: FxKind | WeaponId): string {
  switch (k) {
    case 'rings':
      return '#ffb347';
    case 'mjolnir':
      return '#86dcff';
    case 'shield':
      return '#8fc7ff';
    case 'repulsor':
    case 'palm':
    case 'unibeam':
      return '#58e6ff';
    case 'gauntlet':
    case 'snap':
      return '#ffcf7a';
    case 'staff':
    case 'heal':
    case 'healTick':
    case 'healEnd':
      return '#4de3a8';
    case 'sling':
    case 'portal':
    case 'portalBoom':
      return '#ff9a3c';
    default:
      return '#ffb347';
  }
}

/**
 * Multiplayer arena client. Renders the yard, all remote fighters and every
 * weapon effect. The server owns health, cooldowns and damage; the client
 * predicts its own movement and casts, and smooths remote snapshots.
 */
export class ArenaClient {
  private assets: GameAssets | null = null;
  private canvas: HTMLCanvasElement;
  private cb: ArenaCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private lastTime = 0;
  private raf = 0;
  private disposed = false;
  private audio = new AudioSynth();
  private yard!: Yard;
  private isMobile: boolean;

  // Actors
  private actors = new Map<string, Actor>();
  private myId = '';
  private myName = '';
  private room = 'main';
  private weapon: WeaponId = 'rings';
  private localAlive = true;
  private localBlocking = false;
  private localHealUntil = 0;
  private healFlits: { sp: THREE.Sprite; mat: THREE.SpriteMaterial; born: number; life: number; x: number; y: number; z: number }[] = [];
  private playerPos = new THREE.Vector3(0, 0, 0.4);
  private facingPoint = new THREE.Vector3(0, 1.4, -5);

  // Local gameplay mirror
  private hp = MAX_HP;
  private respawnIn = 0;
  private kills = 0;
  private deaths = 0;
  private score = 0;
  private protected = false;
  private pingMs = 0;
  private playerCount = 0;
  private leaderboard: LeaderRow[] = [];
  private serverCdRemaining = 0;
  private serverCds: Record<WeaponId, number> = emptyCooldowns();
  private swapRemaining = 0;
  private swapOptimisticUntil = 0;
  private botCount = 0;
  private pickups = new Map<string, PickupInst>();
  private pickupSlot = 0;
  private pkBanks: THREE.InstancedMesh[] = [];
  private pkDummy = new THREE.Object3D();
  private pkShown: boolean[] = [];
  private readonly perfMode: boolean;
  private basePixelRatio = 1;
  private resScale = 1;
  private lastFrameMs = 0;
  private resSamples: { t: number; ms: number }[] = [];
  private lastResAdj = 0;
  private silTexCache = new Map<string, THREE.CanvasTexture>();
  private optimisticUntil: Record<WeaponId, number> = emptyCooldowns();
  private cdDisplayMax = W.rings.cooldownMs;
  private lastHudEmit = -1;
  private popupId = 0;
  private feedId = 0;

  // Aim + shield dome + charge glow (local)
  private aimMarker!: THREE.Group;
  private aimMats: THREE.MeshBasicMaterial[] = [];
  private blockDome!: THREE.Group;
  private domeMat!: THREE.MeshBasicMaterial;
  private domeWireMat!: THREE.MeshBasicMaterial;
  private domeRingMat!: THREE.MeshBasicMaterial;
  private blockT = 0;
  private chargeGlow!: THREE.Sprite;

  // FX pools
  private sparks!: ParticlePool;
  private dust!: ParticlePool;
  private fxLights: { light: THREE.PointLight; remaining: number; life: number; peak: number; flicker: boolean }[] = [];
  private fxItems: FxItem[] = [];
  private timers: { at: number; fn: () => void }[] = [];

  // Shared geometry/materials
  private orbitGeo!: THREE.BufferGeometry;
  private orbitHaloMat!: THREE.SpriteMaterial;
  private ringShotGeo!: THREE.TorusGeometry;
  private ringShotMat!: THREE.MeshStandardMaterial;
  private ringShotGlowMat!: THREE.SpriteMaterial;
  private shotSphereGeo!: THREE.SphereGeometry;
  private shotCoreMat!: THREE.MeshBasicMaterial;
  private shotGlowMat!: THREE.SpriteMaterial;

  // Projectiles & weapon visuals
  private ringProjs: RingProj[] = [];
  private shots: ShotProj[] = [];
  private hammerFxList: HammerFxInst[] = [];
  private shieldFxList: ShieldFxInst[] = [];

  // Camera
  private cameraYaw = 0;
  private cameraYawTarget = 0;
  private cameraPitch = 0.24;
  private cameraPitchTarget = 0.24;
  private cameraD = 7.5;
  private aspect = 1;
  private width = 1;
  private height = 1;
  private shake = 0;
  private killChain = 0;
  private killChainAt = -99;

  // Aiming + input
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2(0, -0.1);
  private usingPointerAim = false;
  private pointerDown = false;
  private pointerId = -1;
  private pointerType = 'mouse';
  private dragging = false;
  private pointerLastX = 0;
  private pointerLastY = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private pressing = false;
  private pressAuto = true;
  private pressSource: 'pointer' | 'action' | 'key' = 'pointer';
  private pressGround = new THREE.Vector3(0, 1.2, -5);
  private pressCone = false;
  private pressStartTime = 0;
  // Round 7: phone aim gesture, aim assist and aim line
  private touchMode = false;
  private touchDragging = false;
  private touchAimStartX = 0;
  private touchAimStartY = 0;
  private touchAimPoint = new THREE.Vector3(0, 1.2, -5);
  private touchAimUntil = 0;
  private dragAim = new THREE.Vector3(0, 1.2, -5);
  private aimLine!: THREE.Mesh;
  private aheadX = 0;
  private aheadZ = 0;
  private camFocus = new THREE.Vector3(0, 2.35, 0.4);
  private lastMapEmit = -1;
  private mapBlips: MapBlip[] = [];
  private mapPickups: MapPickup[] = [];
  private hoverGround = new THREE.Vector3(0, 1.2, -5);
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private moveWorldX = 0;
  private moveWorldZ = 0;
  private inputAcc = 0;
  private inputSeq = 0;
  private lastSentSeq = 0;
  private predictor = new Predictor();
  private knownInfo = new Map<string, { name: string; weapon: WeaponId; kills: number; deaths: number; score: number; bot: boolean }>();
  private lastMoveLog = 0;

  // Charge
  private charging = false;
  private charge = 0;
  private chargeWeapon: 'mjolnir' | 'repulsor' | null = null;
  private chargeTick = 0;
  private lightningPower = 0.5;

  // Time & networking
  private elapsed = 0;
  private ws: WebSocket | null = null;
  private joinInfo: JoinInfo | null = null;
  private joined = false;
  private awaitingWelcome = false;
  private connectResolve: (() => void) | null = null;
  private connectReject: ((err: Error) => void) | null = null;
  private connectTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private pingSentAt = 0;
  private lastPingAt = 0;

  constructor(canvas: HTMLCanvasElement, cb: ArenaCallbacks, opts: { perfMode?: boolean } = {}) {
    this.canvas = canvas;
    this.cb = cb;
    this.perfMode = !!opts.perfMode;
    this.isMobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
    this.touchMode = this.isMobile;
    this.setupScene();
    this.setupHelpers();
    this.setupInput();
    this.resize();
    this.lastTime = performance.now() / 1000;
    this.raf = requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ Networking

  /** Hand over the loaded CC0 models. Call before connect so actors spawn with them. */
  setAssets(assets: GameAssets | null): void {
    this.assets = assets;
    if (assets && !assets.envMap) assets.envMap = this.buildEnvMap();
  }

  /**
   * Small procedural environment map (warm sky above, cool blue yard walls, gold forge glow)
   * baked once. It gives armour plates and gold trim a soft realistic reflection without
   * loading an HDRI.
   */
  private buildEnvMap(): THREE.Texture | null {
    try {
      const envScene = new THREE.Scene();
      const geo = new THREE.SphereGeometry(20, 16, 12);
      const colors: number[] = [];
      const pos = geo.attributes.position;
      const cTop = new THREE.Color('#3a2a20');
      const cMid = new THREE.Color('#31476e');
      const cBot = new THREE.Color('#1a1d28');
      const tmp = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 20;
        if (y > 0) tmp.copy(cMid).lerp(cTop, Math.min(1, y * 1.4));
        else tmp.copy(cMid).lerp(cBot, Math.min(1, -y * 1.6));
        colors.push(tmp.r, tmp.g, tmp.b);
      }
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      envScene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
      // A bright warm patch (forge) and a cool patch (sky window) give the metal highlights somewhere to come from.
      const warm = new THREE.Mesh(new THREE.CircleGeometry(4, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3, 1.2) }));
      warm.position.set(0, 2, -12);
      envScene.add(warm);
      const cool = new THREE.Mesh(new THREE.CircleGeometry(5, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.2, 4.5) }));
      cool.position.set(10, 6, 4);
      cool.lookAt(0, 0, 0);
      envScene.add(cool);
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const rt = pmrem.fromScene(envScene, 0.04);
      pmrem.dispose();
      geo.dispose();
      return rt.texture;
    } catch (err) {
      console.warn('[env] environment map failed', err);
      return null;
    }
  }

  connect(info: JoinInfo): Promise<void> {
    this.joinInfo = { ...info, name: info.name.trim().slice(0, 14) };
    this.audio.unlock();
    return new Promise<void>((resolve, reject) => {
      this.connectResolve = resolve;
      this.connectReject = reject;
      this.connectTimer = window.setTimeout(() => {
        if (this.connectReject) this.rejectConnect(new Error('The arena took too long to answer. Try again.'));
      }, 9000);
      this.openSocket(true);
    });
  }

  private openSocket(initial: boolean): void {
    if (this.disposed || !this.joinInfo) return;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    } catch {
      if (initial) this.rejectConnect(new Error('Cannot open the arena connection.'));
      else this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    this.awaitingWelcome = true;
    ws.onopen = () => {
      if (this.ws !== ws || !this.joinInfo) return;
      this.send({
        t: 'join',
        name: this.joinInfo.name,
        weapon: this.joinInfo.weapon,
        room: this.joinInfo.room,
      });
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      this.handleMessage(msg);
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.awaitingWelcome = false;
      if (this.disposed) return;
      if (this.connectReject) {
        this.rejectConnect(new Error('Cannot reach the arena server. Try again.'));
        return;
      }
      if (this.joined) {
        this.cb.onConnection(false);
        this.scheduleReconnect();
      }
    };
    ws.onerror = () => {
      /* onclose handles both the first connect and reconnects */
    };
  }

  private scheduleReconnect(): void {
    if (this.disposed || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket(false);
    }, 1500);
  }

  private resolveConnect(): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    const resolve = this.connectResolve;
    this.connectResolve = null;
    this.connectReject = null;
    resolve?.();
  }

  private rejectConnect(err: Error): void {
    if (this.connectTimer !== null) {
      window.clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    const reject = this.connectReject;
    this.connectResolve = null;
    this.connectReject = null;
    if (this.ws) {
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    reject?.(err);
  }

  send(msg: unknown): void {
    this.sendRaw(this.ws, msg);
  }

  private sendRaw(ws: WebSocket | null, msg: unknown): void {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* socket closing */
    }
  }

  private handleMessage(msg: Record<string, unknown>): void {
    switch (msg.t) {
      case 'welcome': {
        const wasReconnect = this.joined;
        this.handleWelcome(msg as unknown as { id: string; room: string; name: string; player: NetPlayer; pickups?: MapPickup[] });
        if (this.connectReject) this.resolveConnect();
        else if (wasReconnect) this.cb.onConnection(true);
        break;
      }
      case 's':
        if (this.joined) this.handleStateRaw(msg as unknown as { n?: number; p?: unknown[][] });
        break;
      case 'me':
        if (this.joined) this.handleMe(msg as unknown as { cd?: number; cds?: number[]; sw?: number; r?: number; s?: number; x?: number; z?: number; a?: number });
        break;
      case 'state':
        if (this.joined) this.handleState((msg as unknown as { players: NetPlayer[] }).players ?? []);
        break;
      case 'fx':
        if (this.joined) this.handleFx(msg as unknown as FxMsg);
        break;
      case 'kill':
        if (this.joined) this.handleKill(msg as unknown as KillMsg);
        break;
      case 'event': {
        if (!this.joined) break;
        const ev = msg as unknown as {
          k: string;
          id?: string;
          name?: string;
          by?: string;
          byName?: string;
          x?: number;
          z?: number;
          takenX?: number;
          takenZ?: number;
          cut?: number;
          respawnMs?: number;
        };
        if (ev.k === 'join' && ev.name && ev.id !== this.myId) {
          this.cb.onFeed({ id: ++this.feedId, kind: 'info', text: `${ev.name} entered the yard` });
        } else if (ev.k === 'leave' && ev.name) {
          this.cb.onFeed({ id: ++this.feedId, kind: 'info', text: `${ev.name} left the yard` });
        } else if (ev.k === 'pickup' && ev.id) {
          this.onPickupTaken(ev);
        } else if (ev.k === 'pickupReady' && ev.id && ev.x !== undefined && ev.z !== undefined) {
          this.onPickupReady(ev.id, ev.x, ev.z);
        }
        break;
      }
      case 'deny': {
        const d = msg as unknown as { weapon?: WeaponId; cd?: number };
        if (d.weapon && WEAPON_IDS.includes(d.weapon)) {
          this.optimisticUntil[d.weapon] = 0;
          if (d.weapon === this.weapon) this.serverCdRemaining = Math.max(this.serverCdRemaining, d.cd ?? 0);
        }
        this.audio.dud();
        break;
      }
      case 'pong': {
        const ts = Number(msg.ts);
        if (Number.isFinite(ts)) this.pingMs = Math.max(0, Math.round(performance.now() - ts));
        break;
      }
      case 'error': {
        const text = typeof msg.message === 'string' ? msg.message : 'The arena refused the request.';
        if (this.connectReject) {
          this.rejectConnect(new Error(text));
        } else {
          this.cb.onToast(text);
          if (this.awaitingWelcome && this.ws) {
            try {
              this.ws.close();
            } catch {
              /* ignore */
            }
          }
        }
        break;
      }
      default:
        break;
    }
  }

  private handleWelcome(msg: { id: string; room: string; name: string; player: NetPlayer; pickups?: MapPickup[] }): void {
    this.myId = msg.id;
    this.room = msg.room;
    this.myName = msg.name;
    if (this.joinInfo) this.joinInfo.name = msg.name;
    this.resetArenaState();
    this.setInitialPickups(msg.pickups ?? []);
    this.weapon = msg.player.weapon;
    this.localAlive = msg.player.alive;
    this.hp = msg.player.hp;
    this.respawnIn = msg.player.respawnIn;
    this.kills = msg.player.kills;
    this.deaths = msg.player.deaths;
    this.score = msg.player.score;
    this.protected = msg.player.prot;
    this.playerPos.set(msg.player.x, 0, msg.player.z);
    this.predictor.reset(msg.player.x, msg.player.z);
    this.inputSeq = 0;
    this.lastSentSeq = 0;
    this.inputAcc = 0.05;
    this.knownInfo.clear();
    this.knownInfo.set(msg.player.id, {
      name: msg.player.name,
      weapon: msg.player.weapon,
      kills: msg.player.kills,
      deaths: msg.player.deaths,
      score: msg.player.score,
      bot: !!msg.player.bot,
    });
    this.facingPoint.set(msg.player.x, 1.4, msg.player.z - 6);
    this.cameraYaw = 0;
    this.cameraYawTarget = 0;
    this.cameraPitch = 0.24;
    this.cameraPitchTarget = 0.24;
    this.awaitingWelcome = false;
    this.joined = true;
    this.pingMs = 0;
    this.lastPingAt = 0;
    this.updateCamera(0, true);
    this.lastHudEmit = -1;
  }

  private resetArenaState(): void {
    for (const id of [...this.actors.keys()]) this.removeActor(id);
    for (const p of this.ringProjs) this.scene.remove(p.group);
    this.ringProjs = [];
    for (const p of this.shots) this.scene.remove(p.group);
    this.shots = [];
    for (const h of this.hammerFxList) this.scene.remove(h.obj.group);
    this.hammerFxList = [];
    for (const s of this.shieldFxList) this.scene.remove(s.obj.group);
    this.shieldFxList = [];
    for (const f of this.fxItems) {
      this.scene.remove(f.obj);
      if (f.onEnd) f.onEnd();
    }
    this.fxItems = [];
    this.timers = [];
    this.sparks.clear();
    this.dust.clear();
    for (const l of this.fxLights) {
      l.remaining = 0;
      l.light.intensity = 0;
    }
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    this.pressing = false;
    this.dragging = false;
    this.pointerDown = false;
    this.charging = false;
    this.charge = 0;
    this.chargeWeapon = null;
    this.localBlocking = false;
    this.audio.stopCharge();
    this.audio.stopBlock(true);
    if (this.chargeGlow) this.chargeGlow.visible = false;
    for (const w of WEAPON_IDS) this.optimisticUntil[w] = 0;
    this.serverCdRemaining = 0;
    this.serverCds = emptyCooldowns();
    this.swapRemaining = 0;
    this.swapOptimisticUntil = 0;
    this.pickups.clear();
    this.pickupSlot = 0;
    for (const m of this.pkBanks) {
      this.pkDummy.scale.setScalar(0);
      this.pkDummy.position.set(0, -50, 0);
      this.pkDummy.rotation.set(0, 0, 0);
      this.pkDummy.updateMatrix();
      for (let i = 0; i < 24; i++) m.setMatrixAt(i, this.pkDummy.matrix);
      m.instanceMatrix.needsUpdate = true;
    }
    this.pkShown = [];
    this.leaderboard = [];
    this.playerCount = 0;
    this.botCount = 0;
    this.knownInfo.clear();
    this.predictor.reset(0, 0);
    this.shake = 0;
    this.killChain = 0;
    this.killChainAt = -99;
    this.blockT = 0;
    this.protected = false;
    this.localAlive = true;
    this.lastHudEmit = -1;
    this.lastMapEmit = -1;
    this.mapBlips = [];
    this.mapPickups = [];
    this.touchAimUntil = 0;
    this.aheadX = 0;
    this.aheadZ = 0;
  }

  /**
   * Light snapshots: each fighter is [id, x, z, facing, hp, flags, weaponIdx?, kills?, deaths?, score?, name?].
   * The slow fields at the end appear only when they changed, so we merge them into the cached roster.
   */
  private handleStateRaw(msg: { n?: number; p?: unknown[][] }): void {
    const tuples = msg.p ?? [];
    const players: NetPlayer[] = [];
    for (const tup of tuples) {
      if (!Array.isArray(tup) || tup.length < 6) continue;
      const id = String(tup[0]);
      if (tup.length >= 11) {
        this.knownInfo.set(id, {
          weapon: WEAPON_IDS[Number(tup[6])] ?? 'rings',
          kills: Number(tup[7]),
          deaths: Number(tup[8]),
          score: Number(tup[9]),
          name: String(tup[10]),
          bot: (Number(tup[5]) & 8) !== 0,
        });
      }
      const info = this.knownInfo.get(id);
      if (!info) continue;
      const flags = Number(tup[5]);
      const isLocal = id === this.myId;
      players.push({
        id,
        name: info.name,
        weapon: info.weapon,
        x: Number(tup[1]),
        z: Number(tup[2]),
        facing: Number(tup[3]),
        hp: Number(tup[4]),
        alive: (flags & 1) !== 0,
        blocking: (flags & 2) !== 0,
        prot: (flags & 4) !== 0,
        bot: info.bot,
        kills: info.kills,
        deaths: info.deaths,
        score: info.score,
        cd: isLocal ? this.serverCdRemaining : 0,
        cds: isLocal ? WEAPON_IDS.map((w) => this.serverCds[w]) : undefined,
        swap: isLocal ? this.swapRemaining : 0,
        respawnIn: isLocal ? this.respawnIn : 0,
      });
    }
    this.handleState(players);
  }

  /** Own status from the server: cooldowns, swap pause, respawn countdown and the movement ack. */
  private handleMe(m: { cd?: number; cds?: number[]; sw?: number; r?: number; s?: number; x?: number; z?: number; a?: number }): void {
    if (typeof m.cd === 'number') this.serverCdRemaining = m.cd;
    if (Array.isArray(m.cds) && m.cds.length === WEAPON_IDS.length) {
      for (let i = 0; i < WEAPON_IDS.length; i++) this.serverCds[WEAPON_IDS[i]] = m.cds[i];
    }
    if (typeof m.sw === 'number') this.swapRemaining = m.sw;
    if (typeof m.r === 'number') this.respawnIn = m.r;
    if (m.a === 1 && this.localAlive && typeof m.x === 'number' && typeof m.z === 'number' && typeof m.s === 'number') {
      const res = this.predictor.onAck(m.s, m.x, m.z);
      if (res.snap && res.snapX !== undefined && res.snapZ !== undefined) {
        // Only a real teleport (respawn, unstuck) snaps; small disagreements are eased in updateLocalMovement.
        this.playerPos.set(res.snapX, 0, res.snapZ);
        this.predictor.reset(res.snapX, res.snapZ);
      }
    }
  }

  private handleState(players: NetPlayer[]): void {
    const seen = new Set<string>();
    for (const np of players) {
      seen.add(np.id);
      const isLocal = np.id === this.myId;
      let actor = this.actors.get(np.id);
      const isNew = !actor;
      if (!actor) {
        actor = this.createActor(np, isLocal);
        this.actors.set(np.id, actor);
      }
      const wasAlive = actor.alive;
      if (actor.name !== np.name) {
        actor.name = np.name;
        actor.tagLabel = '';
      }
      if (actor.weapon !== np.weapon) this.setActorWeapon(actor, np.weapon);

      if (isLocal) {
        if (this.weapon !== np.weapon) this.applyLocalWeapon(np.weapon);
        this.localAlive = np.alive;
        this.hp = np.hp;
        this.kills = np.kills;
        this.deaths = np.deaths;
        this.score = np.score;
        this.protected = np.prot;
        if (!np.alive) {
          this.localBlocking = false;
          this.cancelCharging();
          for (const w of WEAPON_IDS) this.optimisticUntil[w] = 0;
        }
        if (!wasAlive && np.alive) {
          // Respawn or first join: the only time the server position is copied straight in.
          this.playerPos.set(np.x, 0, np.z);
          this.predictor.reset(np.x, np.z);
          this.spawnFx(np.x, np.z, np.weapon, !isNew);
          if (!isNew && !wasAlive) {
            this.popupAt(new THREE.Vector3(np.x, 2.9, np.z), 'READY', 'info', 'SPAWN SHIELD 2s');
            this.audio.ready();
          }
        } else if (isNew) {
          this.playerPos.set(np.x, 0, np.z);
          this.predictor.reset(np.x, np.z);
        }
        actor.pos.set(this.playerPos.x, 0, this.playerPos.z);
      } else {
        actor.targetX = np.x;
        actor.targetZ = np.z;
        actor.facingTarget = np.facing;
        const sample = { t: this.elapsed, x: np.x, z: np.z, f: np.facing };
        if (!wasAlive && np.alive) {
          actor.pos.set(np.x, 0, np.z);
          actor.prevX = np.x;
          actor.prevZ = np.z;
          actor.facing = np.facing;
          actor.netSamples = [sample];
          this.spawnFx(np.x, np.z, np.weapon, false);
        } else if (isNew) {
          actor.pos.set(np.x, 0, np.z);
          actor.prevX = np.x;
          actor.prevZ = np.z;
          actor.facing = np.facing;
          actor.netSamples = [sample];
        } else if (np.alive) {
          actor.netSamples.push(sample);
          if (actor.netSamples.length > 30) actor.netSamples.splice(0, actor.netSamples.length - 30);
        }
      }

      actor.hp = np.hp;
      actor.prot = np.prot;
      actor.blocking = np.blocking;
      actor.kills = np.kills;
      actor.deaths = np.deaths;
      actor.respawnIn = np.respawnIn;
      actor.targetX = isLocal ? this.playerPos.x : np.x;
      actor.targetZ = isLocal ? this.playerPos.z : np.z;
      actor.facingTarget = np.facing;
      actor.alive = np.alive;
      if (np.alive) {
        if (!wasAlive) {
          actor.spawnT = 0;
          actor.root.scale.setScalar(0.02);
          actor.root.visible = true;
          actor.hitFlash = 0;
          actor.tilt = 0;
          actor.tiltVel = 0;
          actor.deathT = 0;
          actor.rig?.revive();
        }
      } else if (actor.rig) {
        if (wasAlive && actor.deathT === 0) {
          actor.deathT = 0.001;
          actor.rig.die();
        }
      } else {
        actor.root.visible = false;
      }
    }

    for (const id of [...this.actors.keys()]) {
      if (!seen.has(id)) this.removeActor(id);
    }

    const rows: LeaderRow[] = players.map((p) => ({
      id: p.id,
      name: p.name,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      weapon: p.weapon,
      isMe: p.id === this.myId,
      bot: !!p.bot,
    }));
    rows.sort((x, y) => y.kills - x.kills || y.score - x.score || x.deaths - y.deaths || x.name.localeCompare(y.name));
    this.leaderboard = rows;
    this.playerCount = players.length;
    this.botCount = players.filter((p) => p.bot).length;
  }

  private applyLocalWeapon(weapon: WeaponId): void {
    this.weapon = weapon;
    if (weapon !== 'shield' && this.localBlocking) {
      this.localBlocking = false;
      this.audio.stopBlock();
      this.send({ t: 'block', on: false });
    }
    if (weapon !== 'mjolnir' && weapon !== 'repulsor') this.cancelCharging();
    const def = WEAPON_BY_ID[weapon];
    for (const m of this.aimMats) m.color.set(def.accent);
    this.serverCdRemaining = 0;
    const cd = this.effectiveCdMs();
    this.cdDisplayMax =
      weapon === 'repulsor'
        ? cd > W.repulsor.palmCooldownMs + 150
          ? W.repulsor.beamCooldownMs
          : W.repulsor.palmCooldownMs
        : def.cooldownMs;
    this.lastHudEmit = -1;
  }

  private handleKill(k: KillMsg): void {
    this.cb.onFeed({
      id: ++this.feedId,
      kind: 'kill',
      killerName: k.killer.name,
      killerId: k.killer.id,
      victimName: k.victim.name,
      victimId: k.victim.id,
      weapon: k.weapon,
    });
    const c = new THREE.Vector3(k.x, 1.5, k.z);
    const accent = WEAPON_BY_ID[k.weapon]?.accent ?? '#ffcf7a';
    this.spawnCleanupDust(c, accent);
    if (k.killer.id === this.myId) {
      this.killChain = this.elapsed - this.killChainAt < 6 ? this.killChain + 1 : 1;
      this.killChainAt = this.elapsed;
      this.audio.killConfirm(this.killChain);
      if (this.killChain >= 2) {
        const names = ['DOUBLE KILL', 'TRIPLE THREAT', 'RAMPAGE', 'UNSTOPPABLE', 'LEGENDARY'];
        this.popupAt(new THREE.Vector3(k.x, 2.3, k.z), names[Math.min(names.length - 1, this.killChain - 2)], 'streak', `${this.killChain} kill streak`);
      }
    }
  }

  private spawnCleanupDust(c: THREE.Vector3, accent: string): void {
    this.glowFx(c, accent, 1.2, 4.0, 0.38, 0.85);
    this.shockwaveFx(new THREE.Vector3(c.x, 0.06, c.z), accent, 0.4, 2.6, 0.4, 0.08);
    this.burstSparks(c, 22, [accent, '#ffffff', '#ffb060'], 7.2, { size: 0.13, life: 0.7, gravity: -8, up: 2.4 });
  }

  private handleFx(fx: FxMsg): void {
    if (fx.k === 'heal') {
      this.startHealChannel(fx.by, fx.x, fx.z, fx.radius ?? W.staff.radius, fx.castMs ?? W.staff.castMs);
      return;
    }
    if (fx.k === 'healTick') {
      this.applyHealTick(fx.heal ?? []);
      return;
    }
    if (fx.k === 'healEnd') {
      const a = this.actors.get(fx.by);
      if (a) a.healT = 0;
      return;
    }
    const isSelf = fx.by === this.myId;
    const actor = this.actors.get(fx.by);
    if (fx.k === 'portalBoom') {
      const tx = fx.tx ?? fx.x;
      const tz = fx.tz ?? fx.z;
      this.portalBoomVisuals(tx, tz);
      if (fx.hits && fx.hits.length) this.applyHits(fx.hits, fx.by, fx.k);
      return;
    }
    if (!isSelf && actor) this.playServerCastFx(fx, actor);
    if (fx.hits && fx.hits.length) this.applyHits(fx.hits, fx.by, fx.k);
  }

  // ------------------------------------------------------------ Lightning pickups

  private hidePickupSlot(slot: number): void {
    if (slot < 0 || slot >= 24) return;
    this.pkDummy.position.set(0, -50, 0);
    this.pkDummy.rotation.set(0, 0, 0);
    this.pkDummy.scale.setScalar(0);
    this.pkDummy.updateMatrix();
    for (const m of this.pkBanks) m.setMatrixAt(slot, this.pkDummy.matrix);
  }

  /** Lightning pickups are data only now: all of them draw through four instanced meshes. */
  private addPickup(id: string, x: number, z: number, active: boolean): void {
    const slot = this.pickupSlot < 24 ? this.pickupSlot++ : 0;
    this.pkShown[slot] = false;
    this.hidePickupSlot(slot);
    this.pickups.set(id, { id, x, z, slot, active, readyAt: 0, phase: Math.random() * 10 });
    for (const m of this.pkBanks) m.instanceMatrix.needsUpdate = true;
  }

  private setInitialPickups(list: MapPickup[]): void {
    for (const pk of list) {
      if (!this.pickups.has(pk.id)) this.addPickup(pk.id, pk.x, pk.z, true);
    }
  }

  private onPickupTaken(ev: {
    id?: string;
    by?: string;
    byName?: string;
    cut?: number;
    respawnMs?: number;
  }): void {
    if (!ev.id) return;
    const pk = this.pickups.get(ev.id);
    if (pk && pk.active) {
      const pos = new THREE.Vector3(pk.x, 1.3, pk.z);
      this.glowFx(pos, '#ffe08a', 0.8, 4.2, 0.4, 0.95);
      this.shockwaveFx(new THREE.Vector3(pk.x, 0.08, pk.z), '#ffd166', 0.4, 4.5, 0.45, 0.1);
      this.burstSparks(pos, 26, ['#fff3c4', '#ffd166', '#ffb347', '#ffffff'], 8.0, {
        size: 0.14,
        life: 0.75,
        gravity: -6,
        up: 3.2,
      });
      if (ev.by === this.myId || Math.hypot(this.playerPos.x - pk.x, this.playerPos.z - pk.z) < 22) {
        this.audio.pickup();
      }
      pk.active = false;
      this.hidePickupSlot(pk.slot);
      this.pkShown[pk.slot] = false;
      for (const m of this.pkBanks) m.instanceMatrix.needsUpdate = true;
      pk.readyAt = this.elapsed + (ev.respawnMs ?? PICK.respawnMs) / 1000;
    }
    if (ev.by === this.myId) {
      const cut = (ev.cut ?? PICK.cooldownCutMs) / 1000;
      this.popupAt(new THREE.Vector3(this.playerPos.x, 2.7, this.playerPos.z), 'LIGHTNING', 'info', `-${cut.toFixed(1)}s cooldowns`);
      this.cb.onToast(`Lightning boost! Every cooldown cut by ${cut.toFixed(1)}s.`);
      this.cb.onFlash('thunder');
    }
  }

  private onPickupReady(id: string, x: number, z: number): void {
    let pk = this.pickups.get(id);
    if (!pk) {
      this.addPickup(id, x, z, true);
      pk = this.pickups.get(id);
    }
    if (!pk) return;
    pk.x = x;
    pk.z = z;
    pk.active = true;
    this.glowFx(new THREE.Vector3(x, 1.2, z), '#ffd166', 0.3, 3.2, 0.45, 0.8);
  }

  private updatePickups(_dt: number): void {
    const t = this.elapsed;
    const d = this.pkDummy;
    let dirty = false;
    for (const pk of this.pickups.values()) {
      const i = pk.slot;
      if (!pk.active) {
        if (this.pkShown[i]) {
          this.hidePickupSlot(i);
          this.pkShown[i] = false;
          dirty = true;
        }
        continue;
      }
      this.pkShown[i] = true;
      dirty = true;
      const cy = 1.3 + Math.sin(t * 2.3 + pk.phase) * 0.17;
      // Core (spinning octahedron).
      d.position.set(pk.x, cy, pk.z);
      d.rotation.set(0, t * 1.7 + pk.phase, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      this.pkBanks[0].setMatrixAt(i, d.matrix);
      // Ring.
      d.position.set(pk.x, cy, pk.z);
      d.rotation.set(Math.PI / 2 + Math.sin(t * 1.3 + pk.phase) * 0.45, 0, t * 0.9 + pk.phase);
      d.updateMatrix();
      this.pkBanks[1].setMatrixAt(i, d.matrix);
      // Beam.
      d.position.set(pk.x, 2.8, pk.z);
      d.rotation.set(0, 0, 0);
      d.updateMatrix();
      this.pkBanks[2].setMatrixAt(i, d.matrix);
      // Floor ring.
      d.position.set(pk.x, 0.07, pk.z);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.updateMatrix();
      this.pkBanks[3].setMatrixAt(i, d.matrix);
    }
    if (dirty) for (const m of this.pkBanks) m.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------ Scene and actors

  private setupScene(): void {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: !this.isMobile,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;
    this.renderer.setClearColor('#2b3d66', 1);
    this.renderer.shadowMap.enabled = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(54, 1, 0.1, 520);
    this.scene.add(this.camera);
    this.yard = buildYard(this.scene, this.renderer, this.isMobile);

    this.sparks = new ParticlePool(1300, true);
    this.scene.add(this.sparks.points);
    this.dust = new ParticlePool(760, false);
    this.scene.add(this.dust.points);

    for (let i = 0; i < 1; i++) {
      const light = new THREE.PointLight('#ffffff', 0, 28, 2);
      light.position.set(0, 3, 0);
      this.scene.add(light);
      this.fxLights.push({ light, remaining: 0, life: 1, peak: 0, flicker: false });
    }

    // Ten Rings orbit: the ten tori are baked into ONE geometry (one draw call).
    {
      const single = new THREE.TorusGeometry(0.2, 0.042, 12, 32);
      const parts: THREE.BufferGeometry[] = [];
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const p = new THREE.Vector3();
      const one = new THREE.Vector3(1, 1, 1);
      for (let i = 0; i < 10; i++) {
        const g = single.index ? single.toNonIndexed() : single.clone();
        const angle = (i * Math.PI * 2) / 10;
        const radius = 1.28 + 0.22 * Math.sin(i * 1.7);
        const y = 1.34 + 0.82 * Math.sin((i * Math.PI * 2) / 5);
        e.set(i * 0.7, i * 2, i);
        q.setFromEuler(e);
        p.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius * 0.8);
        g.applyMatrix4(new THREE.Matrix4().compose(p, q, one));
        parts.push(g);
      }
      const mergedOrbit = mergeGeometries(parts, false);
      for (const g of parts) g.dispose();
      single.dispose();
      this.orbitGeo = mergedOrbit ?? new THREE.TorusGeometry(0.2, 0.042, 12, 32);
    }

    // Round 9: all lightning pickups draw through four instanced meshes (4 draw calls total).
    {
      const PK_MAX = 24;
      const coreMat = new THREE.MeshBasicMaterial({ color: '#fff3c4', toneMapped: false });
      const ringMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const beamMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const floorMat = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      for (const m of [coreMat, ringMat, beamMat, floorMat]) m.fog = false;
      const banks = [
        new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.36, 0), coreMat, PK_MAX),
        new THREE.InstancedMesh(new THREE.TorusGeometry(0.64, 0.05, 6, 20), ringMat, PK_MAX),
        new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.4, 5.6, 6, 1, true), beamMat, PK_MAX),
        new THREE.InstancedMesh(new THREE.RingGeometry(0.62, 0.86, 28), floorMat, PK_MAX),
      ];
      for (const m of banks) {
        m.count = PK_MAX;
        m.frustumCulled = false;
        m.matrixAutoUpdate = false;
        for (let i = 0; i < PK_MAX; i++) {
          this.pkDummy.position.set(0, -50, 0);
          this.pkDummy.scale.setScalar(0);
          this.pkDummy.rotation.set(0, 0, 0);
          this.pkDummy.updateMatrix();
          m.setMatrixAt(i, this.pkDummy.matrix);
        }
        m.instanceMatrix.needsUpdate = true;
        this.scene.add(m);
      }
      this.pkBanks = banks;
    }
    this.orbitHaloMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: '#ffb347',
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.ringShotGeo = new THREE.TorusGeometry(0.23, 0.046, 12, 28);
    this.ringShotMat = new THREE.MeshStandardMaterial({
      color: '#ffd36a',
      map: metalTexture('#d3a14a'),
      emissive: '#ff9b24',
      emissiveIntensity: 2.1,
      metalness: 0.9,
      roughness: 0.2,
    });
    this.ringShotGlowMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: '#ffb347',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.shotSphereGeo = new THREE.SphereGeometry(0.085, 12, 10);
    this.shotCoreMat = new THREE.MeshBasicMaterial({ color: '#e8fcff', toneMapped: false });
    this.shotGlowMat = new THREE.SpriteMaterial({
      map: glowTexture(),
      color: '#58e6ff',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
  }

  private setupHelpers(): void {
    // Local aim marker
    this.aimMarker = new THREE.Group();
    const aimMat = new THREE.MeshBasicMaterial({
      color: WEAPON_BY_ID.rings.accent,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.aimMats.push(aimMat);
    const ringA = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.68, 44), aimMat);
    ringA.rotation.x = -Math.PI / 2;
    this.aimMarker.add(ringA);
    const ringB = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.19, 22), aimMat);
    ringB.rotation.x = -Math.PI / 2;
    this.aimMarker.add(ringB);
    const tickGeo = new THREE.PlaneGeometry(0.055, 0.25);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, aimMat);
      tick.rotation.x = -Math.PI / 2;
      tick.rotation.z = a;
      tick.position.set(Math.sin(a) * 0.9, 0.002, Math.cos(a) * 0.9);
      this.aimMarker.add(tick);
    }
    this.aimMarker.position.set(0, 0.06, -5.2);
    this.scene.add(this.aimMarker);

    // Aim line: a thin strip on the floor from the hero to the aim point.
    const lineGeo = new THREE.PlaneGeometry(0.1, 1, 1, 4);
    lineGeo.rotateX(-Math.PI / 2);
    lineGeo.translate(0, 0, 0.5);
    const lineMat = new THREE.MeshBasicMaterial({
      color: '#ffd166',
      transparent: true,
      opacity: 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this.aimLine = new THREE.Mesh(lineGeo, lineMat);
    this.aimLine.visible = false;
    this.aimLine.renderOrder = 2;
    this.scene.add(this.aimLine);

    // Local shield guard dome
    this.blockDome = new THREE.Group();
    this.domeMat = new THREE.MeshBasicMaterial({
      color: '#4fc3ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.domeWireMat = new THREE.MeshBasicMaterial({
      color: '#8fe2ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: true,
      toneMapped: false,
    });
    this.domeRingMat = new THREE.MeshBasicMaterial({
      color: '#6fd4ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1.72, 28, 18), this.domeMat);
    dome.renderOrder = 3;
    this.blockDome.add(dome);
    const domeWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.76, 1), this.domeWireMat);
    domeWire.renderOrder = 4;
    this.blockDome.add(domeWire);
    const domeRing = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.72, 48), this.domeRingMat);
    domeRing.rotation.x = -Math.PI / 2;
    domeRing.position.y = -1.05;
    this.blockDome.add(domeRing);
    this.blockDome.visible = false;
    this.blockDome.position.set(this.playerPos.x, 1.35, this.playerPos.z);
    this.scene.add(this.blockDome);

    this.chargeGlow = makeGlowSprite('#7feeff', 1, 0);
    this.chargeGlow.visible = false;
    this.scene.add(this.chargeGlow);
  }

  private selectedActor(): Actor | null {
    return this.actors.get(this.myId) ?? null;
  }

  private createActor(np: NetPlayer, isLocal: boolean): Actor {
    const scene = this.scene;
    const palette = paletteForId(np.id);
    const hero = pickHero(this.assets, np.id);
    let model: PlayerModel;
    let rig: HeroRig | null = null;
    if (hero) {
      const built = createHeroPlayer(palette, hero, this.assets?.hairs ?? {}, this.assets?.envMap ?? null);
      model = built.model;
      rig = built.rig;
    } else {
      model = createPlayerModel(palette);
    }
    const root = model.root;
    root.position.set(np.x, 0, np.z);
    root.rotation.y = np.facing;
    root.visible = false;
    scene.add(root);

    // Mjolnir in the right hand (skinned hero or procedural fighter)
    const hammerPivot = new THREE.Group();
    const handHammer = createMjolnir();
    handHammer.group.scale.setScalar(0.95);
    hammerPivot.add(handHammer.group);
    if (rig) {
      // Human rig: the hand bone's +Y runs down the arm to the fingers, so a weapon
      // rotated half a turn about X stands upright when the arm hangs at the side.
      hammerPivot.position.set(0, 0.13, 0.03);
      hammerPivot.rotation.set(Math.PI, 0, 0.12);
      hammerPivot.scale.setScalar(0.68);
    } else {
      hammerPivot.position.set(0, 0.04, 0.03);
    }
    model.handR.add(hammerPivot);
    const handHammerGlow = handHammer.glow;

    // Gauntlet and repulsor on the right forearm
    const gauntlet = createGauntlet();
    const repulsor = createRepulsor(this.assets?.repulsor ?? null);
    if (rig) {
      // Mount the forearm gear on the right-hand bone: fingers/muzzle run down the arm,
      // stones and the emitter strip face outward.
      const gauntletPivot = new THREE.Group();
      gauntletPivot.position.set(0, 0.11, 0.07);
      gauntletPivot.rotation.set(Math.PI, 0, 0);
      gauntletPivot.scale.setScalar(0.7);
      gauntletPivot.add(gauntlet.group);
      model.handR.add(gauntletPivot);

      // Arm cannon sits on the forearm pointing down the arm.
      const repulsorPivot = new THREE.Group();
      repulsorPivot.position.set(0, 0.13, 0.05);
      repulsorPivot.rotation.set(Math.PI, 0, 0);
      repulsorPivot.scale.setScalar(0.72);
      repulsorPivot.add(repulsor.group);
      model.handR.add(repulsorPivot);
    } else {
      model.foreR.add(gauntlet.group);
      repulsor.group.scale.setScalar(0.96);
      model.foreR.add(repulsor.group);
    }

    // Sling ring in the left hand
    const sling = createSlingRing();
    if (rig) {
      // Ring disc faces forward out of the palm.
      sling.group.position.set(0, 0.12, 0.04);
      sling.group.rotation.set(-Math.PI / 2, 0, 0);
      sling.group.scale.setScalar(0.86);
    } else {
      sling.group.position.set(0.02, -0.13, 0.11);
      sling.group.rotation.set(1.05, 0.25, 0);
    }
    model.handL.add(sling.group);

    // Healing staff in the right hand, held upright.
    const staff = createStaff();
    const staffPivot = new THREE.Group();
    if (rig) {
      staff.group.scale.setScalar(0.82);
      staffPivot.position.set(0, 0.1, -0.02);
      staffPivot.rotation.set(Math.PI, 0, 0);
    } else {
      staff.group.scale.setScalar(0.86);
      staffPivot.position.set(0.02, 0.04, 0.05);
      staffPivot.rotation.set(0.2, 0, 0);
    }
    staffPivot.add(staff.group);
    model.handR.add(staffPivot);

    // Heal channel aura: a teal ring on the floor, a soft disc and a rising glow.
    const healGroup = new THREE.Group();
    const healRingMat = new THREE.MeshBasicMaterial({
      color: '#5cf2bd',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const healDiscMat = new THREE.MeshBasicMaterial({
      color: '#2fd9a4',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const healCoreMat = new THREE.MeshBasicMaterial({
      color: '#b9ffe8',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const healDisc = new THREE.Mesh(new THREE.CircleGeometry(4.5, 44), healDiscMat);
    healDisc.rotation.x = -Math.PI / 2;
    healDisc.position.y = 0.07;
    healDisc.renderOrder = 3;
    healGroup.add(healDisc);
    const healRing = new THREE.Mesh(new THREE.RingGeometry(4.34, 4.5, 56), healRingMat);
    healRing.rotation.x = -Math.PI / 2;
    healRing.position.y = 0.085;
    healRing.renderOrder = 4;
    healGroup.add(healRing);
    const healCore = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.2, 32), healCoreMat);
    healCore.rotation.x = -Math.PI / 2;
    healCore.position.y = 0.09;
    healCore.renderOrder = 4;
    healGroup.add(healCore);
    healGroup.visible = false;
    scene.add(healGroup);

    const healGlow = makeGlowSprite('#7dffd8', 2.4, 0);
    healGlow.position.set(0, 1.15, 0);
    root.add(healGlow);

    // Shield carried on the back / guard arm
    const shieldMount = new THREE.Group();
    const shieldMountModel = createShield(this.assets?.shield ?? null);
    shieldMountModel.group.rotation.y = Math.PI;
    shieldMount.add(shieldMountModel.group);
    shieldMount.position.set(rig ? 0.26 : 0.78, rig ? 1.1 : 1.45, rig ? -0.38 : -0.22);
    shieldMount.scale.setScalar(0.92);
    root.add(shieldMount);

    // Ten Rings orbit
    const orbitGroup = new THREE.Group();
    const orbitMat = new THREE.MeshStandardMaterial({
      color: '#ffd36a',
      map: metalTexture('#d3a14a'),
      emissive: '#ff9a1f',
      emissiveIntensity: 1.9,
      metalness: 0.92,
      roughness: 0.22,
    });
    const orbitMesh = new THREE.Mesh(this.orbitGeo, orbitMat);
    orbitMesh.frustumCulled = false;
    orbitGroup.add(orbitMesh);
    const orbitRings: { mesh: THREE.Mesh; phase: number }[] = [{ mesh: orbitMesh, phase: 0 }];
    orbitGroup.visible = false;
    scene.add(orbitGroup);

    // Per-actor shield dome (remote guards)
    const blockDome = new THREE.Group();
    const domeMat = new THREE.MeshBasicMaterial({
      color: '#4fc3ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const domeWireMat = new THREE.MeshBasicMaterial({
      color: '#8fe2ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      wireframe: true,
      toneMapped: false,
    });
    const domeRingMat = new THREE.MeshBasicMaterial({
      color: '#6fd4ff',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const domeMesh = new THREE.Mesh(new THREE.SphereGeometry(1.72, 20, 14), domeMat);
    domeMesh.renderOrder = 3;
    blockDome.add(domeMesh);
    const domeWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.76, 1), domeWireMat);
    domeWire.renderOrder = 4;
    blockDome.add(domeWire);
    const domeRing = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.72, 40), domeRingMat);
    domeRing.rotation.x = -Math.PI / 2;
    domeRing.position.y = -1.05;
    blockDome.add(domeRing);
    blockDome.visible = false;
    scene.add(blockDome);

    // Floating name tag with health bar
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 384;
    tagCanvas.height = 104;
    const tagCtx = tagCanvas.getContext('2d')!;
    const tagTex = new THREE.CanvasTexture(tagCanvas);
    tagTex.colorSpace = THREE.SRGBColorSpace;
    tagTex.minFilter = THREE.LinearFilter;
    const tagMat = new THREE.SpriteMaterial({
      map: tagTex,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const tag = new THREE.Sprite(tagMat);
    tag.position.set(0, 3.18, 0);
    tag.scale.set(3.35, 0.91, 1);
    tag.renderOrder = 30;
    root.add(tag);

    // Far LOD: a cheap tinted silhouette sprite replaces the whole hero past ~48 units.
    const silMat = new THREE.SpriteMaterial({
      map: this.silTexture(palette.primary),
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const sil = new THREE.Sprite(silMat);
    sil.position.set(0, 1.05, 0);
    sil.scale.set(1.2, 2.12, 1);
    sil.visible = false;
    root.add(sil);

    const actor: Actor = {
      id: np.id,
      name: np.name,
      isLocal,
      isBot: !!np.bot,
      weapon: np.weapon,
      root,
      model,
      rig,
      deathT: 0,
      hammerPivot,
      handHammerGlow,
      gauntlet,
      repulsor,
      sling,
      staff,
      staffPivot,
      healGroup,
      healRingMat,
      healDiscMat,
      healCoreMat,
      healT: 0,
      healDur: 3,
      healScale: 1,
      healGlowT: 0,
      healGlow,
      shieldMount,
      shieldMountModel,
      orbitGroup,
      orbitRings,
      orbitMat,
      blockDome,
      domeMat,
      domeWireMat,
      domeRingMat,
      blockT: 0,
      tag,
      tagCanvas,
      tagCtx,
      tagTex,
      tagLabel: '',
      tagHp: -1,
      tagWeapon: np.weapon,
      tagAlive: false,
      tagBlocking: false,
      tagProt: false,
      pos: new THREE.Vector3(np.x, 0, np.z),
      targetX: np.x,
      targetZ: np.z,
      prevX: np.x,
      prevZ: np.z,
      facing: np.facing,
      facingTarget: np.facing,
      netSamples: [],
      hp: np.hp,
      alive: false,
      blocking: false,
      prot: false,
      respawnIn: 0,
      kills: 0,
      deaths: 0,
      attackPulse: 0,
      attackKind: 'generic',
      attackPulseDur: 0.4,
      beamPoseT: 0,
      orbitAngle: Math.random() * 6,
      orbitPulse: 0,
      walkPhase: Math.random() * 6,
      moveAmt: 0,
      hitFlash: 0,
      spawnT: 0,
      tilt: 0,
      tiltVel: 0,
      hammerFlights: 0,
      shieldFlights: 0,
      lod: -1,
      sil,
    };
    this.setActorWeapon(actor, np.weapon);
    this.refreshActorWeaponVisibility(actor);
    return actor;
  }

  private setActorWeapon(actor: Actor, weapon: WeaponId): void {
    actor.weapon = weapon;
    actor.orbitPulse = 1;
    const rep = weapon === 'repulsor';
    actor.model.chestMat.color.set(rep ? '#9fe8ff' : '#a9813a');
    actor.model.chestMat.emissive.set(rep ? '#38c8ff' : '#ffb347');
    actor.model.chestMat.emissiveIntensity = rep ? 1.0 : 0.35;
    const cg = actor.model.chestGlow.material as THREE.SpriteMaterial;
    cg.color.set(rep ? '#58e6ff' : '#ffb347');
    cg.opacity = rep ? 0.4 : 0.12;
    actor.tagLabel = '';
    this.refreshActorWeaponVisibility(actor);
  }

  private refreshActorWeaponVisibility(actor: Actor): void {
    const w = actor.weapon;
    actor.hammerPivot.visible = w === 'mjolnir' && actor.hammerFlights === 0;
    actor.gauntlet.group.visible = w === 'gauntlet';
    actor.repulsor.group.visible = w === 'repulsor';
    actor.sling.group.visible = w === 'sling';
    actor.staff.group.visible = w === 'staff' && actor.alive;
    actor.shieldMount.visible = w === 'shield' && actor.shieldFlights === 0;
    actor.orbitGroup.visible = w === 'rings' && actor.alive;
  }

  private removeActor(id: string): void {
    const actor = this.actors.get(id);
    if (!actor) return;
    this.actors.delete(id);
    this.scene.remove(actor.root, actor.orbitGroup, actor.blockDome, actor.healGroup);
    actor.rig?.dispose();
    actor.tagTex.dispose();
    (actor.tag.material as THREE.SpriteMaterial).dispose();
    (actor.sil.material as THREE.SpriteMaterial).dispose();
  }

  /** Tinted hero silhouette for the far LOD billboard (cached per palette colour). */
  private silTexture(color: string): THREE.CanvasTexture {
    const hit = this.silTexCache.get(color);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const x = c.getContext('2d')!;
    x.lineJoin = 'round';
    x.fillStyle = color;
    x.strokeStyle = 'rgba(10,14,26,0.6)';
    x.lineWidth = 5;
    x.beginPath();
    x.arc(64, 38, 23, 0, Math.PI * 2);
    x.fill();
    x.stroke();
    x.beginPath();
    x.moveTo(36, 60);
    x.lineTo(92, 60);
    x.lineTo(106, 104);
    x.lineTo(100, 152);
    x.lineTo(90, 152);
    x.lineTo(94, 176);
    x.lineTo(82, 246);
    x.lineTo(68, 246);
    x.lineTo(65, 186);
    x.lineTo(62, 246);
    x.lineTo(46, 246);
    x.lineTo(34, 176);
    x.lineTo(38, 152);
    x.lineTo(28, 152);
    x.lineTo(22, 104);
    x.closePath();
    x.fill();
    x.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.silTexCache.set(color, t);
    return t;
  }

  private updateNameTag(actor: Actor): void {
    if (!actor.alive) return;
    const label = actor.isLocal ? `YOU · ${actor.name}` : actor.name;
    const hp = Math.round(actor.hp);
    if (
      actor.tagAlive &&
      actor.tagLabel === label &&
      actor.tagHp === hp &&
      actor.tagWeapon === actor.weapon &&
      actor.tagBlocking === actor.blocking &&
      actor.tagProt === actor.prot
    ) {
      return;
    }
    const ctx = actor.tagCtx;
    ctx.clearRect(0, 0, 384, 104);
    const def = WEAPON_BY_ID[actor.weapon];
    let fs = 36;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${fs}px "Arial Narrow", "Trebuchet MS", Arial, sans-serif`;
    while (ctx.measureText(label).width > 318 && fs > 20) {
      fs -= 2;
      ctx.font = `900 ${fs}px "Arial Narrow", "Trebuchet MS", Arial, sans-serif`;
    }
    roundRectPath(ctx, 24, 4, 336, 60, 18);
    ctx.fillStyle = 'rgba(5, 9, 18, 0.72)';
    ctx.fill();
    ctx.lineWidth = actor.isLocal ? 3 : 2;
    ctx.strokeStyle = actor.isLocal ? def.accent : actor.isBot ? '#ff9a3c' : 'rgba(255,255,255,0.22)';
    ctx.stroke();
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    ctx.strokeText(label, 192, 35);
    ctx.fillStyle = actor.isLocal ? '#fff4dc' : '#ffffff';
    ctx.fillText(label, 192, 35);

    // Health bar
    const bx = 72;
    const by = 78;
    const bw = 240;
    const bh = 16;
    roundRectPath(ctx, bx - 3, by - 3, bw + 6, bh + 6, 9);
    ctx.fillStyle = 'rgba(4, 7, 14, 0.86)';
    ctx.fill();
    const frac = clamp(actor.hp / MAX_HP, 0, 1);
    if (frac > 0) {
      roundRectPath(ctx, bx, by, Math.max(8, bw * frac), bh, 6);
      ctx.fillStyle = actor.prot ? '#7fe6ff' : actor.blocking ? '#6fd4ff' : frac > 0.5 ? '#66e08c' : frac > 0.25 ? '#ffc857' : '#ff5c5c';
      ctx.fill();
    }
    actor.tagCtx = ctx;
    actor.tagTex.needsUpdate = true;
    actor.tagLabel = label;
    actor.tagHp = hp;
    actor.tagWeapon = actor.weapon;
    actor.tagAlive = true;
    actor.tagBlocking = actor.blocking;
    actor.tagProt = actor.prot;
  }

  private updateActor(actor: Actor, dt: number, aim: AimResult): void {
    if (!actor.alive) {
      actor.orbitGroup.visible = false;
      actor.blockDome.visible = false;
      if (actor.rig && actor.root.visible) {
        actor.deathT += dt;
        actor.rig.update(dt, false, false);
        if (actor.deathT > 1.15) actor.root.visible = false;
      }
      return;
    }
    if (actor.spawnT < 1) {
      actor.spawnT = Math.min(1, actor.spawnT + dt * 3.2);
      actor.root.scale.setScalar(Math.max(0.02, easeOutBack(actor.spawnT)));
    }

    const charging = actor.isLocal ? this.charging : false;
    const charge = actor.isLocal ? this.charge : 0;
    const chargeKind = actor.isLocal ? this.chargeWeapon : null;
    const blocking = actor.weapon === 'shield' && (actor.isLocal ? this.localBlocking : actor.blocking);

    if (actor.isLocal) {
      actor.pos.set(this.playerPos.x, 0, this.playerPos.z);
      this.facingPoint.lerp(aim.point, 1 - Math.exp(-10 * dt));
      const wanted = Math.atan2(this.facingPoint.x - actor.pos.x, this.facingPoint.z - actor.pos.z);
      actor.facing = dampAngle(actor.facing, wanted, 11, dt);
      actor.facingTarget = wanted;
    } else {
      // Smooth interpolation for everyone else: play the snapshot samples slightly in the past
      // and slide between the two that surround the render time, so network jitter is hidden.
      const samples = actor.netSamples;
      if (samples.length >= 2) {
        const rt = this.elapsed - 0.09;
        let i = samples.length - 1;
        while (i > 0 && samples[i].t > rt) i--;
        const a = samples[i];
        const b = samples[Math.min(i + 1, samples.length - 1)];
        const span = b.t - a.t;
        const k = span > 1e-4 ? clamp((rt - a.t) / span, 0, 1) : 1;
        actor.pos.x = a.x + (b.x - a.x) * k;
        actor.pos.z = a.z + (b.z - a.z) * k;
      } else if (samples.length === 1) {
        actor.pos.x = samples[0].x;
        actor.pos.z = samples[0].z;
      }
      actor.facing = dampAngle(actor.facing, actor.facingTarget, 12, dt);
    }

    const moved = Math.hypot(actor.pos.x - actor.prevX, actor.pos.z - actor.prevZ) / Math.max(dt, 1e-4);
    actor.prevX = actor.pos.x;
    actor.prevZ = actor.pos.z;
    actor.moveAmt = damp(actor.moveAmt, moved > 0.6 ? 1 : 0, 10, dt);
    if (actor.moveAmt > 0.02) actor.walkPhase += dt * (7.8 + Math.min(5, moved * 0.6)) * Math.max(0.35, actor.moveAmt);

    actor.root.position.set(actor.pos.x, 0, actor.pos.z);
    actor.root.rotation.y = actor.facing;

    if (actor.attackPulse > 0) actor.attackPulse = Math.max(0, actor.attackPulse - dt / actor.attackPulseDur);
    if (actor.beamPoseT > 0) actor.beamPoseT = Math.max(0, actor.beamPoseT - dt);
    if (actor.hitFlash > 0) actor.hitFlash = Math.max(0, actor.hitFlash - dt * 3.2);
    actor.tiltVel += (-actor.tilt * 95 - actor.tiltVel * 7.2) * dt;
    actor.tilt += actor.tiltVel * dt;

    // Distance LOD from the local player: full under ~26, low under ~48, silhouette past that.
    {
      const dx = actor.pos.x - this.playerPos.x;
      const dz = actor.pos.z - this.playerPos.z;
      const d2 = dx * dx + dz * dz;
      const nearD = this.perfMode ? 16 : 26;
      const farD = this.perfMode ? 34 : 48;
      const lod = actor.isLocal || actor.rig === null ? 0 : d2 < nearD * nearD ? 0 : d2 < farD * farD ? 1 : 2;
      if (lod !== actor.lod) {
        actor.lod = lod;
        if (actor.rig) actor.rig.group.visible = lod < 2;
        actor.sil.visible = lod >= 2;
      }
      if (actor.rig && lod < 2) actor.rig.setDetail(lod, this.perfMode);
    }

    if (actor.rig) {
      // Skinned hero: AnimationMixer drives idle / run / block / one-shot attacks.
      actor.rig.update(dt, actor.moveAmt > 0.25, blocking, actor.healT > 0, actor.lod);
    } else {
    // ----- Arm / torso pose
    const ap = clamp(actor.attackPulse, 0, 1);
    const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
    let rX = -0.25;
    let rZ = -0.14;
    let lX = 0.08;
    let lZ = 0.14;
    let fR = -0.85;
    let fL = -0.35;
    let lean = 0;

    switch (actor.weapon) {
      case 'rings': {
        rX = -0.32;
        rZ = -0.22;
        fR = -0.95;
        lX = -0.08;
        lZ = 0.24;
        fL = -0.8;
        if (ap > 0) {
          rX = lerp(rX, -1.52, ap);
          rZ = lerp(rZ, -0.12, ap);
          fR = lerp(fR, -0.08, ap);
          lX = lerp(lX, -1.52, ap);
          lZ = lerp(lZ, 0.12, ap);
          fL = lerp(fL, -0.08, ap);
          lean = 0.12 * ap;
        }
        break;
      }
      case 'mjolnir': {
        rX = -0.42;
        rZ = -0.22;
        fR = -1.12;
        lX = 0.08;
        lZ = 0.2;
        fL = -0.4;
        if (charging && chargeKind === 'mjolnir') {
          const c = clamp(0.25 + charge * 2.2, 0, 1);
          rX = lerp(rX, -2.72, c);
          rZ = lerp(rZ, 0.14, c);
          fR = lerp(fR, -0.3, c);
          lean = lerp(lean, -0.05, c);
          lZ = lerp(lZ, 0.32, c);
        } else if (actor.hammerFlights > 0) {
          rX = -1.52;
          rZ = -0.14;
          fR = -0.12;
          lean = 0.08;
        }
        break;
      }
      case 'shield': {
        rX = -0.18;
        rZ = -0.2;
        fR = -0.65;
        lX = -0.42;
        lZ = 0.34;
        fL = -1.05;
        if (blocking) {
          lX = -1.42;
          lZ = -0.34;
          fL = -0.55;
          lX = -1.42;
          rX = -0.2;
          rZ = -0.34;
          fR = -1.0;
          lean = 0.08;
        } else if (actor.shieldFlights > 0) {
          lX = -1.15;
          lZ = 0.18;
          fL = -0.3;
          lean = 0.08;
        }
        break;
      }
      case 'repulsor': {
        rX = -1.25;
        rZ = -0.3;
        fR = -0.18;
        lX = 0.1;
        lZ = 0.2;
        fL = -0.5;
        lean = 0.02;
        if (charging && chargeKind === 'repulsor') {
          const c = clamp(0.25 + charge * 2.2, 0, 1);
          rX = lerp(rX, -0.5, c);
          rZ = lerp(rZ, -0.46, c);
          fR = lerp(fR, -1.45, c);
          lean = lerp(lean, -0.03, c);
        } else if (actor.beamPoseT > 0) {
          const b = clamp(actor.beamPoseT / 0.75, 0, 1);
          rX = lerp(-1.25, -0.35, b);
          rZ = lerp(-0.3, -0.55, b);
          fR = lerp(-0.18, -0.75, b);
          lX = lerp(0.1, -0.05, b);
          lZ = lerp(0.2, 0.55, b);
          fL = lerp(-0.5, -0.7, b);
          lean = 0.12 * b;
        } else if (ap > 0 && actor.attackKind === 'generic') {
          rX = lerp(rX, -1.55, ap);
          rZ = lerp(rZ, -0.2, ap);
          fR = lerp(fR, -0.06, ap);
          lean = lerp(lean, 0.07, ap);
        }
        break;
      }
      case 'gauntlet': {
        rX = -0.72;
        rZ = 0.22;
        fR = -1.4;
        lX = 0.12;
        lZ = 0.2;
        fL = -0.45;
        lean = 0.02;
        if (ap > 0 && actor.attackKind === 'snap') {
          const progress = 1 - ap;
          if (progress < 0.34) {
            rX = -2.95;
            rZ = 0.2;
            fR = -0.12;
            lean = -0.08;
            lZ = 0.3;
          } else {
            rX = -1.25;
            rZ = -0.2;
            fR = -0.08;
            lean = 0.15;
            lX = 0.1;
            lZ = 0.35;
            fL = -0.4;
          }
        }
        break;
      }
      case 'sling': {
        rX = 0.02;
        rZ = -0.16;
        fR = -0.6;
        lX = -0.95;
        lZ = 0.28;
        fL = -0.9;
        if (ap > 0) {
          lX = lerp(lX, -1.55, ap);
          lZ = lerp(lZ, 0.08, ap);
          fL = lerp(fL, -0.06, ap);
          lean = 0.1 * ap;
          rZ = lerp(rZ, -0.42, ap);
          rX = lerp(rX, -0.25, ap);
        }
        break;
      }
    }

    let k = 16;
    if (charging && chargeKind === 'mjolnir') k = 12;
    if (charging && chargeKind === 'repulsor') k = 14;
    if (actor.weapon === 'gauntlet' && actor.attackKind === 'snap' && ap > 0) k = ap > 0.66 ? 36 : 24;
    const kk = 1 - Math.exp(-k * dt);
    const p = actor.model;
    p.armR.rotation.x += (rX - p.armR.rotation.x) * kk;
    p.armR.rotation.z += (rZ - p.armR.rotation.z) * kk;
    p.armL.rotation.x += (lX - p.armL.rotation.x) * kk;
    p.armL.rotation.z += (lZ - p.armL.rotation.z) * kk;
    p.foreR.rotation.x += (fR - p.foreR.rotation.x) * kk;
    p.foreL.rotation.x += (fL - p.foreL.rotation.x) * kk;
    p.torso.rotation.x += (lean - p.torso.rotation.x) * kk;
    p.torso.rotation.y = Math.sin(this.elapsed * 1.05 + actor.walkPhase * 0.1) * 0.03 + Math.sin(actor.walkPhase) * 0.055 * actor.moveAmt;
    p.head.rotation.x = -p.torso.rotation.x * 0.55;
    p.body.position.y = Math.sin(this.elapsed * 2.0 + actor.walkPhase * 0.1) * 0.022 + Math.abs(Math.sin(actor.walkPhase)) * 0.055 * actor.moveAmt;
    p.body.rotation.x = -clamp(actor.tilt, -0.85, 0.85) * 0.65;
    p.legL.rotation.x = Math.sin(actor.walkPhase) * 0.6 * actor.moveAmt;
    p.legR.rotation.x = -Math.sin(actor.walkPhase) * 0.6 * actor.moveAmt;
    // Cape sway: lifts while running so the silhouette feels alive
    const capeSwing = 0.1 + Math.abs(Math.sin(actor.walkPhase)) * 0.2 * actor.moveAmt + 0.045 * Math.sin(this.elapsed * 2.2 + actor.walkPhase * 0.2);
    p.capeL.rotation.x = capeSwing;
    p.capeR.rotation.x = capeSwing * 0.92;
    p.capeTrimL.position.y = -0.72 - Math.sin(capeSwing) * 0.44;
    p.capeTrimR.position.y = -0.72 - Math.sin(capeSwing) * 0.4;
    p.capeTrimL.position.z = -0.345 - 0.44 * (1 - Math.cos(capeSwing));
    p.capeTrimR.position.z = -0.345 - 0.4 * (1 - Math.cos(capeSwing));
    }

    this.updateHealFx(actor, dt);
    this.updateActorWeaponIdle(actor, dt, charging, charge, chargeKind, blocking);
    this.updateNameTag(actor);
  }

  private updateActorWeaponIdle(
    actor: Actor,
    dt: number,
    charging: boolean,
    charge: number,
    chargeKind: 'mjolnir' | 'repulsor' | null,
    blocking: boolean,
  ): void {
    actor.orbitPulse = Math.max(0, actor.orbitPulse - dt * 3.2);
    actor.orbitAngle += dt * 0.85 * (1 + actor.orbitPulse * 1.8);
    if (actor.weapon === 'rings' && actor.alive) {
      actor.orbitGroup.position.set(actor.pos.x, 0, actor.pos.z);
      actor.orbitGroup.rotation.y = actor.orbitAngle;
      const os = 1 + actor.orbitPulse * 0.18 + 0.03 * Math.sin(this.elapsed * 4);
      actor.orbitGroup.scale.set(os, 1 + actor.orbitPulse * 0.1, os);
      actor.orbitGroup.visible = true;
    }

    // Shield carry / block blend
    actor.blockT = damp(actor.blockT, blocking ? 1 : 0, 12, dt);
    const bt = actor.blockT;
    if (actor.rig) {
      actor.shieldMount.position.set(0.26 + (0.16 - 0.26) * bt, 1.1 + (1.0 - 1.1) * bt, -0.38 + (0.62 + 0.38) * bt);
    } else {
      actor.shieldMount.position.set(0.78 + (0.3 - 0.78) * bt, 1.45 + (1.34 - 1.45) * bt, -0.22 + (0.72 + 0.22) * bt);
    }
    actor.shieldMount.rotation.set(-0.06 * bt, Math.PI * (1 - bt), 0);
    const dome = actor.isLocal ? this.blockDome : actor.blockDome;
    const dm = actor.isLocal ? this.domeMat : actor.domeMat;
    const dw = actor.isLocal ? this.domeWireMat : actor.domeWireMat;
    const dr = actor.isLocal ? this.domeRingMat : actor.domeRingMat;
    dome.visible = bt > 0.015;
    if (dome.visible) {
      dome.position.set(actor.pos.x, 1.32, actor.pos.z);
      dome.scale.setScalar(0.25 + 0.75 * bt);
      dome.rotation.y += dt * 0.45;
      dm.opacity = 0.13 * bt;
      dw.opacity = 0.17 * bt;
      dr.opacity = 0.5 * bt;
    }

    // Chest reactor and repulsor glow
    const p = actor.model;
    const cg = p.chestGlow.material as THREE.SpriteMaterial;
    if (actor.weapon === 'repulsor') {
      const ch = charging && chargeKind === 'repulsor' ? charge : 0;
      const beam = clamp(actor.beamPoseT / 0.75, 0, 1);
      p.chestMat.emissiveIntensity = 1.0 + ch * 5.0 + beam * 3.5;
      cg.opacity = 0.4 + ch * 0.5 + beam * 0.3;
      p.chestGlow.scale.setScalar(0.75 + ch * 1.3 + beam * 0.7);
      actor.repulsor.palmGlow.scale.setScalar(0.9 + ch * 3.4 + beam * 1.6 + 0.1 * Math.sin(this.elapsed * 20));
      (actor.repulsor.palmGlow.material as THREE.SpriteMaterial).opacity = 0.62 + ch * 0.35;
      actor.repulsor.stripMat.emissiveIntensity = 2.2 + ch * 4 + beam * 3;
    } else {
      p.chestMat.emissiveIntensity = 0.35;
      cg.opacity = 0.12;
      p.chestGlow.scale.setScalar(0.75);
    }

    const snapPulse = actor.weapon === 'gauntlet' && actor.attackKind === 'snap' ? clamp(actor.attackPulse, 0, 1) : 0;
    actor.gauntlet.gemMats.forEach((gm, i) => {
      gm.emissiveIntensity = 1.7 + 0.35 * Math.sin(this.elapsed * 3 + i * 1.3) + snapPulse * 4.5;
    });

    actor.sling.group.rotation.z += dt * 2.4;
    actor.sling.sparks.children.forEach((sp, i) => {
      const a = this.elapsed * 4.2 + (i * Math.PI * 2) / 3;
      sp.position.set(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.07 + 0.05 * Math.sin(a * 2));
    });
    actor.sling.ringMat.emissiveIntensity = 1.8 + 0.45 * Math.sin(this.elapsed * 5.5) + (actor.weapon === 'sling' ? actor.attackPulse * 2.5 : 0);
    (actor.sling.glow.material as THREE.SpriteMaterial).opacity = 0.55 + 0.15 * Math.sin(this.elapsed * 6);

    // Ten Rings: both palms glow while the rings are equipped
    const ringAmt = actor.weapon === 'rings' && actor.alive ? 0.72 + 0.22 * Math.sin(this.elapsed * 5 + actor.walkPhase) + actor.attackPulse * 0.45 : 0;
    for (const pg of [p.palmGlowL, p.palmGlowR]) {
      (pg.material as THREE.SpriteMaterial).opacity = ringAmt;
      pg.scale.setScalar(0.42 + actor.attackPulse * 0.55);
    }

    const handGlow = actor.handHammerGlow.material as THREE.SpriteMaterial;
    const chargeM = charging && chargeKind === 'mjolnir' ? charge : 0;
    handGlow.opacity = 0.45 + chargeM * 0.5;
    actor.handHammerGlow.scale.setScalar(1.5 + chargeM * 1.2);
  }

  // ------------------------------------------------------------ Public controls

  setMoveInput(x: number, y: number): void {
    this.joyX = clamp(x, -1, 1);
    this.joyY = clamp(y, -1, 1);
  }

  unlockAudio(): void {
    this.audio.unlock();
  }

  private pressAt(ground: THREE.Vector3, auto: boolean, source: 'pointer' | 'action' | 'key', cone = false): void {
    this.pressing = true;
    this.pressSource = source;
    this.pressAuto = auto;
    this.pressCone = cone;
    this.pressGround.copy(ground);
    this.pressStartTime = this.elapsed;
    this.charging = false;
    this.charge = 0;
    this.chargeWeapon = null;
  }

  pressAction(): void {
    if (!this.joined || this.pressing) return;
    this.audio.unlock();
    this.dragging = false;
    this.pressAt(this.groundFromAuto(), true, 'action');
  }

  /** Phone gesture shot: tap = nearest rival, drag-release = toward the aim point. */
  private fireTouch(raw: THREE.Vector3, auto: boolean): void {
    if (!this.joined || !this.localAlive) return;
    if (this.swapRemainingMs() > 0.5 || this.effectiveCdMs() > 0.5) {
      this.audio.dud();
      return;
    }
    const probe = this.resolveAim(raw, auto, !auto);
    this.touchAimPoint.copy(probe.ground);
    this.touchAimUntil = this.elapsed + 1.1;
    this.pressAt(raw, auto, 'pointer', !auto);
    this.endPress(false);
  }

  releaseAction(): void {
    if (this.pressing && this.pressSource === 'action') this.endPress(false);
  }

  cancelAction(): void {
    if (this.pressing && this.pressSource === 'action') this.endPress(true);
  }

  pressBlock(): void {
    this.audio.unlock();
    if (!this.joined) return;
    this.setLocalBlocking(true);
  }

  releaseBlock(): void {
    this.setLocalBlocking(false);
  }

  selectWeapon(id: WeaponId): void {
    if (!this.joined || id === this.weapon) return;
    if (this.swapRemainingMs() > 0.5) return; // finish the current swap first
    this.audio.unlock();
    this.cancelCharging();
    if (this.localBlocking) {
      this.localBlocking = false;
      this.audio.stopBlock();
      this.send({ t: 'block', on: false });
    }
    this.pressing = false;
    this.dragging = false;
    this.localHealUntil = 0;
    if (this.chargeGlow) this.chargeGlow.visible = false;
    this.swapOptimisticUntil = performance.now() + SWAP_MS;
    this.send({ t: 'switch', weapon: id });
    this.audio.switchWeapon();
    this.lastHudEmit = -1;
  }

  cycleWeapon(dir: 1 | -1): void {
    const idx = WEAPONS.findIndex((w) => w.id === this.weapon);
    const next = WEAPONS[(idx + dir + WEAPONS.length) % WEAPONS.length];
    this.selectWeapon(next.id);
  }

  setMuted(muted: boolean): void {
    this.audio.unlock();
    this.audio.setMuted(muted);
  }

  debugSnapshot(): {
    id: string;
    room: string;
    name: string;
    weapon: WeaponId;
    x: number;
    z: number;
    hp: number;
    alive: boolean;
    kills: number;
    deaths: number;
    score: number;
    ping: number;
    playerCount: number;
    botCount: number;
    swapMs: number;
    joined: boolean;
    blocking: boolean;
    pickups: { id: string; x: number; z: number }[];
    players: { id: string; name: string; x: number; z: number; hp: number; alive: boolean; weapon: WeaponId; bot: boolean }[];
  } {
    return {
      id: this.myId,
      room: this.room,
      name: this.myName,
      weapon: this.weapon,
      x: this.playerPos.x,
      z: this.playerPos.z,
      hp: this.hp,
      alive: this.localAlive,
      kills: this.kills,
      deaths: this.deaths,
      score: this.score,
      ping: this.pingMs,
      playerCount: this.playerCount,
      botCount: this.botCount,
      swapMs: this.swapRemainingMs(),
      joined: this.joined,
      blocking: this.localBlocking,
      pickups: [...this.pickups.values()].filter((pk) => pk.active).map((pk) => ({ id: pk.id, x: pk.x, z: pk.z })),
      players: [...this.actors.values()].map((a) => ({
        id: a.id,
        name: a.name,
        x: a.pos.x,
        z: a.pos.z,
        hp: a.hp,
        alive: a.alive,
        weapon: a.weapon,
        bot: a.isBot,
      })),
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.removeInput();
    if (this.connectTimer !== null) window.clearTimeout(this.connectTimer);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.connectResolve = null;
    this.connectReject = null;
    if (this.ws) {
      this.ws.onclose = null;
      try {
        this.ws.close();
      } catch {
        /* ignore */
      }
      this.ws = null;
    }
    this.audio.stopCharge();
    this.audio.stopBlock(true);
    this.renderer.dispose();
  }

  // ------------------------------------------------------------ Input handlers

  private setupInput(): void {
    this.canvas.style.touchAction = 'none';
    this.canvas.style.cursor = 'grab';
    this.canvas.addEventListener('pointerdown', this.onCanvasPointerDown);
    this.canvas.addEventListener('pointermove', this.onCanvasPointerMove);
    this.canvas.addEventListener('pointerup', this.onCanvasPointerUp);
    this.canvas.addEventListener('pointercancel', this.onCanvasPointerCancel);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
  }

  private removeInput(): void {
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown);
    this.canvas.removeEventListener('pointermove', this.onCanvasPointerMove);
    this.canvas.removeEventListener('pointerup', this.onCanvasPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onCanvasPointerCancel);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
  }

  private onResize = (): void => {
    this.resize();
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    if (this.joined) {
      this.audio.unlock();
      this.cycleWeapon(1);
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
    if (!this.joined) return;
    const code = e.code;
    if (code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      this.pressAction();
      return;
    }
    if (code === 'KeyF') {
      if (e.repeat) return;
      this.pressBlock();
      return;
    }
    if (code === 'KeyQ') {
      if (!e.repeat) this.cycleWeapon(-1);
      return;
    }
    if (code === 'KeyE' || code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) this.cycleWeapon(1);
      return;
    }
    if (code.startsWith('Digit')) {
      const n = Number(code.slice(5));
      if (n >= 1 && n <= WEAPONS.length) {
        if (!e.repeat) this.selectWeapon(WEAPONS[n - 1].id);
      }
      return;
    }
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      if (code.startsWith('Arrow')) e.preventDefault();
      this.keys.add(code);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const code = e.code;
    if (code === 'Space') {
      this.releaseAction();
      return;
    }
    if (code === 'KeyF') {
      this.releaseBlock();
      return;
    }
    this.keys.delete(code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.joyX = 0;
    this.joyY = 0;
    if (this.pressing) this.endPress(true);
    this.releaseBlock();
  };

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
  }

  private onCanvasPointerDown = (e: PointerEvent): void => {
    if (!this.joined) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (this.pointerDown) return;
    this.audio.unlock();
    if (e.pointerType !== 'mouse' && this.touchMode && e.clientX < this.width * 0.5) return; // left half = move stick
    this.updatePointerNdc(e);
    this.pointerDown = true;
    this.pointerId = e.pointerId;
    this.pointerType = e.pointerType;
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.dragging = false;
    this.touchDragging = false;
    this.touchAimStartX = e.clientX;
    this.touchAimStartY = e.clientY;
    if (e.pointerType === 'mouse') {
      this.canvas.style.cursor = 'grabbing';
      this.usingPointerAim = true;
      // Click fires at once; Mjolnir and the Repulsor keep the button down to charge.
      this.dragAim.copy(this.groundFromNdc(this.pointerNdc.x, this.pointerNdc.y) ?? this.groundFromAuto());
      this.pressAt(this.dragAim, false, 'pointer');
      if (this.weapon !== 'mjolnir' && this.weapon !== 'repulsor') this.endPress(false);
      return;
    }
    // Touch: the right side is one aim-and-fire gesture. Drag to aim, release to shoot.
    this.usingPointerAim = true;
    this.touchAimUntil = 0;
  };

  private onCanvasPointerMove = (e: PointerEvent): void => {
    if (!this.joined) return;
    if (this.pointerDown && e.pointerId === this.pointerId) {
      if (e.pointerType === 'mouse') {
        const dx = e.clientX - this.pointerLastX;
        const dy = e.clientY - this.pointerLastY;
        this.pointerLastX = e.clientX;
        this.pointerLastY = e.clientY;
        if (!this.dragging && Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) > 8) {
          this.dragging = true;
          if (this.pressing) {
            this.pressing = false;
            this.cancelCharging();
          }
        }
        if (this.dragging) {
          this.cameraYawTarget -= dx * 0.0042;
          this.cameraPitchTarget = clamp(this.cameraPitchTarget + dy * 0.003, 0.06, 0.6);
        }
        return;
      }
      // Touch aim: the aim point follows the finger.
      this.updatePointerNdc(e);
      if (!this.touchDragging && Math.hypot(e.clientX - this.touchAimStartX, e.clientY - this.touchAimStartY) > 12) {
        this.touchDragging = true;
      }
      return;
    }
    if (e.pointerType === 'mouse') {
      this.updatePointerNdc(e);
      this.usingPointerAim = true;
    }
  };

  private onCanvasPointerUp = (e: PointerEvent): void => {
    if (!this.pointerDown || e.pointerId !== this.pointerId) return;
    this.pointerDown = false;
    try {
      this.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.updatePointerNdc(e);
    if (e.pointerType === 'mouse') {
      this.canvas.style.cursor = 'grab';
      this.usingPointerAim = true;
      const wasDragging = this.dragging;
      this.dragging = false;
      if (wasDragging) return;
      if (this.pressing && this.pressSource === 'pointer') this.endPress(false);
      return;
    }
    // Touch gesture ends. A drag fires toward the aim point; a short tap fires at the nearest rival.
    const dragged = this.touchDragging;
    this.touchDragging = false;
    this.usingPointerAim = false;
    const raw = this.groundFromNdc(this.pointerNdc.x, this.pointerNdc.y) ?? this.groundFromAuto();
    if (dragged) this.fireTouch(raw, false);
    else this.fireTouch(this.groundFromAuto(), true);
  };

  private onCanvasPointerCancel = (e: PointerEvent): void => {
    if (!this.pointerDown || e.pointerId !== this.pointerId) return;
    this.pointerDown = false;
    this.dragging = false;
    this.touchDragging = false;
    this.usingPointerAim = false;
    this.canvas.style.cursor = 'grab';
    if (this.pressing && this.pressSource === 'pointer') this.endPress(true);
  };

  // ------------------------------------------------------------ Camera and aim math

  private computeCameraD(): number {
    return this.aspect < 1 ? 7.5 * (1 + (1 - this.aspect) * 0.95) : 7.5;
  }

  private resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.aspect = Math.max(0.35, this.width / this.height);
    this.basePixelRatio = Math.min(window.devicePixelRatio || 1, this.isMobile ? 1.25 : 1.5) * (this.perfMode ? 0.8 : 1);
    this.camera.aspect = this.aspect;
    this.camera.fov = this.aspect < 0.8 ? 60 : 54;
    this.camera.updateProjectionMatrix();
    this.cameraD = this.computeCameraD();
    this.applyScale();
  }

  /** Apply the base pixel ratio times the adaptive resolution scale (0.75..1). */
  private applyScale(): void {
    const pr = Math.max(0.5, this.basePixelRatio * this.resScale);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.width, this.height, false);
    const viewH = this.height * pr;
    if (this.sparks) this.sparks.setViewport(viewH, this.camera.fov);
    if (this.dust) this.dust.setViewport(viewH, this.camera.fov);
  }

  /**
   * Adaptive resolution: look at the last 2 s of frame times. If the average is over
   * 20 ms, drop the scale by 0.12 (floor 0.75 of base). If under 14 ms, raise it by 0.08
   * (ceiling 1.0). At most one step every 0.6 s and nothing is shown in the UI.
   */
  private adaptResolution(rawMs: number, now: number): void {
    if (!(rawMs > 0) || rawMs > 1000) return;
    this.resSamples.push({ t: now, ms: rawMs });
    const cutoff = now - 2;
    while (this.resSamples.length && this.resSamples[0].t < cutoff) this.resSamples.shift();
    if (now - this.lastResAdj < 0.6) return;
    let sum = 0;
    for (const sm of this.resSamples) sum += sm.ms;
    const avg = sum / Math.max(1, this.resSamples.length);
    let next = this.resScale;
    if (avg > 20) next = Math.max(0.75, Math.round((this.resScale - 0.12) * 100) / 100);
    else if (avg < 14) next = Math.min(1, Math.round((this.resScale + 0.08) * 100) / 100);
    if (next !== this.resScale) {
      this.resScale = next;
      this.lastResAdj = now;
      this.applyScale();
    }
  }

  /** Shorten the camera arm while a wall or tall prop sits between the hero and the lens. */
  private clearCameraDistance(fx: number, fz: number, yaw: number, cp: number, sp: number, maxD: number): number {
    const sx = Math.sin(yaw) * cp;
    const sz = Math.cos(yaw) * cp;
    for (let t = 1; t >= 0.34; t -= 0.06) {
      const d = maxD * t;
      let blocked = false;
      for (const k of [1, 0.82, 0.62]) {
        const px = fx + sx * d * k;
        const pz = fz + sz * d * k;
        const py = 2.9 + sp * d * k;
        for (const o of OBS) {
          if (Math.abs(px - o.x) < o.w / 2 + 0.35 && Math.abs(pz - o.z) < o.d / 2 + 0.35 && py < o.h + 0.45) {
            blocked = true;
            break;
          }
        }
        if (blocked) break;
      }
      if (!blocked) return d;
    }
    return maxD * 0.34;
  }

  private updateCamera(dt: number, snap = false): void {
    if (snap) {
      this.cameraYaw = this.cameraYawTarget;
      this.cameraPitch = this.cameraPitchTarget;
    } else {
      this.cameraYaw = damp(this.cameraYaw, this.cameraYawTarget, 14, dt);
      this.cameraPitch = damp(this.cameraPitch, this.cameraPitchTarget, 14, dt);
    }
    const cp = Math.cos(this.cameraPitch);
    const sp = Math.sin(this.cameraPitch);
    const ax = this.playerPos.x + this.aheadX;
    const ay = 2.35;
    const az = this.playerPos.z + this.aheadZ;
    if (snap) {
      this.camFocus.set(ax, ay, az);
    } else {
      this.camFocus.x = damp(this.camFocus.x, ax, 9, dt);
      this.camFocus.z = damp(this.camFocus.z, az, 9, dt);
    }
    const fx = this.camFocus.x;
    const fz = this.camFocus.z;
    const yaw = this.cameraYaw;
    const D = this.clearCameraDistance(fx, fz, yaw, cp, sp, this.cameraD);
    let cx = fx + Math.sin(yaw) * cp * D;
    let cy = ay + 0.55 + sp * D + Math.sin(this.elapsed * 0.7) * 0.03;
    let cz = fz + Math.cos(yaw) * cp * D;
    const lx = fx - Math.sin(yaw) * 10.2;
    const ly = ay - 0.95;
    const lz = fz - Math.cos(yaw) * 10.2;
    const sh = this.shake * this.shake;
    cx += Math.sin(this.elapsed * 67) * 0.34 * sh;
    cy += Math.cos(this.elapsed * 59) * 0.24 * sh;
    cz += Math.sin(this.elapsed * 53 + 1) * 0.26 * sh;
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(
      lx + Math.sin(this.elapsed * 61 + 2) * 0.22 * sh,
      ly + Math.cos(this.elapsed * 71) * 0.2 * sh,
      lz,
    );
  }

  private groundFromNdc(ndcX: number, ndcY: number): THREE.Vector3 | null {
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const ray = this.raycaster.ray;
    // A click or tap on a rival's body locks onto that rival, even from a high camera.
    let picked: Actor | null = null;
    let bestAlong = Infinity;
    for (const a of this.actors.values()) {
      if (!a.alive || a.isLocal) continue;
      const c = new THREE.Vector3(a.pos.x, 1.55, a.pos.z);
      if (ray.distanceSqToPoint(c) < 1.35 * 1.35) {
        const along = ray.direction.dot(c.clone().sub(ray.origin));
        if (along > 0.5 && along < bestAlong) {
          bestAlong = along;
          picked = a;
        }
      }
    }
    if (picked) return new THREE.Vector3(picked.pos.x, 1.2, picked.pos.z);
    if (ray.direction.y > -1e-4) return null;
    const t = (1.2 - ray.origin.y) / ray.direction.y;
    if (t <= 0) return null;
    const x = clamp(ray.origin.x + ray.direction.x * t, A.xMin - 1.5, A.xMax + 1.5);
    const z = clamp(ray.origin.z + ray.direction.z * t, A.zMin - 1.5, A.zMax + 1.5);
    return new THREE.Vector3(x, 1.2, z);
  }

  private groundFromClient(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;
    return this.groundFromNdc(nx, ny);
  }

  private groundFromAuto(): THREE.Vector3 {
    return (
      this.groundFromNdc(0, 0) ??
      new THREE.Vector3(
        clamp(this.playerPos.x - Math.sin(this.cameraYaw) * 6, A.xMin - 1.5, A.xMax + 1.5),
        1.2,
        clamp(this.playerPos.z - Math.cos(this.cameraYaw) * 6, A.zMin - 1.5, A.zMax + 1.5),
      )
    );
  }

  private resolveAim(raw: THREE.Vector3, auto: boolean, cone = false): AimResult {
    let best: Actor | null = null;
    if (auto) {
      // Auto-aim: nearest living rival, strongly preferring rivals in front of the hero.
      let bestScore = Infinity;
      const cfx = -Math.sin(this.cameraYaw);
      const cfz = -Math.cos(this.cameraYaw);
      for (const a of this.actors.values()) {
        if (!a.alive || a.isLocal) continue;
        const dx = a.pos.x - this.playerPos.x;
        const dz = a.pos.z - this.playerPos.z;
        const d = Math.hypot(dx, dz);
        if (d > 24) continue;
        const front = d > 0.01 ? (dx * cfx + dz * cfz) / d : 1;
        const score = d + (front > 0.1 ? 0 : 22);
        if (score < bestScore) {
          bestScore = score;
          best = a;
        }
      }
    } else if (cone) {
      // Soft lock cone: while the right thumb drags, snap to a rival near the aim direction.
      const adx = raw.x - this.playerPos.x;
      const adz = raw.z - this.playerPos.z;
      const alen = Math.hypot(adx, adz);
      let bestScore = Infinity;
      for (const a of this.actors.values()) {
        if (!a.alive || a.isLocal) continue;
        const dx = a.pos.x - this.playerPos.x;
        const dz = a.pos.z - this.playerPos.z;
        const d = Math.hypot(dx, dz);
        if (d > 22) continue;
        const cos = alen > 0.4 && d > 0.01 ? (dx * adx + dz * adz) / (d * alen) : 0;
        const limit = d < 4.5 ? -0.25 : 0.87; // about 30 degrees, generous up close
        if (cos < limit) continue;
        const score = d + (1 - cos) * 7;
        if (score < bestScore) {
          bestScore = score;
          best = a;
        }
      }
    } else {
      // Mouse aim: light magnetism around the cursor so a near miss still counts.
      let bestD = 3.0;
      for (const a of this.actors.values()) {
        if (!a.alive || a.isLocal) continue;
        const d = Math.hypot(a.pos.x - raw.x, a.pos.z - raw.z);
        if (d < bestD) {
          bestD = d;
          best = a;
        }
      }
    }
    if (best) {
      return {
        ground: new THREE.Vector3(best.pos.x, 1.2, best.pos.z),
        point: new THREE.Vector3(best.pos.x, 1.45, best.pos.z),
        marker: new THREE.Vector3(best.pos.x, 0.06, best.pos.z),
        target: best,
      };
    }
    return {
      ground: raw.clone(),
      point: new THREE.Vector3(raw.x, 1.4, raw.z),
      marker: new THREE.Vector3(raw.x, 0.06, raw.z),
      target: null,
    };
  }

  /** Convert a point in an actor's local space (facing +Z) to world space. */
  private localPoint(actor: Actor, x: number, y: number, z: number): THREE.Vector3 {
    const c = Math.cos(actor.facing);
    const s = Math.sin(actor.facing);
    return new THREE.Vector3(actor.pos.x + x * c + z * s, y, actor.pos.z - x * s + z * c);
  }

  private clampPortal(px: number, pz: number, aimX: number, aimZ: number): { x: number; z: number } {
    const r = W.sling.castRange;
    let dx = aimX - px;
    let dz = aimZ - pz;
    const len = Math.hypot(dx, dz);
    if (len > r) {
      dx *= r / len;
      dz *= r / len;
    }
    return {
      x: clamp(px + dx, A.xMin + 0.4, A.xMax - 0.4),
      z: clamp(pz + dz, A.zMin + 0.4, A.zMax - 0.4),
    };
  }

  // ------------------------------------------------------------ Main loop

  private frame = (nowMs: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const now = nowMs / 1000;
    let dt = now - this.lastTime;
    this.lastTime = now;
    if (!(dt > 0)) dt = 1 / 60;
    dt = Math.min(dt, 0.05);
    this.elapsed += dt;
    const rawMs = this.lastFrameMs > 0 ? nowMs - this.lastFrameMs : 16;
    this.lastFrameMs = nowMs;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
    this.adaptResolution(rawMs, now);
  };

  private update(dt: number): void {
    const perfNow = performance.now();
    const dtMs = dt * 1000;
    this.serverCdRemaining = Math.max(0, this.serverCdRemaining - dtMs);
    for (const w of WEAPON_IDS) this.serverCds[w] = Math.max(0, this.serverCds[w] - dtMs);
    this.swapRemaining = Math.max(0, this.swapRemaining - dtMs);

    // Local charge timing
    if (this.charging && !this.pressing) this.cancelCharging();
    if (
      this.pressing &&
      !this.dragging &&
      !this.charging &&
      (this.weapon === 'mjolnir' || this.weapon === 'repulsor') &&
      this.elapsed - this.pressStartTime > CHARGE_START_DELAY &&
      this.canStartCharge()
    ) {
      this.beginCharging();
    }
    if (this.charging) this.updateCharge(dt);

    this.updateLocalMovement(dt);
    this.updatePickups(dt);

    let raw: THREE.Vector3;
    let auto = false;
    let cone = false;
    if (this.usingPointerAim) {
      raw = this.groundFromNdc(this.pointerNdc.x, this.pointerNdc.y) ?? this.groundFromAuto();
      cone = this.touchMode && this.pointerDown;
    } else if (this.touchAimUntil > this.elapsed) {
      raw = this.touchAimPoint;
    } else {
      raw = this.groundFromAuto();
      auto = this.touchMode;
    }
    let activeAim = this.resolveAim(raw, auto, cone);
    if (this.pressing) activeAim = this.resolveAim(this.pressGround, this.pressAuto, this.pressCone);
    this.hoverGround.copy(activeAim.point);
    // Look-ahead: drift the camera slightly toward where the hero aims.
    const adx = activeAim.point.x - this.playerPos.x;
    const adz = activeAim.point.z - this.playerPos.z;
    const alen = Math.hypot(adx, adz);
    const laX = alen > 0.3 ? (adx / alen) * Math.min(0.85, alen * 0.3) : 0;
    const laZ = alen > 0.3 ? (adz / alen) * Math.min(0.85, alen * 0.3) : 0;
    this.aheadX = damp(this.aheadX, laX, 4, dt);
    this.aheadZ = damp(this.aheadZ, laZ, 4, dt);

    this.inputAcc += dt;
    if (this.inputAcc >= 0.05) {
      // Steady 20 Hz input stream, independent of frame jitter.
      this.inputAcc = Math.min(this.inputAcc - 0.05, 0.05);
      this.sendInput(activeAim);
    }

    if (this.joined && perfNow - this.lastPingAt > 2000) {
      this.lastPingAt = perfNow;
      this.pingSentAt = perfNow;
      this.send({ t: 'ping', ts: perfNow });
    }

    for (const actor of this.actors.values()) this.updateActor(actor, dt, activeAim);
    for (let i = this.healFlits.length - 1; i >= 0; i--) {
      const f = this.healFlits[i];
      const age = this.elapsed - f.born;
      if (age >= f.life) {
        this.scene.remove(f.sp);
        f.mat.dispose();
        this.healFlits.splice(i, 1);
        continue;
      }
      const k = age / f.life;
      f.sp.position.set(f.x + Math.sin(age * 3 + i) * 0.16, f.y + age * 1.5, f.z + Math.cos(age * 2.4 + i) * 0.12);
      f.mat.opacity = (1 - k) * 0.95;
      f.sp.scale.setScalar(0.32 + 0.3 * Math.sin(Math.min(1, age * 3) * Math.PI * 0.5));
    }

    this.updateAimMarker(dt, activeAim);
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.updateCamera(dt);
    this.updateProjectiles(dt);
    this.updateTimers();
    this.updateFx(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
    const viewPx = this.height * this.renderer.getPixelRatio() * this.camera.projectionMatrix.elements[5] * 0.5;
    this.yard.update(this.elapsed, dt, this.playerPos.x, this.playerPos.z, viewPx);
    this.updateFxLights(dt);
    this.emitHud(false);
  }

  private updateLocalMovement(dt: number): void {
    const keyX =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const keyY =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    let ix = clamp(keyX + this.joyX, -1, 1);
    let iy = clamp(keyY + this.joyY, -1, 1);
    const len = Math.hypot(ix, iy);
    if (len > 1) {
      ix /= len;
      iy /= len;
    }
    const yaw = this.cameraYaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    this.moveWorldX = rx * ix + fx * iy;
    this.moveWorldZ = rz * ix + fz * iy;
    if (!this.joined || !this.localAlive) return;
    const blocking = this.localBlocking && this.weapon === 'shield';
    const speed = balance.moveSpeed * (blocking ? W.shield.blockSlow : 1);
    const pos = {
      x: this.playerPos.x + this.moveWorldX * speed * dt,
      z: this.playerPos.z + this.moveWorldZ * speed * dt,
    };
    this.resolveLocalCircle(pos);
    this.playerPos.x = pos.x;
    this.playerPos.z = pos.z;
    // Ease any disagreement with the server over the next frames instead of snapping.
    const corr = this.predictor.step(dt);
    if (corr.dx !== 0 || corr.dz !== 0) {
      const cpos = { x: this.playerPos.x + corr.dx, z: this.playerPos.z + corr.dz };
      this.resolveLocalCircle(cpos);
      this.playerPos.x = cpos.x;
      this.playerPos.z = cpos.z;
    }
    this.predictor.noteFrame(this.lastSentSeq, this.playerPos.x, this.playerPos.z);
  }

  /** Same circle-vs-box collision, slide and unstuck rule as the server (shared/world.mjs), so prediction matches. */
  private resolveLocalCircle(pos: { x: number; z: number }): void {
    resolveWorldCircle(pos, PLAYER_R, OBS_PLAYER, A, 4);
  }

  private sendInput(aim: AimResult): void {
    if (!this.joined) return;
    let dx = aim.point.x - this.playerPos.x;
    let dz = aim.point.z - this.playerPos.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.001) {
      dx /= len;
      dz /= len;
    } else {
      dx = 0;
      dz = -1;
    }
    this.inputSeq += 1;
    this.lastSentSeq = this.inputSeq;
    // Record the predicted position for this input right away, then the frame loop keeps adding frames.
    this.predictor.noteFrame(this.lastSentSeq, this.playerPos.x, this.playerPos.z);
    this.send({
      t: 'input',
      s: this.inputSeq,
      mx: this.localAlive ? round3(this.moveWorldX) : 0,
      my: this.localAlive ? round3(this.moveWorldZ) : 0,
      ax: round3(dx),
      az: round3(dz),
    });
  }

  private swapRemainingMs(): number {
    return Math.max(this.swapRemaining, this.swapOptimisticUntil - performance.now(), 0);
  }

  /** Remaining cooldown of any weapon: server truth, local optimistic cast and swap delay. */
  private weaponCdMs(id: WeaponId): number {
    const opt = Math.max(0, this.optimisticUntil[id] - performance.now());
    const base = id === this.weapon ? Math.max(this.serverCds[id], this.serverCdRemaining) : this.serverCds[id];
    return Math.max(base, opt);
  }

  private effectiveCdMs(): number {
    return Math.max(this.weaponCdMs(this.weapon), this.swapRemainingMs());
  }

  private canStartCharge(): boolean {
    return this.joined && this.localAlive && this.weaponCdMs(this.weapon) <= 0.5 && this.swapRemainingMs() <= 0.5;
  }

  private beginCharging(): void {
    const kind = this.weapon === 'mjolnir' ? 'mjolnir' : this.weapon === 'repulsor' ? 'repulsor' : null;
    if (!kind) return;
    this.charging = true;
    this.charge = 0.03;
    this.chargeWeapon = kind;
    this.chargeTick = 0.02;
    this.audio.startCharge(kind);
    const actor = this.selectedActor();
    if (actor) actor.attackPulse = 0;
  }

  private cancelCharging(): void {
    if (this.chargeWeapon) this.audio.stopCharge();
    this.charging = false;
    this.charge = 0;
    this.chargeWeapon = null;
    if (this.chargeGlow) this.chargeGlow.visible = false;
  }

  private updateCharge(dt: number): void {
    if (!this.chargeWeapon) return;
    const actor = this.selectedActor();
    if (!actor || !this.localAlive) {
      this.cancelCharging();
      return;
    }
    const isM = this.chargeWeapon === 'mjolnir';
    this.charge = Math.min(1, this.charge + dt / (isM ? MJOLNIR_CHARGE_TIME : REPULSOR_CHARGE_TIME));
    this.audio.setCharge(this.charge);
    const p = isM ? this.localPoint(actor, -0.25, 2.85, 0.1) : this.localPoint(actor, 0, 1.58, 0.72);
    this.chargeGlow.visible = true;
    this.chargeGlow.position.copy(p);
    const cm = this.chargeGlow.material as THREE.SpriteMaterial;
    cm.color.set(isM ? '#8fe2ff' : '#78f0ff');
    cm.opacity = 0.3 + this.charge * 0.55;
    cm.rotation = 0;
    this.chargeGlow.scale.setScalar(1.0 + this.charge * 1.9 + 0.15 * Math.sin(this.elapsed * 24));

    const pull = isM ? 0.75 : 1.15;
    for (let i = 0; i < 2; i++) {
      const sp = new THREE.Vector3(rand(-1, 1), rand(-0.7, 0.7), rand(-1, 1));
      if (sp.lengthSq() < 0.08) sp.set(0.5, 0.2, 0.3);
      sp.normalize().multiplyScalar(pull);
      const from = p.clone().add(sp);
      this.sparks.spawn(
        from.x,
        from.y,
        from.z,
        -sp.x * 3.4,
        -sp.y * 3.4 + (isM ? 0.9 : 0),
        -sp.z * 3.4,
        Math.random() < 0.4 ? '#ffffff' : '#7fe6ff',
        rand(0.07, 0.14),
        0.22,
        { gravity: 0, drag: 0.3, alpha: 0.95 },
      );
    }
    this.chargeTick -= dt;
    if (this.chargeTick <= 0) {
      this.chargeTick = Math.max(0.055, 0.13 - 0.08 * this.charge);
      this.audio.chargeCrackle(this.chargeWeapon, this.charge);
      if (isM) {
        const from = p.clone().add(new THREE.Vector3(rand(-1.6, 1.6), rand(-0.2, 1.3), rand(-1.3, 1.3)));
        this.boltFx(from, p.clone(), 0.03, '#bfe9ff', 0.13);
      }
    }
  }

  private endPress(cancelled: boolean): void {
    if (!this.pressing) return;
    const wasCharging = this.charging;
    const ch = this.charge;
    const cw = this.chargeWeapon;
    const src = this.pressSource;
    const ground = this.pressGround.clone();
    const auto = this.pressAuto;
    const cone = this.pressCone;
    this.pressing = false;
    this.pressCone = false;
    this.charging = false;
    this.charge = 0;
    this.chargeWeapon = null;
    if (wasCharging) this.audio.stopCharge();
    if (this.chargeGlow) this.chargeGlow.visible = false;
    if (src === 'pointer' && this.pointerType !== 'mouse') this.usingPointerAim = false;
    if (cancelled) return;
    if (!this.localAlive) return;
    const aim = this.resolveAim(ground, auto, cone);
    if (wasCharging && cw) this.fireLocal(true, aim, ch);
    else this.fireLocal(false, aim, 0);
  }

  private setLocalBlocking(b: boolean): void {
    if (b) {
      if (!this.localAlive || this.weapon !== 'shield' || this.localBlocking) return;
      this.localBlocking = true;
      this.send({ t: 'block', on: true });
      this.audio.blockStart();
    } else if (this.localBlocking) {
      this.localBlocking = false;
      this.send({ t: 'block', on: false });
      this.audio.stopBlock();
    }
    this.lastHudEmit = -1;
  }

  private predictChain(first: Actor, exclude: Actor): Actor[] {
    const chain: Actor[] = [first];
    let current = first;
    for (let i = 1; i < W.shield.bounces; i++) {
      let next: Actor | null = null;
      let best = Infinity;
      for (const a of this.actors.values()) {
        if (a === exclude || !a.alive || chain.includes(a)) continue;
        const d = Math.hypot(a.pos.x - current.pos.x, a.pos.z - current.pos.z);
        if (d <= W.shield.chainRange && d < best) {
          best = d;
          next = a;
        }
      }
      if (!next) break;
      chain.push(next);
      current = next;
    }
    return chain;
  }

  private nearestActorTo(x: number, z: number, excludeId?: string): Actor | null {
    let best: Actor | null = null;
    let bestD = Infinity;
    for (const a of this.actors.values()) {
      if (a.id === excludeId || !a.alive) continue;
      const d = Math.hypot(a.pos.x - x, a.pos.z - z);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  private fireLocal(heavyRequested: boolean, aim: AimResult, charge: number): void {
    if (!this.joined || !this.localAlive) return;
    const actor = this.selectedActor();
    if (!actor) return;
    if (this.swapRemainingMs() > 0.5) {
      this.audio.dud();
      return;
    }
    const weapon = this.weapon;
    let heavy = false;
    let cdMs = WEAPON_BY_ID[weapon].cooldownMs;
    if (weapon === 'repulsor') {
      heavy = heavyRequested && charge >= W.repulsor.heavyThreshold;
      cdMs = heavy ? W.repulsor.beamCooldownMs : W.repulsor.palmCooldownMs;
    } else if (weapon === 'mjolnir') {
      heavy = heavyRequested && charge >= W.mjolnir.heavyThreshold;
      cdMs = W.mjolnir.cooldownMs;
    }
    if (this.effectiveCdMs() > 0.5) {
      this.audio.dud();
      return;
    }
    const now = performance.now();
    this.optimisticUntil[weapon] = now + cdMs;
    this.cdDisplayMax = cdMs;
    if (weapon === 'shield' && this.localBlocking) {
      this.localBlocking = false;
      this.send({ t: 'block', on: false });
      this.audio.stopBlock();
    }

    const aimX = aim.ground.x;
    const aimZ = aim.ground.z;
    this.send({ t: 'attack', aimX: round3(aimX), aimZ: round3(aimZ), charge: heavy ? round3(charge) : 0 });

    let k: FxKind;
    if (weapon === 'repulsor') k = heavy ? 'unibeam' : 'palm';
    else if (weapon === 'gauntlet') k = 'snap';
    else if (weapon === 'sling') k = 'portal';
    else if (weapon === 'staff') k = 'heal';
    else k = weapon;
    if (weapon === 'staff') this.localHealUntil = now + W.staff.castMs;
    const target = aim.target && aim.target.alive ? aim.target : null;
    const chain = weapon === 'shield' && target ? this.predictChain(target, actor) : [];
    let tx: number | undefined;
    let tz: number | undefined;
    if (weapon === 'sling') {
      const t = this.clampPortal(this.playerPos.x, this.playerPos.z, aimX, aimZ);
      tx = t.x;
      tz = t.z;
    }
    const opts: CastOpts = {
      aimX,
      aimZ,
      charge: heavy ? clamp(charge, 0, 1) : 0,
      heavy,
      target,
      chain,
      tx,
      tz,
    };
    this.playCastVisual(k, actor, opts);
    this.lastHudEmit = -1;
  }

  private emitHud(force: boolean): void {
    if (!this.joined) return;
    if (!force && this.elapsed - this.lastHudEmit < 0.05) return;
    this.lastHudEmit = this.elapsed;
    const cd = this.effectiveCdMs();
    const cooldowns = emptyCooldowns();
    for (const id of WEAPON_IDS) cooldowns[id] = this.weaponCdMs(id);
    const swapMs = this.swapRemainingMs();
    // The map is redrawn 10 times a second, not 20, and keeps the same arrays in between.
    if (force || this.elapsed - this.lastMapEmit >= 0.1) {
      this.lastMapEmit = this.elapsed;
      this.mapBlips = [...this.actors.values()].map((a) => ({
        id: a.id,
        x: a.isLocal ? this.playerPos.x : a.pos.x,
        z: a.isLocal ? this.playerPos.z : a.pos.z,
        facing: a.facing,
        bot: a.isBot,
        isMe: a.isLocal,
        alive: a.alive,
        hp: a.hp,
        weapon: a.weapon,
      }));
      this.mapPickups = [];
      for (const pk of this.pickups.values()) {
        if (pk.active) this.mapPickups.push({ id: pk.id, x: pk.x, z: pk.z });
      }
    }
    const minimap = this.mapBlips;
    const pickups = this.mapPickups;
    const hud: ArenaHud = {
      myId: this.myId,
      name: this.myName,
      room: this.room,
      weapon: this.weapon,
      hp: this.hp,
      maxHp: MAX_HP,
      alive: this.localAlive,
      respawnIn: this.respawnIn,
      kills: this.kills,
      deaths: this.deaths,
      score: this.score,
      cooldownMs: cd,
      cooldownMaxMs: this.cdDisplayMax,
      cooldowns,
      swapMs,
      swapping: this.localAlive && swapMs > 0.5,
      ready: this.localAlive && cd <= 0.5,
      charge: this.charge,
      charging: this.charging,
      blocking: this.localBlocking && this.weapon === 'shield' && this.localAlive,
      healingMs: this.localAlive ? Math.max(0, this.localHealUntil - performance.now()) : 0,
      protected: this.protected,
      ping: this.pingMs,
      playerCount: this.playerCount,
      botCount: this.botCount,
      leaderboard: this.leaderboard,
      minimap,
      pickups,
    };
    this.cb.onHud(hud);
  }

  private updateAimMarker(dt: number, aim: AimResult): void {
    this.aimMarker.visible = this.joined && this.localAlive;
    if (!this.aimMarker.visible) {
      this.aimLine.visible = false;
      return;
    }
    // Visible aim line: while dragging on the phone, while a finger aims, or when a rival is locked.
    const showLine = !!aim.target || (this.touchMode && (this.touchDragging || this.touchAimUntil > this.elapsed));
    const ldx = aim.marker.x - this.playerPos.x;
    const ldz = aim.marker.z - this.playerPos.z;
    const llen = Math.hypot(ldx, ldz);
    if (showLine && llen > 0.7) {
      this.aimLine.visible = true;
      this.aimLine.position.set(this.playerPos.x, 0.055, this.playerPos.z);
      this.aimLine.rotation.y = Math.atan2(ldx, ldz);
      this.aimLine.scale.z = llen;
      (this.aimLine.material as THREE.MeshBasicMaterial).opacity = aim.target ? 0.6 : 0.36 + 0.1 * Math.sin(this.elapsed * 9);
    } else {
      this.aimLine.visible = false;
    }
    this.aimMarker.position.set(aim.marker.x, 0.06, aim.marker.z);
    this.aimMarker.rotation.y += dt * (aim.target ? 1.1 : 0.45);
    const actor = this.selectedActor();
    const pulse = actor && actor.attackKind === 'generic' ? clamp(actor.attackPulse, 0, 1) : 0;
    this.aimMarker.scale.setScalar(1 + 0.06 * Math.sin(this.elapsed * 5) + pulse * 0.25);
    for (const m of this.aimMats) m.opacity = 0.68 + 0.22 * Math.sin(this.elapsed * 5);
  }

  // ------------------------------------------------------------ FX helpers

  private schedule(delay: number, fn: () => void): void {
    this.timers.push({ at: this.elapsed + delay, fn });
  }

  private updateTimers(): void {
    if (this.timers.length === 0) return;
    const due = this.timers.filter((t) => t.at <= this.elapsed);
    if (due.length === 0) return;
    this.timers = this.timers.filter((t) => t.at > this.elapsed);
    for (const d of due) d.fn();
  }

  private addFx(obj: THREE.Object3D, life: number, update?: FxItem['update'], onEnd?: () => void): void {
    this.scene.add(obj);
    this.fxItems.push({ obj, age: 0, life, update, onEnd });
  }

  private updateFx(dt: number): void {
    for (let i = this.fxItems.length - 1; i >= 0; i--) {
      const f = this.fxItems[i];
      f.age += dt;
      const k = clamp(f.age / f.life, 0, 1);
      if (f.update) f.update(f.obj, f.age, k, dt);
      if (f.age >= f.life) {
        this.scene.remove(f.obj);
        if (f.onEnd) f.onEnd();
        this.fxItems.splice(i, 1);
      }
    }
  }

  private triggerLight(_index: number, pos: THREE.Vector3, color: string, peak: number, life: number, flicker = false): void {
    // One pooled point light: every extra light re-runs in every lit fragment, so we keep just one.
    const l = this.fxLights[0];
    if (!l) return;
    l.light.position.copy(pos);
    l.light.color.set(color);
    l.peak = peak;
    l.life = life;
    l.remaining = life;
    l.flicker = flicker;
    l.light.intensity = peak;
  }

  private updateFxLights(dt: number): void {
    for (const l of this.fxLights) {
      if (l.remaining > 0) {
        l.remaining = Math.max(0, l.remaining - dt);
        const k = l.remaining / l.life;
        const fl = l.flicker ? 0.62 + 0.38 * Math.abs(Math.sin(this.elapsed * 58 + l.light.id)) : 1;
        l.light.intensity = l.peak * Math.pow(k, 1.7) * fl;
      } else if (l.light.intensity !== 0) {
        l.light.intensity = 0;
      }
    }
  }

  private glowFx(pos: THREE.Vector3, color: string, from: number, to: number, life: number, opacity = 0.9): void {
    const sprite = makeGlowSprite(color, from, opacity);
    sprite.position.copy(pos);
    const mat = sprite.material as THREE.SpriteMaterial;
    this.addFx(
      sprite,
      life,
      (obj, _age, k) => {
        obj.scale.setScalar(from + (to - from) * Math.pow(k, 0.6));
        mat.opacity = opacity * Math.pow(1 - k, 1.4);
      },
      () => mat.dispose(),
    );
  }

  private shockwaveFx(pos: THREE.Vector3, color: string, from: number, to: number, life: number, thickness = 0.08, opacity = 0.85): void {
    const geo = new THREE.RingGeometry(Math.max(0.01, 1 - thickness), 1, 48);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.06, pos.z);
    mesh.scale.setScalar(from);
    this.addFx(
      mesh,
      life,
      (obj, _age, k) => {
        obj.scale.setScalar(from + (to - from) * Math.pow(k, 0.65));
        mat.opacity = opacity * Math.pow(1 - k, 1.2);
      },
      () => {
        geo.dispose();
        mat.dispose();
      },
    );
  }

  private sphereWaveFx(pos: THREE.Vector3, color: string, from: number, to: number, life: number, opacity = 0.5, wireframe = false): void {
    const geo = new THREE.SphereGeometry(1, 24, 16);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      wireframe,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    mesh.scale.setScalar(from);
    this.addFx(
      mesh,
      life,
      (obj, _age, k) => {
        obj.scale.setScalar(from + (to - from) * Math.pow(k, 0.6));
        mat.opacity = opacity * Math.pow(1 - k, 1.5);
      },
      () => {
        geo.dispose();
        mat.dispose();
      },
    );
  }

  private burstSparks(
    pos: THREE.Vector3,
    count: number,
    colors: THREE.ColorRepresentation[],
    speed: number,
    opts: { size?: number; life?: number; gravity?: number; up?: number } = {},
  ): void {
    const size = opts.size ?? 0.14;
    const life = opts.life ?? 0.7;
    const grav = opts.gravity ?? -8;
    const up = opts.up ?? 1.5;
    // Performance mode: half the spark particles.
    if (this.perfMode) count = Math.max(1, Math.ceil(count * 0.5));
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const el = rand(-0.25, 1.0);
      const dir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el) + 0.3, Math.sin(a) * Math.cos(el)).normalize();
      const sp = speed * rand(0.25, 1.15);
      this.sparks.spawn(
        pos.x + rand(-0.12, 0.12),
        pos.y + rand(-0.15, 0.15),
        pos.z + rand(-0.12, 0.12),
        dir.x * sp,
        dir.y * sp + up,
        dir.z * sp,
        pick(colors),
        size * rand(0.6, 1.35),
        life * rand(0.55, 1.15),
        { gravity: grav, drag: 1.0, alpha: 0.95 },
      );
    }
  }

  private dustBurst(
    pos: THREE.Vector3,
    count: number,
    colors: THREE.ColorRepresentation[],
    speed: number,
    opts: { size?: number; life?: number; up?: number } = {},
  ): void {
    const size = opts.size ?? 0.4;
    const life = opts.life ?? 1.4;
    const up = opts.up ?? 0.8;
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.15, 1);
      const dir = new THREE.Vector3(Math.cos(a) * r, rand(0.15, 1), Math.sin(a) * r).normalize();
      const sp = speed * rand(0.3, 1.1);
      this.dust.spawn(
        pos.x + rand(-0.35, 0.35),
        pos.y + rand(-0.45, 0.4),
        pos.z + rand(-0.35, 0.35),
        dir.x * sp,
        dir.y * sp * 0.6 + up,
        dir.z * sp,
        pick(colors),
        size * rand(0.6, 1.35),
        life * rand(0.65, 1.2),
        { gravity: 0.32, drag: 1.25, alpha: 0.52, grow: 1.35 },
      );
    }
  }

  private boltFx(start: THREE.Vector3, end: THREE.Vector3, radius: number, color: string, life: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const group = new THREE.Group();
    const addChain = (a: THREE.Vector3, b: THREE.Vector3, r: number, segs: number, jitter: number): void => {
      let prev = a.clone();
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const p = a.clone().lerp(b, t);
        if (i < segs) {
          const w = 0.45 + Math.sin(t * Math.PI) * 0.75;
          p.x += (Math.random() - 0.5) * jitter * w;
          p.y += (Math.random() - 0.5) * jitter * w * 0.28;
          p.z += (Math.random() - 0.5) * jitter * w * 0.65;
        }
        const seg = new THREE.Mesh(unitCylinder(), mat);
        spanCylinder(seg, prev, p, r * (1.05 - 0.35 * t + Math.random() * 0.25));
        group.add(seg);
        prev = p;
      }
    };
    addChain(start, end, radius, 12, 1.1);
    for (let b = 0; b < 2; b++) {
      const t = rand(0.25, 0.78);
      const from = start.clone().lerp(end, t);
      from.x += rand(-0.5, 0.5);
      from.z += rand(-0.4, 0.4);
      const to = from.clone().add(new THREE.Vector3(rand(-2.4, 2.4), rand(-2.6, -1.0), rand(-1.6, 1.6)));
      addChain(from, to, radius * 0.5, 4, 0.6);
    }
    this.addFx(
      group,
      life,
      (_obj, age, k) => {
        mat.opacity = Math.pow(1 - k, 1.1) * (0.55 + 0.45 * Math.abs(Math.sin(age * 85)));
      },
      () => mat.dispose(),
    );
  }

  private popupAt(pos: THREE.Vector3, text: string, kind: PopupKind, sub?: string): void {
    const v = pos.clone().project(this.camera);
    let x = (v.x * 0.5 + 0.5) * this.width;
    let y = (-v.y * 0.5 + 0.5) * this.height;
    if (v.z > 1 || !Number.isFinite(x) || !Number.isFinite(y)) {
      x = this.width * 0.5;
      y = this.height * 0.42;
    }
    x = clamp(x + rand(-16, 16), 48, this.width - 48);
    y = clamp(y + rand(-12, 8), 104, this.height - 148);
    this.cb.onPopup({ id: ++this.popupId, text, sub, x, y, kind });
  }

  private spawnFx(x: number, z: number, weapon: WeaponId, withSound: boolean): void {
    const accent = WEAPON_BY_ID[weapon]?.accent ?? '#ffb347';
    if (withSound) this.audio.dummySpawn();
    this.shockwaveFx(new THREE.Vector3(x, 0.06, z), accent, 0.35, 2.4, 0.45, 0.08, 0.8);
    this.glowFx(new THREE.Vector3(x, 1.3, z), accent, 0.8, 2.8, 0.38, 0.55);
  }

  private setActorAttack(actor: Actor, kind: 'generic' | 'unibeam' | 'snap', dur: number): void {
    actor.attackKind = kind;
    actor.attackPulse = kind === 'unibeam' ? 0 : 1;
    actor.attackPulseDur = dur;
    if (kind === 'unibeam') actor.beamPoseT = 0.75;
    if (kind === 'snap') actor.orbitPulse = 1;
    actor.rig?.attack(actor.weapon, kind);
  }

  // ------------------------------------------------------------ Hits, kill feedback

  // ------------------------------------------------------------ Healing staff

  private startHealChannel(byId: string, x: number, z: number, radius: number, castMs: number): void {
    const actor = this.actors.get(byId);
    if (!actor) return;
    actor.healT = castMs / 1000;
    actor.healDur = Math.max(0.5, castMs / 1000);
    const sc = radius / W.staff.radius;
    actor.healScale = sc;
    actor.healGroup.position.set(x, 0, z);
    actor.healGroup.scale.set(sc, 1, sc);
    actor.healGroup.visible = true;
    this.setActorAttack(actor, 'generic', 0.6);
    const isMe = byId === this.myId;
    const myActor = this.actors.get(this.myId);
    this.audio.healCast(isMe || (!!myActor && myActor.pos.distanceTo(actor.pos) < 14));
    const c = new THREE.Vector3(x, 0.35, z);
    this.glowFx(c, '#4de3a8', 1.2, radius * 1.6, 0.6, 0.8);
    this.burstSparks(new THREE.Vector3(x, 0.6, z), 22, ['#7dffd8', '#4de3a8', '#eafff7'], 3.2, {
      size: 0.13,
      life: 1.1,
      gravity: 1.4,
      up: 2.6,
    });
  }

  private applyHealTick(heal: HealEntry[]): void {
    if (!heal.length) return;
    let nearMe = false;
    const me = this.myId;
    for (const h of heal) {
      const actor = this.actors.get(h.id);
      const isMe = h.id === me;
      const myActor = this.actors.get(me);
      if (isMe || (actor && myActor && myActor.pos.distanceTo(actor.pos) < 16)) nearMe = true;
      this.popupAt(new THREE.Vector3(h.x, 2.35, h.z), `+${h.amount}`, 'heal');
      if (actor) {
        actor.healGlowT = 1;
        actor.hp = Math.max(actor.hp, h.hp);
        // Floating plus signs that rise and fade above the healed hero.
        const base = new THREE.Vector3(actor.pos.x, 1.2, actor.pos.z);
        for (let i = 0; i < 7; i++) {
          const p = base.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(0.1, 1.1), rand(-0.5, 0.5)));
          this.healPlus(p, 0.9 + rand(0, 0.4));
          this.burstSparks(p, 3, ['#7dffd8', '#b9ffe8'], 1.4, { size: 0.09, life: 0.8, gravity: -2.2, up: 1.6 });
        }
      }
    }
    if (nearMe) this.audio.healTick(true);
    if (heal.some((h) => h.id === me)) this.cb.onFlash('heal');
  }

  /** A small rising plus sign (two crossed quads) for the heal effect. */
  private healPlus(pos: THREE.Vector3, life: number): void {
    const mat = new THREE.SpriteMaterial({
      map: plusTexture(),
      color: '#9dffdf',
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.position.copy(pos);
    sp.scale.setScalar(0.42);
    this.scene.add(sp);
    const born = this.elapsed;
    this.healFlits.push({ sp, mat, born, life, x: pos.x, z: pos.z, y: pos.y });
  }

  private updateHealFx(actor: Actor, dt: number): void {
    // Channel aura on the ground and staff pulse.
    if (actor.healT > 0) {
      actor.healT = Math.max(0, actor.healT - dt);
      const frac = clamp(actor.healT / Math.max(0.3, actor.healDur), 0, 1);
      const g = actor.healGroup;
      g.position.set(actor.pos.x, 0, actor.pos.z);
      g.visible = true;
      const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 6.2);
      const ringScale = actor.healScale * (0.94 + 0.06 * frac + 0.015 * pulse);
      g.scale.set(ringScale, 1, ringScale);
      actor.healRingMat.opacity = 0.55 + 0.3 * pulse;
      actor.healDiscMat.opacity = 0.1 + 0.05 * pulse;
      actor.healCoreMat.opacity = 0.45 + 0.3 * pulse;
      const core = g.children[2];
      if (core) core.rotation.z = this.elapsed * 1.6;
      actor.staff.gemMat.emissiveIntensity = 2.6 + 2.4 * pulse;
      (actor.staff.glow.material as THREE.SpriteMaterial).opacity = 0.55 + 0.3 * pulse;
      if (actor.healT <= 0) g.visible = false;
    } else if (actor.healGroup.visible) {
      actor.healGroup.visible = false;
    }
    // Soft glow on a healed hero.
    if (actor.healGlowT > 0) {
      actor.healGlowT = Math.max(0, actor.healGlowT - dt * 1.8);
      const gm = actor.healGlow.material as THREE.SpriteMaterial;
      gm.opacity = actor.healGlowT * 0.55;
      actor.healGlow.scale.setScalar(2.2 + (1 - actor.healGlowT) * 0.9);
    } else if ((actor.healGlow.material as THREE.SpriteMaterial).opacity > 0) {
      (actor.healGlow.material as THREE.SpriteMaterial).opacity = 0;
    }
    // Idle staff gem shimmer when the staff is equipped.
    if (actor.weapon === 'staff' && actor.healT <= 0) {
      const s = 0.5 + 0.5 * Math.sin(this.elapsed * 4.4 + actor.walkPhase);
      actor.staff.gemMat.emissiveIntensity = 1.9 + 0.9 * s;
      (actor.staff.glow.material as THREE.SpriteMaterial).opacity = 0.45 + 0.2 * s;
      actor.staff.ring.rotation.z += dt * 1.3;
    }
  }

  private applyHits(hits: HitInfo[], byId: string, k: FxKind): void {
    const groups = new Map<string, { dmg: number; killed: boolean; x: number; z: number }>();
    for (const h of hits) {
      let g = groups.get(h.id);
      if (!g) {
        g = { dmg: 0, killed: false, x: h.x, z: h.z };
        groups.set(h.id, g);
      }
      g.dmg += h.dmg;
      g.killed = g.killed || h.killed;
    }
    const accent = weaponColor(k);
    for (const [id, g] of groups) {
      const isMe = id === this.myId;
      const byMe = byId === this.myId;
      const victim = this.actors.get(id);
      const c = new THREE.Vector3(g.x, 1.55, g.z);
      if (g.dmg > 0) {
        this.burstSparks(c, g.killed ? 26 : Math.min(22, 10 + Math.floor(g.dmg / 5)), [accent, '#ffffff', '#ffcf7a'], 6.5, {
          size: 0.13,
          life: 0.55,
          gravity: -7,
          up: 1.8,
        });
        this.glowFx(c, accent, 1.0, 3.4, 0.3, 0.85);
      }
      if (victim && victim.alive) {
        victim.hitFlash = 1;
        victim.tiltVel += rand(-1.2, 1.2) + 1.3;
        victim.rig?.hit();
      }
      if (g.killed) {
        if (victim) {
          victim.alive = false;
          if (victim.rig) {
            victim.deathT = 0.001;
            victim.rig.die();
          } else {
            victim.root.visible = false;
          }
          victim.orbitGroup.visible = false;
          victim.blockDome.visible = false;
        }
        this.dustBurst(c, 34, ['#c7b299', '#9c8a72', '#e0d2bd', '#7d7064'], 3.2, { size: 0.55, life: 1.7, up: 1.2 });
        this.burstSparks(c, 20, [accent, '#ffffff'], 7.5, { size: 0.14, life: 0.8, gravity: -3, up: 2.5 });
        this.glowFx(c, '#ffcf7a', 1.5, 5.5, 0.45, 0.8);
      }
      if (byMe) {
        if (g.killed) this.popupAt(c, '+100', 'score', 'ELIMINATED');
        else this.popupAt(c, `-${g.dmg}`, 'damage');
      } else if (isMe) {
        this.popupAt(c, `-${g.dmg}`, 'taken');
      }
      if (byMe && g.killed) this.shake = Math.min(1.4, this.shake + 0.5);
      if (byMe && k !== 'snap' && k !== 'portalBoom') {
        if (g.killed) this.audio.hammerImpact();
        else if (k === 'shield') this.audio.shieldHit();
        else if (k === 'mjolnir') this.audio.hammerImpact();
        else if (k === 'rings') this.audio.ringHit(1);
        else this.audio.repulsorHit();
      }
      if (isMe) {
        this.shake = Math.min(1.4, this.shake + (g.killed ? 0.9 : 0.32));
        if (g.killed) {
          this.cancelCharging();
          this.localBlocking = false;
          this.pressing = false;
          this.killChain = 0;
          this.localHealUntil = 0;
          for (const w of WEAPON_IDS) this.optimisticUntil[w] = 0;
          this.audio.stopBlock(true);
          this.audio.death();
          this.cb.onFlash('death');
        } else {
          this.audio.repulsorHit();
          this.cb.onFlash('hurt');
        }
      }
    }
  }

  private playServerCastFx(fx: FxMsg, actor: Actor): void {
    if (fx.k === 'portalBoom') return;
    const aimX = fx.aimX ?? fx.x;
    const aimZ = fx.aimZ ?? fx.z;
    const firstHit = fx.hits && fx.hits.length ? this.actors.get(fx.hits[0].id) ?? null : null;
    let target: Actor | null = (fx.primaryId ? this.actors.get(fx.primaryId) ?? null : null) ?? firstHit;
    let chain: Actor[] = [];
    if (fx.k === 'shield') {
      chain = (fx.targets ?? []).map((id) => this.actors.get(id)).filter((a): a is Actor => !!a);
      if (chain.length > 0) target = chain[0];
    } else if (!target) {
      target = this.nearestActorTo(aimX, aimZ, actor.id);
    }
    const opts: CastOpts = {
      aimX,
      aimZ,
      charge: fx.charge ?? 0,
      heavy: !!fx.heavy,
      target,
      chain: chain.length > 0 ? chain : target ? [target] : [],
      tx: fx.tx,
      tz: fx.tz,
    };
    this.playCastVisual(fx.k, actor, opts);
  }

  private playCastVisual(k: FxKind, actor: Actor, opts: CastOpts): void {
    if (k === 'portalBoom') {
      this.portalBoomVisuals(opts.tx ?? opts.aimX, opts.tz ?? opts.aimZ);
      return;
    }
    if (k === 'heal') {
      this.startHealChannel(actor.id, actor.pos.x, actor.pos.z, W.staff.radius, W.staff.castMs);
      return;
    }
    switch (k) {
      case 'rings':
        this.castRingsVisual(actor, new THREE.Vector3(opts.aimX, 1.4, opts.aimZ), opts.target);
        break;
      case 'mjolnir':
        this.castMjolnirVisual(actor, opts.aimX, opts.aimZ, opts.target, opts.charge, opts.heavy);
        break;
      case 'shield':
        this.castShieldVisual(actor, opts.aimX, opts.aimZ, opts.chain, opts.target);
        break;
      case 'palm':
        this.castPalmVisual(actor, opts.aimX, opts.aimZ, opts.target);
        break;
      case 'unibeam':
        this.castUnibeamVisual(actor, opts.aimX, opts.aimZ, opts.target, opts.charge);
        break;
      case 'snap':
        this.castSnapVisual(actor);
        break;
      case 'portal': {
        let tx = opts.tx;
        let tz = opts.tz;
        if (tx === undefined || tz === undefined) {
          const t = this.clampPortal(actor.pos.x, actor.pos.z, opts.aimX, opts.aimZ);
          tx = t.x;
          tz = t.z;
        }
        this.castSlingVisual(actor, tx, tz);
        break;
      }
      default:
        break;
    }
  }

  // ------------------------------------------------------------ Cast visuals

  private castRingsVisual(actor: Actor, aimPoint: THREE.Vector3, target: Actor | null): void {
    this.audio.ringsLaunch();
    this.setActorAttack(actor, 'generic', 0.42);
    actor.orbitPulse = 1;
    const c = this.localPoint(actor, 0, 1.5, 0.4);
    this.glowFx(c, '#ffb347', 1.0, 3.4, 0.32, 0.75);
    this.burstSparks(c, 18, ['#ffd36a', '#ffb347', '#ffffff'], 5, { size: 0.11, life: 0.5, gravity: -2.5, up: 1.4 });
    for (let i = 0; i < 10; i++) {
      this.schedule(i * 0.028, () => {
        if (this.actors.get(actor.id) === actor) this.spawnRingShot(actor, aimPoint, target, i);
      });
    }
  }

  private spawnRingShot(actor: Actor, aimPoint: THREE.Vector3, target: Actor | null, index: number): void {
    const a = index * 0.628 + rand(-0.35, 0.35);
    const start = this.localPoint(actor, Math.cos(a) * 1.15, rand(1.1, 2.35), 0.3 + Math.abs(Math.sin(a)) * 0.95);
    const dest = target
      ? new THREE.Vector3(target.pos.x + rand(-0.35, 0.35), rand(1.1, 1.8), target.pos.z + rand(-0.2, 0.2))
      : new THREE.Vector3(aimPoint.x + rand(-0.5, 0.5), rand(1.0, 1.8), aimPoint.z + rand(-0.5, 0.5));
    const dir = dest.clone().sub(start).normalize();
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(this.ringShotGeo, this.ringShotMat);
    const glow = new THREE.Sprite(this.ringShotGlowMat);
    glow.scale.setScalar(1.35);
    group.add(mesh, glow);
    group.position.copy(start);
    this.scene.add(group);
    this.ringProjs.push({
      group,
      pos: start,
      vel: dir.multiplyScalar(27),
      dest,
      target,
      age: 0,
      life: 1.35,
      tiltPhase: rand(0, 6),
      spin: rand(9, 15) * (Math.random() < 0.5 ? -1 : 1),
      trailAcc: 0,
      dead: false,
    });
  }

  private castMjolnirVisual(actor: Actor, aimX: number, aimZ: number, target: Actor | null, charge: number, heavy: boolean): void {
    this.audio.mjolnirWhoosh(charge);
    this.setActorAttack(actor, 'generic', 0.35);
    const flat = new THREE.Vector3(aimX - actor.pos.x, 0, aimZ - actor.pos.z);
    if (flat.lengthSq() < 0.01) flat.set(Math.sin(actor.facing), 0, Math.cos(actor.facing));
    flat.normalize();
    const right = new THREE.Vector3(-flat.z, 0, flat.x);
    const p0 = actor.pos.clone().add(new THREE.Vector3(0, 1.72, 0)).addScaledVector(right, 0.55).addScaledVector(flat, 0.2);
    const p1 = actor.pos.clone().add(new THREE.Vector3(0, 3.15, 0)).addScaledVector(right, 1.45).addScaledVector(flat, 1.0);
    const p2 = actor.pos.clone().add(new THREE.Vector3(0, 1.65, 0)).addScaledVector(right, 0.15).addScaledVector(flat, 1.75);
    const obj = createMjolnir();
    obj.group.position.copy(p0);
    this.scene.add(obj.group);
    actor.hammerFlights++;
    this.refreshActorWeaponVisibility(actor);
    const aimGround = new THREE.Vector3(clamp(aimX, A.xMin, A.xMax), 0, clamp(aimZ, A.zMin, A.zMax));
    this.hammerFxList.push({
      actorId: actor.id,
      obj,
      phase: 'swing',
      t: 0,
      pos: p0.clone(),
      vel: new THREE.Vector3(),
      p0,
      p1,
      p2,
      target,
      aimGround,
      speed: 25 + charge * 8,
      flyAge: 0,
      flyTime: 0,
      returnAge: 0,
      spin: 0,
    });
    this.burstSparks(p0, 12, ['#bfe9ff', '#ffffff', '#70d6ff'], 4.5, { size: 0.11, life: 0.45, gravity: -3, up: 1.2 });
    this.glowFx(p0, '#9fe8ff', 0.7, 2.2, 0.22, 0.7);
    if (heavy && charge >= W.mjolnir.heavyThreshold) {
      const strike = aimGround.clone();
      this.schedule(0.08, () => {
        this.lightningPower = charge;
        this.lightningStrikeVisual(strike, charge);
      });
    }
  }

  private lightningStrikeVisual(ground: THREE.Vector3, power: number): void {
    const c = new THREE.Vector3(ground.x, 1.55, ground.z);
    const top = new THREE.Vector3(ground.x + rand(-2.5, 2.5), 21, ground.z - rand(1, 5));
    this.boltFx(top, c.clone(), 0.085, '#d7eeff', 0.34);
    const top2 = new THREE.Vector3(ground.x + rand(-3, 3), 21, ground.z + rand(0, 3));
    this.boltFx(top2, c.clone().add(new THREE.Vector3(0.2, 0.15, 0)), 0.04, '#9fdcff', 0.26);
    this.glowFx(c, '#d7eeff', 1.5, 6.2, 0.34, 0.95);
    this.glowFx(new THREE.Vector3(ground.x, 0.3, ground.z), '#bfe4ff', 2.0, 7.5, 0.44, 0.65);
    this.shockwaveFx(new THREE.Vector3(ground.x, 0.06, ground.z), '#bfe4ff', 0.5, 4.8, 0.5, 0.07);
    this.sphereWaveFx(c, '#cfeaff', 0.4, 3.4, 0.35, 0.35);
    this.burstSparks(c, 58, ['#ffffff', '#cfeaff', '#7fd4ff'], 11, { size: 0.14, life: 0.8, gravity: -10, up: 3 });
    this.dustBurst(new THREE.Vector3(ground.x, 0.2, ground.z), 10, ['#8f9bb0', '#6f7b90'], 3.0, { size: 0.45, life: 1.1, up: 0.6 });
    this.triggerLight(2, c.clone().add(new THREE.Vector3(0, 1, 0)), '#bfe4ff', 260, 0.55, true);
    this.audio.thunder(power);
    this.cb.onFlash('thunder');
    this.shake = Math.min(1.4, this.shake + 0.65);
  }

  private castShieldVisual(actor: Actor, aimX: number, aimZ: number, chain: Actor[], fallback: Actor | null): void {
    this.audio.shieldThrow();
    this.setActorAttack(actor, 'generic', 0.32);
    const flat = new THREE.Vector3(aimX - actor.pos.x, 0, aimZ - actor.pos.z);
    if (flat.lengthSq() < 0.01) flat.set(Math.sin(actor.facing), 0, Math.cos(actor.facing));
    flat.normalize();
    const left = new THREE.Vector3(flat.z, 0, -flat.x);
    const start = actor.pos.clone().add(new THREE.Vector3(0, 1.55, 0)).addScaledVector(left, 0.65).addScaledVector(flat, 0.5);
    const waypoints: THREE.Vector3[] = [];
    for (const a of chain) {
      if (a) waypoints.push(new THREE.Vector3(a.pos.x, 1.5, a.pos.z));
    }
    const fb = fallback
      ? new THREE.Vector3(fallback.pos.x, 1.5, fallback.pos.z)
      : new THREE.Vector3(clamp(aimX, A.xMin, A.xMax), 1.45, clamp(aimZ, A.zMin, A.zMax));
    if (waypoints.length === 0) waypoints.push(fb.clone());
    const obj = createShield(this.assets?.shield ?? null);
    obj.group.position.copy(start);
    this.scene.add(obj.group);
    actor.shieldFlights++;
    this.refreshActorWeaponVisibility(actor);
    const dir = waypoints[0].clone().sub(start).normalize().multiplyScalar(25.5);
    this.shieldFxList.push({
      actorId: actor.id,
      obj,
      phase: 'out',
      pos: start.clone(),
      vel: dir,
      waypoints,
      wpIndex: 0,
      fallback: fb,
      age: 0,
      outAge: 0,
      returnAge: 0,
      spin: 0,
      bounces: 0,
      dead: false,
    });
    this.burstSparks(start, 12, ['#8fc7ff', '#ffffff', '#e0444f'], 4.5, { size: 0.1, life: 0.45, gravity: -3, up: 1 });
    this.glowFx(start, '#8fc7ff', 0.6, 2.0, 0.22, 0.7);
  }

  private castPalmVisual(actor: Actor, aimX: number, aimZ: number, target: Actor | null): void {
    this.audio.repulsorShot();
    this.setActorAttack(actor, 'generic', 0.22);
    const flat = new THREE.Vector3(aimX - actor.pos.x, 0, aimZ - actor.pos.z);
    if (flat.lengthSq() < 0.01) flat.set(Math.sin(actor.facing), 0, Math.cos(actor.facing));
    flat.normalize();
    const right = new THREE.Vector3(-flat.z, 0, flat.x);
    const start = actor.pos.clone().add(new THREE.Vector3(0, 1.7, 0)).addScaledVector(flat, 0.8).addScaledVector(right, 0.42);
    const dest = target ? new THREE.Vector3(target.pos.x, 1.6, target.pos.z) : new THREE.Vector3(aimX, 1.42, aimZ);
    const dir = dest.clone().sub(start).normalize();
    const group = new THREE.Group();
    const core = new THREE.Mesh(this.shotSphereGeo, this.shotCoreMat);
    const glow = new THREE.Sprite(this.shotGlowMat);
    glow.scale.setScalar(1.35);
    group.add(core, glow);
    group.position.copy(start);
    this.scene.add(group);
    this.shots.push({ group, pos: start, vel: dir.multiplyScalar(48), dest, target, age: 0, trailAcc: 0, dead: false });
    this.glowFx(start, '#8feaff', 0.55, 1.9, 0.16, 0.95);
    this.glowFx(start, '#ffffff', 0.25, 0.9, 0.1, 0.9);
    this.burstSparks(start, 6, ['#bff4ff', '#58e6ff', '#ffffff'], 5, { size: 0.08, life: 0.3, gravity: -1, up: 0.3 });
  }

  private castUnibeamVisual(actor: Actor, aimX: number, aimZ: number, target: Actor | null, charge: number): void {
    this.audio.unibeamFire(charge);
    this.setActorAttack(actor, 'unibeam', 0.75);
    const flat = new THREE.Vector3(aimX - actor.pos.x, 0, aimZ - actor.pos.z);
    if (flat.lengthSq() < 0.01) flat.set(Math.sin(actor.facing), 0, Math.cos(actor.facing));
    flat.normalize();
    const start = actor.pos.clone().add(new THREE.Vector3(0, 1.56, 0)).addScaledVector(flat, 0.65);
    const dest = target
      ? new THREE.Vector3(target.pos.x, 1.58, target.pos.z)
      : new THREE.Vector3(aimX, 1.45, aimZ);
    const dir = dest.clone().sub(start).normalize();

    let maxT = 34;
    if (dir.x > 1e-3) maxT = Math.min(maxT, (A.xMax + 1.0 - start.x) / dir.x);
    else if (dir.x < -1e-3) maxT = Math.min(maxT, (A.xMin - 1.0 - start.x) / dir.x);
    if (dir.z > 1e-3) maxT = Math.min(maxT, (A.zMax + 1.2 - start.z) / dir.z);
    else if (dir.z < -1e-3) maxT = Math.min(maxT, (A.zMin - 1.2 - start.z) / dir.z);
    maxT = Math.max(3, maxT);
    const end = start.clone().addScaledVector(dir, maxT);

    const mkMat = (color: string, opacity: number): THREE.MeshBasicMaterial =>
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
    const coreMat = mkMat('#f2fdff', 1);
    const glowMat = mkMat('#3fd0ff', 0.75);
    const auraMat = mkMat('#2a9cff', 0.2);
    const beam = new THREE.Group();
    const core = new THREE.Mesh(unitBeam(), coreMat);
    const outer = new THREE.Mesh(unitBeam(), glowMat);
    const aura = new THREE.Mesh(unitBeam(), auraMat);
    const rCore = 0.075 + 0.075 * charge;
    const rOuter = 0.22 + 0.2 * charge;
    const rAura = 0.48 + 0.32 * charge;
    spanCylinder(core, start, end, rCore);
    spanCylinder(outer, start, end, rOuter);
    spanCylinder(aura, start, end, rAura);
    beam.add(core, outer, aura);
    this.addFx(
      beam,
      0.8,
      (_obj, age, k) => {
        const fade = k < 0.66 ? 1 : Math.max(0, 1 - (k - 0.66) / 0.34);
        const flick = 0.82 + 0.18 * Math.abs(Math.sin(age * 70));
        const s = fade * flick;
        core.scale.x = rCore * (0.8 + 0.25 * s);
        core.scale.z = rCore * (0.8 + 0.25 * s);
        outer.scale.x = rOuter * s;
        outer.scale.z = rOuter * s;
        aura.scale.x = rAura * (0.85 + 0.2 * Math.sin(age * 33));
        aura.scale.z = rAura * (0.85 + 0.2 * Math.cos(age * 29));
        coreMat.opacity = fade;
        glowMat.opacity = 0.7 * fade;
        auraMat.opacity = 0.2 * fade;
      },
      () => {
        coreMat.dispose();
        glowMat.dispose();
        auraMat.dispose();
      },
    );

    this.glowFx(start, '#d6f8ff', 1.4, 4.2, 0.5, 0.95);
    this.glowFx(start, '#58e6ff', 2.2, 5.5, 0.55, 0.55);
    this.triggerLight(0, start.clone().add(new THREE.Vector3(0, 0.4, 0)), '#58e6ff', 150, 0.8, true);
    this.cb.onFlash('beam');
    this.shake = Math.min(1.4, this.shake + 0.5);
    this.glowFx(end, '#7feaff', 1.6, 4.5, 0.4, 0.8);
    this.glowFx(dest, '#ffffff', 1.0, 3.4, 0.32, 0.8);
    this.shockwaveFx(new THREE.Vector3(end.x, 0.06, end.z), '#58e6ff', 0.4, 3.0, 0.4, 0.08);
  }

  private castSnapVisual(actor: Actor): void {
    this.audio.snap();
    this.audio.dust();
    this.cb.onFlash('snap');
    this.shake = Math.min(1.5, this.shake + 1.1);
    this.setActorAttack(actor, 'snap', 0.95);
    actor.orbitPulse = 1;
    const base = new THREE.Vector3(actor.pos.x, 1.6, actor.pos.z);
    const front = this.localPoint(actor, 0, 1.75, 1.1);
    this.glowFx(front, '#ffd27a', 2.0, 9.0, 0.55, 0.95);
    this.glowFx(front, '#c58bff', 1.5, 11.0, 0.6, 0.55);
    this.glowFx(front, '#ffffff', 0.8, 5.0, 0.25, 0.9);
    this.sphereWaveFx(base, '#ffd27a', 0.5, 9.5, 0.6, 0.55);
    this.schedule(0.08, () => this.sphereWaveFx(base, '#c58bff', 0.4, 10.5, 0.55, 0.42));
    this.shockwaveFx(new THREE.Vector3(actor.pos.x, 0.06, actor.pos.z), '#ffcf7a', 1.0, 11.0, 0.75, 0.04, 0.8);
    this.shockwaveFx(new THREE.Vector3(actor.pos.x, 0.06, actor.pos.z), '#c58bff', 0.5, 8.0, 0.6, 0.05, 0.6);
    this.burstSparks(base, 120, ['#ffd27a', '#ff9a3c', '#c58bff', '#ffffff', '#ff6a3c'], 13, { size: 0.18, life: 1.1, gravity: -2.2, up: 3.5 });
    this.dustBurst(new THREE.Vector3(actor.pos.x, 0.3, actor.pos.z), 30, ['#c7b299', '#8d7c66', '#e3d6c2'], 5.5, { size: 0.5, life: 1.6, up: 0.6 });
    this.triggerLight(1, new THREE.Vector3(actor.pos.x, 2.0, actor.pos.z - 0.8), '#ffcf7a', 280, 0.9, false);
    this.triggerLight(2, new THREE.Vector3(0, 5, -5), '#c58bff', 200, 0.8, true);
  }

  private castSlingVisual(actor: Actor, tx: number, tz: number): void {
    this.audio.portalOpen();
    this.setActorAttack(actor, 'generic', 0.5);
    const center = new THREE.Vector3(tx, 2.95, tz);
    this.spawnPortalFx(center);
  }

  private spawnPortalFx(center: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(center);

    const discMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uFade;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          float a = atan(p.y, p.x);
          float s1 = 0.5 + 0.5 * sin(a * 3.0 + r * 8.0 - uTime * 7.0);
          float s2 = 0.5 + 0.5 * sin(a * 5.0 - r * 13.0 + uTime * 9.0);
          float sw = mix(s1, s2, 0.5);
          vec3 deep = vec3(0.24, 0.03, 0.0);
          vec3 mid = vec3(1.0, 0.36, 0.04);
          vec3 hot = vec3(1.0, 0.86, 0.48);
          vec3 col = mix(deep, mid, smoothstep(0.15, 0.85, sw));
          col = mix(col, hot, pow(sw, 3.0) * (1.0 - r));
          float alpha = smoothstep(1.0, 0.86, r) * 0.96 * uFade;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    discMat.toneMapped = false;
    const discGeo = new THREE.CircleGeometry(1.05, 48);
    const disc = new THREE.Mesh(discGeo, discMat);
    group.add(disc);

    const outerGeo = new THREE.TorusGeometry(1.16, 0.075, 10, 48);
    const ringMat = new THREE.MeshStandardMaterial({
      color: '#ffb24d',
      emissive: '#ff6a1c',
      emissiveIntensity: 2.8,
      roughness: 0.25,
      metalness: 0.7,
      transparent: true,
    });
    const outer = new THREE.Mesh(outerGeo, ringMat);
    group.add(outer);
    const innerGeo = new THREE.TorusGeometry(0.93, 0.028, 8, 40);
    const innerMat = new THREE.MeshBasicMaterial({ color: '#ffd889', transparent: true, toneMapped: false });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    group.add(inner);

    const sprite = makeGlowSprite('#ff7a1f', 4.4, 0.55);
    sprite.position.z = -0.02;
    group.add(sprite);
    const spriteMat = sprite.material as THREE.SpriteMaterial;
    group.scale.setScalar(0.05);

    this.addFx(
      group,
      1.25,
      (obj, age, k) => {
        discMat.uniforms.uTime.value = age;
        outer.rotation.z = age * 4.6;
        inner.rotation.z = -age * 7.2;
        const grow = Math.min(1, age / 0.14);
        const fade = k > 0.8 ? Math.max(0, 1 - (k - 0.8) / 0.2) : 1;
        obj.scale.setScalar((0.05 + 0.95 * easeOutBack(grow)) * (k > 0.8 ? 0.85 + 0.15 * fade : 1));
        ringMat.opacity = fade;
        innerMat.opacity = fade;
        spriteMat.opacity = 0.55 * fade;
        discMat.uniforms.uFade.value = fade;

        const a = rand(0, Math.PI * 2);
        const rr = 1.1 * obj.scale.x;
        this.sparks.spawn(
          center.x + Math.cos(a) * rr,
          center.y + Math.sin(a) * rr,
          center.z + rand(-0.1, 0.25),
          Math.cos(a) * rand(0.4, 1.4),
          Math.sin(a) * rand(0.4, 1.4) + 0.5,
          rand(0.2, 1.2),
          Math.random() < 0.5 ? '#ffb347' : '#ffe2a0',
          rand(0.08, 0.17),
          rand(0.3, 0.6),
          { gravity: -1.5, drag: 1.2, alpha: 0.95 },
        );
      },
      () => {
        discGeo.dispose();
        discMat.dispose();
        outerGeo.dispose();
        ringMat.dispose();
        innerGeo.dispose();
        innerMat.dispose();
        spriteMat.dispose();
      },
    );
  }

  private portalBoomVisuals(tx: number, tz: number): void {
    const ground = new THREE.Vector3(tx, 0, tz);
    const c = new THREE.Vector3(ground.x, 0.35, ground.z);
    this.audio.portalBoom();
    this.shake = Math.min(1.4, this.shake + 0.55);
    this.glowFx(c, '#ffb347', 1.2, 8.0, 0.5, 0.95);
    this.glowFx(c, '#ffe2a0', 0.6, 4.0, 0.3, 0.95);
    this.sphereWaveFx(c, '#ff8a3a', 0.4, 4.8, 0.45, 0.35);
    this.shockwaveFx(new THREE.Vector3(ground.x, 0.06, ground.z), '#ff9a3c', 0.6, 6.2, 0.55, 0.06, 0.9);
    this.shockwaveFx(new THREE.Vector3(ground.x, 0.06, ground.z), '#ffd889', 0.3, 3.8, 0.4, 0.08, 0.8);
    this.burstSparks(new THREE.Vector3(ground.x, 1.0, ground.z), 70, ['#ffb347', '#ff7a1a', '#ffe2a0', '#ff4a1a', '#ffffff'], 10, { size: 0.16, life: 0.95, gravity: -9, up: 4 });
    this.dustBurst(new THREE.Vector3(ground.x, 0.3, ground.z), 18, ['#7f6d5c', '#a08a72', '#55483c'], 4.5, { size: 0.5, life: 1.3, up: 0.8 });
    this.triggerLight(1, c.clone().add(new THREE.Vector3(0, 1, 0)), '#ff8a3a', 220, 0.6, true);
  }

  // ------------------------------------------------------------ Projectiles

  private updateProjectiles(dt: number): void {
    this.updateRings(dt);
    this.updateShots(dt);
    this.updateHammers(dt);
    this.updateShields(dt);
  }

  private updateRings(dt: number): void {
    let anyDead = false;
    for (const p of this.ringProjs) {
      if (p.dead) continue;
      p.age += dt;
      p.life -= dt;
      const dest = p.target
        ? new THREE.Vector3(p.target.pos.x, 1.55, p.target.pos.z)
        : p.dest;
      const desired = dest.clone().sub(p.pos);
      const dist = desired.length();
      if (dist > 0.01) {
        desired.normalize().multiplyScalar(27);
        p.vel.lerp(desired, 1 - Math.exp(-6.5 * dt));
      }
      p.pos.addScaledVector(p.vel, dt);
      p.group.position.copy(p.pos);
      const mesh = p.group.children[0];
      mesh.rotation.set(
        Math.sin(p.age * 5 + p.tiltPhase) * 0.85,
        Math.cos(p.age * 4.4 + p.tiltPhase) * 0.6,
        p.age * p.spin + p.tiltPhase,
      );
      p.trailAcc += dt;
      while (p.trailAcc > 0.018) {
        p.trailAcc -= 0.018;
        this.sparks.spawn(
          p.pos.x + rand(-0.12, 0.12),
          p.pos.y + rand(-0.12, 0.12),
          p.pos.z + rand(-0.12, 0.12),
          rand(-0.6, 0.6) - p.vel.x * 0.02,
          rand(-0.2, 0.8),
          rand(-0.6, 0.6) - p.vel.z * 0.02,
          Math.random() < 0.5 ? '#ffb347' : '#ffe2a0',
          rand(0.08, 0.17),
          rand(0.22, 0.42),
          { gravity: -1.5, drag: 1.2, alpha: 0.9 },
        );
      }
      let done = false;
      if (p.target && dist < 0.8) {
        this.burstSparks(dest, 5, ['#ffd36a', '#ffb347', '#ffffff'], 4, { size: 0.09, life: 0.3, gravity: -4, up: 0.8 });
        done = true;
      } else if (!p.target && dist < 0.55) {
        this.glowFx(p.pos, '#ffd36a', 0.5, 1.6, 0.18, 0.6);
        done = true;
      }
      if (!done && (p.life <= 0 || p.pos.y < 0.08 || p.pos.x < A.xMin - 3 || p.pos.x > A.xMax + 3 || p.pos.z < A.zMin - 3 || p.pos.z > A.zMax + 3)) {
        done = true;
      }
      if (done) {
        p.dead = true;
        anyDead = true;
        this.scene.remove(p.group);
      }
    }
    if (anyDead) this.ringProjs = this.ringProjs.filter((p) => !p.dead);
  }

  private updateShots(dt: number): void {
    let anyDead = false;
    for (const p of this.shots) {
      if (p.dead) continue;
      p.age += dt;
      const dest = p.target ? new THREE.Vector3(p.target.pos.x, 1.6, p.target.pos.z) : p.dest;
      const desired = dest.clone().sub(p.pos);
      const dist = desired.length();
      if (dist > 0.01) {
        desired.normalize().multiplyScalar(48);
        p.vel.lerp(desired, 1 - Math.exp(-8 * dt));
      }
      p.pos.addScaledVector(p.vel, dt);
      p.group.position.copy(p.pos);
      p.trailAcc += dt;
      while (p.trailAcc > 0.014) {
        p.trailAcc -= 0.014;
        this.sparks.spawn(
          p.pos.x + rand(-0.08, 0.08),
          p.pos.y + rand(-0.08, 0.08),
          p.pos.z + rand(-0.08, 0.08),
          rand(-0.5, 0.5),
          rand(-0.3, 0.5),
          rand(-0.5, 0.5),
          Math.random() < 0.35 ? '#ffffff' : '#58e6ff',
          rand(0.07, 0.15),
          rand(0.18, 0.35),
          { gravity: 0, drag: 1.5, alpha: 0.9 },
        );
      }
      let done = false;
      if (p.target && dist < 0.8) {
        this.glowFx(dest, '#7feaff', 0.8, 2.6, 0.24, 0.85);
        done = true;
      } else if (!p.target && dist < 0.65) {
        this.glowFx(p.pos, '#58e6ff', 0.4, 1.2, 0.18, 0.6);
        done = true;
      }
      if (!done && (p.age > 1.15 || p.pos.z < A.zMin - 2 || Math.abs(p.pos.x) > A.xMax + 2 || p.pos.y < 0.1)) {
        done = true;
      }
      if (done) {
        p.dead = true;
        anyDead = true;
        this.scene.remove(p.group);
      }
    }
    if (anyDead) this.shots = this.shots.filter((p) => !p.dead);
  }

  private endHammerFlight(h: HammerFxInst): void {
    const idx = this.hammerFxList.indexOf(h);
    if (idx >= 0) this.hammerFxList.splice(idx, 1);
    this.scene.remove(h.obj.group);
    const actor = this.actors.get(h.actorId);
    if (actor) {
      actor.hammerFlights = Math.max(0, actor.hammerFlights - 1);
      this.refreshActorWeaponVisibility(actor);
    }
  }

  private updateHammers(dt: number): void {
    for (const h of [...this.hammerFxList]) {
      const actor = this.actors.get(h.actorId);
      if (!actor) {
        this.endHammerFlight(h);
        continue;
      }
      const obj = h.obj.group;
      h.spin += dt * 24;

      if (h.phase === 'swing') {
        h.t += dt / 0.24;
        const t = Math.min(1, h.t);
        const u = 1 - t;
        h.pos.set(
          h.p0.x * u * u + h.p1.x * 2 * u * t + h.p2.x * t * t,
          h.p0.y * u * u + h.p1.y * 2 * u * t + h.p2.y * t * t,
          h.p0.z * u * u + h.p1.z * 2 * u * t + h.p2.z * t * t,
        );
        obj.position.copy(h.pos);
        obj.rotation.set(0.25, -t * 1.3, h.spin);
        this.sparks.spawn(h.pos.x, h.pos.y, h.pos.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), '#9fe8ff', 0.12, 0.25, { gravity: -1, drag: 1, alpha: 0.85 });
        if (t >= 1) {
          h.phase = 'flying';
          h.flyAge = 0;
          h.flyTime = 0;
          h.pos.copy(h.p2);
          const dest = h.target
            ? new THREE.Vector3(h.target.pos.x, 1.55, h.target.pos.z)
            : new THREE.Vector3(h.aimGround.x, 1.5, h.aimGround.z);
          h.vel.copy(dest).sub(h.pos).normalize().multiplyScalar(h.speed);
          this.burstSparks(h.pos, 8, ['#bfe9ff', '#ffffff'], 4, { size: 0.1, life: 0.35, gravity: -2, up: 0.6 });
        }
        continue;
      }

      if (h.phase === 'flying') {
        h.flyAge += dt;
        h.flyTime += dt;
        const dest = h.target
          ? new THREE.Vector3(h.target.pos.x, 1.55, h.target.pos.z)
          : new THREE.Vector3(h.aimGround.x, 1.5, h.aimGround.z);
        const desired = dest.clone().sub(h.pos);
        const dist = desired.length();
        if (dist > 0.01) {
          desired.normalize().multiplyScalar(h.speed);
          h.vel.lerp(desired, 1 - Math.exp(-9 * dt));
        }
        h.pos.addScaledVector(h.vel, dt);
        obj.position.copy(h.pos);
        obj.rotation.set(0.25, 0, h.spin);
        this.sparks.spawn(
          h.pos.x + rand(-0.1, 0.1),
          h.pos.y + rand(-0.1, 0.1),
          h.pos.z + rand(-0.1, 0.1),
          rand(-0.8, 0.8),
          rand(-0.5, 0.8),
          rand(-0.8, 0.8),
          Math.random() < 0.4 ? '#ffffff' : '#86dcff',
          rand(0.1, 0.2),
          rand(0.25, 0.45),
          { gravity: -1, drag: 1, alpha: 0.85 },
        );
        const hit = h.target ? dist < 0.95 : dist < 0.8;
        if (hit) {
          this.burstSparks(dest, 18, ['#ffffff', '#bfe9ff', '#70d6ff'], 7, { size: 0.12, life: 0.5, gravity: -7, up: 1.8 });
          this.glowFx(dest, '#bfe9ff', 1.2, 3.6, 0.26, 0.85);
          h.phase = 'returning';
          h.returnAge = 0;
        } else if (
          h.flyTime > 1.0 ||
          h.pos.x < A.xMin - 1.5 ||
          h.pos.x > A.xMax + 1.5 ||
          h.pos.z < A.zMin - 1.5 ||
          h.pos.z > A.zMax + 1.5 ||
          h.pos.y < 0.3
        ) {
          h.phase = 'returning';
          h.returnAge = 0;
        }
        continue;
      }

      // Returning to the hand
      h.returnAge += dt;
      const hand = this.localPoint(actor, -0.5, 1.55, 0.15);
      const speed = 27 + Math.min(1, h.returnAge) * 17;
      const desired = hand.clone().sub(h.pos);
      const dist = desired.length();
      if (dist > 0.001) desired.normalize().multiplyScalar(speed);
      h.vel.lerp(desired, 1 - Math.exp(-10 * dt));
      h.pos.addScaledVector(h.vel, dt);
      obj.position.copy(h.pos);
      obj.rotation.set(0.25, 0, h.spin);
      this.sparks.spawn(h.pos.x, h.pos.y, h.pos.z, rand(-0.6, 0.6), rand(-0.4, 0.6), rand(-0.6, 0.6), '#86dcff', rand(0.09, 0.18), 0.3, { gravity: -1, drag: 1, alpha: 0.8 });
      if (dist < 1.05 || h.returnAge > 2.4) {
        this.glowFx(hand, '#9fe8ff', 0.6, 2.2, 0.22, 0.8);
        this.burstSparks(hand, 10, ['#bfe9ff', '#ffffff', '#70d6ff'], 4, { size: 0.1, life: 0.4, gravity: -2, up: 0.6 });
        if (actor.isLocal) this.audio.hammerCatch();
        this.endHammerFlight(h);
      }
    }
  }

  private endShieldFlight(s: ShieldFxInst): void {
    const idx = this.shieldFxList.indexOf(s);
    if (idx >= 0) this.shieldFxList.splice(idx, 1);
    this.scene.remove(s.obj.group);
    const actor = this.actors.get(s.actorId);
    if (actor) {
      actor.shieldFlights = Math.max(0, actor.shieldFlights - 1);
      this.refreshActorWeaponVisibility(actor);
    }
  }

  private updateShields(dt: number): void {
    for (const s of [...this.shieldFxList]) {
      const actor = this.actors.get(s.actorId);
      if (!actor) {
        this.endShieldFlight(s);
        continue;
      }
      const obj = s.obj.group;
      s.age += dt;
      s.spin += dt * (s.phase === 'out' ? 17 : 14);

      if (s.phase === 'out') {
        s.outAge += dt;
        const target = s.waypoints[s.wpIndex] ?? s.fallback;
        const desired = target.clone().sub(s.pos);
        const dist = desired.length();
        if (dist > 0.01) desired.normalize().multiplyScalar(25.5);
        s.vel.lerp(desired, 1 - Math.exp(-8 * dt));
        s.pos.addScaledVector(s.vel, dt);
        s.pos.y = clamp(s.pos.y, 0.9, 2.8);

        if (s.pos.x < A.xMin + 0.3) {
          s.pos.x = A.xMin + 0.3;
          s.vel.x = Math.abs(s.vel.x);
        } else if (s.pos.x > A.xMax - 0.3) {
          s.pos.x = A.xMax - 0.3;
          s.vel.x = -Math.abs(s.vel.x);
        }
        if (s.pos.z < A.zMin + 0.3) {
          s.pos.z = A.zMin + 0.3;
          s.vel.z = Math.abs(s.vel.z);
        } else if (s.pos.z > A.zMax - 0.3) {
          s.pos.z = A.zMax - 0.3;
          s.vel.z = -Math.abs(s.vel.z);
        }

        if (dist < 0.8) {
          s.bounces++;
          this.burstSparks(target, 14, ['#8fc7ff', '#ffffff', '#e0444f', '#2f5fd0'], 5.5, { size: 0.11, life: 0.45, gravity: -5, up: 1.2 });
          this.glowFx(target, '#8fc7ff', 0.7, 2.4, 0.24, 0.85);
          if (actor.isLocal) this.audio.shieldBounce();
          s.wpIndex++;
          if (s.wpIndex >= s.waypoints.length || s.outAge > 1.2) {
            s.phase = 'return';
            s.returnAge = 0;
          } else {
            const next = s.waypoints[s.wpIndex];
            const d = next.clone().sub(s.pos);
            if (d.lengthSq() > 0.01) d.normalize().multiplyScalar(25.5);
            s.vel.copy(d);
          }
        } else if (s.outAge > 1.25) {
          s.phase = 'return';
          s.returnAge = 0;
        }
      } else {
        s.returnAge += dt;
        const hand = this.localPoint(actor, 0.62, 1.5, 0.15);
        const speed = 34 + Math.min(1, s.returnAge) * 8;
        const desired = hand.clone().sub(s.pos);
        const dist = desired.length();
        if (dist > 0.001) desired.normalize().multiplyScalar(speed);
        s.vel.lerp(desired, 1 - Math.exp(-11 * dt));
        s.pos.addScaledVector(s.vel, dt);
        if (dist < 1.0 || s.returnAge > 2.2) {
          this.glowFx(hand, '#8fc7ff', 0.6, 2.2, 0.22, 0.8);
          this.burstSparks(hand, 10, ['#8fc7ff', '#ffffff', '#e0444f'], 4, { size: 0.1, life: 0.4, gravity: -2, up: 0.6 });
          if (actor.isLocal) this.audio.shieldCatch();
          this.endShieldFlight(s);
          continue;
        }
      }

      obj.position.copy(s.pos);
      obj.rotation.set(0.3, s.spin, 0.12 * Math.sin(s.age * 10));
      const speedNow = Math.hypot(s.vel.x, s.vel.z);
      if (speedNow > 0.1) {
        this.sparks.spawn(
          s.pos.x + rand(-0.18, 0.18),
          s.pos.y + rand(-0.18, 0.18),
          s.pos.z + rand(-0.18, 0.18),
          -s.vel.x * 0.06 + rand(-0.6, 0.6),
          rand(-0.3, 1.0),
          -s.vel.z * 0.06 + rand(-0.6, 0.6),
          Math.random() < 0.34 ? '#ffffff' : Math.random() < 0.5 ? '#8fc7ff' : '#e0444f',
          rand(0.09, 0.18),
          rand(0.25, 0.45),
          { gravity: -1.5, drag: 1.2, alpha: 0.9 },
        );
      }
    }
  }
}
