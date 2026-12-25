import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makeGlowSprite } from './fx';
import { ironTexture, metalTexture, runeRingTexture, shadowTexture, stoneTexture, woodTexture } from './textures';
import { HeroRig, cloneProp, type PickedHero, type LoadedHair, type HairKey } from './assets';

function std(color: THREE.ColorRepresentation, roughness = 0.6, metalness = 0.2, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function cast(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

// ---------------------------------------------------------------- Player

export interface PlayerPalette {
  primary: string;
  secondary: string;
  accent: string;
  cape: string;
  metal: string;
}

/** Six fighter colour sets: deep navy with gold, plus teal, violet, crimson, emerald and amber accents. */
export const PLAYER_PALETTES: PlayerPalette[] = [
  { primary: '#b7303c', secondary: '#7d1c28', accent: '#f1c25c', cape: '#5e1220', metal: '#d9a94f' },
  { primary: '#1f7f8f', secondary: '#155c6a', accent: '#bfe9ff', cape: '#0e3d4c', metal: '#cfd8e6' },
  { primary: '#6a49b8', secondary: '#4a3187', accent: '#e6c9ff', cape: '#2f1f5c', metal: '#e2b45c' },
  { primary: '#2b5fb8', secondary: '#1e4185', accent: '#ffe08a', cape: '#16305c', metal: '#e8c46a' },
  { primary: '#2f8f64', secondary: '#1f6848', accent: '#f3d37a', cape: '#154a34', metal: '#e2b45c' },
  { primary: '#b5622a', secondary: '#82431c', accent: '#8fe6ff', cape: '#5a2c10', metal: '#d9a94f' },
];

export function paletteForId(id: string): PlayerPalette {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return PLAYER_PALETTES[h % PLAYER_PALETTES.length];
}

export interface PlayerModel {
  root: THREE.Group;
  body: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  foreL: THREE.Group;
  foreR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  capeL: THREE.Mesh;
  capeR: THREE.Mesh;
  capeTrimL: THREE.Mesh;
  capeTrimR: THREE.Mesh;
  palmGlowL: THREE.Sprite;
  palmGlowR: THREE.Sprite;
  chestCore: THREE.Mesh;
  chestMat: THREE.MeshStandardMaterial;
  chestGlow: THREE.Sprite;
  accentMat: THREE.MeshStandardMaterial;
}

/**
 * Stylised arena fighter built from primitives, coloured per player.
 * Faces +Z locally. Reads well from the top-down phone camera: broad gold
 * pauldrons, helmet crest, chest emblem, split cape and glowing hands.
 */
export function createPlayerModel(palette: PlayerPalette = PLAYER_PALETTES[0]): PlayerModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const dark = std('#141a2d', 0.68, 0.32, { map: ironTexture() });
  const cloth = std(palette.primary, 0.82, 0.08);
  const clothDark = std(palette.secondary, 0.86, 0.06);
  const accent = std(palette.accent, 0.42, 0.35);
  const metal = std(palette.metal, 0.3, 0.88, { map: metalTexture('#d3a14a') });
  const accentMat = std(palette.accent, 0.3, 0.55, {
    color: palette.accent,
    emissive: palette.accent,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.55,
  });
  const skin = std('#d29a76', 0.72, 0.04);
  const hair = std('#181320', 0.82, 0.08);
  const capeMat = std(palette.cape, 0.92, 0.02, { side: THREE.DoubleSide });

  // Soft fake contact shadow under the fighter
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
  root.add(shadow);

  // Legs and boots (pivots at the hip so walking players swing their legs)
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.2, 0.95, 0);
    body.add(pivot);
    const thigh = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.5, 8), clothDark));
    thigh.position.set(0, -0.24, 0);
    pivot.add(thigh);
    const knee = cast(new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 8), dark));
    knee.position.set(0, -0.46, 0.06);
    knee.scale.set(1, 1.1, 0.9);
    pivot.add(knee);
    const shin = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.105, 0.42, 8), cloth));
    shin.position.set(0, -0.68, 0.02);
    pivot.add(shin);
    const boot = cast(new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.24, 0.44), dark));
    boot.position.set(0, -0.9, 0.07);
    pivot.add(boot);
    const toe = cast(new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.13, 0.16), metal));
    toe.position.set(0, -0.95, 0.27);
    pivot.add(toe);
    const bootBand = cast(new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.46), metal));
    bootBand.position.set(0, -0.8, 0.07);
    pivot.add(bootBand);
    return pivot;
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // Hips and belt
  const hips = cast(new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.26, 0.4), clothDark));
  hips.position.set(0, 1.02, 0);
  body.add(hips);
  const belt = cast(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.11, 0.44), metal));
  belt.position.set(0, 1.13, 0);
  body.add(belt);
  const buckle = cast(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.15, 0.05), accentMat));
  buckle.position.set(0, 1.13, 0.23);
  body.add(buckle);
  // Armour skirt plates on the belt
  for (const side of [-1, 1]) {
    const plate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.3, 0.08), cloth));
    plate.position.set(side * 0.27, 0.9, 0.12);
    plate.rotation.x = 0.14;
    body.add(plate);
    const plateTrim = cast(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.09), metal));
    plateTrim.position.set(side * 0.27, 0.76, 0.14);
    plateTrim.rotation.x = 0.14;
    body.add(plateTrim);
  }

  // Torso (pivot around the waist)
  const torso = new THREE.Group();
  torso.position.set(0, 1.42, 0);
  body.add(torso);

  const chest = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.76, 8), cloth));
  chest.scale.z = 0.72;
  torso.add(chest);
  // Chest armour plate with gold outline
  const chestPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.4, 0.1), clothDark));
  chestPlate.position.set(0, 0.12, 0.245);
  torso.add(chestPlate);
  const chestTrim = cast(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.07, 0.11), metal));
  chestTrim.position.set(0, 0.33, 0.25);
  torso.add(chestTrim);
  for (const side of [-1, 1]) {
    const rib = cast(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.36, 0.1), metal));
    rib.position.set(side * 0.24, 0.12, 0.25);
    torso.add(rib);
  }
  // Collar and short neck guard
  const collar = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.18, 8), dark));
  collar.position.set(0, 0.42, 0);
  torso.add(collar);
  const collarTrim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.035, 6, 16), metal));
  collarTrim.rotation.x = Math.PI / 2;
  collarTrim.position.set(0, 0.5, 0);
  torso.add(collarTrim);

  // Arc reactor / chest emblem
  const chestMat = new THREE.MeshStandardMaterial({
    color: '#a9813a',
    emissive: '#ffb347',
    emissiveIntensity: 0.45,
    roughness: 0.3,
    metalness: 0.7,
  });
  const chestCore = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 18), chestMat);
  chestCore.rotation.x = Math.PI / 2;
  chestCore.position.set(0, 0.16, 0.31);
  torso.add(chestCore);
  const coreRing = cast(new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.03, 8, 22), metal));
  coreRing.position.set(0, 0.16, 0.325);
  torso.add(coreRing);
  const chestGlow = makeGlowSprite('#ffb347', 0.75, 0.0);
  chestGlow.position.set(0, 0.16, 0.38);
  torso.add(chestGlow);

  // Split cape with gold trim (sways in updateActor)
  const capeL = cast(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.02), capeMat));
  capeL.position.set(0.2, -0.22, -0.3);
  capeL.rotation.set(0.1, 0.12, 0.06);
  torso.add(capeL);
  const capeR = cast(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 1.02), capeMat));
  capeR.position.set(-0.2, -0.22, -0.3);
  capeR.rotation.set(0.1, -0.12, -0.06);
  torso.add(capeR);
  const capeTrimL = cast(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.04), metal));
  capeTrimL.position.set(0.2, -0.72, -0.345);
  capeTrimL.rotation.set(0.1, 0.12, 0.06);
  torso.add(capeTrimL);
  const capeTrimR = cast(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.04), metal));
  capeTrimR.position.set(-0.2, -0.72, -0.345);
  capeTrimR.rotation.set(0.1, -0.12, -0.06);
  torso.add(capeTrimR);

  // Neck + head with helmet crest and bright eyes
  const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 8), skin));
  neck.position.set(0, 0.54, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.84, 0.02);
  torso.add(head);
  const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 14), skin));
  skull.scale.set(0.94, 1.06, 0.98);
  head.add(skull);
  const hairCap = cast(new THREE.Mesh(new THREE.SphereGeometry(0.265, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hair));
  hairCap.position.set(0, 0.035, -0.025);
  hairCap.rotation.x = -0.2;
  head.add(hairCap);
  // Helmet band + crest fin
  const band = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.262, 0.262, 0.08, 16, 1, true), metal));
  band.position.set(0, 0.08, 0);
  head.add(band);
  const crest = cast(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.5), accentMat));
  crest.position.set(0, 0.25, -0.06);
  crest.rotation.x = -0.28;
  head.add(crest);
  const brow = cast(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, 0.08), dark));
  brow.position.set(0, 0.12, 0.22);
  head.add(brow);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), new THREE.MeshBasicMaterial({ color: palette.accent, toneMapped: false }));
    eye.position.set(side * 0.085, 0.01, 0.228);
    head.add(eye);
    const cheek = cast(new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.06), clothDark));
    cheek.position.set(side * 0.15, -0.05, 0.17);
    head.add(cheek);
  }
  const jaw = cast(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.12), clothDark));
  jaw.position.set(0, -0.13, 0.13);
  head.add(jaw);

  // Arms. Negative X rotation lifts an arm forward (+Z). Right arm sits at local -X.
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.5, 0.26, 0);
    torso.add(arm);
    // Large shoulder pauldron for a strong top-down silhouette
    const pauldron = cast(new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10), metal));
    pauldron.scale.set(1.12, 0.86, 1.06);
    pauldron.position.set(side * 0.04, 0.03, 0);
    arm.add(pauldron);
    const pauldronRim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 16), dark));
    pauldronRim.rotation.y = Math.PI / 2;
    pauldronRim.position.set(side * 0.09, 0.0, 0);
    arm.add(pauldronRim);
    const upper = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.4, 8), cloth));
    upper.position.y = -0.22;
    arm.add(upper);

    const fore = new THREE.Group();
    fore.position.set(0, -0.42, 0);
    arm.add(fore);
    const foreMesh = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.4, 8), clothDark));
    foreMesh.position.y = -0.2;
    fore.add(foreMesh);
    const bracer = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.11, 0.24, 8), metal));
    bracer.position.y = -0.26;
    fore.add(bracer);
    const bracerRing = cast(new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.024, 6, 14), accentMat));
    bracerRing.rotation.x = Math.PI / 2;
    bracerRing.position.y = -0.17;
    fore.add(bracerRing);

    const hand = new THREE.Group();
    hand.position.set(0, -0.42, 0);
    fore.add(hand);
    const palm = cast(new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.16, 0.15), dark));
    palm.position.set(0, -0.02, 0.02);
    hand.add(palm);
    // Four finger blocks make the hands read clearly at phone size
    for (let f = 0; f < 4; f++) {
      const finger = cast(new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.06), skin));
      finger.position.set(-0.06 + f * 0.04, -0.11, 0.07);
      finger.rotation.x = 0.35;
      hand.add(finger);
    }
    const thumb = cast(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.06), skin));
    thumb.position.set(side * -0.09, -0.05, 0.06);
    thumb.rotation.z = side * 0.6;
    hand.add(thumb);
    // Glowing palm for the Ten Rings / spells
    const palmGlow = makeGlowSprite(palette.accent, 0.5, 0.0);
    palmGlow.position.set(0, -0.06, 0.1);
    hand.add(palmGlow);

    return { arm, fore, hand, palmGlow };
  };

  const left = makeArm(1);
  const right = makeArm(-1);

  return {
    root,
    body,
    torso,
    head,
    armL: left.arm,
    armR: right.arm,
    foreL: left.fore,
    foreR: right.fore,
    handL: left.hand,
    handR: right.hand,
    legL,
    legR,
    capeL,
    capeR,
    capeTrimL,
    capeTrimR,
    palmGlowL: left.palmGlow,
    palmGlowR: right.palmGlow,
    chestCore,
    chestMat,
    chestGlow,
    accentMat,
  };
}

