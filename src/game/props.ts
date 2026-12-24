import * as THREE from 'three';
import { makeGlowSprite } from './fx';

function std(color: THREE.ColorRepresentation, roughness = 0.6, metalness = 0.2, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function cast(mesh: THREE.Mesh, shadow = true): THREE.Mesh {
  mesh.castShadow = shadow;
  mesh.receiveShadow = false;
  return mesh;
}

// ---------------------------------------------------------------- Player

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
  chestCore: THREE.Mesh;
  chestMat: THREE.MeshStandardMaterial;
  chestGlow: THREE.Sprite;
}

/** Original stylised arena fighter, built from primitives. Faces +Z locally. */
export function createPlayerModel(): PlayerModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const dark = std('#141a2b', 0.7, 0.25);
  const cloth = std('#1c2338', 0.85, 0.05);
  const crimson = std('#7d1824', 0.5, 0.28);
  const crimsonBright = std('#a6222f', 0.42, 0.35);
  const gold = std('#c9973d', 0.32, 0.85);
  const skin = std('#c48c6b', 0.72, 0.05);
  const hair = std('#141018', 0.8, 0.1);

  // Legs and boots (pivots at the hip so walking players can swing their legs)
  const makeLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.19, 0.92, 0);
    body.add(pivot);
    const leg = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.11, 0.78, 10), cloth));
    leg.position.set(0, -0.37, 0);
    pivot.add(leg);
    const knee = cast(new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), dark));
    knee.position.set(0, -0.3, 0.07);
    knee.scale.set(1, 1.15, 0.8);
    pivot.add(knee);
    const boot = cast(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.38), dark));
    boot.position.set(0, -0.8, 0.05);
    pivot.add(boot);
    const bootBand = cast(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.055, 0.4), gold));
    bootBand.position.set(0, -0.685, 0.05);
    pivot.add(bootBand);
    return pivot;
  };
  const legL = makeLeg(1);
  const legR = makeLeg(-1);

  // Hips and belt
  const hips = cast(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.36), cloth));
  hips.position.set(0, 0.98, 0);
  body.add(hips);
  const belt = cast(new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.4), crimson));
  belt.position.set(0, 1.08, 0);
  body.add(belt);
  const buckle = cast(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.13, 0.05), gold));
  buckle.position.set(0, 1.08, 0.21);
  body.add(buckle);

  // Torso (pivot around the waist)
  const torso = new THREE.Group();
  torso.position.set(0, 1.4, 0);
  body.add(torso);

  const chest = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.72, 10), crimson));
  chest.scale.z = 0.72;
  torso.add(chest);
  const chestPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.34, 0.1), crimsonBright));
  chestPlate.position.set(0, 0.12, 0.23);
  torso.add(chestPlate);
  const sash = cast(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.045), gold));
  sash.position.set(0.02, 0.0, 0.285);
  sash.rotation.z = 0.62;
  torso.add(sash);
  const collar = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.16, 10), dark));
  collar.position.set(0, 0.4, 0);
  torso.add(collar);

  // Short split cape on the back
  const cape = cast(new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.98, 0.045), std('#2c0a13', 0.9, 0.02)), false);
  cape.position.set(0, -0.18, -0.24);
  cape.rotation.x = 0.12;
  torso.add(cape);
  const capeTrim = cast(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.07, 0.055), gold), false);
  capeTrim.position.set(0, -0.65, -0.305);
  capeTrim.rotation.x = 0.12;
  torso.add(capeTrim);

  // Arc reactor / chest medallion
  const chestMat = new THREE.MeshStandardMaterial({
    color: '#a9813a',
    emissive: '#ffb347',
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.7,
  });
  const chestCore = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.045, 20), chestMat);
  chestCore.rotation.x = Math.PI / 2;
  chestCore.position.set(0, 0.16, 0.29);
  torso.add(chestCore);
  const coreRing = cast(new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.026, 8, 24), gold), false);
  coreRing.position.set(0, 0.16, 0.305);
  torso.add(coreRing);
  const chestGlow = makeGlowSprite('#ffb347', 0.75, 0.0);
  chestGlow.position.set(0, 0.16, 0.36);
  torso.add(chestGlow);

  // Neck + head
  const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 10), skin));
  neck.position.set(0, 0.5, 0);
  torso.add(neck);

  const head = new THREE.Group();
  head.position.set(0, 0.78, 0);
  torso.add(head);
  const skull = cast(new THREE.Mesh(new THREE.SphereGeometry(0.235, 16, 14), skin));
  skull.scale.set(0.95, 1.06, 0.98);
  head.add(skull);
  const hairCap = cast(new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hair));
  hairCap.position.set(0, 0.035, -0.025);
  hairCap.rotation.x = -0.22;
  head.add(hairCap);
  const band = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.245, 0.245, 0.075, 16, 1, true), crimsonBright), false);
  band.position.set(0, 0.07, 0);
  head.add(band);
  for (const side of [-1, 1]) {
    const tail = cast(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.34, 0.04), crimsonBright), false);
    tail.position.set(side * 0.07, -0.1, -0.26);
    tail.rotation.x = 0.35;
    head.add(tail);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 8), new THREE.MeshBasicMaterial({ color: '#1b1216' }));
    eye.position.set(side * 0.082, 0.0, 0.215);
    head.add(eye);
  }
  const brow = cast(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.06), hair), false);
  brow.position.set(0, 0.1, 0.215);
  head.add(brow);

  // Arms. Negative X rotation lifts an arm forward (+Z). Right arm sits at local -X.
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.48, 0.25, 0);
    torso.add(arm);
    const shoulder = cast(new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 10), dark));
    shoulder.scale.set(1.08, 0.82, 1.0);
    arm.add(shoulder);
    const shoulderTrim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.028, 8, 16), gold), false);
    shoulderTrim.rotation.y = Math.PI / 2;
    shoulderTrim.position.set(side * 0.06, 0.0, 0);
    arm.add(shoulderTrim);
    const upper = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.095, 0.42, 10), crimson));
    upper.position.y = -0.21;
    arm.add(upper);

    const fore = new THREE.Group();
    fore.position.set(0, -0.42, 0);
    arm.add(fore);
    const foreMesh = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.085, 0.4, 10), dark));
    foreMesh.position.y = -0.2;
    fore.add(foreMesh);
    const bracer = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.1, 0.2, 10), std('#303a56', 0.45, 0.45)));
    bracer.position.y = -0.26;
    fore.add(bracer);
    const bracerRing = cast(new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.02, 6, 14), gold), false);
    bracerRing.rotation.x = Math.PI / 2;
    bracerRing.position.y = -0.17;
    fore.add(bracerRing);

    const hand = new THREE.Group();
    hand.position.set(0, -0.42, 0);
    fore.add(hand);
    const fist = cast(new THREE.Mesh(new THREE.SphereGeometry(0.108, 10, 8), std('#20273c', 0.55, 0.3)));
    fist.scale.set(0.95, 1.08, 1.0);
    hand.add(fist);

    return { arm, fore, hand };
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
    chestCore,
    chestMat,
    chestGlow,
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

