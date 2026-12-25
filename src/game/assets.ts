import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { shadowTexture } from './textures';
import { buildArmour, type ArmourLook } from './armour';
import type { PlayerPalette } from './props';
import type { WeaponId } from './types';

/**
 * CC0 model payload (see docs/ASSETS.md).
 *  - heroes: Quaternius Universal Base Characters (CC0) adult man / woman with the
 *    Quaternius Universal Animation Library clips (CC0), compressed with meshopt.
 *  - hair: Quaternius hairstyle meshes (CC0): buzz cut, long hair, buns, beard, eyebrows.
 *  - shield: KayKit round shield (CC0).
 *  - repulsor: Kenney Blaster Kit "blaster-k" (Kenney, CC0).
 * Every asset is optional: when a file fails to load the game falls back to the
 * procedural fighter / weapon.
 */

export const HERO_KEYS = ['hero_man', 'hero_woman'] as const;
export type HeroKey = (typeof HERO_KEYS)[number];

export const HAIR_KEYS = ['hair_beard', 'hair_buzzed', 'hair_long', 'hair_buns', 'brows_m', 'brows_f'] as const;
export type HairKey = (typeof HAIR_KEYS)[number];

/** Three looks built from the two CC0 base bodies plus hair and armour. */
export const LOOK_KEYS = ['warden', 'raider', 'sentinel'] as const;
export type LookKey = (typeof LOOK_KEYS)[number];

export interface LoadedHero {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  height: number;
}

export interface LoadedHair {
  scene: THREE.Group;
}

export interface GameAssets {
  heroes: Partial<Record<HeroKey, LoadedHero>>;
  hairs: Partial<Record<HairKey, LoadedHair>>;
  shield: THREE.Group | null;
  repulsor: THREE.Group | null;
  envMap: THREE.Texture | null;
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
  ...HAIR_KEYS.map((k) => ({ key: k, url: `${MODEL_BASE}${k}.glb` })),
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
  return Number.isFinite(h) && h > 0.2 ? h : 1.9;
}