// ---------------------------------------------------------------- Hero wrapper

/**
 * Wrap a skinned KayKit hero in the PlayerModel shape. Weapon mounts live on the
 * hand and forearm bones of the rig; all body fields are dummies because the
 * AnimationMixer drives the pose instead of the procedural limb code.
 */
export function createHeroPlayer(
  palette: PlayerPalette,
  hero: PickedHero,
  hairs: Partial<Record<HairKey, LoadedHair>> = {},
  envMap: THREE.Texture | null = null,
): { model: PlayerModel; rig: HeroRig } {
  const rig = new HeroRig(hero, palette, hairs, envMap);
  const root = new THREE.Group();
  root.add(rig.group);

  const dummy = (): THREE.Group => new THREE.Group();
  const chestMat = new THREE.MeshStandardMaterial({
    color: '#a9813a',
    emissive: '#ffb347',
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.7,
  });
  const chestCore = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 18), chestMat);
  chestCore.visible = false;
  const chestGlow = makeGlowSprite('#ffb347', 0.75, 0.0);
  chestGlow.position.set(0, 1.5, 0.2);
  root.add(chestGlow);

  const palmGlowR = makeGlowSprite(palette.accent, 0.5, 0.0);
  palmGlowR.position.set(0, 0.06, 0.06);
  rig.handR.add(palmGlowR);
  const palmGlowL = makeGlowSprite(palette.accent, 0.5, 0.0);
  palmGlowL.position.set(0, 0.06, 0.06);
  rig.handL.add(palmGlowL);

  const accentMat = new THREE.MeshStandardMaterial({
    color: palette.accent,
    emissive: palette.accent,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.55,
  });

  const model: PlayerModel = {
    root,
    body: dummy(),
    torso: dummy(),
    head: dummy(),
    armL: dummy(),
    armR: dummy(),
    foreL: rig.foreL,
    foreR: rig.foreR,
    handL: rig.handL,
    handR: rig.handR,
    legL: dummy(),
    legR: dummy(),
    capeL: new THREE.Mesh(),
    capeR: new THREE.Mesh(),
    capeTrimL: new THREE.Mesh(),
    capeTrimR: new THREE.Mesh(),
    palmGlowL,
    palmGlowR,
    chestCore,
    chestMat,
    chestGlow,
    accentMat,
  };
  return { model, rig };
}

