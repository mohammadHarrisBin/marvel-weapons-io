import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { PlayerPalette } from './props';

/**
 * Fighter outfit built in code from real geometry and PBR materials:
 * black chest rig with round metal plates, shoulder plates, buckles, collar,
 * quilted sleeves, belt with pouches, trousers, boots and an optional red cape.
 *
 * Parts are authored in the rest pose of the CC0 base body (Quaternius Universal
 * Base Characters: T-pose, facing -Z, metres) and then pinned to the rig bones by
 * HeroRig, so they follow every animation.
 */

export type ArmourLook = 'plates' | 'cape' | 'quilted';

export interface ArmourInput {
  bones: Map<string, THREE.Object3D>;
  look: ArmourLook;
  palette: PlayerPalette;
  envMap: THREE.Texture | null;
}

export interface ArmourResult {
  group: THREE.Group | null;
  materials: THREE.MeshStandardMaterial[];
  cape: { mesh: THREE.Mesh } | null;
}

// ------------------------------------------------------------ Procedural maps

function quiltBump(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 128, 128);
  // Diamond quilting: soft raised pillows with dark seams.
  for (let i = -2; i < 6; i++) {
    for (let j = -2; j < 6; j++) {
      const cx = i * 32 + (j % 2 ? 16 : 0);
      const cy = j * 32;
      const grad = g.createRadialGradient(cx, cy, 1, cx, cy, 17);
      grad.addColorStop(0, '#e8e8e8');
      grad.addColorStop(0.7, '#9a9a9a');
      grad.addColorStop(1, '#2a2a2a');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(cx, cy, 17, 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

function leatherBump(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 420; i++) {
    const v = 90 + Math.floor(Math.random() * 80);
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function clothBump(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#808080';
  g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 4) {
    g.fillStyle = 'rgba(200,200,200,0.35)';
    g.fillRect(x, 0, 1, 128);
    g.fillStyle = 'rgba(40,40,40,0.25)';
    g.fillRect(x + 2, 0, 1, 128);
  }
  // Soft folds from top to bottom.
  for (let i = 0; i < 9; i++) {
    const x0 = 8 + i * 14;
    const grad = g.createLinearGradient(x0 - 6, 0, x0 + 6, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, `${i % 2 ? 'rgba(30,30,30,0.35)' : 'rgba(235,235,235,0.3)'}`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(x0 - 6, 0, 12, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

// ------------------------------------------------------------ Geometry helpers

type Geo = THREE.BufferGeometry;

function placed(geo: Geo, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): Geo {
  const g = geo.clone();
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  g.applyMatrix4(m);
  return g;
}

function merge(list: Geo[]): Geo {
  const clean = list.map((g) => g.toNonIndexed());
  const out = mergeGeometries(clean, false);
  for (const g of clean) g.dispose();
  return out ?? new THREE.BufferGeometry();
}

function box(w: number, h: number, d: number): Geo {
  return new THREE.BoxGeometry(w, h, d);
}

function cyl(rt: number, rb: number, h: number, seg = 12, open = false): Geo {
  return new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
}

function sphere(r: number, ws = 12, hs = 8, phiLen = Math.PI * 2, thetaLen = Math.PI): Geo {
  return new THREE.SphereGeometry(r, ws, hs, 0, phiLen, 0, thetaLen);
}

// ------------------------------------------------------------ Outfit builder

export function buildArmour(input: ArmourInput): ArmourResult {
  const { bones, look, palette, envMap } = input;
  const group = new THREE.Group();
  group.name = 'armour';
  const materials: THREE.MeshStandardMaterial[] = [];
  const made: THREE.MeshStandardMaterial[] = [];

  // Environment reflection is reserved for metal (cheap on phones, and it is the only
  // place the reflection reads clearly). Cloth, leather and quilt stay plain PBR.
  const env = (m: THREE.MeshStandardMaterial, strength: number): THREE.MeshStandardMaterial => {
    if (envMap && strength > 0) {
      m.envMap = envMap;
      m.envMapIntensity = strength;
    }
    materials.push(m);
    return m;
  };

  const trimColor = new THREE.Color('#c99a3e').lerp(new THREE.Color(palette.accent), look === 'cape' ? 0.15 : 0.45);
  const metal = env(new THREE.MeshStandardMaterial({ color: '#3a3f47', metalness: 0.85, roughness: 0.42 }), 0.8);
  const metalLight = env(new THREE.MeshStandardMaterial({ color: '#8f959c', metalness: 0.95, roughness: 0.28 }), 1.0);
  const trim = env(new THREE.MeshStandardMaterial({ color: trimColor, metalness: 0.9, roughness: 0.3 }), 0.9);
  const vest = env(new THREE.MeshStandardMaterial({ color: '#121418', metalness: 0.1, roughness: 0.66, bumpMap: leatherBump(), bumpScale: 0.6 }), 0);
  const quilt = env(new THREE.MeshStandardMaterial({ color: '#191c22', metalness: 0.05, roughness: 0.86, bumpMap: quiltBump(), bumpScale: 1.4 }), 0);
  const leather = env(new THREE.MeshStandardMaterial({ color: '#2c1d13', metalness: 0.05, roughness: 0.72, bumpMap: leatherBump(), bumpScale: 0.9 }), 0);
  const cloth = env(new THREE.MeshStandardMaterial({ color: '#8c1420', metalness: 0.0, roughness: 0.9, bumpMap: clothBump(), bumpScale: 1.6, side: THREE.DoubleSide }), 0);
  const trouser = env(new THREE.MeshStandardMaterial({ color: '#20242b', metalness: 0.0, roughness: 0.88, bumpMap: clothBump(), bumpScale: 0.7 }), 0);
  const boot = env(new THREE.MeshStandardMaterial({ color: '#101216', metalness: 0.08, roughness: 0.55, bumpMap: leatherBump(), bumpScale: 0.8 }), 0);

  /** Build one part from a list of geometries, pin it to a bone and add it to the outfit. */
  const addPart = (boneName: string, mat: THREE.MeshStandardMaterial, geos: Geo[], name: string): THREE.Mesh | null => {
    const bone = bones.get(boneName);
    if (!bone || geos.length === 0) return null;
    const geometry = merge(geos);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    const world = new THREE.Matrix4();
    const inv = bone.matrixWorld.clone().invert();
    world.copy(inv);
    mesh.matrix.copy(world);
    mesh.matrixAutoUpdate = false;
    bone.add(mesh);
    group.add(new THREE.Object3D()); // keep the group non-empty for quick checks
    // Track the material once per mesh so flash effects cover the outfit.
    if (!made.includes(mat)) made.push(mat);
    return mesh;
  };

  // ---- Chest rig: tunic vest, six round plates, straps, buckles and a collar (spine_03).
  {
    const parts: Geo[] = [];
    // Fitted tunic from the hips up to the collar, thick enough that no skin pokes through.
    parts.push(placed(cyl(0.232, 0.214, 0.5, 20, true), 0, 1.245, 0.0, 0, 0, 0, 1, 1, 0.7));
    // Thick chest layer over the ribs.
    parts.push(placed(cyl(0.242, 0.224, 0.22, 20, true), 0, 1.365, 0.0, 0, 0, 0, 1, 1, 0.72));
    // Shoulder yoke.
    parts.push(placed(box(0.42, 0.075, 0.26), 0, 1.485, 0.0, 0.06));
    // Straps over both shoulders with buckles.
    for (const sx of [-1, 1]) {
      parts.push(placed(box(0.07, 0.03, 0.32), sx * 0.125, 1.515, 0.0, 0.1));
      parts.push(placed(box(0.08, 0.055, 0.028), sx * 0.125, 1.45, 0.13));
      // Front seam straps.
      parts.push(placed(box(0.032, 0.4, 0.02), sx * 0.19, 1.26, 0.085, 0, -sx * 0.62, 0));
    }
    addPart('spine_03', vest, parts, 'vest');
    // Under-tunic pinned to the middle spine so no skin shows when the torso bends.
    addPart(
      'spine_02',
      quilt,
      [
        placed(cyl(0.228, 0.236, 0.42, 20, true), 0, 1.17, 0.0, 0, 0, 0, 1, 1, 0.7),
        placed(cyl(0.214, 0.222, 0.16, 20, true), 0, 1.44, 0.0, 0, 0, 0, 1, 1, 0.7),
      ],
      'undertunic',
    );

    // Round metal plates on the chest: three on each side, sitting proud of the vest.
    const plates: Geo[] = [];
    const rows = [1.405, 1.325, 1.245];
    for (const sx of [-1, 1]) {
      for (let r = 0; r < rows.length; r++) {
        const y = rows[r];
        const x = sx * (0.092 + (r === 1 ? 0.014 : 0));
        const z = 0.188 - (r === 2 ? 0.006 : 0);
        plates.push(placed(cyl(0.055, 0.055, 0.024, 14), x, y, z, Math.PI / 2, -sx * 0.2, 0));
        plates.push(placed(cyl(0.028, 0.032, 0.03, 12), x, y, z + 0.004, Math.PI / 2, -sx * 0.2, 0));
      }
    }
    addPart('spine_03', metalLight, plates, 'chest-plates');

    // Trim rings around each plate and the collar for a finer metal frame.
    const rings: Geo[] = [];
    for (const sx of [-1, 1]) {
      for (let r = 0; r < rows.length; r++) {
        const y = rows[r];
        const x = sx * (0.092 + (r === 1 ? 0.014 : 0));
        rings.push(placed(new THREE.TorusGeometry(0.057, 0.009, 6, 16), x, y, 0.2, -sx * 0.2, 0, 0));
      }
    }
    rings.push(placed(new THREE.TorusGeometry(0.092, 0.016, 6, 18), 0, 1.51, 0.0, Math.PI / 2 + 0.12));
    addPart('spine_03', trim, rings, 'chest-trim');
  }

  // ---- Shoulder plates (upper arms): domed caps with a raised rim.
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    const caps: Geo[] = [];
    caps.push(placed(sphere(0.118, 12, 8, Math.PI * 2, Math.PI * 0.52), sx * 0.232, 1.478, 0.05, -0.1, 0, sx * -0.3, 1.18, 0.8, 1.05));
    caps.push(placed(sphere(0.126, 12, 4, Math.PI * 2, Math.PI * 0.18), sx * 0.242, 1.496, 0.05, -0.1, 0, sx * -0.3, 1.12, 0.8, 1.02));
    addPart(`upperarm_${side}`, metal, caps, `shoulder-${side}`);
    const rim: Geo[] = [];
    rim.push(placed(new THREE.TorusGeometry(0.122, 0.012, 6, 18), sx * 0.234, 1.474, 0.13, Math.PI / 2, 0, sx * 0.3, 1.14, 0.84, 1.02));
    addPart(`upperarm_${side}`, trim, rim, `shoulder-rim-${side}`);
  }

  // ---- Quilted sleeves (upper arms) and leather bracers (forearms).
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    addPart(
      `upperarm_${side}`,
      quilt,
      [placed(cyl(0.078, 0.068, 0.34, 12), sx * 0.33, 1.455, -0.066, 0, 0, Math.PI / 2)],
      `sleeve-${side}`,
    );
    addPart(
      `lowerarm_${side}`,
      look === 'quilted' ? leather : quilt,
      [placed(cyl(0.068, 0.056, 0.3, 12), sx * 0.585, 1.455, -0.07, 0, 0, Math.PI / 2)],
      `bracer-${side}`,
    );
  }

  // ---- Belt, buckle and pouches (pelvis).
  {
    const belt: Geo[] = [];
    belt.push(placed(cyl(0.262, 0.262, 0.09, 20), 0, 0.965, -0.025, 0, 0, 0, 1, 1, 0.74));
    // Tunic skirt over the hips down to the top of the thighs.
    belt.push(placed(cyl(0.226, 0.25, 0.2, 20, true), 0, 1.085, -0.02, 0, 0, 0, 1, 1, 0.74));
    for (const sx of [-1, 1]) {
      belt.push(placed(box(0.105, 0.12, 0.07), sx * 0.195, 0.915, 0.105, 0, -sx * 0.55, 0));
    }
    addPart('pelvis', leather, belt, 'belt');
    const buckle: Geo[] = [];
    buckle.push(placed(box(0.08, 0.075, 0.028), 0, 0.965, 0.2));
    for (const sx of [-1, 1]) buckle.push(placed(box(0.075, 0.032, 0.026), sx * 0.195, 0.975, 0.16, 0, -sx * 0.55, 0));
    addPart('pelvis', trim, buckle, 'buckle');
  }

  // ---- Trousers (thighs) and tall boots (calves + feet).
  for (const side of ['l', 'r']) {
    const sx = side === 'l' ? 1 : -1;
    addPart(
      `thigh_${side}`,
      trouser,
      [placed(cyl(0.14, 0.112, 0.46, 12), sx * 0.112, 0.765, -0.036, 0, 0, 0, 1, 1, 0.98)],
      `trouser-${side}`,
    );
    const boots: Geo[] = [];
    boots.push(placed(cyl(0.1, 0.072, 0.5, 12), sx * 0.114, 0.29, -0.036, 0, 0, 0, 1, 1, 1));
    boots.push(placed(cyl(0.108, 0.108, 0.055, 12), sx * 0.114, 0.535, -0.036));
    boots.push(placed(box(0.14, 0.14, 0.52), sx * 0.114, 0.07, 0.17));
    boots.push(placed(cyl(0.11, 0.102, 0.12, 12), sx * 0.114, 0.11, -0.036, 0, 0, 0, 1, 1, 1.15));
    addPart(`calf_${side}`, boot, boots, `boot-${side}`);
  }

  // ---- Red cape for the 'cape' look (spine_03): draped cloth with a gold clasp.
  let cape: { mesh: THREE.Mesh } | null = null;
  if (look === 'cape') {
    const capeGeo = new THREE.PlaneGeometry(0.52, 1.06, 6, 8);
    const pos = capeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i); // +0.53 at the shoulders, -0.53 at the hem
      const down = 0.53 - y; // 0 at the top, 1.06 at the hem
      pos.setX(i, x * (1 + down * 0.34));
      pos.setZ(i, -(down * down * 0.2 + Math.sin(x * 9) * 0.016 * down));
    }
    // Move the shoulder line to the origin so the sway rotation pivots at the collar.
    capeGeo.translate(0, -0.53, 0);
    capeGeo.computeVertexNormals();
    const capeMesh = new THREE.Mesh(capeGeo, cloth);
    capeMesh.name = 'cape';
    capeMesh.frustumCulled = false;
    const pivot = new THREE.Group();
    pivot.position.set(0, 1.5, -0.13);
    pivot.updateMatrix();
    pivot.add(capeMesh);
    const sp = bones.get('spine_03');
    if (sp) {
      const inv = sp.matrixWorld.clone().invert();
      pivot.matrix.copy(inv).multiply(pivot.matrix);
      pivot.matrixAutoUpdate = false;
      sp.add(pivot);
      cape = { mesh: capeMesh };
    }
    // Gold clasp holding the cape at the collar.
    const clasp: Geo[] = [];
    clasp.push(placed(cyl(0.036, 0.036, 0.022, 12), 0, 1.5, 0.1, Math.PI / 2 - 0.1, 0, 0));
    for (const sx of [-1, 1]) clasp.push(placed(box(0.05, 0.022, 0.022), sx * 0.07, 1.5, -0.095, 0, sx * 0.35, 0));
    // The pivot is added by reference; only the mesh is exposed for sway, so the clasp joins the trim-less buckle set.
    addPart('spine_03', trim, clasp, 'cape-clasp');
  }

  return { group: group.children.length ? group : null, materials: made, cape };
}
