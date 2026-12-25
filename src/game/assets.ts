import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { shadowTexture } from './textures';
import type { PlayerPalette } from './props';
import type { WeaponId } from './types';

/**
 * CC0 model payload (see docs/ASSETS.md).
 *  - heroes: KayKit Adventurers (Kay Lousberg, CC0) compressed with meshopt.
 *  - shield: KayKit round shield (CC0).
 *  - repulsor: Kenney Blaster Kit "blaster-k" (Kenney, CC0).
 * Every asset is optional: when a file fails to load the game falls back to the
 * procedural fighter / weapon.
 */

export const HERO_KEYS = ['hero_knight', 'hero_barbarian', 'hero_mage', 'hero_rogue', 'hero_rogue_hooded'] as const;
export type HeroKey = (typeof HERO_KEYS)[number];

export interface LoadedHero {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  height: number;
}

export interface GameAssets {
  heroes: Partial<Record<HeroKey, LoadedHero>>;
  shield: THREE.Group | null;
  repulsor: THREE.Group | null;
}

export interface AssetProgress {
  loaded: number;
  total: number;
  failed: number;
  done: boolean;
}

const MODEL_BASE = 'models/';
const FILES: { key: string; url: string }[] = [
  ...HERO_KEYS.map((k) => ({ key: k, url: `${MODEL_BASE}${k}.glb` })),
  { key: 'shield', url: `${MODEL_BASE}shield_round.glb` },
  { key: 'repulsor', url: `${MODEL_BASE}repulsor.glb` },
];
const TOTAL = FILES.length;
const LOAD_TIMEOUT_MS = 12000;

let assetsPromise: Promise<GameAssets> | null = null;
let currentProgress: AssetProgress = { loaded: 0, total: TOTAL, failed: 0, done: false };
const listeners = new Set<(p: AssetProgress) => void>();

export function assetProgress(): AssetProgress {
  return { ...currentProgress };
}

export function subscribeAssets(fn: (p: AssetProgress) => void): () => void {
  listeners.add(fn);
  fn({ ...currentProgress });
  return () => listeners.delete(fn);
}

function emit(): void {
  // Always hand out a fresh object so React sees each progress step.
  for (const fn of listeners) fn({ ...currentProgress });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        window.clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(timer);
        reject(e);
      },
    );
  });
}

function measureHeight(root: THREE.Object3D): number {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const h = box.max.y - box.min.y;
  return Number.isFinite(h) && h > 0.2 ? h : 2.4;
}

/** Start (or reuse) the lazy load of the CC0 model payload. Never rejects. */
export function ensureAssets(): Promise<GameAssets> {
  if (assetsPromise) return assetsPromise;
  currentProgress = { loaded: 0, total: TOTAL, failed: 0, done: false };
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const assets: GameAssets = { heroes: {}, shield: null, repulsor: null };

  assetsPromise = (async () => {
    await Promise.all(
      FILES.map(async ({ key, url }) => {
        try {
          const gltf = await withTimeout(loader.loadAsync(url), LOAD_TIMEOUT_MS);
          if ((HERO_KEYS as readonly string[]).includes(key)) {
            const scene = gltf.scene;
            assets.heroes[key as HeroKey] = {
              scene,
              animations: gltf.animations,
              height: measureHeight(scene),
            };
          } else if (key === 'shield') {
            assets.shield = gltf.scene;
          } else if (key === 'repulsor') {
            assets.repulsor = gltf.scene;
          }
        } catch (err) {
          currentProgress.failed++;
          console.warn(`[assets] ${url} failed to load, using the procedural fallback.`, err);
        }
        currentProgress.loaded++;
        emit();
      }),
    );
    currentProgress.done = true;
    emit();
    const heroCount = Object.keys(assets.heroes).length;
    if (currentProgress.failed > 0 || heroCount === 0) {
      console.warn(`[assets] loaded ${heroCount}/${HERO_KEYS.length} heroes, ${currentProgress.failed} file(s) failed.`);
    }
    return assets;
  })();
  return assetsPromise;
}