// ---------------------------------------------------------------- Weapons

function chamferRect(w: number, h: number, c: number): THREE.Shape {
  const x = w / 2;
  const y = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-x + c, -y);
  s.lineTo(x - c, -y);
  s.lineTo(x, -y + c);
  s.lineTo(x, y - c);
  s.lineTo(x - c, y);
  s.lineTo(-x + c, y);
  s.lineTo(-x, y - c);
  s.lineTo(-x, -y + c);
  s.closePath();
  return s;
}

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const x = w / 2;
  const y = h / 2;
  const s = new THREE.Shape();
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.quadraticCurveTo(x, -y, x, -y + r);
  s.lineTo(x, y - r);
  s.quadraticCurveTo(x, y, x - r, y);
  s.lineTo(-x + r, y);
  s.quadraticCurveTo(-x, y, -x, y - r);
  s.lineTo(-x, -y + r);
  s.quadraticCurveTo(-x, -y, -x + r, -y);
  s.closePath();
  return s;
}

function beveledBox(w: number, h: number, d: number, bevel = 0.03, material?: THREE.Material): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(chamferRect(w, h, Math.min(w, h) * 0.22), {
    depth: Math.max(0.005, d - bevel * 2),
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
    curveSegments: 2,
  });
  geo.translate(0, 0, -(d - bevel * 2) / 2);
  return new THREE.Mesh(geo, material);
}

/**
 * Round 9: merge a weapon's direct opaque standard-material parts by material into a
 * few meshes. Sub-groups (sparks, glows), sprites, transparent/additive parts and
 * meshes listed in `keep` (animated or referenced by the game) stay as they are.
 * A 15-19 mesh weapon drops to 2-4 draw calls this way.
 */
