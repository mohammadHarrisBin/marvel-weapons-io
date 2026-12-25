import * as THREE from 'three';
import balance from '../../shared/balance.json';
import { pointBlocked } from '../../shared/world.mjs';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glowTexture, makeGlowSprite } from './fx';
import {
  bannerTexture,
  ironTexture,
  metalTexture,
  runeRingTexture,
  shadowTexture,
  stoneTexture,
  woodTexture,
} from './textures';
import { createCrystalCluster } from './props';

const WORLD = 172; // ground plane size (world goes from -86 to 86)
const EDGE = 79.8; // boundary wall position
const ARENA_HALF = 76;
const OBS = balance.obstacles as { x: number; z: number; w: number; d: number; h: number; kind: string }[];

function std(
  color: THREE.ColorRepresentation,
  roughness = 0.8,
  metalness = 0.1,
  extra: Partial<THREE.MeshStandardMaterialParameters> = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function makeGroundTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S;
  const g = c.getContext('2d')!;
  const px = (x: number): number => ((x + WORLD / 2) / WORLD) * S;
  const pz = (z: number): number => ((z + WORLD / 2) / WORLD) * S;
  const u = (n: number): number => (n / WORLD) * S; // world units → pixels
  let seed = 1337;
  const rnd = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Base stone tiles: mid slate so the floor reads clearly on a phone outdoors
  g.fillStyle = '#2c3652';
  g.fillRect(0, 0, S, S);
  const cells = 12;
  const step = S / cells;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const shade = 58 + Math.floor(rnd() * 24);
      g.fillStyle = `rgb(${shade},${shade + 8},${shade + 28})`;
      const inset = 2;
      g.fillRect(col * step + inset, row * step + inset, step - inset * 2, step - inset * 2);
      g.fillStyle = 'rgba(255,255,255,0.09)';
      g.fillRect(col * step + inset, row * step + inset, step - inset * 2, 3);
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(col * step + inset, (row + 1) * step - 6, step - inset * 2, 3);
      for (let k = 0; k < 5; k++) {
        g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rnd() * 0.05})`;
        g.fillRect(col * step + rnd() * step, row * step + rnd() * step, 3 + rnd() * 18, 1 + rnd() * 4);
      }
    }
  }
  // Grime clouds and small cracks across the whole floor
  for (let i = 0; i < 46; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 20 + rnd() * 70;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(10,16,32,${0.1 + rnd() * 0.12})`);
    rg.addColorStop(1, 'rgba(10,16,32,0)');
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 60; i++) {
    let x = rnd() * S;
    let y = rnd() * S;
    g.strokeStyle = `rgba(8,12,24,${0.22 + rnd() * 0.25})`;
    g.lineWidth = 1 + rnd() * 1.6;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rnd() - 0.5) * 34;
      y += (rnd() - 0.2) * 26;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Fine speckle noise
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.08)';
    const s = 1 + rnd() * 1.6;
    g.fillRect(rnd() * S, rnd() * S, s, s);
  }

  // Lanes from the center plaza to each zone pad
  const zones: { x: number; z: number; color: string; glow: string }[] = [
    { x: 0, z: -58, color: 'rgba(110,214,255,', glow: '#70d6ff' }, // north: Asgard Spire
    { x: 56, z: 0, color: 'rgba(255,181,46,', glow: '#ffb52e' }, // east: Xandar Ruins
    { x: -56, z: 0, color: 'rgba(197,139,255,', glow: '#c58bff' }, // west: Vibranium Pit
    { x: 0, z: 58, color: 'rgba(255,138,58,', glow: '#ff8a3a' }, // south: Portal Bazaar
  ];
  for (const zone of zones) {
    const dx = zone.x;
    const dz = zone.z;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len;
    const nz = dx / len;
    const halfW = 3.6;
    const stripGrad = g.createLinearGradient(px(nx * halfW), pz(nz * halfW), px(-nx * halfW), pz(-nz * halfW));
    stripGrad.addColorStop(0, zone.color + '0.03)');
    stripGrad.addColorStop(0.5, zone.color + '0.22)');
    stripGrad.addColorStop(1, zone.color + '0.03)');
    g.fillStyle = stripGrad;
    g.beginPath();
    g.moveTo(px(nx * halfW), pz(nz * halfW));
    g.lineTo(px(dx + nx * halfW), pz(dz + nz * halfW));
    g.lineTo(px(dx - nx * halfW), pz(dz - nz * halfW));
    g.lineTo(px(-nx * halfW), pz(-nz * halfW));
    g.closePath();
    g.fill();

    // Zone pad: tinted circle, rings and a distinctive emblem
    const R = u(16);
    const cx = px(zone.x);
    const cz = pz(zone.z);
    const padGrad = g.createRadialGradient(cx, cz, R * 0.1, cx, cz, R);
    padGrad.addColorStop(0, zone.color + '0.44)');
    padGrad.addColorStop(0.65, zone.color + '0.2)');
    padGrad.addColorStop(1, zone.color + '0.03)');
    g.fillStyle = padGrad;
    g.beginPath();
    g.arc(cx, cz, R, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = zone.color + '0.6)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cz, R, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 1.5;
    g.strokeStyle = zone.color + '0.34)';
    g.beginPath();
    g.arc(cx, cz, R * 0.72, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([10, 12]);
    g.beginPath();
    g.arc(cx, cz, R * 0.86, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    g.strokeStyle = zone.color + '0.85)';
    g.lineWidth = 6;
    const e = u(6.5);
    g.beginPath();
    if (zone.z < 0) {
      g.moveTo(cx, cz - e);
      g.lineTo(cx + e, cz + e * 0.6);
      g.lineTo(cx, cz + e * 0.15);
      g.lineTo(cx - e, cz + e * 0.6);
      g.closePath();
    } else if (zone.x > 0) {
      g.rect(cx - e * 0.8, cz - e * 0.8, e * 1.6, e * 1.6);
    } else if (zone.x < 0) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const x = cx + Math.cos(a) * e;
        const y = cz + Math.sin(a) * e;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    } else {
      g.moveTo(cx, cz - e);
      g.lineTo(cx + e * 0.8, cz);
      g.lineTo(cx, cz + e);
      g.lineTo(cx - e * 0.8, cz);
      g.closePath();
    }
    g.stroke();
  }

  // Center plaza (The Forge): gold rings, spokes, rune ticks and glowing lava veins
  const cx = px(0);
  const cz = pz(0);
  const ringGold = 'rgba(255,206,110,';
  const ringGlow = g.createRadialGradient(cx, cz, u(1), cx, cz, u(20));
  ringGlow.addColorStop(0, ringGold + '0.46)');
  ringGlow.addColorStop(0.7, ringGold + '0.16)');
  ringGlow.addColorStop(1, ringGold + '0.02)');
  g.fillStyle = ringGlow;
  g.beginPath();
  g.arc(cx, cz, u(20), 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ringGold + '0.92)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(cx, cz, u(18.5), 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = ringGold + '0.6)';
  g.beginPath();
  g.arc(cx, cz, u(15), 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = ringGold + '0.44)';
  g.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * u(4.2), cz + Math.sin(a) * u(4.2));
    g.lineTo(cx + Math.cos(a) * u(17.6), cz + Math.sin(a) * u(17.6));
    g.stroke();
    // rune tick on the outer ring
    const tx = cx + Math.cos(a + 0.26) * u(18.5);
    const tz = cz + Math.sin(a + 0.26) * u(18.5);
    g.save();
    g.translate(tx, tz);
    g.rotate(a + 0.26);
    g.fillStyle = ringGold + '0.8)';
    g.fillRect(-3, -1.5, 6, 3);
    g.restore();
  }
  g.strokeStyle = ringGold + '0.75)';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cz, u(3.4), 0, Math.PI * 2);
  g.stroke();

  // Lava veins: glowing orange cracks spreading out from the forge
  g.save();
  g.lineCap = 'round';
  for (let i = 0; i < 11; i++) {
    const a0 = (i / 11) * Math.PI * 2 + rnd() * 0.3;
    g.beginPath();
    let x = cx + Math.cos(a0) * u(2.4);
    let y = cz + Math.sin(a0) * u(2.4);
    g.moveTo(x, y);
    const endR = 8.5 + rnd() * 4.5;
    for (let r = 3.2; r <= endR; r += 1.1) {
      const a = a0 + Math.sin(r * 2.4 + i) * 0.16;
      x = cx + Math.cos(a) * u(r);
      y = cz + Math.sin(a) * u(r);
      g.lineTo(x, y);
    }
    g.shadowColor = 'rgba(255,110,30,0.8)';
    g.shadowBlur = 12;
    g.strokeStyle = 'rgba(255,122,38,0.7)';
    g.lineWidth = 4;
    g.stroke();
    g.shadowBlur = 4;
    g.strokeStyle = 'rgba(255,220,140,0.8)';
    g.lineWidth = 1.5;
    g.stroke();
  }
  g.restore();

  // Arena rim line so the play area edge reads clearly
  g.strokeStyle = 'rgba(190,210,255,0.42)';
  g.lineWidth = 5;
  g.strokeRect(px(-ARENA_HALF), pz(-ARENA_HALF), u(ARENA_HALF * 2), u(ARENA_HALF * 2));

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeAwningTexture(a: string, b: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 === 0 ? a : b;
    g.fillRect(i * 16, 0, 16, 128);
  }
  g.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 0; y < 128; y += 8) g.fillRect(0, y, 128, 2);
  g.strokeStyle = '#f1c25c';
  g.lineWidth = 6;
  g.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface Yard {
  update: (t: number, dt: number, px?: number, pz?: number, viewPx?: number) => void;
}