/** Deterministic hero body for a player id. */
export function heroKeyForId(id: string): HeroKey {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return HERO_KEYS[h % HERO_KEYS.length];
}

export function pickHero(assets: GameAssets | null, id: string): LoadedHero | null {
  if (!assets) return null;
  const wanted = heroKeyForId(id);
  const direct = assets.heroes[wanted];
  if (direct) return direct;
  for (const k of HERO_KEYS) {
    const alt = assets.heroes[k];
    if (alt) return alt;
  }
  return null;
}

/** Clone a loaded prop (shield, blaster) with its own material instances. */
export function cloneProp(source: THREE.Group): THREE.Group {
  const copy = source.clone(true);
  copy.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.material) {
      mesh.material = (mesh.material as THREE.Material).clone();
    }
  });
  return copy;
}

// ---------------------------------------------------------------- Hero rig

const HERO_TARGET_HEIGHT = 2.18;
const ANIM = {
  idle: 'Idle',
  run: 'Running_A',
  block: 'Block',
  hit: 'Hit_A',
  death: 'Death_A',
  throw: 'Throw',
  chop: '1H_Melee_Attack_Chop',
  shoot: '1H_Ranged_Shoot',
  spell: 'Spellcast_Shoot',
  punch: 'Unarmed_Melee_Attack_Punch_A',
} as const;

interface Mounts {
  handR: THREE.Group;
  handL: THREE.Group;
  foreR: THREE.Group;
  foreL: THREE.Group;
}

/**
 * One animated, tinted hero instance with weapon mounts on the hand and forearm
 * bones. Crossfades idle / run / block and plays one-shot attack, hit and death
 * animations with Three.js AnimationMixer.
 */
export class HeroRig {
  readonly group = new THREE.Group();
  readonly handR: THREE.Group;
  readonly handL: THREE.Group;
  readonly foreR: THREE.Group;
  readonly foreL: THREE.Group;

  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName = '';
  private oneShot = false;
  private materials: THREE.MeshStandardMaterial[] = [];
  private flash = 0;