export function compactWeaponGroup(group: THREE.Group, keep?: Set<THREE.Object3D>): void {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map<string, { mat: THREE.Material; meshes: THREE.Mesh[] }>();
  for (const c of group.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) continue;
    if (m.children.length > 0 || keep?.has(m)) continue;
    const mat = m.material as THREE.Material;
    if (Array.isArray(m.material) || !mat || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) continue;
    if ((mat as THREE.ShaderMaterial).isShaderMaterial || mat.transparent) continue;
    if (mat.side === THREE.DoubleSide) continue;
    const g = m.geometry as THREE.BufferGeometry;
    if (!g || !g.attributes.position || !g.attributes.normal) continue;
    const key = `${mat.uuid}|${m.renderOrder}|${g.index ? 'i' : 'n'}|${g.attributes.uv ? 'u' : 'x'}`;
    let b = buckets.get(key);
    if (!b) {
      b = { mat, meshes: [] };
      buckets.set(key, b);
    }
    b.meshes.push(m);
  }
  for (const b of buckets.values()) {
    if (b.meshes.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of b.meshes) {
      const src = m.geometry as THREE.BufferGeometry;
      const g = src.index ? src.toNonIndexed() : src.clone();
      m.updateMatrixWorld(true);
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const clean = new THREE.BufferGeometry();
      clean.setAttribute('position', g.attributes.position);
      clean.setAttribute('normal', g.attributes.normal);
      if (g.attributes.uv) clean.setAttribute('uv', g.attributes.uv);
      g.dispose();
      geos.push(clean);
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const out = new THREE.Mesh(merged, b.mat);
    out.renderOrder = b.meshes[0].renderOrder;
    out.frustumCulled = false;
    for (const m of b.meshes) {
      m.parent?.remove(m);
      (m.geometry as THREE.BufferGeometry).dispose();
    }
    group.add(out);
  }
}

export interface MjolnirModel {
  group: THREE.Group;
  head: THREE.Group;
  glow: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
  runeMat: THREE.MeshStandardMaterial;
}

/**
 * Storm hammer: lathe-turned haft with a leather wrap and turned pommel, gold
 * collars, and a chamfered steel head with round end caps, gold rings and
 * glowing rune plates. Head toward local -Y, grip near the origin.
 */
export function createMjolnir(): MjolnirModel {
  const group = new THREE.Group();
  const steel = std('#b9c4d6', 0.26, 0.92, { map: metalTexture('#b9c4d6') });
  const brightSteel = std('#dbe4f2', 0.2, 0.95, { map: metalTexture('#dfe7f5') });
  const darkSteel = std('#48526e', 0.36, 0.88, { map: ironTexture() });
  const gold = std('#dcae55', 0.24, 0.95, { map: metalTexture('#d3a14a') });
  const leather = std('#4a2f1c', 0.86, 0.04, { map: woodTexture(9) });
  const runeMat = new THREE.MeshStandardMaterial({
    color: '#bff1ff',
    emissive: '#63d8ff',
    emissiveIntensity: 2.6,
    roughness: 0.3,
    metalness: 0.2,
  });
  const runeTex = runeRingTexture('#8fe6ff');

  // Haft: one lathe profile gives a flared pommel, slim grip and flared collar.
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.32),
    new THREE.Vector2(0.082, 0.3),
    new THREE.Vector2(0.09, 0.24),
    new THREE.Vector2(0.062, 0.18),
    new THREE.Vector2(0.056, 0.1),
    new THREE.Vector2(0.06, -0.02),
    new THREE.Vector2(0.054, -0.28),
    new THREE.Vector2(0.062, -0.44),
    new THREE.Vector2(0.088, -0.52),
    new THREE.Vector2(0.094, -0.57),
    new THREE.Vector2(0.07, -0.6),
  ];
  const haft = cast(new THREE.Mesh(new THREE.LatheGeometry(profile, 16), leather));
  group.add(haft);
  // Turned metal bands: pommel cap, grip collars and head socket.
  const bands: [number, number, THREE.MeshStandardMaterial][] = [
    [0.29, 0.084, gold],
    [0.17, 0.072, darkSteel],
    [-0.02, 0.072, gold],
    [-0.26, 0.07, darkSteel],
    [-0.5, 0.1, gold],
    [-0.585, 0.102, darkSteel],
  ];
  for (const [y, r, mat] of bands) {
    const band = cast(new THREE.Mesh(new THREE.TorusGeometry(r, 0.02, 8, 20), mat));
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    group.add(band);
  }
  // Grip wrap rings.
  for (let i = 0; i < 6; i++) {
    const y = 0.11 - i * 0.07;
    const wrap = cast(new THREE.Mesh(new THREE.TorusGeometry(0.061, 0.015, 6, 16), leather));
    wrap.rotation.x = Math.PI / 2;
    wrap.position.y = y;
    group.add(wrap);
  }
  const pommelLoop = cast(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 18), gold));
  pommelLoop.position.set(0, 0.36, 0);
  group.add(pommelLoop);
  // Leather wrist strap hanging from the pommel.
  const strap = cast(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 16, Math.PI * 1.35), leather));
  strap.position.set(0.07, 0.26, 0.03);
  strap.rotation.set(0.3, 0.2, -0.9);
  group.add(strap);

  // Head: chamfered extruded block, end caps and gold rings.
  const head = new THREE.Group();
  head.position.y = -0.74;
  group.add(head);
  const block = cast(beveledBox(0.56, 0.4, 0.4, 0.055, steel));
  head.add(block);
  const facePlate = cast(beveledBox(0.44, 0.3, 0.44, 0.035, brightSteel));
  head.add(facePlate);
  const runeMap = new THREE.MeshBasicMaterial({
    map: runeTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  for (const side of [-1, 1]) {
    const cap = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.12, 20), darkSteel));
    cap.rotation.z = Math.PI / 2;
    cap.position.x = side * 0.35;
    head.add(cap);
    const capFace = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.045, 20), brightSteel));
    capFace.rotation.z = Math.PI / 2;
    capFace.position.x = side * 0.415;
    head.add(capFace);
    for (const ringX of [0.27, 0.4]) {
      const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.022, 8, 24), gold));
      ring.rotation.y = Math.PI / 2;
      ring.position.x = side * ringX;
      head.add(ring);
    }
    // Emissive rune disc on each end cap.
    const capRune = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.24), runeMap);
    capRune.rotation.y = side * (Math.PI / 2);
    capRune.position.x = side * 0.441;
    head.add(capRune);
  }
  // Rune plates and inlay bars on the front and back faces.
  for (const side of [-1, 1]) {
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), runeMap);
    rune.position.set(0, 0, side * 0.215);
    if (side < 0) rune.rotation.y = Math.PI;
    head.add(rune);
    for (const yy of [0.145, -0.145]) {
      const inlay = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.02), runeMat);
      inlay.position.set(0, yy, side * 0.213);
      head.add(inlay);
    }
  }
  // Top stud so the head reads as forged, not cast.
  const stud = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.095, 0.07, 12), gold));
  stud.position.y = 0.225;
  head.add(stud);
  const glow = makeGlowSprite('#62d7ff', 1.6, 0.55);
  head.add(glow);
  compactWeaponGroup(group, new Set<THREE.Object3D>([head, glow]));
  return { group, head, glow, glowMat: glow.material as THREE.SpriteMaterial, runeMat };
}