/** Hammer with the head toward local -Y, so it extends from the gripping arm. */
export function createMjolnir(): MjolnirModel {
  const group = new THREE.Group();
  const steel = std('#8f99a8', 0.28, 0.95);
  const darkSteel = std('#3d4554', 0.38, 0.9);
  const gold = std('#c99b47', 0.32, 0.9);
  const leather = std('#3a2518', 0.85, 0.05);
  const runeMat = new THREE.MeshStandardMaterial({
    color: '#9fe8ff',
    emissive: '#63d8ff',
    emissiveIntensity: 2.4,
    roughness: 0.3,
    metalness: 0.2,
  });

  const handle = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.78, 10), leather));
  handle.position.y = -0.22;
  group.add(handle);
  for (const y of [0.05, -0.1, -0.27, -0.44]) {
    const wrap = cast(new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.018, 6, 12), darkSteel), false);
    wrap.rotation.x = Math.PI / 2;
    wrap.position.y = y;
    group.add(wrap);
  }
  const pommel = cast(new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8), gold));
  pommel.position.y = 0.18;
  group.add(pommel);
  const pommelLoop = cast(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.018, 6, 14), gold), false);
  pommelLoop.position.y = 0.27;
  group.add(pommelLoop);
  const guard = cast(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.16), gold));
  guard.position.y = -0.5;
  group.add(guard);

  const head = new THREE.Group();
  head.position.y = -0.66;
  group.add(head);
  const block = cast(new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.34, 0.36), steel));
  head.add(block);
  // Beveled caps and side plates
  for (const side of [-1, 1]) {
    const cap = cast(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.4), darkSteel));
    cap.position.x = side * 0.27;
    head.add(cap);
    const band = cast(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.36, 0.38), gold));
    band.position.x = side * 0.2;
    head.add(band);
  }
  const topPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.38), darkSteel));
  topPlate.position.y = 0.18;
  head.add(topPlate);
  const bottomPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.38), darkSteel));
  bottomPlate.position.y = -0.18;
  head.add(bottomPlate);
  // Glowing rune strips on the faces
  for (const side of [-1, 1]) {
    const rune = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.055, 0.02), runeMat);
    rune.position.set(0, 0.02, side * 0.19);
    head.add(rune);
    const rune2 = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.02), runeMat);
    rune2.position.set(0, 0.0, side * 0.187);
    head.add(rune2);
  }
  const glowMat = new THREE.SpriteMaterial({
    map: undefined,
    color: '#62d7ff',
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glow = makeGlowSprite('#62d7ff', 1.6, 0.55);
  glow.position.y = -0.68;
  head.add(glow);
  glowMat.dispose();

  return { group, head, glow, glowMat: glow.material as THREE.SpriteMaterial, runeMat };
}

export interface ShieldModel {
  group: THREE.Group;
  rimMat: THREE.MeshStandardMaterial;
}

/** Round ricochet shield, face toward local +Z. */
export function createShield(): ShieldModel {
  const group = new THREE.Group();
  const crimson = std('#a81f2b', 0.36, 0.62);
  const ivory = std('#ece6d8', 0.42, 0.42);
  const blue = std('#1c3f96', 0.34, 0.65);
  const rimMat = std('#b9c2cf', 0.24, 0.95);

  const addDisc = (radius: number, thickness: number, z: number, material: THREE.Material, segs = 44) => {
    const m = cast(new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, thickness, segs), material));
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    group.add(m);
    return m;
  };

  addDisc(0.69, 0.075, 0.0, crimson);
  addDisc(0.575, 0.03, 0.048, ivory);
  addDisc(0.455, 0.03, 0.064, blue);

  // Five-point star emblem
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? 0.3 : 0.123;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false });
  const starMat = std('#f1ecdf', 0.4, 0.45);
  const star = cast(new THREE.Mesh(starGeo, starMat));
  star.position.z = 0.075;
  group.add(star);

  const rim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.69, 0.042, 10, 48), rimMat));
  rim.position.z = 0.012;
  group.add(rim);

  // Back strap (visible when blocking)
  const strap = cast(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.62, 0.05), std('#3a2a20', 0.85, 0.05)), false);
  strap.position.z = -0.058;
  group.add(strap);

  return { group, rimMat };
}