  constructor(hero: LoadedHero, palette: PlayerPalette) {
    const inst = cloneSkinned(hero.scene);
    const scale = HERO_TARGET_HEIGHT / hero.height;
    inst.scale.setScalar(scale);
    inst.position.y = 0;
    // KayKit heroes face +Z like the game's actors, so no yaw fix is needed.

    // Tint every hero with the player colour: strongly enough to read apart on a phone.
    const tint = new THREE.Color(palette.primary).lerp(new THREE.Color('#ffffff'), 0.6);
    inst.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      const src = mesh.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
      const one = Array.isArray(src) ? src[0] : src;
      const mat = one.clone();
      mat.color.multiply(tint);
      mat.roughness = 0.7;
      mat.metalness = 0.05;
      mesh.material = mat;
      this.materials.push(mat);
    });
    this.group.add(inst);

    // Soft contact shadow and a colour ring under the fighter.
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({
        map: shadowTexture(),
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.035;
    shadow.renderOrder = 1;
    this.group.add(shadow);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.72, 36),
      new THREE.MeshBasicMaterial({
        color: palette.accent,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    ring.renderOrder = 2;
    this.group.add(ring);

    // Bone mounts. Three.js sanitises dots out of node names, so match loosely.
    const handR = this.findNode(inst, /^handslot\.?r$/i) ?? this.findNode(inst, /^hand\.?r$/i);
    const handL = this.findNode(inst, /^handslot\.?l$/i) ?? this.findNode(inst, /^hand\.?l$/i);
    const foreR = this.findNode(inst, /^lowerarm\.?r$/i) ?? handR;
    const foreL = this.findNode(inst, /^lowerarm\.?l$/i) ?? handL;

    this.handR = this.makeMount(handR);
    this.handL = this.makeMount(handL);
    this.foreR = this.makeMount(foreR);
    this.foreL = this.makeMount(foreL);

    this.mixer = new THREE.AnimationMixer(inst);
    for (const clip of hero.animations) {
      const action = this.mixer.clipAction(clip);
      action.enabled = true;
      this.actions.set(clip.name, action);
    }
    this.mixer.addEventListener('finished', () => {
      if (this.oneShot) {
        this.oneShot = false;
        this.currentName = '';
      }
    });
    this.play(ANIM.idle, 0.01, false, 1);
  }

  private findNode(root: THREE.Object3D, pattern: RegExp): THREE.Object3D | null {
    let found: THREE.Object3D | null = null;
    root.traverse((o) => {
      if (!found && pattern.test(o.name)) found = o;
    });
    return found;
  }

  private makeMount(parent: THREE.Object3D | null): THREE.Group {
    const g = new THREE.Group();
    g.name = 'weaponMount';
    if (parent) parent.add(g);
    else this.group.add(g);
    return g;
  }

  private play(name: string, fade: number, once: boolean, timeScale = 1, restart = false): void {
    const next = this.actions.get(name);
    if (!next && name !== ANIM.idle) return;
    if (!next) return;
    if (next === this.current && !once && !restart) return;
    next.reset();
    next.enabled = true;
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
    next.clampWhenFinished = once;
    next.fadeIn(fade);
    if (this.current && this.current !== next) this.current.fadeOut(fade);
    next.play();
    this.current = next;
    this.currentName = name;
    this.oneShot = once;
  }

  /** Call every frame. `moving` switches the base loop between idle and run. */
  update(dt: number, moving: boolean, blocking: boolean): void {
    if (!this.oneShot) {
      const desired = blocking ? ANIM.block : moving ? ANIM.run : ANIM.idle;
      if (desired !== this.currentName) this.play(desired, 0.18, false, desired === ANIM.run ? 1.12 : 1);
      else if (desired === ANIM.run && this.current) this.current.setEffectiveTimeScale(1.12);
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4.2);
      for (const m of this.materials) {
        m.emissive.setRGB(1, 1, 1);
        m.emissiveIntensity = this.flash * 0.85;
      }
    }
    this.mixer.update(dt);
  }

  attack(weapon: WeaponId, kind: 'generic' | 'unibeam' | 'snap'): void {
    let clip: string = ANIM.chop;
    if (weapon === 'rings' || weapon === 'sling') clip = ANIM.spell;
    else if (weapon === 'mjolnir') clip = ANIM.throw;
    else if (weapon === 'shield') clip = ANIM.shoot;
    else if (weapon === 'repulsor') clip = ANIM.shoot;
    else if (weapon === 'gauntlet') clip = ANIM.punch;
    if (kind === 'unibeam') clip = ANIM.spell;
    if (!this.actions.has(clip)) clip = ANIM.idle;
    this.play(clip, 0.07, true, 1.25, true);
  }

  hit(): void {
    this.flash = 1;
    if (this.oneShot) return;
    if (this.actions.has(ANIM.hit)) this.play(ANIM.hit, 0.05, true, 1.4, true);
  }

  die(): void {
    if (this.actions.has(ANIM.death)) this.play(ANIM.death, 0.08, true, 1.05, true);
  }

  revive(): void {
    this.flash = 0;
    for (const m of this.materials) {
      m.emissive.setRGB(0, 0, 0);
      m.emissiveIntensity = 0;
    }
    this.oneShot = false;
    this.currentName = '';
    this.play(ANIM.idle, 0.08, false, 1, true);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    const root = this.mixer.getRoot();
    if (root) this.mixer.uncacheRoot(root);
    for (const m of this.materials) m.dispose();
  }

  /** Last-resort access to the body materials (used by tests). */
  get bodyMaterials(): THREE.MeshStandardMaterial[] {
    return this.materials;
  }
}