export interface ShieldModel {
  group: THREE.Group;
  rimMat: THREE.MeshStandardMaterial;
}

/**
 * Round ricochet shield. Uses the CC0 KayKit round shield when loaded (its red
 * and white heraldry already suits Captain's Shield), else a procedural disc.
 * Face toward local +Z.
 */
export function createShield(asset?: THREE.Group | null): ShieldModel {
  const group = new THREE.Group();
  const rimMat = std('#d5dce8', 0.22, 0.95, { map: metalTexture('#c9d2e0') });
  if (asset) {
    const model = cloneProp(asset);
    model.scale.setScalar(1.2);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = (mesh.material as THREE.Material).clone();
    });
    group.add(model);
    // Soft rim glow so the shield still reads at phone size.
    const glow = makeGlowSprite('#8fc7ff', 1.4, 0.16);
    glow.position.z = -0.02;
    group.add(glow);
    return { group, rimMat };
  }
  const crimson = std('#b3222f', 0.34, 0.62);
  const ivory = std('#efe8d8', 0.42, 0.42);
  const gold = std('#e2b45c', 0.28, 0.9, { map: metalTexture('#d3a14a') });
  const addDisc = (radius: number, depth: number, z: number, material: THREE.Material, segs = 40): THREE.Mesh => {
    const m = cast(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, depth, segs), material));
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    group.add(m);
    return m;
  };
  addDisc(0.69, 0.075, 0.0, crimson);
  addDisc(0.575, 0.03, 0.048, ivory);
  addDisc(0.455, 0.03, 0.064, crimson);
  addDisc(0.36, 0.02, 0.082, gold);
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 0.31 : 0.127;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const starMat = std('#f4efe1', 0.38, 0.5);
  const starGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  const star = cast(new THREE.Mesh(starGeo, starMat));
  star.position.z = 0.09;
  group.add(star);
  const rim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.048, 10, 44), rimMat));
  rim.position.z = 0.012;
  group.add(rim);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), gold);
    rivet.position.set(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.075);
    group.add(rivet);
  }
  const strap = cast(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.64, 0.05), std('#3a2a20', 0.85, 0.05)));
  strap.position.z = -0.06;
  group.add(strap);
  return { group, rimMat };
}

export interface GauntletModel {
  group: THREE.Group;
  gemMats: THREE.MeshStandardMaterial[];
  goldMat: THREE.MeshStandardMaterial;
}

/**
 * Sculpted golden gauntlet: lathe-turned flared cuff, layered chamfered plates,
 * articulated fingers and six faceted stones in gold bezels. Attach to the right
 * forearm group (y is along the arm, -Y toward the fingers).
 */