export interface GauntletModel {
  group: THREE.Group;
  gemMats: THREE.MeshStandardMaterial[];
  goldMat: THREE.MeshStandardMaterial;
}

/** Oversized golden gauntlet. Attach to the right forearm group. */
export function createGauntlet(): GauntletModel {
  const group = new THREE.Group();
  const goldMat = std('#c9993f', 0.28, 0.95);
  const goldBright = std('#e4b85a', 0.24, 0.95);
  const darkGold = std('#8a6426', 0.4, 0.9);
  const gemMats: THREE.MeshStandardMaterial[] = [];
  const gemColors = ['#a45bff', '#3f7bff', '#ff3d3d', '#ff9a2e', '#39e07a', '#ffe14a'];
  const gemPositions: [number, number, number, number][] = [
    [0, -0.15, 0.175, 0.066],
    [-0.11, -0.25, 0.155, 0.055],
    [0.11, -0.25, 0.155, 0.055],
    [0, -0.35, 0.168, 0.055],
    [-0.115, -0.49, 0.192, 0.055],
    [0.115, -0.49, 0.192, 0.055],
  ];

  // Forearm cuff
  const cuff = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.46, 12), goldMat));
  cuff.position.y = -0.2;
  group.add(cuff);
  for (const y of [-0.0, -0.17, -0.39]) {
    const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(y === -0.39 ? 0.2 : 0.18, 0.028, 8, 18), y === -0.17 ? goldBright : darkGold), false);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  // Raised armor plates around the cuff
  for (const side of [-1, 1]) {
    const plate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.2), goldBright));
    plate.position.set(side * 0.16, -0.2, 0.04);
    plate.rotation.z = side * 0.12;
    group.add(plate);
  }
  // Fist
  const fist = cast(new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.3, 0.34), goldBright));
  fist.position.set(0, -0.49, 0.02);
  group.add(fist);
  const knuckleGuard = cast(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 0.36), goldMat));
  knuckleGuard.position.set(0, -0.36, 0.03);
  group.add(knuckleGuard);
  for (let i = 0; i < 4; i++) {
    const knuckle = cast(new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 0.09), goldBright));
    knuckle.position.set(-0.125 + i * 0.083, -0.56, 0.2);
    group.add(knuckle);
  }
  const thumb = cast(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.2), goldMat));
  thumb.position.set(0.2, -0.43, 0.08);
  thumb.rotation.z = -0.25;
  group.add(thumb);

  // Six infinity stones
  gemPositions.forEach(([x, y, z, r], i) => {
    const mat = new THREE.MeshStandardMaterial({
      color: gemColors[i],
      emissive: gemColors[i],
      emissiveIntensity: 2.0,
      roughness: 0.12,
      metalness: 0.15,
    });
    gemMats.push(mat);
    const gem = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    gem.position.set(x, y, z);
    group.add(gem);
    const bezel = cast(new THREE.Mesh(new THREE.TorusGeometry(r + 0.018, 0.016, 6, 14), darkGold), false);
    bezel.position.set(x, y, z + 0.005);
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
  const red = std('#a9212c', 0.34, 0.7);
  const darkRed = std('#6e141e', 0.42, 0.65);
  const gold = std('#dc9f35', 0.28, 0.9);
  const palmMat = new THREE.MeshBasicMaterial({ color: '#d6f8ff', toneMapped: false });
  const stripMat = new THREE.MeshStandardMaterial({
    color: '#bdf4ff',
    emissive: '#58e6ff',
    emissiveIntensity: 2.2,
    roughness: 0.3,
    metalness: 0.2,
  });

  const cuff = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.17, 0.42, 12), red));
  cuff.position.y = -0.2;
  group.add(cuff);
  for (const y of [-0.04, -0.36]) {
    const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.025, 8, 16), gold), false);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = y;
    group.add(ring);
  }
  const topPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.3, 0.06), gold));
  topPlate.position.set(0, -0.2, 0.155);
  group.add(topPlate);
  const backPlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.28, 0.06), darkRed));
  backPlate.position.set(0, -0.2, -0.14);
  group.add(backPlate);
  for (const side of [-1, 1]) {
    const fin = cast(new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.26, 0.13), gold));
    fin.position.set(side * 0.165, -0.2, 0.02);
    group.add(fin);
  }
  // Emitter strip
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.22, 0.018), stripMat);
  strip.position.set(0, -0.2, 0.19);
  group.add(strip);

  // Glove
  const glove = cast(new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.22, 0.29), red));
  glove.position.set(0, -0.495, 0.02);
  group.add(glove);
  const gloveTop = cast(new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.08, 0.3), gold));
  gloveTop.position.set(0, -0.4, 0.02);
  group.add(gloveTop);
  for (let i = 0; i < 3; i++) {
    const finger = cast(new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.13, 0.11), gold));
    finger.position.set(-0.085 + i * 0.085, -0.57, 0.13);
    group.add(finger);
  }

  // Palm emitter faces local +Y, which points along the raised arm's forward line.
  const palm = new THREE.Mesh(new THREE.CircleGeometry(0.095, 24), palmMat);
  palm.rotation.x = -Math.PI / 2;
  palm.position.set(0, -0.357, 0.02);
  group.add(palm);
  const palmBezel = cast(new THREE.Mesh(new THREE.TorusGeometry(0.108, 0.026, 8, 20), gold), false);
  palmBezel.rotation.x = Math.PI / 2;
  palmBezel.position.set(0, -0.352, 0.02);
  group.add(palmBezel);
  const palmGlow = makeGlowSprite('#6fe8ff', 0.9, 0.75);
  palmGlow.position.set(0, -0.31, 0.02);
  group.add(palmGlow);

  return { group, palm, palmMat, palmGlow, stripMat };
}

