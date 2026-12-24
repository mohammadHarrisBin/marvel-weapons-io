import * as THREE from 'three';
import { makeGlowSprite } from './fx';
import { ironTexture, metalTexture, shadowTexture, stoneTexture } from './textures';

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

// ---------------------------------------------------------------- Weapons

export interface MjolnirModel {
  group: THREE.Group;
  head: THREE.Group;
  glow: THREE.Sprite;
  glowMat: THREE.SpriteMaterial;
  runeMat: THREE.MeshStandardMaterial;
}

/** Storm hammer: leather-wrapped haft, gold collar and a rune-lit beveled head. Head toward local -Y. */
export function createMjolnir(): MjolnirModel {
  const group = new THREE.Group();
  const steel = std('#b9c4d6', 0.24, 0.95, { map: metalTexture('#b9c4d6') });
  const darkSteel = std('#4a5470', 0.38, 0.9, { map: ironTexture() });
  const gold = std('#dcae55', 0.26, 0.92, { map: metalTexture('#d3a14a') });
  const leather = std('#4a2f1c', 0.88, 0.04);
  const runeMat = new THREE.MeshStandardMaterial({
    color: '#bff1ff',
    emissive: '#63d8ff',
    emissiveIntensity: 2.6,
    roughness: 0.3,
    metalness: 0.2,
  });

  const handle = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.8, 10), leather));
  handle.position.y = -0.22;
  group.add(handle);
  for (const y of [0.05, -0.1, -0.27, -0.44]) {
    const wrap = cast(new THREE.Mesh(new THREE.TorusGeometry(0.066, 0.02, 6, 12), darkSteel));
    wrap.rotation.x = Math.PI / 2;
    wrap.position.y = y;
    group.add(wrap);
  }
  const pommel = cast(new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), gold));
  pommel.position.y = 0.19;
  group.add(pommel);
  const pommelLoop = cast(new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 14), gold));
  pommelLoop.position.y = 0.29;
  group.add(pommelLoop);
  // Leather wrist strap
  const strap = cast(new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 6, 14), leather));
  strap.position.set(0.05, 0.17, 0.02);
  strap.rotation.z = 0.5;
  group.add(strap);
  const guard = cast(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.2), gold));
  guard.position.y = -0.5;
  group.add(guard);

  const head = new THREE.Group();
  head.position.y = -0.68;
  group.add(head);
  const block = cast(new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.38), steel));
  head.add(block);
  for (const side of [-1, 1]) {
    const cap = cast(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.44), darkSteel));
    cap.position.x = side * 0.29;
    head.add(cap);
    const band = cast(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.38, 0.42), gold));
    band.position.x = side * 0.21;
    head.add(band);
    const capStud = cast(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.1, 0.1), gold));
    capStud.position.set(side * 0.29, 0.0, 0.23);
    head.add(capStud);
  }
  const topPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.42), darkSteel));
  topPlate.position.y = 0.2;
  head.add(topPlate);
  const bottomPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.07, 0.42), darkSteel));
  bottomPlate.position.y = -0.2;
  head.add(bottomPlate);
  // Rune strips on both faces and the bevelled sides
  for (const side of [-1, 1]) {
    const rune = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.02), runeMat);
    rune.position.set(0, 0.03, side * 0.2);
    head.add(rune);
    const rune2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.24, 0.02), runeMat);
    rune2.position.set(0, 0.0, side * 0.198);
    head.add(rune2);
    const rune3 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.3), runeMat);
    rune3.position.set(side * 0.355, 0.03, 0);
    head.add(rune3);
  }
  const glow = makeGlowSprite('#62d7ff', 1.6, 0.55);
  glow.position.y = 0;
  head.add(glow);
  return { group, head, glow, glowMat: glow.material as THREE.SpriteMaterial, runeMat };
}

export interface ShieldModel {
  group: THREE.Group;
  rimMat: THREE.MeshStandardMaterial;
}

/** Round ricochet shield with rings, rivets and a raised star emblem. Face toward local +Z. */
export function createShield(): ShieldModel {
  const group = new THREE.Group();
  const crimson = std('#b3222f', 0.34, 0.62);
  const ivory = std('#efe8d8', 0.42, 0.42);
  const blue = std('#1e47a6', 0.32, 0.66);
  const rimMat = std('#d5dce8', 0.22, 0.95, { map: metalTexture('#c9d2e0') });
  const gold = std('#e2b45c', 0.28, 0.9, { map: metalTexture('#d3a14a') });

  const addDisc = (radius: number, thickness: number, z: number, material: THREE.Material, segs = 40): THREE.Mesh => {
    const m = cast(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, segs), material));
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    group.add(m);
    return m;
  };

  addDisc(0.69, 0.075, 0.0, crimson);
  addDisc(0.575, 0.03, 0.048, ivory);
  addDisc(0.455, 0.03, 0.064, blue);
  addDisc(0.36, 0.02, 0.082, gold);

  // Five-point star emblem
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
  const starGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 });
  const starMat = std('#f4efe1', 0.38, 0.5);
  const star = cast(new THREE.Mesh(starGeo, starMat));
  star.position.z = 0.09;
  group.add(star);

  const rim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.048, 10, 44), rimMat));
  rim.position.z = 0.012;
  group.add(rim);
  // Rivets around the rim
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), gold);
    rivet.position.set(Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.075);
    group.add(rivet);
  }
  // Back strap (visible when blocking)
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