export function createGauntlet(): GauntletModel {
  const group = new THREE.Group();
  const goldMat = std('#d3a14a', 0.26, 0.95, { map: metalTexture('#d3a14a') });
  const goldBright = std('#efc66d', 0.22, 0.95, { map: metalTexture('#efc66d') });
  const darkGold = std('#8a6426', 0.4, 0.9, { map: ironTexture() });
  const gemMats: THREE.MeshStandardMaterial[] = [];
  const gemColors = ['#a45bff', '#3f7bff', '#ff3d3d', '#ff9a2e', '#39e07a', '#ffe14a'];
  const gemSpots: [number, number, number, number][] = [
    [0, -0.13, 0.2, 0.072],
    [-0.115, -0.25, 0.175, 0.058],
    [0.115, -0.25, 0.175, 0.058],
    [0, -0.36, 0.19, 0.06],
    [-0.115, -0.49, 0.215, 0.056],
    [0.115, -0.49, 0.215, 0.056],
  ];

  // Flared cuff (lathe profile, open at the elbow).
  const cuffPts: THREE.Vector2[] = [
    new THREE.Vector2(0.19, 0.06),
    new THREE.Vector2(0.215, 0.01),
    new THREE.Vector2(0.195, -0.08),
    new THREE.Vector2(0.175, -0.18),
    new THREE.Vector2(0.16, -0.3),
    new THREE.Vector2(0.17, -0.37),
    new THREE.Vector2(0.15, -0.4),
  ];
  const cuff = cast(new THREE.Mesh(new THREE.LatheGeometry(cuffPts, 20), goldMat));
  group.add(cuff);
  const cuffBands: [number, number, THREE.MeshStandardMaterial][] = [
    [0.05, 0.2, goldBright],
    [-0.16, 0.188, darkGold],
    [-0.38, 0.18, goldBright],
  ];
  for (const [y, r, mat] of cuffBands) {
    const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(r, 0.026, 8, 22), mat));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  // Side fins and a raised top plate.
  for (const side of [-1, 1]) {
    const fin = cast(beveledBox(0.19, 0.3, 0.06, 0.018, goldBright));
    fin.position.set(side * 0.185, -0.2, 0);
    fin.rotation.y = Math.PI / 2;
    fin.rotation.z = side * -0.06;
    group.add(fin);
    const finStud = cast(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), darkGold));
    finStud.position.set(side * 0.215, -0.11, 0);
    group.add(finStud);
  }
  const topPlate = cast(beveledBox(0.21, 0.34, 0.07, 0.022, goldBright));
  topPlate.position.set(0, -0.22, 0.16);
  topPlate.rotation.x = -0.06;
  group.add(topPlate);

  // Rounded fist block with knuckle guard and four articulated fingers.
  const fistGeo = new THREE.ExtrudeGeometry(roundedRect(0.32, 0.27, 0.08), {
    depth: 0.26,
    bevelEnabled: true,
    bevelSize: 0.045,
    bevelThickness: 0.045,
    bevelSegments: 3,
    curveSegments: 6,
  });
  const fist = cast(new THREE.Mesh(fistGeo, goldBright));
  fist.position.set(0, -0.54, -0.12);
  group.add(fist);
  const knuckleGuard = cast(beveledBox(0.34, 0.075, 0.34, 0.022, goldMat));
  knuckleGuard.position.set(0, -0.43, 0.01);
  group.add(knuckleGuard);
  for (let i = 0; i < 4; i++) {
    const x = -0.125 + i * 0.083;
    const seg1 = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.075, 4, 10), goldBright));
    seg1.position.set(x, -0.615, 0.17);
    seg1.rotation.x = 0.35;
    group.add(seg1);
    const seg2 = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.055, 4, 10), goldMat));
    seg2.position.set(x, -0.67, 0.115);
    seg2.rotation.x = -0.7;
    group.add(seg2);
  }
  const thumb = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.09, 4, 10), goldMat));
  thumb.position.set(0.185, -0.52, 0.1);
  thumb.rotation.set(0.2, 0, -0.8);
  group.add(thumb);

  // Six faceted infinity stones with gold bezels.
  gemSpots.forEach(([x, y, z, r], i) => {
    const mat = new THREE.MeshStandardMaterial({
      color: gemColors[i],
      emissive: gemColors[i],
      emissiveIntensity: 2.1,
      roughness: 0.12,
      metalness: 0.15,
      flatShading: true,
    });
    gemMats.push(mat);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), mat);
    gem.position.set(x, y, z);
    gem.scale.set(1, 1, 0.72);
    gem.rotation.z = Math.PI / 4;
    group.add(gem);
    const bezel = cast(new THREE.Mesh(new THREE.TorusGeometry(r * 1.08, 0.02, 8, 18), darkGold));
    bezel.position.set(x, y, z - 0.008);
    group.add(bezel);
    const collet = cast(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 1.25, 0.05, 10), goldMat));
    collet.rotation.x = Math.PI / 2;
    collet.position.set(x, y, z - 0.035);
    group.add(collet);
  });
  compactWeaponGroup(group);
  return { group, gemMats, goldMat };
}

export interface RepulsorModel {
  group: THREE.Group;
  palm: THREE.Mesh;
  palmMat: THREE.MeshBasicMaterial;
  palmGlow: THREE.Sprite;
  stripMat: THREE.MeshStandardMaterial;
}

/**
 * Repulsor arm cannon. Uses the CC0 Kenney "blaster-k" model (violet and gold
 * sci-fi blaster) mounted on the forearm, with a cyan emitter ring and glow.
 * Falls back to the procedural red/gold cannon if the model is missing.
 * Muzzle faces local -Y (toward the hand).
 */