export interface SlingRingModel {
  group: THREE.Group;
  ringMat: THREE.MeshStandardMaterial;
  glow: THREE.Sprite;
}

export function createSlingRing(): SlingRingModel {
  const group = new THREE.Group();
  const ringMat = new THREE.MeshStandardMaterial({
    color: '#e3a64a',
    emissive: '#ff7a1f',
    emissiveIntensity: 1.8,
    roughness: 0.22,
    metalness: 0.9,
  });
  const ring = cast(new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.035, 10, 28), ringMat), false);
  group.add(ring);
  const ring2 = cast(new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 24), ringMat), false);
  ring2.position.z = 0.028;
  group.add(ring2);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const stud = cast(new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), std('#ffe2a0', 0.25, 0.9)), false);
    stud.position.set(Math.cos(a) * 0.165, Math.sin(a) * 0.165, 0.02);
    group.add(stud);
  }
  const glow = makeGlowSprite('#ff8a3a', 0.95, 0.65);
  glow.position.z = 0.05;
  group.add(glow);
  return { group, ringMat, glow };
}

// ---------------------------------------------------------------- Targets

export interface TargetModel {
  root: THREE.Group;
  body: THREE.Group;
  flashMats: THREE.MeshStandardMaterial[];
  eyeMat: THREE.MeshStandardMaterial;
  ringGlowMat: THREE.MeshBasicMaterial;
}