/**
 * Merge every static mesh that shares a material into one big mesh, so the yard
 * costs a handful of draw calls instead of hundreds. Animated decor is skipped.
 */
function mergeStatic(scene: THREE.Scene, isDynamic: (o: THREE.Object3D) => boolean): void {
  scene.updateMatrixWorld(true);
  const groups = new Map<string, THREE.Mesh[]>();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if ((obj as THREE.InstancedMesh).isInstancedMesh || (obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    if (Array.isArray(mesh.material)) return;
    const mat = mesh.material as THREE.Material;
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return;
    if (isDynamic(obj)) return;
    const g = mesh.geometry as THREE.BufferGeometry;
    if (!g || !g.attributes.position || !g.attributes.normal) return;
    const key = `${mat.uuid}|${mesh.renderOrder}|${g.index ? 'i' : 'n'}|${g.attributes.uv ? 'u' : 'x'}`;
    const list = groups.get(key);
    if (list) list.push(mesh);
    else groups.set(key, [mesh]);
  });
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const m of list) {
      const src = m.geometry as THREE.BufferGeometry;
      const g = src.index ? src.toNonIndexed() : src.clone();
      g.applyMatrix4(m.matrixWorld);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;
    const out = new THREE.Mesh(merged, list[0].material as THREE.Material);
    out.renderOrder = list[0].renderOrder;
    out.name = 'merged-static';
    merged.computeBoundingSphere();
    out.matrixAutoUpdate = false;
    scene.add(out);
    for (const m of list) {
      m.parent?.remove(m);
      (m.geometry as THREE.BufferGeometry).dispose();
    }
  }
  // Round 9: every remaining static mesh freezes its matrix and gets a bounding sphere.
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (isDynamic(o)) return;
    const m = o as THREE.Mesh;
    if (!m.isMesh || (o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.SkinnedMesh).isSkinnedMesh) return;
    m.updateMatrix();
    m.matrixAutoUpdate = false;
    const g = m.geometry as THREE.BufferGeometry;
    if (g && !g.boundingSphere) g.computeBoundingSphere();
  });
}

/**
 * The open arena: a 152 x 152 unit courtyard with four landmark zones around a
 * wide central forge plaza. Every zone has its own look: a glowing anvil with
 * lava veins, a floating Asgard rock with gold beams, broken Xandar columns,
 * a violet crystal pit with mist, and an orange lantern arch at the portal
 * bazaar. Decor stays non-blocking; only props from shared/balance.json block.
 * Materials use small procedural canvas textures and cheap contact shadows, so
 * the yard still runs well on a phone.
 */