export function createRepulsor(asset?: THREE.Group | null): RepulsorModel {
  const group = new THREE.Group();
  const gold = std('#e4ad4a', 0.26, 0.92, { map: metalTexture('#d3a14a') });
  const palmMat = new THREE.MeshBasicMaterial({ color: '#e6fbff', toneMapped: false });
  const stripMat = new THREE.MeshStandardMaterial({
    color: '#c4f6ff',
    emissive: '#58e6ff',
    emissiveIntensity: 2.3,
    roughness: 0.3,
    metalness: 0.2,
  });

  if (asset) {
    const model = cloneProp(asset);
    model.scale.setScalar(1.42);
    // Centre the blaster over the forearm cuff, muzzle toward -Y.
    model.position.set(0, -0.16, 0.02);
    model.rotation.x = -Math.PI / 2;
    group.add(model);
    // Emitter ring and lens at the muzzle.
    const muzzle = new THREE.Group();
    muzzle.position.set(0, -0.5, 0.02);
    group.add(muzzle);
    const bezel = cast(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.028, 8, 22), gold));
    bezel.rotation.x = Math.PI / 2;
    muzzle.add(bezel);
    const palm = new THREE.Mesh(new THREE.CircleGeometry(0.082, 24), palmMat);
    palm.rotation.x = Math.PI / 2;
    palm.position.y = -0.002;
    muzzle.add(palm);
    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 18), stripMat);
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = -0.004;
    muzzle.add(innerRing);
    const palmGlow = makeGlowSprite('#6fe8ff', 1.1, 0.75);
    palmGlow.position.set(0, -0.05, 0);
    muzzle.add(palmGlow);
    // Energy strip running along the top of the barrel.
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.02), stripMat);
    strip.position.set(0, -0.2, 0.235);
    group.add(strip);
    compactWeaponGroup(group, new Set<THREE.Object3D>([palm, palmGlow]));
    compactWeaponGroup(group, new Set<THREE.Object3D>([palm, palmGlow]));
  return { group, palm, palmMat, palmGlow, stripMat };
  }

  // Procedural fallback: red and gold forearm cannon.
  const red = std('#b32733', 0.32, 0.7, { map: metalTexture('#b32733') });
  const darkRed = std('#74161f', 0.42, 0.65);
  const cuff = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.18, 0.44, 12), red));
  cuff.position.y = -0.2;
  group.add(cuff);
  for (const y of [-0.03, -0.37]) {
    const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.028, 8, 16), gold));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  const topPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.32, 0.07), gold));
  topPlate.position.set(0, -0.2, 0.16);
  group.add(topPlate);
  const backPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 0.07), darkRed));
  backPlate.position.set(0, -0.2, -0.15);
  group.add(backPlate);
  for (const side of [-1, 1]) {
    const fin = cast(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.15), gold));
    fin.position.set(side * 0.17, -0.2, 0.02);
    group.add(fin);
    const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.05), stripMat);
    finTip.position.set(side * 0.17, -0.2, 0.1);
    group.add(finTip);
  }
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.24, 0.02), stripMat);
  strip.position.set(0, -0.2, 0.2);
  group.add(strip);
  const glove = cast(new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.23, 0.3), red));
  glove.position.set(0, -0.5, 0.02);
  group.add(glove);
  const gloveTop = cast(new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.085, 0.31), gold));
  gloveTop.position.set(0, -0.4, 0.02);
  group.add(gloveTop);
  for (let i = 0; i < 3; i++) {
    const finger = cast(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.14, 0.12), gold));
    finger.position.set(-0.088 + i * 0.088, -0.58, 0.14);
    group.add(finger);
  }
  const palm = new THREE.Mesh(new THREE.CircleGeometry(0.1, 24), palmMat);
  palm.rotation.x = -Math.PI / 2;
  palm.position.set(0, -0.355, 0.02);
  group.add(palm);
  const palmBezel = cast(new THREE.Mesh(new THREE.TorusGeometry(0.114, 0.028, 8, 20), gold));
  palmBezel.rotation.x = Math.PI / 2;
  palmBezel.position.set(0, -0.35, 0.02);
  group.add(palmBezel);
  const innerRing = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.014, 6, 18), stripMat);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.position.set(0, -0.34, 0.02);
  group.add(innerRing);
  const palmGlow = makeGlowSprite('#6fe8ff', 0.9, 0.75);
  palmGlow.position.set(0, -0.31, 0.02);
  group.add(palmGlow);
  return { group, palm, palmMat, palmGlow, stripMat };
}

export interface SlingRingModel {
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  glow: THREE.Sprite;
  sparks: THREE.Group;
}

/**
 * Sling ring: a solid gold torus with an engraved rune band (luminous canvas
 * texture), studded bezel and orbiting spark motes.
 */
export function createSlingRing(): SlingRingModel {
  const group = new THREE.Group();
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#e9ae52',
    map: metalTexture('#e2a94e'),
    emissive: '#ff7a1f',
    emissiveIntensity: 2.0,
    roughness: 0.22,
    metalness: 0.9,
  });
  const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.036, 14, 40), ringMat));
  group.add(ring);
  const innerMat = std('#ffe2a0', 0.24, 0.92, { map: metalTexture('#f0c878') });
  const inner = cast(new THREE.Mesh(new THREE.TorusGeometry(0.136, 0.018, 10, 32), innerMat));
  inner.position.z = 0.022;
  group.add(inner);
  // Engraved rune band spanning the gap between the tori.
  const runeTex = runeRingTexture('#ffb347');
  const band = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.34),
    new THREE.MeshBasicMaterial({
      map: runeTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      side: THREE.DoubleSide,
    }),
  );
  band.position.z = 0.01;
  group.add(band);
  const studMat = std('#ffe2a0', 0.22, 0.92, { map: metalTexture('#f0c878') });
  const clawMat = std('#c98f37', 0.3, 0.9);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const stud = cast(new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), studMat));
    stud.position.set(Math.cos(a) * 0.185, Math.sin(a) * 0.185, 0.016);
    group.add(stud);
    const claw = cast(new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.07, 6), clawMat));
    claw.position.set(Math.cos(a) * 0.229, Math.sin(a) * 0.229, 0.01);
    claw.rotation.z = a - Math.PI / 2;
    group.add(claw);
  }
  const sparks = new THREE.Group();
  const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffe2a0', toneMapped: false });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), sparkMat);
    sparks.add(s);
  }
  group.add(sparks);
  const glow = makeGlowSprite('#ff8a3a', 1.0, 0.65);
  glow.position.z = 0.05;
  group.add(glow);
  compactWeaponGroup(group, new Set<THREE.Object3D>([glow]));
  return { group, ringMat, glow, sparks };
}


