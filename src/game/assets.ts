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

// ---------------------------------------------------------------- Hair atlas (Round 9)

interface HairAtlas {
  tex: THREE.CanvasTexture;
  cols: number;
  rows: number;
  cell: Record<string, { col: number; row: number }>;
}

let hairAtlasCache: HairAtlas | null = null;
let hairAtlasTried = false;

/**
 * Packs every CC0 hair texture into one 3x3 atlas (six hair keys + one plain white
 * cell for the buzz-cut cap), so hair, brows and beard are ONE mesh and ONE material.
 */
function hairAtlas(hairs?: Partial<Record<HairKey, LoadedHair>>): HairAtlas | null {
  if (hairAtlasTried) return hairAtlasCache;
  hairAtlasTried = true;
  if (!hairs) return null;
  const cols = 3;
  const rows = 3;
  const CELL = 256;
  const canvas = document.createElement('canvas');
  canvas.width = cols * CELL;
  canvas.height = rows * CELL;
  const g = canvas.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  const cell: Record<string, { col: number; row: number }> = {};
  let any = false;
  HAIR_KEYS.forEach((key, i) => {
    const at = { col: i % cols, row: Math.floor(i / cols) };
    cell[key] = at;
    let img: CanvasImageSource | null = null;
    hairs[key]?.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (img || !m.isMesh) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      const tex = mat?.map;
      if (tex && (tex as THREE.Texture & { image?: CanvasImageSource }).image) img = (tex as THREE.Texture & { image?: CanvasImageSource }).image ?? null;
    });
    if (img) {
      try {
        g.drawImage(img, at.col * CELL, at.row * CELL, CELL, CELL);
        any = true;
      } catch {
        /* keep the white cell */
      }
    }
  });
  if (!any) return null;
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // glTF UVs put v = 0 at the top of the image
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  hairAtlasCache = { tex, cols, rows, cell };
  return hairAtlasCache;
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
  private hairMesh: THREE.Mesh | null = null;
  private outfit: THREE.Mesh[] = [];
  private detail = -1;
  private perfOn = false;
  private mixerSkip = 0;

  constructor(picked: PickedHero, palette: PlayerPalette, hairs?: Partial<Record<HairKey, LoadedHair>>, envMap?: THREE.Texture | null) {
    const hero = picked.hero;
    const look = picked.look;
    const spec = LOOK_SPEC[look];
    this.look = look;

    const inst = cloneSkinned(hero.scene);
    inst.updateMatrixWorld(true);

    // Main skinned body (most vertices): the merged outfit is skinned onto its skeleton.
    const skinnedMeshes: THREE.SkinnedMesh[] = [];
    inst.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) skinnedMeshes.push(m);
    });
    const mainSkinned = skinnedMeshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0] ?? null;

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

    // Hair, eyebrows, beard and the short-hair cap are merged into ONE mesh with ONE
    // atlas material, pinned to the Head bone so they follow every animation.
    const atlas = hairAtlas(hairs);
    if (atlas && head && invHead) {
      const pieces: THREE.BufferGeometry[] = [];
      // Copy one CC0 hair/brow/beard mesh into the merged hair geometry. Source meshes
      // are quantized (Int16) glTF buffers, so read through getX/getY/getZ in float.
      const pushPiece = (key: HairKey, color: number, dark = 1): void => {
        const src = hairs?.[key]?.scene;
        if (!src) return;
        src.updateMatrixWorld(true);
        const cellPos = atlas.cell[key] ?? { col: 0, row: 0 };
        const col = new THREE.Color(color).multiplyScalar(dark);
        const v = new THREE.Vector3();
        const n3 = new THREE.Matrix3();
        src.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const g = m.geometry as THREE.BufferGeometry;
          const pg = g.attributes.position as THREE.BufferAttribute | undefined;
          if (!pg) return;
          const ng = g.attributes.normal as THREE.BufferAttribute | undefined;
          const uvA = g.attributes.uv as THREE.BufferAttribute | undefined;
          const idx = g.index;
          const cnt = idx ? idx.count : pg.count;
          const P = new Float32Array(cnt * 3);
          const N = new Float32Array(cnt * 3);
          const U = new Float32Array(cnt * 2);
          const C = new Float32Array(cnt * 3);
          n3.getNormalMatrix(m.matrixWorld);
          for (let k = 0; k < cnt; k++) {
            const vi = idx ? idx.getX(k) : k;
            v.set(pg.getX(vi), pg.getY(vi), pg.getZ(vi)).applyMatrix4(m.matrixWorld);
            P[k * 3] = v.x;
            P[k * 3 + 1] = v.y;
            P[k * 3 + 2] = v.z;
            if (ng) {
              v.set(ng.getX(vi), ng.getY(vi), ng.getZ(vi)).applyMatrix3(n3).normalize();
              N[k * 3] = v.x;
              N[k * 3 + 1] = v.y;
              N[k * 3 + 2] = v.z;
            } else {
              N[k * 3 + 2] = 1;
            }
            const u = uvA ? uvA.getX(vi) : 0.5;
            const w = uvA ? uvA.getY(vi) : 0.5;
            U[k * 2] = (cellPos.col + 0.03 + u * 0.94) / atlas.cols;
            U[k * 2 + 1] = (cellPos.row + 0.03 + w * 0.94) / atlas.rows;
            C[k * 3] = col.r;
            C[k * 3 + 1] = col.g;
            C[k * 3 + 2] = col.b;
          }
          const out = new THREE.BufferGeometry();
          out.setAttribute('position', new THREE.BufferAttribute(P, 3));
          out.setAttribute('normal', new THREE.BufferAttribute(N, 3));
          out.setAttribute('uv', new THREE.BufferAttribute(U, 2));
          out.setAttribute('color', new THREE.BufferAttribute(C, 3));
          pieces.push(out);
        });
      };
      if (spec.hair) pushPiece(spec.hair, spec.hairColor);
      if (spec.brows) pushPiece(spec.brows, spec.hairColor, 0.9);
      if (spec.beard) pushPiece('hair_beard', spec.hairColor, 0.92);
      // Short styles leave the crown bare: a thin cap mapped onto the plain white atlas cell.
      if (spec.hair === 'hair_buzzed' || spec.hair === 'hair_buns') {
        const cap = new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.48);
        cap.scale(1.02, 1.06, 1.1);
        cap.translate(0, 1.668, -0.012);
        const ng = cap.toNonIndexed();
        cap.dispose();
        const n = ng.attributes.position.count;
        const uvs = new Float32Array(n * 2);
        const cols = new Float32Array(n * 3);
        const col = new THREE.Color(spec.hairColor);
        for (let i = 0; i < n; i++) {
          uvs[i * 2] = (2 + 0.5) / atlas.cols;
          uvs[i * 2 + 1] = (2 + 0.5) / atlas.rows;
          cols[i * 3] = col.r;
          cols[i * 3 + 1] = col.g;
          cols[i * 3 + 2] = col.b;
        }
        const out = new THREE.BufferGeometry();
        out.setAttribute('position', ng.attributes.position);
        out.setAttribute('normal', ng.attributes.normal);
        out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        out.setAttribute('color', new THREE.BufferAttribute(cols, 3));
        ng.dispose();
        pieces.push(out);
      }
      if (pieces.length) {
        // Manual concat (fixed position/normal/uv/color layout) instead of mergeGeometries.
        let total = 0;
        for (const g of pieces) total += g.attributes.position.count;
        const mp = new Float32Array(total * 3);
        const mn = new Float32Array(total * 3);
        const mu = new Float32Array(total * 2);
        const mc = new Float32Array(total * 3);
        let off = 0;
        for (const g of pieces) {
          const cnt = g.attributes.position.count;
          mp.set(g.attributes.position.array as Float32Array, off * 3);
          mn.set(g.attributes.normal.array as Float32Array, off * 3);
          mu.set(g.attributes.uv.array as Float32Array, off * 2);
          mc.set(g.attributes.color.array as Float32Array, off * 3);
          off += cnt;
          g.dispose();
        }
        const mergedHair = new THREE.BufferGeometry();
        mergedHair.setAttribute('position', new THREE.BufferAttribute(mp, 3));
        mergedHair.setAttribute('normal', new THREE.BufferAttribute(mn, 3));
        mergedHair.setAttribute('uv', new THREE.BufferAttribute(mu, 2));
        mergedHair.setAttribute('color', new THREE.BufferAttribute(mc, 3));
        mergedHair.computeBoundingSphere();
        if (true) {
          const hairMat = new THREE.MeshStandardMaterial({
            map: atlas.tex,
            alphaTest: 0.35,
            side: THREE.DoubleSide,
            vertexColors: true,
            roughness: 0.76,
            metalness: 0,
          });
          this.materials.push(hairMat);
          const hm = new THREE.Mesh(mergedHair, hairMat);
          hm.name = 'hair-merged';
          hm.frustumCulled = false;
          hm.matrix.copy(invHead);
          hm.matrixAutoUpdate = false;
          head.add(hm);
          this.hairMesh = hm;
        }
      }
    }

    // Armour built from real geometry and PBR materials, parented to the rig bones.
    const armour = buildArmour({ bones, look: spec.armour, palette, envMap: envMap ?? null, skinned: mainSkinned });
    for (const m of armour.materials) this.materials.push(m);
    this.outfit = armour.meshes;
    this.cape = armour.cape;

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

  /** Distance LOD + performance mode. Level 0 = full, 1 = no hair/cape, 2 = mixer off. */
  setDetail(level: number, perf = false): void {
    this.detail = level;
    this.perfOn = perf;
    if (this.hairMesh) this.hairMesh.visible = !perf && level === 0;
    if (this.cape) this.cape.mesh.visible = level === 0;
    for (const m of this.outfit) m.visible = level <= 1;
  }

  /** Call every frame. `moving` switches the base loop between idle and run. */
  update(dt: number, moving: boolean, blocking: boolean, channeling = false, lod = 0): void {
    if (lod >= 2) return;
    // Clamp the step so a slow frame or a tab switch never makes the mixer jump.
    dt = Math.min(Math.max(dt, 0.0001), 0.05);
    if (this.detail < 0) this.setDetail(lod === 0 ? 0 : 1, this.perfOn);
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
    // Idle, far-ish heroes do not need a mixer update every frame.
    if (lod >= 1 && !this.oneShot && !moving && !blocking && !channeling) {
      this.mixerSkip = (this.mixerSkip + 1) % 3;
      if (this.mixerSkip !== 0) return;
      this.mixer.update(dt * 3);
    } else {
      this.mixerSkip = 0;
      this.mixer.update(dt);
    }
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