/** Start (or reuse) the lazy load of the CC0 model payload. Never rejects. */
export function ensureAssets(): Promise<GameAssets> {
  if (assetsPromise) return assetsPromise;
  currentProgress = { loaded: 0, total: TOTAL, failed: 0, done: false };
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const assets: GameAssets = { heroes: {}, hairs: {}, shield: null, repulsor: null, envMap: null };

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
          } else if ((HAIR_KEYS as readonly string[]).includes(key)) {
            assets.hairs[key as HairKey] = { scene: gltf.scene };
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

/** Deterministic look for a player id. */
export function heroKeyForId(id: string): LookKey {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return LOOK_KEYS[h % LOOK_KEYS.length];
}

export interface PickedHero {
  hero: LoadedHero;
  base: HeroKey;
  look: LookKey;
}

const LOOK_BASE: Record<LookKey, HeroKey> = {
  warden: 'hero_man',
  raider: 'hero_man',
  sentinel: 'hero_woman',
};

export function pickHero(assets: GameAssets | null, id: string): PickedHero | null {
  if (!assets) return null;
  const look = heroKeyForId(id);
  const wantedBase = LOOK_BASE[look];
  const hero = assets.heroes[wantedBase] ?? assets.heroes.hero_man ?? assets.heroes.hero_woman ?? null;
  if (!hero) return null;
  return { hero, base: wantedBase, look };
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

const HERO_TARGET_HEIGHT = 2.02;
/** The CC0 base bodies already face +Z after the game's yaw convention (facing 0 looks down +Z). */
const HERO_YAW = 0;
const ANIM = {
  idle: 'idle',
  run: 'run',
  block: 'block',
  hit: 'hit',
  death: 'death',
  throw: 'throw',
  chop: 'chop',
  shoot: 'shoot',
  spell: 'spell',
  punch: 'punch',
  heal: 'heal',
} as const;

interface Mounts {
  handR: THREE.Group;
  handL: THREE.Group;
  foreR: THREE.Group;
  foreL: THREE.Group;
}

interface LookSpec {
  base: HeroKey;
  hair: HairKey | null;
  brows: HairKey | null;
  beard: boolean;
  hairColor: number;
  armour: ArmourLook;
}

const LOOK_SPEC: Record<LookKey, LookSpec> = {
  // Black chest rig with round plates, shoulder plates, short hair and a full beard.
  warden: { base: 'hero_man', hair: 'hair_buzzed', brows: 'brows_m', beard: true, hairColor: 0x1c1512, armour: 'plates' },
  // Long hair, beard, plates and a red cape.
  raider: { base: 'hero_man', hair: 'hair_long', brows: 'brows_m', beard: true, hairColor: 0x241a14, armour: 'cape' },
  // Woman fighter: quilted sleeves, belt with pouches, hair in a bun.
  sentinel: { base: 'hero_woman', hair: 'hair_buns', brows: 'brows_f', beard: false, hairColor: 0x3a241a, armour: 'quilted' },
};

/** Resolve a look to the hair files it needs (for tests and docs). */
export function lookHair(look: LookKey): { hair: HairKey | null; brows: HairKey | null; beard: boolean } {
  const s = LOOK_SPEC[look];
  return { hair: s.hair, brows: s.brows, beard: s.beard };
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
  readonly look: LookKey;

  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName = '';
  private oneShot = false;
  private channel = false;
  private materials: THREE.MeshStandardMaterial[] = [];
  private flash = 0;
  private cape: { mesh: THREE.Mesh } | null = null;
  private capeT = 0;
  private moved = 0;

  constructor(picked: PickedHero, palette: PlayerPalette, hairs?: Partial<Record<HairKey, LoadedHair>>, envMap?: THREE.Texture | null) {
    const hero = picked.hero;
    const look = picked.look;
    const spec = LOOK_SPEC[look];
    this.look = look;

    const inst = cloneSkinned(hero.scene);
    inst.updateMatrixWorld(true);

    const bones = new Map<string, THREE.Object3D>();
    inst.traverse((o) => {
      if ((o as THREE.Bone).isBone || /^(Head|pelvis|spine_0[123]|hand_[lr]|lowerarm_[lr]|upperarm_[lr]|clavicle_[lr]|thigh_[lr]|calf_[lr]|foot_[lr]|neck_01|root)$/.test(o.name)) {
        if (!bones.has(o.name)) bones.set(o.name, o);
      }
    });
    const head = bones.get('Head') ?? null;
    const invHead = head ? head.matrixWorld.clone().invert() : null;

    // Hair, brows and beard from the CC0 hairstyle meshes sit at the origin in the rest pose;
    // pin them to the Head bone so they follow every animation. (When a hair file needs to be
    // removed for a look, it simply is not added.)
    const pinToHead = (node: THREE.Object3D): void => {
      if (!head || !invHead) return;
      const world = node.matrix.clone();
      node.removeFromParent();
      node.matrix.copy(invHead).multiply(world);
      node.matrixAutoUpdate = false;
      head.add(node);
    };
    void pinToHead;

    // Tint: keep skin natural, push only a light wash of the player colour.
    const wash = new THREE.Color(palette.primary).lerp(new THREE.Color('#ffffff'), 0.72);
    const white = new THREE.Color('#ffffff');
    inst.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      const src = mesh.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
      const one = Array.isArray(src) ? src[0] : src;
      const mat = one.clone();
      const nm = (one.name || '').toLowerCase();
      if (nm.includes('eye')) {
        mat.roughness = 0.25;
      } else if (nm.includes('hair')) {
        // Hair is re-tinted by the look below.
        mat.color.set(white);
      } else {
        mat.color.multiply(wash);
        mat.roughness = 0.62;
        mat.metalness = 0.0;
      }
      mesh.material = mat;
      if (!nm.includes('hair')) this.materials.push(mat);
    });

    // Hair, eyebrows and beard from the CC0 hairstyle meshes, pinned to the Head bone.
    const addHair = (key: HairKey, color: number, dark = 1): void => {
      const src = hairs?.[key]?.scene;
      if (!src || !head || !invHead) return;
      const copy = src.clone(true);
      copy.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.frustumCulled = false;
        const srcMat = mesh.material as THREE.MeshStandardMaterial;
        const mat = srcMat.clone();
        mat.color.copy(new THREE.Color(color).multiplyScalar(dark));
        mat.roughness = 0.72;
        mat.metalness = 0.0;
        mat.side = THREE.DoubleSide;
        mesh.material = mat;
        this.materials.push(mat);
      });
      copy.matrix.copy(invHead);
      copy.matrixAutoUpdate = false;
      head.add(copy);
    };
    if (spec.hair) {
      addHair(spec.hair, spec.hairColor);
      // Short styles leave the crown bare; add a thin hair cap that follows the head bone.
      if (invHead && (spec.hair === 'hair_buzzed' || spec.hair === 'hair_buns')) {
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48),
          new THREE.MeshStandardMaterial({ color: spec.hairColor, roughness: 0.78, metalness: 0.0 }),
        );
        cap.geometry.scale(1.02, 1.06, 1.1);
        const capWorld = new THREE.Matrix4().makeTranslation(0, 1.668, -0.012);
        cap.matrix.copy(invHead).multiply(capWorld);
        cap.matrixAutoUpdate = false;
        cap.frustumCulled = false;
        if (head) head.add(cap);
        this.materials.push(cap.material as THREE.MeshStandardMaterial);
      }
    }
    if (spec.brows) addHair(spec.brows, spec.hairColor);
    if (spec.beard) addHair('hair_beard', spec.hairColor, 0.92);

    // Armour built from real geometry and PBR materials, parented to the rig bones.
    const armour = buildArmour({ bones, look: spec.armour, palette, envMap: envMap ?? null });
    if (armour.group) {
      this.group.add(armour.group);
      for (const m of armour.materials) this.materials.push(m);
      this.cape = armour.cape;
    }

    // Scale to the game's fighter height and face the game's forward (+Z).
    const scaled = new THREE.Group();
    scaled.add(inst);
    const s = HERO_TARGET_HEIGHT / hero.height;
    scaled.scale.setScalar(s);
    scaled.rotation.y = HERO_YAW;
    this.group.add(scaled);

    // Soft contact shadow and a colour ring under the fighter.
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 1.8),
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

    // Weapon mounts on the hand and forearm bones.
    const handR = bones.get('hand_r') ?? null;
    const handL = bones.get('hand_l') ?? null;
    const foreR = bones.get('lowerarm_r') ?? handR;
    const foreL = bones.get('lowerarm_l') ?? handL;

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

  private makeMount(parent: THREE.Object3D | null): THREE.Group {
    const g = new THREE.Group();
    g.name = 'weaponMount';
    if (parent) parent.add(g);
    else this.group.add(g);
    return g;
  }

  private play(name: string, fade: number, once: boolean, timeScale = 1, restart = false): void {
    const next = this.actions.get(name);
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
  update(dt: number, moving: boolean, blocking: boolean, channeling = false): void {
    this.channel = channeling;
    if (!this.oneShot) {
      const desired = channeling
        ? ANIM.heal
        : blocking
          ? ANIM.block
          : moving
            ? ANIM.run
            : ANIM.idle;
      if (desired !== this.currentName) this.play(desired, channeling ? 0.12 : 0.18, false, desired === ANIM.run ? 1.05 : 1);
      else if (desired === ANIM.run && this.current) this.current.setEffectiveTimeScale(1.05);
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4.2);
      for (const m of this.materials) {
        m.emissive.setRGB(1, 1, 1);
        m.emissiveIntensity = this.flash * 0.7;
      }
    }
    // Cape sway: lifts with speed and breathes when standing.
    if (this.cape) {
      this.moved += ((moving ? 1 : 0) - this.moved) * Math.min(1, dt * 6);
      this.capeT += dt;
      const sway = 0.06 + this.moved * 0.34 + Math.sin(this.capeT * 2.1) * 0.035;
      this.cape.mesh.rotation.x = -sway;
    }
    this.mixer.update(dt);
  }

  attack(weapon: WeaponId, kind: 'generic' | 'unibeam' | 'snap'): void {
    let clip: string = ANIM.chop;
    if (weapon === 'rings' || weapon === 'sling') clip = ANIM.spell;
    else if (weapon === 'mjolnir') clip = ANIM.throw;
    else if (weapon === 'shield') clip = ANIM.throw;
    else if (weapon === 'repulsor') clip = ANIM.shoot;
    else if (weapon === 'gauntlet') clip = ANIM.punch;
    else if (weapon === 'staff') clip = ANIM.heal;
    if (kind === 'unibeam') clip = ANIM.spell;
    if (!this.actions.has(clip)) clip = ANIM.idle;
    this.play(clip, 0.07, true, clip === ANIM.heal ? 0.6 : 1.15, true);
  }

  hit(): void {
    this.flash = 1;
    if (this.oneShot) return;
    if (this.actions.has(ANIM.hit)) this.play(ANIM.hit, 0.05, true, 1.3, true);
  }

  die(): void {
    if (this.actions.has(ANIM.death)) this.play(ANIM.death, 0.08, true, 1.05, true);
  }

  revive(): void {
    this.flash = 0;
    for (const m of this.materials) {
      if (m.emissive && m.emissiveIntensity > 0) {
        m.emissive.setRGB(0, 0, 0);
        m.emissiveIntensity = 0;
      }
    }
    this.oneShot = false;
    this.channel = false;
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