/** Cross-shaped training dummy. Front (bullseye) faces +Z. */
export function createTargetModel(): TargetModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const burlap = std('#a38b66', 0.92, 0.04);
  const burlapDark = std('#7f6a4d', 0.92, 0.03);
  const steel = std('#474b59', 0.4, 0.7);
  const iron = std('#2a2c37', 0.5, 0.75);
  const leather = std('#35231d', 0.86, 0.08);
  const wood = std('#4a3122', 0.9, 0.05);
  const gold = std('#c8983d', 0.36, 0.85);
  const flashMats = [burlap, burlapDark, steel, iron, leather, wood].filter(
    (m, i, arr) => arr.indexOf(m) === i && m !== gold,
  );

  // Base and post
  const base = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.56, 0.18, 18), iron));
  base.position.y = 0.09;
  body.add(base);
  const baseTrim = cast(new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.04, 8, 22), gold), false);
  baseTrim.rotation.x = Math.PI / 2;
  baseTrim.position.y = 0.05;
  body.add(baseTrim);
  const post = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.17, 1.0, 10), wood));
  post.position.y = 0.65;
  body.add(post);
  for (const y of [0.45, 0.86]) {
    const strap = cast(new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.03, 6, 14), leather), false);
    strap.rotation.x = Math.PI / 2;
    strap.position.y = y;
    body.add(strap);
  }

  // Torso
  const torso = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.43, 0.96, 14), burlap));
  torso.position.y = 1.62;
  torso.scale.z = 0.84;
  body.add(torso);
  const bellyBand = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.425, 0.44, 0.1, 14), leather));
  bellyBand.position.y = 1.25;
  bellyBand.scale.z = 0.86;
  body.add(bellyBand);
  const buckle = cast(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.06), gold));
  buckle.position.set(0, 1.25, 0.39);
  body.add(buckle);
  const collar = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.28, 0.16, 12), leather));
  collar.position.y = 2.12;
  body.add(collar);

  // Bullseye on the front
  const bullseye = new THREE.Group();
  bullseye.position.set(0, 1.68, 0.352);
  body.add(bullseye);
  const rings: [number, string, number][] = [
    [0.31, '#efe6d0', 0.0],
    [0.245, '#b5212b', 0.014],
    [0.17, '#efe6d0', 0.028],
    [0.095, '#b5212b', 0.042],
    [0.035, '#ffcf5e', 0.056],
  ];
  rings.forEach(([r, color, z]) => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.55,
      metalness: 0.12,
      emissive: color === '#ffcf5e' ? '#ffb02e' : '#000000',
      emissiveIntensity: color === '#ffcf5e' ? 0.8 : 0,
      polygonOffset: true,
      polygonOffsetFactor: -z * 1000,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 28), mat);
    disc.position.z = z;
    bullseye.add(disc);
  });

  // Arms and shoulder plates
  const arms = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 1.54, 10), burlapDark));
  arms.rotation.z = Math.PI / 2;
  arms.position.y = 2.0;
  body.add(arms);
  for (const side of [-1, 1]) {
    const shoulder = cast(new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), steel));
    shoulder.scale.set(1.05, 0.72, 1.0);
    shoulder.position.set(side * 0.55, 2.04, 0);
    body.add(shoulder);
    const hand = cast(new THREE.Mesh(new THREE.SphereGeometry(0.115, 10, 8), leather));
    hand.position.set(side * 0.8, 2.0, 0);
    body.add(hand);
    const wrap = cast(new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.026, 6, 12), leather), false);
    wrap.rotation.y = Math.PI / 2;
    wrap.position.set(side * 0.68, 2.0, 0);
    body.add(wrap);
  }

  // Neck and head
  const neck = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.12, 0.14, 10), leather));
  neck.position.y = 2.25;
  body.add(neck);
  const head = cast(new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 14), burlap));
  head.position.y = 2.5;
  head.scale.set(1.0, 1.04, 0.96);
  body.add(head);
  const headBand = cast(new THREE.Mesh(new THREE.TorusGeometry(0.245, 0.036, 8, 20), leather), false);
  headBand.rotation.x = Math.PI / 2;
  headBand.position.y = 2.52;
  headBand.scale.set(1.0, 0.96, 1.0);
  body.add(headBand);
  const facePlate = cast(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.085, 0.07), steel));
  facePlate.position.set(0, 2.63, 0.2);
  body.add(facePlate);

  const eyeMat = new THREE.MeshStandardMaterial({
    color: '#ffb066',
    emissive: '#ff5a1f',
    emissiveIntensity: 2.6,
    roughness: 0.3,
  });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), eyeMat);
    eye.position.set(side * 0.088, 2.52, 0.222);
    body.add(eye);
  }

  // Small cloth tabard at the front bottom
  const tabard = cast(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.04), std('#8f1d28', 0.85, 0.05)), false);
  tabard.position.set(0, 1.02, 0.29);
  tabard.rotation.x = 0.08;
  body.add(tabard);

  // Glow marker under the base
  const ringGlowMat = new THREE.MeshBasicMaterial({
    color: '#ff6a2a',
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const ringGlow = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 36), ringGlowMat);
  ringGlow.rotation.x = -Math.PI / 2;
  ringGlow.position.y = 0.025;
  root.add(ringGlow);

  return { root, body, flashMats, eyeMat, ringGlowMat };
}