export function buildYard(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isMobile: boolean): Yard {
  scene.background = new THREE.Color('#24365f');
  scene.fog = new THREE.FogExp2('#3d5386', isMobile ? 0.0066 : 0.0056);

  // ---------------- Lights: warm key, cool rim, soft hemisphere, low ambient
  scene.add(new THREE.AmbientLight('#8ea4d6', 0.5));
  scene.add(new THREE.HemisphereLight('#cfe2ff', '#6b5b72', 1.45));
  const keyLight = new THREE.DirectionalLight('#ffe4bd', 2.55);
  keyLight.position.set(-26, 42, 26);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight('#6fb0ff', 1.15);
  rimLight.position.set(30, 16, -34);
  scene.add(rimLight);

  // ---------------- Sky dome: deep navy top, teal mid, warm gold horizon
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(230, 24, 14),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color('#0f1f48') },
        mid: { value: new THREE.Color('#3e5f9f') },
        low: { value: new THREE.Color('#5f78b0') },
        glow: { value: new THREE.Color('#f0a86c') },
      },
      vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec3 vPos; uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 glow; void main(){ float h = normalize(vPos).y; float az = atan(vPos.z, vPos.x); vec3 c = mix(mid, top, smoothstep(0.05, 0.62, h)); c = mix(low, c, smoothstep(-0.02, 0.2, h)); float west = 0.5 + 0.5 * sin(az + 0.6); c = mix(c, glow, (1.0 - smoothstep(-0.03, 0.2, h)) * (0.35 + 0.35 * west)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  scene.add(sky);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(5.5, 20, 14),
    new THREE.MeshBasicMaterial({ color: '#fff3d6', fog: false }),
  );
  moon.position.set(-70, 88, -150);
  scene.add(moon);
  const moonGlow = makeGlowSprite('#ffe9c4', 44, 0.5);
  moonGlow.material.fog = false;
  moonGlow.position.copy(moon.position);
  scene.add(moonGlow);

  const starGeo = new THREE.BufferGeometry();
  const starPos: number[] = [];
  for (let i = 0; i < 220; i++) {
    const a = Math.random() * Math.PI * 2;
    const el = 0.32 + Math.random() * 1.1;
    const r = 190 + Math.random() * 30;
    starPos.push(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r + 10, Math.sin(a) * Math.cos(el) * r - 20);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: '#e8f0ff', size: 1.0, transparent: true, opacity: 0.65, fog: false, sizeAttenuation: true }),
  );
  scene.add(stars);

  // Distant ridge silhouettes around the arena
  const ridgeMat = std('#33466f', 1, 0, { flatShading: true });
  const ridgeData: [number, number, number, number][] = [
    [-112, -136, 36, 44],
    [-56, -146, 40, 58],
    [0, -150, 34, 42],
    [58, -144, 40, 54],
    [114, -132, 36, 44],
    [-142, 18, 34, 46],
    [142, 26, 34, 50],
    [-122, 124, 40, 50],
    [0, 148, 44, 54],
    [122, 126, 38, 46],
  ];
  for (const [x, z, radius, height] of ridgeData) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 5), ridgeMat);
    peak.position.set(x, height / 2 - 1, z);
    peak.rotation.y = Math.random() * Math.PI;
    scene.add(peak);
  }

  // ---------------- Floor
  const groundTex = makeGroundTexture(renderer);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD, WORLD),
    new THREE.MeshStandardMaterial({ map: groundTex, color: '#ffffff', roughness: 0.82, metalness: 0.06 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // ---------------- Shared textured materials
  const stone = std('#ffffff', 0.9, 0.08, { map: stoneTexture('#6b7696', 7) });
  const stoneLight = std('#ffffff', 0.86, 0.1, { map: stoneTexture('#909bba', 3) });
  const stoneDark = std('#ffffff', 0.92, 0.06, { map: stoneTexture('#4c5574', 11) });
  const goldMetal = std('#ffffff', 0.32, 0.86, { map: metalTexture('#d3a14a') });
  const darkMetal = std('#ffffff', 0.5, 0.7, { map: ironTexture() });
  const crateMat = std('#ffffff', 0.84, 0.06, { map: woodTexture() });
  const crystalMats: Record<string, THREE.MeshStandardMaterial> = {
    cyan: std('#7feaff', 0.22, 0.2, { emissive: '#38d4ff', emissiveIntensity: 1.8, flatShading: true }),
    amber: std('#ffc061', 0.22, 0.2, { emissive: '#ffa62e', emissiveIntensity: 1.6, flatShading: true }),
    violet: std('#d3a4ff', 0.22, 0.2, { emissive: '#a56bff', emissiveIntensity: 1.8, flatShading: true }),
    orange: std('#ff9f58', 0.22, 0.2, { emissive: '#ff7a2c', emissiveIntensity: 1.8, flatShading: true }),
  };
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTexture(),
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    toneMapped: false,
  });
  // Shared cheap materials so all flames, lanterns and cords merge into a few meshes.
  const flameGeo = new THREE.ConeGeometry(0.28, 0.78, 6);
  const flameMat = new THREE.MeshBasicMaterial({ color: '#ffa03f', toneMapped: false });
  const towerFlameGeo = new THREE.ConeGeometry(0.5, 1.4, 6);
  const towerFlameMat = new THREE.MeshBasicMaterial({ color: '#ffb14d', toneMapped: false });
  const cordGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 4);
  const ropeGeo = new THREE.CylinderGeometry(0.035, 0.035, 10.6, 4);
  const cordMat = new THREE.MeshBasicMaterial({ color: '#2a1c12' });
  const lanternMats: Record<string, THREE.MeshBasicMaterial> = {};
  const lanternMat = (c: string): THREE.MeshBasicMaterial => {
    if (!lanternMats[c]) lanternMats[c] = new THREE.MeshBasicMaterial({ color: c, toneMapped: false });
    return lanternMats[c];
  };

  // Additive glows are drawn as one Points cloud (one draw call) instead of dozens of sprites.
  const glows: { x: number; y: number; z: number; color: THREE.Color; base: number; opacity: number; phase: number; speed: number }[] = [];
  const addGlow = (color: string, size: number, opacity: number, x: number, y: number, z: number): void => {
    glows.push({ x, y, z, color: new THREE.Color(color), base: size, opacity, phase: Math.random() * 10, speed: 1.6 + Math.random() * 1.6 });
  };

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rotY = 0,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    scene.add(mesh);
    return mesh;
  };

  /** Cheap fake contact shadow disc under a prop. */
  const addShadow = (x: number, z: number, w: number, d = w, y = 0.045): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), shadowMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = 1;
    scene.add(m);
    return m;
  };

  // Animated decor lists
  const swayers: { mesh: THREE.Object3D; phase: number; amount: number; baseRot: number }[] = [];
  const lanterns: { mesh: THREE.Object3D; phase: number; amp: number }[] = [];
  const beams: { mesh: THREE.Mesh; phase: number }[] = [];
  const mist: { sprite: THREE.Sprite; x: number; z: number; phase: number; radius: number }[] = [];
  const spinners: { mesh: THREE.Object3D; speed: number }[] = [];
  let floatingRock: THREE.Object3D | null = null;

  // ---------------- Boundary walls, corner towers and banners
  for (const side of [-1, 1]) {
    addBox(WORLD - 4, 5.2, 1.8, 0, 2.6, side * EDGE, stone);
    addBox(WORLD - 3.2, 0.4, 2.2, 0, 5.4, side * EDGE, stoneLight);
    addBox(WORLD - 3.8, 0.9, 1.1, 0, 0.45, side * (EDGE - 0.55), stoneDark);
    addBox(1.8, 5.2, WORLD - 4, side * EDGE, 2.6, 0, stone);
    addBox(2.2, 0.4, WORLD - 3.2, side * EDGE, 5.4, 0, stoneLight);
    addBox(1.1, 0.9, WORLD - 3.8, side * (EDGE - 0.55), 0.45, 0, stoneDark);
    // gold band along the top of the wall
    addBox(WORLD - 4.2, 0.16, 1.9, 0, 3.6, side * EDGE, goldMetal);
    addBox(1.9, 0.16, WORLD - 4.2, side * EDGE, 3.6, 0, goldMetal);
    for (let p = -72; p <= 72; p += 12) {
      addBox(1.6, 1.5, 1.9, p, 6.2, side * EDGE, stoneDark);
      addBox(1.9, 1.5, 1.6, side * EDGE, 6.2, p, stoneDark);
    }
    // wall contact shadow strip
    addShadow(0, side * (EDGE - 1.4), WORLD - 6, 2.6, 0.04);
    addShadow(side * (EDGE - 1.4), 0, 2.6, WORLD - 6, 0.04);
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(4.4, 11, 4.4, sx * (EDGE + 0.5), 5.5, sz * (EDGE + 0.5), stone);
      addBox(5.2, 0.7, 5.2, sx * (EDGE + 0.5), 11.3, sz * (EDGE + 0.5), stoneLight);
      addBox(5.6, 0.2, 5.6, sx * (EDGE + 0.5), 8.6, sz * (EDGE + 0.5), goldMetal);
      addBox(2.6, 2.2, 2.6, sx * (EDGE + 0.5), 12.6, sz * (EDGE + 0.5), stoneDark);
      addGlow('#ffb347', 4.5, 0.5, sx * (EDGE + 0.5), 14.1, sz * (EDGE + 0.5));
      const flame = new THREE.Mesh(towerFlameGeo, towerFlameMat);
      flame.position.set(sx * (EDGE + 0.5), 14.5, sz * (EDGE + 0.5));
      scene.add(flame);
    }
  }

  // Wall banners: one per zone side, two each, swaying gently
  const bannerDefs: { x: number; z: number; rotY: number; color: string; emblem: 'chevron' | 'star' | 'hex' | 'diamond' }[] = [
    { x: -24, z: -EDGE + 1.05, rotY: 0, color: '#1f6f88', emblem: 'star' },
    { x: 24, z: -EDGE + 1.05, rotY: 0, color: '#1f6f88', emblem: 'star' },
    { x: 24, z: EDGE - 1.05, rotY: Math.PI, color: '#b95a22', emblem: 'chevron' },
    { x: -24, z: EDGE - 1.05, rotY: Math.PI, color: '#b95a22', emblem: 'chevron' },
    { x: EDGE - 1.05, z: 26, rotY: -Math.PI / 2, color: '#b07a22', emblem: 'diamond' },
    { x: EDGE - 1.05, z: -26, rotY: -Math.PI / 2, color: '#b07a22', emblem: 'diamond' },
    { x: -EDGE + 1.05, z: -26, rotY: Math.PI / 2, color: '#5c3a9c', emblem: 'hex' },
    { x: -EDGE + 1.05, z: 26, rotY: Math.PI / 2, color: '#5c3a9c', emblem: 'hex' },
  ];
  for (const b of bannerDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(b.x, 4.9, b.z);
    pivot.rotation.y = b.rotY;
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 3.4),
      new THREE.MeshStandardMaterial({ map: bannerTexture(b.color, b.emblem), side: THREE.DoubleSide, roughness: 0.92, metalness: 0.02 }),
    );
    cloth.position.y = -1.7;
    // shift the plane so the top edge is the pivot for swaying
    cloth.geometry.translate(0, -1.7, 0);
    cloth.position.y = 0;
    pivot.add(cloth);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.3, 6), goldMetal);
    rod.rotation.z = Math.PI / 2;
    rod.position.y = 0.06;
    pivot.add(rod);
    scene.add(pivot);
    swayers.push({ mesh: cloth, phase: Math.random() * 10, amount: 0.09, baseRot: 0 });
  }

  // ---------------- Obstacles from the shared collision list
  for (const o of OBS) {
    switch (o.kind) {
      case 'pillar': {
        addShadow(o.x, o.z, o.w + 1.5);
        addBox(o.w + 0.6, 0.5, o.d + 0.6, o.x, 0.25, o.z, stoneDark);
        addBox(o.w + 0.2, 0.3, o.d + 0.2, o.x, 0.62, o.z, stone);
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.min(o.w, o.d) * 0.36, Math.min(o.w, o.d) * 0.44, o.h - 1.4, 10),
          stoneLight,
        );
        shaft.position.set(o.x, 0.76 + (o.h - 1.4) / 2, o.z);
        scene.add(shaft);
        const band = new THREE.Mesh(new THREE.TorusGeometry(Math.min(o.w, o.d) * 0.42, 0.075, 6, 16), goldMetal);
        band.rotation.x = Math.PI / 2;
        band.position.set(o.x, 1.5, o.z);
        scene.add(band);
        addBox(o.w + 0.4, 0.32, o.d + 0.4, o.x, o.h - 0.45, o.z, stone);
        addBox(o.w, 0.34, o.d, o.x, o.h - 0.14, o.z, stoneDark);
        addBox(o.w + 0.5, 0.12, o.d + 0.5, o.x, o.h - 0.62, o.z, goldMetal);
        // Beacon bowl on top
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.27, 0.32, 8), darkMetal);
        bowl.position.set(o.x, o.h + 0.2, o.z);
        scene.add(bowl);
        const flame = new THREE.Mesh(flameGeo, flameMat);
        flame.position.set(o.x, o.h + 0.76, o.z);
        scene.add(flame);
        addGlow('#ff9440', 2.8, 0.58, o.x, o.h + 0.75, o.z);
        break;
      }
      case 'wall': {
        const longX = o.w >= o.d;
        addShadow(o.x, o.z, o.w + 1.6, o.d + 1.6);
        addBox(o.w + 0.35, 0.5, o.d + 0.35, o.x, 0.25, o.z, stoneDark);
        addBox(o.w, o.h - 0.3, o.d, o.x, 0.45 + (o.h - 0.3) / 2, o.z, stone);
        addBox(o.w + 0.25, 0.24, o.d + 0.25, o.x, o.h + 0.05, o.z, stoneLight);
        addBox(o.w + 0.3, 0.14, o.d + 0.3, o.x, o.h - 0.36, o.z, goldMetal);
        if (longX) {
          for (let p = -o.w / 2 + 0.7; p <= o.w / 2 - 0.7; p += 1.5) {
            addBox(0.7, 0.42, o.d + 0.1, o.x + p, o.h + 0.38, o.z, stoneDark);
          }
        } else {
          for (let p = -o.d / 2 + 0.7; p <= o.d / 2 - 0.7; p += 1.5) {
            addBox(o.w + 0.1, 0.42, 0.7, o.x, o.h + 0.38, o.z + p, stoneDark);
          }
        }
        break;
      }
      case 'ruin': {
        addShadow(o.x, o.z, o.w + 1.8, o.d + 1.8);
        addBox(o.w + 0.3, 0.45, o.d + 0.3, o.x, 0.22, o.z, stoneDark);
        addBox(o.w, o.h, o.d, o.x, 0.4 + o.h / 2, o.z, stone);
        addBox(o.w * 0.52, o.h * 0.55, o.d * 0.52, o.x - o.w * 0.2, 0.4 + o.h + o.h * 0.24, o.z - o.d * 0.16, stoneLight, 0.22);
        addBox(o.w * 0.34, o.h * 0.34, o.d * 0.34, o.x + o.w * 0.26, 0.4 + o.h + o.h * 0.14, o.z + o.d * 0.22, stoneDark, -0.35);
        addBox(o.w * 0.28, 0.5, o.d * 0.28, o.x + o.w * 0.42, 0.25, o.z - o.d * 0.36, stoneLight, 0.5);
        // gold inlay band
        addBox(o.w + 0.06, 0.14, o.d + 0.06, o.x, 0.4 + o.h * 0.72, o.z, goldMetal);
        break;
      }
      case 'crate': {
        const rot = (o.x * 0.7 + o.z * 0.3) % 0.6;
        addShadow(o.x, o.z, o.w + 1.0, o.d + 1.0);
        addBox(o.w, o.h, o.d, o.x, o.h / 2, o.z, crateMat, rot);
        addBox(o.w + 0.06, 0.16, o.d + 0.06, o.x, o.h * 0.82, o.z, darkMetal, rot);
        addBox(o.w + 0.06, 0.16, o.d + 0.06, o.x, o.h * 0.2, o.z, darkMetal, rot);
        break;
      }
      case 'crystal': {
        const zc = o.z;
        const xc = o.x;
        const mat = zc > 44 ? crystalMats.orange : zc < -44 ? (xc < 0 ? crystalMats.cyan : crystalMats.amber) : xc < 0 ? crystalMats.violet : crystalMats.cyan;
        addShadow(xc, zc, o.w + 1.8);
        addBox(o.w + 0.5, 0.55, o.d + 0.5, xc, 0.27, zc, stoneDark);
        addBox(o.w * 0.8, 0.3, o.d * 0.8, xc, 0.68, zc, stone);
        addBox(o.w + 0.64, 0.1, o.d + 0.64, xc, 0.52, zc, goldMetal);
        // main crystal plus three leaning shards
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(o.w * 0.62, 0), mat);
        core.scale.set(0.85, o.h * 0.52, 0.85);
        core.position.set(xc, 0.9 + o.h * 0.5, zc);
        core.rotation.y = Math.random() * Math.PI;
        scene.add(core);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 0.5;
          const shard = new THREE.Mesh(new THREE.OctahedronGeometry(o.w * 0.24, 0), mat);
          shard.scale.set(0.7, o.h * 0.26, 0.7);
          shard.position.set(xc + Math.cos(a) * o.w * 0.42, 0.8 + o.h * 0.16, zc + Math.sin(a) * o.d * 0.42);
          shard.rotation.set(Math.sin(a) * 0.45, a, Math.cos(a) * 0.45);
          scene.add(shard);
        }
        addGlow(
          zc > 44 ? '#ff9a4a' : zc < -44 ? (xc < 0 ? '#70d6ff' : '#ffc061') : xc < 0 ? '#c58bff' : '#70d6ff',
          o.h * 1.45,
          0.58,
          xc,
          0.9 + o.h * 0.55,
          zc,
        );
        break;
      }
      case 'spire': {
        addShadow(o.x, o.z, 15);
        addBox(6.2, 1.2, 6.2, o.x, 0.6, o.z, stoneDark);
        addBox(4.8, 2.0, 4.8, o.x, 2.2, o.z, stone);
        addBox(5.2, 0.26, 5.2, o.x, 3.25, o.z, goldMetal);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.1, 9.0, 8), stoneLight);
        shaft.position.set(o.x, 7.5, o.z);
        scene.add(shaft);
        for (const y of [4.2, 8.6]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85 - (y - 4) * 0.08, 0.16, 6, 18), goldMetal);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(o.x, y, o.z);
          scene.add(ring);
        }
        const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), crystalMats.cyan);
        crown.scale.set(0.85, 1.7, 0.85);
        crown.position.set(o.x, 13.4, o.z);
        scene.add(crown);
        addGlow('#70d6ff', 8.5, 0.6, o.x, 13.4, o.z);
        // gold rune ring on the pad floor
        const rune = new THREE.Mesh(
          new THREE.PlaneGeometry(11, 11),
          new THREE.MeshBasicMaterial({ map: runeRingTexture('#ffd98a'), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
        );
        rune.rotation.x = -Math.PI / 2;
        rune.position.set(o.x, 0.07, o.z);
        scene.add(rune);
        spinners.push({ mesh: rune, speed: 0.05 });
        break;
      }
      case 'forge': {
        addShadow(o.x, o.z, 6.5);
        addBox(3.8, 0.6, 3.8, o.x, 0.3, o.z, stoneDark);
        addBox(2.9, 0.36, 2.9, o.x, 0.78, o.z, stone);
        addBox(3.1, 0.12, 3.1, o.x, 0.98, o.z, goldMetal);
        // ember bed
        const ember = new THREE.Mesh(
          new THREE.BoxGeometry(2.4, 0.24, 2.4),
          new THREE.MeshBasicMaterial({ color: '#ff8f34', toneMapped: false }),
        );
        ember.position.set(o.x, 1.14, o.z);
        scene.add(ember);
        addGlow('#ff8a3a', 5.2, 0.62, o.x, 1.5, o.z);
        // anvil: waist, body, top face and horn
        const waist = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.8), darkMetal);
        waist.position.set(o.x, 1.6, o.z);
        scene.add(waist);
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.56, 1.25), darkMetal);
        body.position.set(o.x, 2.2, o.z);
        scene.add(body);
        const face = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 1.1), std('#d9e2f0', 0.24, 0.95, { map: metalTexture('#c9d2e0') }));
        face.position.set(o.x, 2.54, o.z);
        scene.add(face);
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 8), darkMetal);
        horn.rotation.z = -Math.PI / 2;
        horn.position.set(o.x + 1.85, 2.28, o.z);
        scene.add(horn);
        addBox(2.62, 0.1, 1.38, o.x, 1.92, o.z, goldMetal);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 2.8, 6), goldMetal);
            post.position.set(o.x + sx * 1.35, 2.4, o.z + sz * 1.35);
            scene.add(post);
            const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.16, 0.26, 8), darkMetal);
            bowl.position.set(o.x + sx * 1.35, 3.85, o.z + sz * 1.35);
            scene.add(bowl);
            addGlow('#ff9a3c', 2.2, 0.6, o.x + sx * 1.35, 4.1, o.z + sz * 1.35);
          }
        }
        addGlow('#ff9a3c', 6.8, 0.55, o.x, 3.0, o.z);
        break;
      }
      default:
        addBox(o.w, o.h, o.d, o.x, o.h / 2, o.z, stone);
        break;
    }
  }

  // ---------------- Zone landmarks and non-blocking decor

  // Asgard Spire (north): floating rock above the spire with gold light beams
  {
    floatingRock = new THREE.Group();
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 0), stoneDark);
    rock.scale.set(1.15, 0.72, 1.0);
    floatingRock.add(rock);
    const rockTop = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), stone);
    rockTop.position.set(0.5, 1.3, -0.2);
    rockTop.rotation.set(0.4, 0.8, 0.2);
    floatingRock.add(rockTop);
    const runeBand = new THREE.Mesh(new THREE.TorusGeometry(2.75, 0.08, 6, 28), goldMetal);
    runeBand.rotation.x = Math.PI / 2;
    floatingRock.add(runeBand);
    floatingRock.position.set(0, 23.5, -58);
    scene.add(floatingRock);
    addShadow(0, -58, 12, 12, 0.05);
    for (const [bx, bz] of [
      [-2.4, -2.4],
      [2.4, -2.4],
      [-2.4, 2.4],
      [2.4, 2.4],
    ]) {
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.3, 16, 6, 1, true),
        new THREE.MeshBasicMaterial({
          color: '#ffd98a',
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      beam.position.set(bx, 15.5, -58 + bz);
      scene.add(beam);
      beams.push({ mesh: beam, phase: Math.random() * 6 });
    }
    // small standing stones around the pad (decor only)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      const x = Math.cos(a) * 12.5;
      const z = -58 + Math.sin(a) * 12.5;
      if (pointBlocked(x, z, 1.0, OBS)) continue;
      addShadow(x, z, 2.2);
      const st = addBox(1.0, 1.6 + (i % 3) * 0.5, 0.7, x, 1.0, z, stoneLight, a);
      st.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.05;
    }
  }

  // Xandar Ruins (east): ring of broken columns, amber crystals and fallen drums
  {
    const cx = 56;
    const cz = 0;
    const angles = [38, 66, 112, 142, 218, 248, 292, 324];
    angles.forEach((deg, i) => {
      const a = (deg * Math.PI) / 180;
      const r = 11.6 + (i % 2) * 1.2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (pointBlocked(x, z, 1.1, OBS)) return;
      addShadow(x, z, 3.0);
      const h = 2.6 + ((i * 7) % 5) * 0.7;
      addBox(1.7, 0.5, 1.7, x, 0.25, z, stoneDark);
      addBox(1.9, 0.22, 1.9, x, 0.6, z, stoneLight);
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, h, 10), stone);
      shaft.position.set(x, 0.7 + h / 2, z);
      shaft.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.035;
      scene.add(shaft);
      // broken top chunk
      const chunk = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.62, 0.5, 10, 1, false, 0, Math.PI * 1.3), stoneLight);
      chunk.position.set(x + 0.16, 0.7 + h + 0.16, z);
      chunk.rotation.set(0.45, a, 0.3);
      scene.add(chunk);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.06, 6, 14), goldMetal);
      band.rotation.x = Math.PI / 2;
      band.position.set(x, 0.8 + h * 0.55, z);
      scene.add(band);
    });
    // fallen column drums and amber crystal clusters
    const drums: [number, number, number][] = [
      [47.5, 8.5, 0.5],
      [63, -9.5, -0.8],
      [45, -9, 1.2],
    ];
    for (const [x, z, rot] of drums) {
      addShadow(x, z, 2.8, 1.8);
      const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.66, 1.7, 10), stone);
      drum.rotation.z = Math.PI / 2;
      drum.rotation.y = rot;
      drum.position.set(x, 0.68, z);
      scene.add(drum);
    }
    for (const [x, z, h] of [
      [66, 9, 3.6],
      [68, -8, 3.0],
      [49, 13, 2.6],
      [48, -13, 3.2],
    ] as [number, number, number][]) {
      if (pointBlocked(x, z, 1.0, OBS)) continue;
      const cluster = createCrystalCluster('#ffb04a', h);
      cluster.position.set(x, 0, z);
      scene.add(cluster);
      addShadow(x, z, 3.2);
      addGlow('#ffb04a', h * 1.4, 0.45, x, 1 + h * 0.5, z);
    }
  }

  // Vibranium Pit (west): purple crystal clusters, drifting mist and a rune ring
  {
    const cx = -56;
    const cz = 0;
    for (const [x, z, h] of [
      [-66, 10, 4.2],
      [-67, -10, 3.6],
      [-45, -12, 3.4],
      [-44, 13, 4.0],
      [-55, 17, 2.8],
      [-56, -17, 3.0],
    ] as [number, number, number][]) {
      if (pointBlocked(x, z, 1.0, OBS)) continue;
      const cluster = createCrystalCluster('#b07cff', h);
      cluster.position.set(x, 0, z);
      cluster.rotation.y = x * 0.3;
      scene.add(cluster);
      addShadow(x, z, 3.4);
      addGlow('#b07cff', h * 1.5, 0.5, x, 1 + h * 0.5, z);
    }
    const pitRing = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 26),
      new THREE.MeshBasicMaterial({ map: runeRingTexture('#c99bff'), transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    pitRing.rotation.x = -Math.PI / 2;
    pitRing.position.set(cx, 0.065, cz);
    scene.add(pitRing);
    spinners.push({ mesh: pitRing, speed: -0.035 });
    for (let i = 0; i < 8; i++) {
      const sprite = makeGlowSprite('#9a6cff', 9, 0.1);
      sprite.position.set(cx, 0.9, cz);
      scene.add(sprite);
      mist.push({ sprite, x: cx, z: cz, phase: i * 0.8, radius: 5.5 + (i % 2) * 2.2 });
    }
  }

  // Portal Bazaar (south): ring arch, hanging lantern strings and striped awnings
  {
    const ax = 0;
    const az = 64.2;
    // glowing ring arch
    const archMat = new THREE.MeshStandardMaterial({
      color: '#ffb24d',
      emissive: '#ff6a1c',
      emissiveIntensity: 2.1,
      roughness: 0.28,
      metalness: 0.7,
      map: metalTexture('#e0a050'),
    });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.3, 0.3, 10, 40), archMat);
    arch.position.set(ax, 3.9, az);
    scene.add(arch);
    const archInner = new THREE.Mesh(
      new THREE.TorusGeometry(2.72, 0.1, 8, 36),
      new THREE.MeshBasicMaterial({ color: '#ffe0a0', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    );
    archInner.position.copy(arch.position);
    scene.add(archInner);
    spinners.push({ mesh: archInner, speed: 0.35 });
    addGlow('#ff8a3a', 9, 0.45, ax, 3.9, az);
    addShadow(ax, az, 8, 4);
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 7.2, 8), stoneDark);
      post.position.set(ax + side * 4.9, 3.6, az);
      scene.add(post);
      addBox(1.0, 0.3, 1.0, ax + side * 4.9, 7.3, az, goldMetal);
      addGlow('#ffb347', 2.4, 0.55, ax + side * 4.9, 7.6, az);
    }
    // lantern strings across the lane, three rows behind the arch
    const lanternColors = ['#ffb347', '#ff8a3a', '#ffd27a'];
    const lanternGeo = new THREE.CylinderGeometry(0.2, 0.26, 0.46, 8);
    const lanternCapGeo = new THREE.ConeGeometry(0.28, 0.18, 8);
    for (let row = 0; row < 3; row++) {
      const z = 56.5 + row * 3.4;
      const yTop = 5.0;
      const n = 5;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const x = -5.2 + t * 10.4;
        const sag = Math.sin(t * Math.PI) * 0.75;
        const cord = new THREE.Mesh(cordGeo, cordMat);
        cord.position.set(x, yTop - sag - 0.4, z);
        scene.add(cord);
        const lamp = new THREE.Group();
        const body = new THREE.Mesh(lanternGeo, lanternMat(lanternColors[(row + i) % 3]));
        body.position.y = -0.25;
        lamp.add(body);
        const cap = new THREE.Mesh(lanternCapGeo, goldMetal);
        cap.position.y = 0.02;
        lamp.add(cap);
        lamp.position.set(x, yTop - sag - 0.85, z);
        scene.add(lamp);
      }
      // rope
      const rope = new THREE.Mesh(ropeGeo, cordMat);
      rope.rotation.z = Math.PI / 2;
      rope.position.set(0, yTop - 0.35, z);
      scene.add(rope);
      for (const side of [-1, 1]) {
        const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 5.2, 6), stoneDark);
        stake.position.set(side * 5.2, 2.6, z);
        scene.add(stake);
      }
    }
    // market awnings either side of the bazaar lane
    const awnA = std('#ffffff', 0.85, 0.04, { map: makeAwningTexture('#c9622a', '#f2c15a'), side: THREE.DoubleSide });
    const awnB = std('#ffffff', 0.85, 0.04, { map: makeAwningTexture('#2c7c86', '#f2c15a'), side: THREE.DoubleSide });
    for (const [x, z, mat, rot] of [
      [-8.4, 52.5, awnA, 0.18],
      [8.4, 53.5, awnB, -0.18],
      [-8.8, 62, awnB, 0.14],
      [8.8, 62.5, awnA, -0.14],
    ] as [number, number, THREE.Material, number][]) {
      if (pointBlocked(x, z, 1.6, OBS)) continue;
      for (const dx of [-1.4, 1.4]) {
        for (const dz of [-1.1, 1.1]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 3.0, 5), darkMetal);
          p.position.set(x + dx, 1.5, z + dz);
          scene.add(p);
        }
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.1, 2.8), mat);
      roof.position.set(x, 3.05, z);
      roof.rotation.z = rot;
      scene.add(roof);
      addShadow(x, z, 4.4, 3.8);
    }
  }

  // ---------------- Small decor: grass tufts and rubble (instanced, non-blocking)
  {
    const tuftGeo = new THREE.ConeGeometry(0.14, 0.5, 4);
    const tuftMat = std('#4f9a7c', 0.95, 0.02, { flatShading: true });
    const tuftCount = 220;
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
    const rubbleGeo = new THREE.DodecahedronGeometry(0.3, 0);
    const rubbleMat = std('#ffffff', 0.94, 0.05, { map: stoneTexture('#565f80', 17) });
    const rubbleCount = 110;
    const rubble = new THREE.InstancedMesh(rubbleGeo, rubbleMat, rubbleCount);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const place = (n: number, mount: THREE.InstancedMesh, kind: 'tuft' | 'rubble'): void => {
      let placed = 0;
      let guard = 0;
      while (placed < n && guard < n * 12) {
        guard++;
        const x = (Math.random() - 0.5) * 150;
        const z = (Math.random() - 0.5) * 150;
        if (Math.abs(x) < 21 && Math.abs(z) < 21) continue; // keep the forge plaza clean
        if (pointBlocked(x, z, 1.1, OBS)) continue;
        p.set(x, 0, z);
        q.setFromEuler(new THREE.Euler(0, Math.random() * Math.PI * 2, 0));
        if (kind === 'tuft') {
          s.set(0.8 + Math.random() * 0.9, 0.7 + Math.random() * 1.2, 0.8 + Math.random() * 0.9);
          p.y = 0.2 * s.y;
        } else {
          s.set(0.5 + Math.random(), 0.4 + Math.random() * 0.6, 0.5 + Math.random());
          p.y = 0.08 * s.y;
        }
        m.compose(p, q, s);
        mount.setMatrixAt(placed, m);
        placed++;
      }
      mount.count = placed;
      mount.instanceMatrix.needsUpdate = true;
      mount.frustumCulled = false;
      scene.add(mount);
    };
    place(tuftCount, tufts, 'tuft');
    place(rubbleCount, rubble, 'rubble');
  }

  // A few bigger rubble piles near the ruins and pit (decor only)
  for (const [x, z] of [
    [40, -6],
    [-40, 8],
    [60, 34],
    [-62, -36],
    [18, 30],
    [-18, -30],
    [68, 44],
    [-68, 46],
  ] as [number, number][]) {
    if (pointBlocked(x, z, 1.0, OBS)) continue;
    addShadow(x, z, 2.6);
    const pile = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34 + Math.random() * 0.24, 0), stoneDark);
      rock.position.set((Math.random() - 0.5) * 1.1, 0.18, (Math.random() - 0.5) * 1.1);
      rock.rotation.set(Math.random() * 2, Math.random() * 2, Math.random() * 2);
      pile.add(rock);
    }
    pile.position.set(x, 0, z);
    scene.add(pile);
  }

  // ---------------- Ambient embers and dust motes: two clouds that follow the camera
  const emberCount = 140;
  const emberGeo = new THREE.BufferGeometry();
  const emberPos = new Float32Array(emberCount * 3);
  const emberSeed: { x: number; y: number; z: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < emberCount; i++) {
    emberSeed.push({
      x: (Math.random() - 0.5) * 72,
      y: Math.random() * 8,
      z: (Math.random() - 0.5) * 72,
      speed: 0.3 + Math.random() * 0.5,
      phase: Math.random() * 10,
    });
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      color: '#ffc27a',
      size: 0.17,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  embers.frustumCulled = false;
  scene.add(embers);

  const moteCount = 110;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed: { x: number; y: number; z: number; phase: number; speed: number }[] = [];
  for (let i = 0; i < moteCount; i++) {
    moteSeed.push({
      x: (Math.random() - 0.5) * 72,
      y: 0.5 + Math.random() * 5,
      z: (Math.random() - 0.5) * 72,
      phase: Math.random() * 10,
      speed: 0.08 + Math.random() * 0.16,
    });
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      color: '#9ff0e6',
      size: 0.11,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  motes.frustumCulled = false;
  scene.add(motes);

  // ---------------- Static glows: one additive Points cloud instead of one sprite each
  const glowCount = glows.length;
  const glowPos = new Float32Array(glowCount * 3);
  const glowCol = new Float32Array(glowCount * 3);
  const glowSize = new Float32Array(glowCount);
  const glowAlpha = new Float32Array(glowCount);
  for (let i = 0; i < glowCount; i++) {
    const g = glows[i];
    glowPos[i * 3] = g.x;
    glowPos[i * 3 + 1] = g.y;
    glowPos[i * 3 + 2] = g.z;
    glowCol[i * 3] = g.color.r;
    glowCol[i * 3 + 1] = g.color.g;
    glowCol[i * 3 + 2] = g.color.b;
    glowSize[i] = g.base;
    glowAlpha[i] = g.opacity;
  }
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  glowGeo.setAttribute('color', new THREE.BufferAttribute(glowCol, 3));
  glowGeo.setAttribute('size', new THREE.BufferAttribute(glowSize, 1));
  glowGeo.setAttribute('alpha', new THREE.BufferAttribute(glowAlpha, 1));
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: glowTexture() }, uPx: { value: 600 } },
    vertexShader:
      'attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vColor; varying float vAlpha; uniform float uPx; void main(){ vColor = color; vAlpha = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uPx / max(0.2, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader:
      'uniform sampler2D map; varying vec3 vColor; varying float vAlpha; void main(){ vec4 t = texture2D(map, gl_PointCoord); vec3 c = vColor * t.rgb * t.a * vAlpha; gl_FragColor = vec4(pow(c, vec3(0.4545)), 1.0); }',
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const glowPoints = new THREE.Points(glowGeo, glowMat);
  glowPoints.frustumCulled = false;
  glowPoints.renderOrder = 2;
  glowPoints.name = 'yard-glows';
  scene.add(glowPoints);

  // ---------------- Merge static decor into a few meshes (big draw-call cut)
  const dynamicSet = new Set<THREE.Object3D>();
  const markDynamic = (o: THREE.Object3D | null): void => {
    if (o) o.traverse((c) => dynamicSet.add(c));
  };
  for (const sw of swayers) markDynamic(sw.mesh);
  for (const bm of beams) markDynamic(bm.mesh);
  for (const sp of spinners) markDynamic(sp.mesh);
  markDynamic(floatingRock);
  mergeStatic(scene, (o) => dynamicSet.has(o));

  const update = (t: number, dt: number, px = 0, pz = 0, viewPx = 700): void => {
    glowMat.uniforms.uPx.value = viewPx;
    const gs = glowGeo.attributes.size as THREE.BufferAttribute;
    for (let i = 0; i < glowCount; i++) {
      const gl = glows[i];
      const f = 0.86 + 0.1 * Math.sin(t * gl.speed + gl.phase);
      gs.setX(i, gl.base * (0.9 + f * 0.16));
    }
    gs.needsUpdate = true;
    for (const s of swayers) {
      s.mesh.rotation.x = s.baseRot + Math.sin(t * 1.35 + s.phase) * s.amount + Math.sin(t * 2.7 + s.phase * 1.7) * s.amount * 0.35;
      s.mesh.rotation.z = Math.sin(t * 0.9 + s.phase * 1.3) * s.amount * 0.4;
    }
    for (const b of beams) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 2.2 + b.phase);
      b.mesh.scale.set(0.8 + pulse * 0.3, 1, 0.8 + pulse * 0.3);
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.14 * pulse;
    }
    for (const sp of spinners) sp.mesh.rotation.z = (sp.mesh.rotation.z ?? 0) + dt * sp.speed;
    if (floatingRock) {
      floatingRock.position.y = 23.5 + Math.sin(t * 0.7) * 0.7;
      floatingRock.rotation.y = t * 0.12;
    }
    for (const m of mist) {
      const a = t * 0.08 + m.phase;
      m.sprite.position.set(m.x + Math.cos(a) * m.radius, 0.85 + 0.2 * Math.sin(t * 0.5 + m.phase), m.z + Math.sin(a) * m.radius);
    }

    // Keep the small ember and mote clouds centred on the player, wherever they walk in the big yard.
    embers.position.set(px, 0, pz);
    motes.position.set(px, 0, pz);
    const ep = emberGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < emberCount; i++) {
      const s = emberSeed[i];
      const y = (s.y + t * s.speed) % 7.5;
      ep.setXYZ(i, s.x + Math.sin(t * 0.5 + s.phase) * 0.9, y + 0.1, s.z + Math.cos(t * 0.4 + s.phase) * 0.7);
    }
    ep.needsUpdate = true;

    const mp = moteGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < moteCount; i++) {
      const s = moteSeed[i];
      mp.setXYZ(i, s.x + Math.sin(t * 0.21 + s.phase) * 1.2, 0.6 + ((s.y + t * s.speed) % 5.2), s.z + Math.cos(t * 0.17 + s.phase) * 1.0);
    }
    mp.needsUpdate = true;
    void isMobile;
  };

  return { update };
}