export interface StaffModel {
  group: THREE.Group;
  gemMat: THREE.MeshStandardMaterial;
  glow: THREE.Sprite;
  ring: THREE.Mesh;
}

/**
 * Healing staff: dark ash-wood shaft with leather grip, a curved gold claw cradle
 * around a teal gem, a hanging charm and a soft teal glow. About 1.5 m tall;
 * mounted upright in the right hand.
 */
export function createStaff(): StaffModel {
  const group = new THREE.Group();
  const wood = std('#3b2a1c', 0.72, 0.08, { map: woodTexture() });
  const gold = std('#d9a84a', 0.26, 0.92, { map: metalTexture('#e2b45a') });
  const leather = std('#22160f', 0.8, 0.1);
  const dark = std('#2a2118', 0.6, 0.3);
  // Shaft runs up the Y axis from the grip (y = 0) to the head (y = 1.18).
  const shaft = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.034, 1.2, 10), wood));
  shaft.position.y = 0.42;
  group.add(shaft);
  // Leather grip wrap with three gold bands.
  const grip = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.24, 10), leather));
  grip.position.y = 0.1;
  group.add(grip);
  for (const y of [-0.02, 0.1, 0.22]) {
    const band = cast(new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.009, 6, 14), gold));
    band.rotation.x = Math.PI / 2;
    band.position.y = y;
    group.add(band);
  }
  // Butt cap.
  const cap = cast(new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.1, 8), gold));
  cap.rotation.x = Math.PI;
  cap.position.y = -0.14;
  group.add(cap);
  // Head: flared collar, four curved claw prongs and a faceted teal gem.
  const collar = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.035, 0.08, 10), gold));
  collar.position.y = 1.04;
  group.add(collar);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const prong = cast(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.016, 6, 10, Math.PI * 0.95), gold));
    prong.position.set(Math.cos(a) * 0.02, 1.16, Math.sin(a) * 0.02);
    prong.rotation.y = -a + Math.PI / 2;
    prong.rotation.z = -0.35;
    group.add(prong);
  }
  const gemMat = new THREE.MeshStandardMaterial({
    color: '#59f0c0',
    emissive: '#2fe0a8',
    emissiveIntensity: 2.4,
    roughness: 0.12,
    metalness: 0.25,
    flatShading: true,
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), gemMat);
  gem.position.y = 1.19;
  gem.scale.set(0.85, 1.25, 0.85);
  group.add(gem);
  // Hanging charm: a small gold ring with a teal bead.
  const charmRing = cast(new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 6, 12), gold));
  charmRing.position.set(0.078, 0.96, 0);
  group.add(charmRing);
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), gemMat);
  bead.position.set(0.078, 0.9, 0);
  group.add(bead);
  // Faint ring at the base of the head.
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#7dffd8',
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.01, 6, 24), ringMat);
  ring.position.y = 1.19;
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const glow = makeGlowSprite('#4de3a8', 1.1, 0.7);
  glow.position.y = 1.19;
  group.add(glow);
  // A few dark metal studs along the top of the shaft for detail.
  for (const y of [0.62, 0.8]) {
    const stud = cast(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12), dark));
    stud.rotation.x = Math.PI / 2;
    stud.position.y = y;
    group.add(stud);
  }
  compactWeaponGroup(group, new Set<THREE.Object3D>([glow, ring]));
  return { group, gemMat, glow, ring };
}

/** Small amber crystal shard cluster used for zone decoration. */
export function createCrystalCluster(color: string, height: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.5,
    roughness: 0.2,
    metalness: 0.15,
    flatShading: true,
  });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.24, 6), std('#4c5470', 0.9, 0.1, { map: stoneTexture('#4c5470', 13) }));
  base.position.y = 0.12;
  g.add(base);
  const defs: [number, number, number, number, number][] = [
    [0, 0, 0, 1, 1],
    [0.42, 0.1, 0.12, 0.55, 0.8],
    [-0.36, 0.05, -0.2, 0.5, 0.72],
    [0.1, -0.3, 0.38, 0.42, 0.64],
    [-0.18, 0.28, -0.36, 0.36, 0.56],
  ];
  for (const [x, z, rz, hScale, wScale] of defs) {
    const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.6, 0), mat);
    shard.position.set(x, 0.3 + height * hScale * 0.5, z);
    shard.scale.set(wScale, height * hScale * 0.62, wScale);
    shard.rotation.z = rz;
    shard.rotation.y = x * 2;
    g.add(shard);
  }
  return g;
}