/** Oversized golden gauntlet with six glowing stones. Attach to the right forearm group. */
export function createGauntlet(): GauntletModel {
  const group = new THREE.Group();
  const goldMat = std('#d3a14a', 0.26, 0.95, { map: metalTexture('#d3a14a') });
  const goldBright = std('#efc66d', 0.22, 0.95, { map: metalTexture('#efc66d') });
  const darkGold = std('#8a6426', 0.4, 0.9, { map: ironTexture() });
  const gemMats: THREE.MeshStandardMaterial[] = [];
  const gemColors = ['#a45bff', '#3f7bff', '#ff3d3d', '#ff9a2e', '#39e07a', '#ffe14a'];
  const gemPositions: [number, number, number, number][] = [
    [0, -0.12, 0.18, 0.07],
    [-0.11, -0.23, 0.16, 0.058],
    [0.11, -0.23, 0.16, 0.058],
    [0, -0.34, 0.175, 0.058],
    [-0.12, -0.49, 0.2, 0.058],
    [0.12, -0.49, 0.2, 0.058],
  ];

  // Forearm cuff with layered plates
  const cuff = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.21, 0.46, 12), goldMat));
  cuff.position.y = -0.2;
  group.add(cuff);
  for (const y of [0, -0.17, -0.39]) {
    const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(y === -0.39 ? 0.21 : 0.185, 0.03, 8, 18), y === -0.17 ? goldBright : darkGold));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  for (const side of [-1, 1]) {
    const plate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.34, 0.22), goldBright));
    plate.position.set(side * 0.17, -0.2, 0.03);
    plate.rotation.z = side * 0.12;
    group.add(plate);
  }
  // Fist, knuckle guard and fingers
  const fist = cast(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.31, 0.36), goldBright));
  fist.position.set(0, -0.5, 0.02);
  group.add(fist);
  const knuckleGuard = cast(new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.1, 0.38), goldMat));
  knuckleGuard.position.set(0, -0.36, 0.03);
  group.add(knuckleGuard);
  for (let i = 0; i < 4; i++) {
    const knuckle = cast(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.1), goldBright));
    knuckle.position.set(-0.13 + i * 0.087, -0.58, 0.21);
    group.add(knuckle);
  }
  const thumb = cast(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.21), goldMat));
  thumb.position.set(0.21, -0.43, 0.08);
  thumb.rotation.z = -0.25;
  group.add(thumb);

  // Six infinity stones with bezels and a soft glow
  gemPositions.forEach(([x, y, z, r], i) => {
    const mat = new THREE.MeshStandardMaterial({
      color: gemColors[i],
      emissive: gemColors[i],
      emissiveIntensity: 2.1,
      roughness: 0.12,
      metalness: 0.15,
    });
    gemMats.push(mat);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    gem.position.set(x, y, z);
    group.add(gem);
    const bezel = cast(new THREE.Mesh(new THREE.TorusGeometry(r + 0.02, 0.018, 6, 14), darkGold));
    bezel.position.set(x, y, z + 0.006);
    group.add(bezel);
  });
  return { group, gemMats, goldMat };
}

export interface RepulsorModel {
  group: THREE.Group;
  palm: THREE.Mesh;
  palmMat: THREE.MeshBasicMaterial;
  palmGlow: THREE.Sprite;
  stripMat: THREE.MeshStandardMaterial;
}

/** Red and gold forearm cannon with a glowing palm emitter. */
export function createRepulsor(): RepulsorModel {
  const group = new THREE.Group();
  const red = std('#b32733', 0.32, 0.7, { map: metalTexture('#b32733') });
  const darkRed = std('#74161f', 0.42, 0.65);
  const gold = std('#e4ad4a', 0.26, 0.92, { map: metalTexture('#d3a14a') });
  const palmMat = new THREE.MeshBasicMaterial({ color: '#e6fbff', toneMapped: false });
  const stripMat = new THREE.MeshStandardMaterial({
    color: '#c4f6ff',
    emissive: '#58e6ff',
    emissiveIntensity: 2.3,
    roughness: 0.3,
    metalness: 0.2,
  });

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
    const finTip = cast(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.05), stripMat));
    finTip.position.set(side * 0.17, -0.2, 0.1);
    group.add(finTip);
  }
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.24, 0.02), stripMat);
  strip.position.set(0, -0.2, 0.2);
  group.add(strip);

  // Glove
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

  // Palm emitter faces local +Y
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

/** Golden sling ring with two bands, studs and orbiting spark motes. */
export function createSlingRing(): SlingRingModel {
  const group = new THREE.Group();
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#e9ae52',
    emissive: '#ff7a1f',
    emissiveIntensity: 2.0,
    roughness: 0.22,
    metalness: 0.9,
  });
  const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.038, 10, 28), ringMat));
  group.add(ring);
  const ring2 = cast(new THREE.Mesh(new THREE.TorusGeometry(0.132, 0.02, 8, 24), ringMat));
  ring2.position.z = 0.03;
  group.add(ring2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const stud = cast(new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 8), std('#ffe2a0', 0.25, 0.9)));
    stud.position.set(Math.cos(a) * 0.175, Math.sin(a) * 0.175, 0.02);
    group.add(stud);
  }
  const sparks = new THREE.Group();
  const sparkMat = new THREE.MeshBasicMaterial({ color: '#ffe2a0', toneMapped: false });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), sparkMat);
    sparks.add(s);
  }
  group.add(sparks);
  const glow = makeGlowSprite('#ff8a3a', 1.0, 0.65);
  glow.position.z = 0.05;
  group.add(glow);
  return { group, ringMat, glow, sparks };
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
