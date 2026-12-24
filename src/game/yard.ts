import * as THREE from 'three';
import balance from '../../shared/balance.json';
import { makeGlowSprite } from './fx';

const WORLD = 88; // ground plane size (world goes from -44 to 44)
const EDGE = 39.8; // boundary wall position
const ARENA_HALF = 38;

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

  // Base stone tiles
  g.fillStyle = '#12151f';
  g.fillRect(0, 0, S, S);
  const cells = 11;
  const step = S / cells;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const shade = 20 + Math.floor(Math.random() * 12);
      g.fillStyle = `rgb(${shade + 2},${shade + 5},${shade + 14})`;
      const inset = 2;
      g.fillRect(col * step + inset, row * step + inset, step - inset * 2, step - inset * 2);
      g.fillStyle = 'rgba(255,255,255,0.025)';
      g.fillRect(col * step + inset, row * step + inset, step - inset * 2, 2);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${0.025 + Math.random() * 0.04})`;
        g.fillRect(
          col * step + Math.random() * step,
          row * step + Math.random() * step,
          2 + Math.random() * 10,
          1 + Math.random() * 3,
        );
      }
    }
  }

  // Lanes from the center plaza to each zone pad
  const zones: { x: number; z: number; color: string; glow: string }[] = [
    { x: 0, z: -28, color: 'rgba(110,214,255,', glow: '#70d6ff' }, // north: Asgard Spire
    { x: 27, z: 0, color: 'rgba(255,181,46,', glow: '#ffb52e' }, // east: Xandar Ruins
    { x: -27, z: 0, color: 'rgba(197,139,255,', glow: '#c58bff' }, // west: Vibranium Pit
    { x: 0, z: 30, color: 'rgba(255,138,58,', glow: '#ff8a3a' }, // south: Portal Bazaar
  ];
  for (const zone of zones) {
    const dx = zone.x;
    const dz = zone.z;
    const len = Math.hypot(dx, dz);
    const nx = -dz / len;
    const nz = dx / len;
    const halfW = 2.4;
    const stripGrad = g.createLinearGradient(px(nx * halfW), pz(nz * halfW), px(-nx * halfW), pz(-nz * halfW));
    stripGrad.addColorStop(0, zone.color + '0.02)');
    stripGrad.addColorStop(0.5, zone.color + '0.16)');
    stripGrad.addColorStop(1, zone.color + '0.02)');
    g.fillStyle = stripGrad;
    g.beginPath();
    g.moveTo(px(nx * halfW), pz(nz * halfW));
    g.lineTo(px(dx + nx * halfW), pz(dz + nz * halfW));
    g.lineTo(px(dx - nx * halfW), pz(dz - nz * halfW));
    g.lineTo(px(-nx * halfW), pz(-nz * halfW));
    g.closePath();
    g.fill();

    // Zone pad: tinted circle, rings and a distinctive emblem
    const R = u(10.5);
    const cx = px(zone.x);
    const cz = pz(zone.z);
    const padGrad = g.createRadialGradient(cx, cz, R * 0.1, cx, cz, R);
    padGrad.addColorStop(0, zone.color + '0.3)');
    padGrad.addColorStop(0.65, zone.color + '0.14)');
    padGrad.addColorStop(1, zone.color + '0.02)');
    g.fillStyle = padGrad;
    g.beginPath();
    g.arc(cx, cz, R, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = zone.color + '0.55)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(cx, cz, R, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 1.5;
    g.strokeStyle = zone.color + '0.32)';
    g.beginPath();
    g.arc(cx, cz, R * 0.72, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([10, 12]);
    g.beginPath();
    g.arc(cx, cz, R * 0.86, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);

    g.strokeStyle = zone.color + '0.55)';
    g.lineWidth = 4;
    const e = u(4.2);
    g.beginPath();
    if (zone.z < 0) {
      // north: upward chevron (Asgard)
      g.moveTo(cx, cz - e);
      g.lineTo(cx + e, cz + e * 0.6);
      g.lineTo(cx, cz + e * 0.15);
      g.lineTo(cx - e, cz + e * 0.6);
      g.closePath();
    } else if (zone.x > 0) {
      // east: broken square (ruins)
      g.rect(cx - e * 0.8, cz - e * 0.8, e * 1.6, e * 1.6);
    } else if (zone.x < 0) {
      // west: hexagon (vibranium)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        const x = cx + Math.cos(a) * e;
        const y = cz + Math.sin(a) * e;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
    } else {
      // south: diamond (portal)
      g.moveTo(cx, cz - e);
      g.lineTo(cx + e * 0.8, cz);
      g.lineTo(cx, cz + e);
      g.lineTo(cx - e * 0.8, cz);
      g.closePath();
    }
    g.stroke();
  }

  // Center plaza (The Forge): gold rings and spokes
  const cx = px(0);
  const cz = pz(0);
  const ringGold = 'rgba(255,200,87,';
  const ringGlow = g.createRadialGradient(cx, cz, u(1), cx, cz, u(10));
  ringGlow.addColorStop(0, ringGold + '0.34)');
  ringGlow.addColorStop(0.7, ringGold + '0.1)');
  ringGlow.addColorStop(1, ringGold + '0.01)');
  g.fillStyle = ringGlow;
  g.beginPath();
  g.arc(cx, cz, u(10), 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ringGold + '0.75)';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cz, u(9.4), 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 2;
  g.strokeStyle = ringGold + '0.45)';
  g.beginPath();
  g.arc(cx, cz, u(8.2), 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = ringGold + '0.3)';
  g.lineWidth = 2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * u(2.2), cz + Math.sin(a) * u(2.2));
    g.lineTo(cx + Math.cos(a) * u(9.2), cz + Math.sin(a) * u(9.2));
    g.stroke();
  }
  g.strokeStyle = ringGold + '0.55)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cz, u(2.4), 0, Math.PI * 2);
  g.stroke();

  // Compass notch marks on the arena rim so the edge reads clearly
  g.strokeStyle = 'rgba(160,186,255,0.16)';
  g.lineWidth = 2;
  g.strokeRect(px(-ARENA_HALF), pz(-ARENA_HALF), u(ARENA_HALF * 2), u(ARENA_HALF * 2));

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeCrateTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5d3d24';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.13)' : 'rgba(255,220,160,0.06)';
    g.fillRect(0, i * (size / 5), size, 2);
  }
  g.strokeStyle = '#2e1d10';
  g.lineWidth = 10;
  g.strokeRect(0, 0, size, size);
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(size, size);
  g.moveTo(size, 0);
  g.lineTo(0, size);
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface Yard {
  update: (t: number, dt: number) => void;
}

/**
 * The open arena: an 76 x 76 unit courtyard with four landmark zones around a
 * central forge, plus walls, pillars, ruins, crates and crystals matching the
 * collision boxes in shared/balance.json. Built from simple shapes, no heavy
 * shadows, with fog hiding the far edge on phones.
 */
export function buildYard(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isMobile: boolean): Yard {
  scene.background = new THREE.Color('#060a15');
  scene.fog = new THREE.FogExp2('#070b16', isMobile ? 0.016 : 0.0135);

  // ---------------- Lights (cheap: hemisphere + one directional, no shadows)
  scene.add(new THREE.HemisphereLight('#6f8bd8', '#1c1310', 0.85));
  const moonLight = new THREE.DirectionalLight('#a9c2ff', 2.0);
  moonLight.position.set(-18, 30, 22);
  scene.add(moonLight);
  const warmFill = new THREE.DirectionalLight('#ff9d5c', 0.38);
  warmFill.position.set(20, 9, 24);
  scene.add(warmFill);

  // ---------------- Sky
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(5.5, 20, 14),
    new THREE.MeshBasicMaterial({ color: '#f2e2c2', fog: false }),
  );
  moon.position.set(-48, 64, -120);
  scene.add(moon);
  const moonGlow = makeGlowSprite('#ffe6bd', 34, 0.4);
  moonGlow.material.fog = false;
  moonGlow.position.copy(moon.position);
  scene.add(moonGlow);

  const starGeo = new THREE.BufferGeometry();
  const starPos: number[] = [];
  for (let i = 0; i < 240; i++) {
    const a = Math.random() * Math.PI * 2;
    const el = 0.12 + Math.random() * 1.2;
    const r = 140 + Math.random() * 40;
    starPos.push(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r + 6, Math.sin(a) * Math.cos(el) * r - 20);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: '#cfdcff', size: 0.8, transparent: true, opacity: 0.75, fog: false, sizeAttenuation: true }),
  );
  scene.add(stars);

  // Distant ridge silhouettes around the arena
  const ridgeMat = std('#0a1120', 1, 0, { flatShading: true });
  const ridgeData: [number, number, number, number][] = [
    [-58, -72, 20, 26],
    [-28, -78, 22, 34],
    [0, -80, 18, 24],
    [30, -76, 22, 32],
    [60, -70, 18, 24],
    [-70, 10, 18, 26],
    [70, 14, 18, 28],
    [-62, 64, 22, 28],
    [0, 76, 24, 30],
    [62, 66, 20, 26],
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
    new THREE.MeshStandardMaterial({ map: groundTex, color: '#9aa3c0', roughness: 0.78, metalness: 0.2 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0);
  scene.add(floor);

  // ---------------- Shared materials
  const stone = std('#2a2e3d', 0.92, 0.08);
  const stoneLight = std('#3b4054', 0.88, 0.1);
  const stoneDark = std('#1a1d29', 0.94, 0.05);
  const goldMetal = std('#c7963e', 0.35, 0.85);
  const darkMetal = std('#2c2f3c', 0.5, 0.7);
  const crateMat = std('#ffffff', 0.86, 0.05, { map: makeCrateTexture() });
  const crateTrim = std('#2a1a0f', 0.8, 0.15);

  const crystalMats: Record<string, THREE.MeshStandardMaterial> = {
    cyan: std('#58e6ff', 0.22, 0.2, { emissive: '#2fc8ff', emissiveIntensity: 1.9, flatShading: true }),
    amber: std('#ffb347', 0.22, 0.2, { emissive: '#ff9a1f', emissiveIntensity: 1.7, flatShading: true }),
    violet: std('#c58bff', 0.22, 0.2, { emissive: '#9a5cff', emissiveIntensity: 1.9, flatShading: true }),
    orange: std('#ff8a3a', 0.22, 0.2, { emissive: '#ff6a1c', emissiveIntensity: 1.9, flatShading: true }),
  };

  const glows: { sprite: THREE.Sprite; base: number; phase: number; speed: number }[] = [];
  const addGlow = (color: string, size: number, opacity: number, x: number, y: number, z: number): THREE.Sprite => {
    const sprite = makeGlowSprite(color, size, opacity);
    sprite.position.set(x, y, z);
    scene.add(sprite);
    glows.push({ sprite, base: size, phase: Math.random() * 10, speed: 1.6 + Math.random() * 1.6 });
    return sprite;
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

  // ---------------- Boundary walls and corner towers
  for (const side of [-1, 1]) {
    // north and south walls
    addBox(WORLD - 4, 5.2, 1.8, 0, 2.6, side * EDGE, stone);
    addBox(WORLD - 3.2, 0.4, 2.2, 0, 5.4, side * EDGE, stoneLight);
    addBox(WORLD - 3.8, 0.7, 1.1, 0, 0.35, side * (EDGE - 0.55), stoneDark);
    // east and west walls
    addBox(1.8, 5.2, WORLD - 4, side * EDGE, 2.6, 0, stone);
    addBox(2.2, 0.4, WORLD - 3.2, side * EDGE, 5.4, 0, stoneLight);
    addBox(1.1, 0.7, WORLD - 3.8, side * (EDGE - 0.55), 0.35, 0, stoneDark);
    // battlements
    for (let p = -36; p <= 36; p += 9) {
      addBox(1.6, 1.5, 1.9, p, 6.2, side * EDGE, stoneDark);
      addBox(1.9, 1.5, 1.6, side * EDGE, 6.2, p, stoneDark);
    }
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBox(4.4, 11, 4.4, sx * (EDGE + 0.5), 5.5, sz * (EDGE + 0.5), stone);
      addBox(5.2, 0.7, 5.2, sx * (EDGE + 0.5), 11.3, sz * (EDGE + 0.5), stoneLight);
      addBox(2.6, 2.2, 2.6, sx * (EDGE + 0.5), 12.6, sz * (EDGE + 0.5), stoneDark);
      addGlow('#ffb347', 4.5, 0.5, sx * (EDGE + 0.5), 14.1, sz * (EDGE + 0.5));
    }
  }

  // ---------------- Obstacles from the shared collision list
  let forgeLight: THREE.PointLight | null = null;
  let spireLight: THREE.PointLight | null = null;
  let portalLight: THREE.PointLight | null = null;

  for (const o of balance.obstacles as { x: number; z: number; w: number; d: number; h: number; kind: string }[]) {
    switch (o.kind) {
      case 'pillar': {
        addBox(o.w + 0.6, 0.5, o.d + 0.6, o.x, 0.25, o.z, stoneDark);
        addBox(o.w + 0.2, 0.3, o.d + 0.2, o.x, 0.62, o.z, stone);
        const shaft = new THREE.Mesh(
          new THREE.CylinderGeometry(Math.min(o.w, o.d) * 0.36, Math.min(o.w, o.d) * 0.44, o.h - 1.4, 10),
          stoneLight,
        );
        shaft.position.set(o.x, 0.76 + (o.h - 1.4) / 2, o.z);
        scene.add(shaft);
        const band = new THREE.Mesh(new THREE.TorusGeometry(Math.min(o.w, o.d) * 0.42, 0.07, 6, 16), goldMetal);
        band.rotation.x = Math.PI / 2;
        band.position.set(o.x, 1.5, o.z);
        scene.add(band);
        addBox(o.w + 0.4, 0.32, o.d + 0.4, o.x, o.h - 0.45, o.z, stone);
        addBox(o.w, 0.34, o.d, o.x, o.h - 0.14, o.z, stoneDark);
        // Beacon bowl on top
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.26, 0.3, 8), darkMetal);
        bowl.position.set(o.x, o.h + 0.2, o.z);
        scene.add(bowl);
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.26, 0.7, 6),
          new THREE.MeshBasicMaterial({ color: '#ff9a3c', toneMapped: false }),
        );
        flame.position.set(o.x, o.h + 0.72, o.z);
        scene.add(flame);
        addGlow('#ff8f3d', 2.6, 0.55, o.x, o.h + 0.7, o.z);
        break;
      }
      case 'wall': {
        const longX = o.w >= o.d;
        addBox(o.w + 0.35, 0.5, o.d + 0.35, o.x, 0.25, o.z, stoneDark);
        addBox(o.w, o.h - 0.3, o.d, o.x, 0.45 + (o.h - 0.3) / 2, o.z, stone);
        addBox(o.w + 0.25, 0.24, o.d + 0.25, o.x, o.h + 0.05, o.z, stoneLight);
        // crenels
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
        addBox(o.w + 0.3, 0.45, o.d + 0.3, o.x, 0.22, o.z, stoneDark);
        addBox(o.w, o.h, o.d, o.x, 0.4 + o.h / 2, o.z, stone);
        addBox(o.w * 0.52, o.h * 0.55, o.d * 0.52, o.x - o.w * 0.2, 0.4 + o.h + o.h * 0.24, o.z - o.d * 0.16, stoneLight, 0.22);
        addBox(o.w * 0.34, o.h * 0.34, o.d * 0.34, o.x + o.w * 0.26, 0.4 + o.h + o.h * 0.14, o.z + o.d * 0.22, stoneDark, -0.35);
        addBox(o.w * 0.28, 0.5, o.d * 0.28, o.x + o.w * 0.42, 0.25, o.z - o.d * 0.36, stoneLight, 0.5);
        break;
      }
      case 'crate': {
        const box = addBox(o.w, o.h, o.d, o.x, o.h / 2, o.z, crateMat, (o.x * 0.7 + o.z * 0.3) % 0.6);
        addBox(o.w + 0.06, 0.16, o.d + 0.06, box.position.x, o.h * 0.82, box.position.z, crateTrim, box.rotation.y);
        addBox(o.w + 0.06, 0.16, o.d + 0.06, box.position.x, o.h * 0.2, box.position.z, crateTrim, box.rotation.y);
        break;
      }
      case 'crystal': {
        const zc = o.z;
        const xc = o.x;
        const mat =
          zc > 20
            ? crystalMats.orange
            : zc < -20
              ? (xc < 0 ? crystalMats.cyan : crystalMats.amber)
              : xc < 0
                ? crystalMats.violet
                : crystalMats.cyan;
        addBox(o.w + 0.5, 0.55, o.d + 0.5, xc, 0.27, zc, stoneDark);
        addBox(o.w * 0.8, 0.3, o.d * 0.8, xc, 0.68, zc, stone);
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(o.w * 0.62, 0), mat);
        core.scale.set(0.85, o.h * 0.52, 0.85);
        core.position.set(xc, 0.9 + o.h * 0.5, zc);
        core.rotation.y = Math.random() * Math.PI;
        scene.add(core);
        addGlow(
          zc > 20 ? '#ff8a3a' : zc < -20 ? '#70d6ff' : xc < 0 ? '#c58bff' : '#58e6ff',
          o.h * 1.35,
          0.55,
          xc,
          0.9 + o.h * 0.55,
          zc,
        );
        if (zc > 30 && Math.abs(xc) < 1) {
          portalLight = new THREE.PointLight('#ff8a3d', 42, 26, 2);
          portalLight.position.set(xc, 4, zc);
          scene.add(portalLight);
        }
        break;
      }
      case 'spire': {
        addBox(6.2, 1.2, 6.2, o.x, 0.6, o.z, stoneDark);
        addBox(4.8, 2.0, 4.8, o.x, 2.2, o.z, stone);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 2.1, 9.0, 8), stoneLight);
        shaft.position.set(o.x, 7.5, o.z);
        scene.add(shaft);
        for (const y of [4.2, 8.6]) {
          const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85 - (y - 4) * 0.08, 0.14, 6, 18), goldMetal);
          ring.rotation.x = Math.PI / 2;
          ring.position.set(o.x, y, o.z);
          scene.add(ring);
        }
        const crown = new THREE.Mesh(new THREE.OctahedronGeometry(1.15, 0), crystalMats.cyan);
        crown.scale.set(0.85, 1.7, 0.85);
        crown.position.set(o.x, 13.4, o.z);
        scene.add(crown);
        addGlow('#70d6ff', 8.5, 0.6, o.x, 13.4, o.z);
        spireLight = new THREE.PointLight('#70d6ff', 48, 34, 2);
        spireLight.position.set(o.x, 12, o.z + 2);
        scene.add(spireLight);
        break;
      }
      case 'forge': {
        addBox(3.8, 0.6, 3.8, o.x, 0.3, o.z, stoneDark);
        addBox(2.8, 0.35, 2.8, o.x, 0.78, o.z, stone);
        addBox(1.9, 1.5, 1.9, o.x, 1.7, o.z, darkMetal);
        const ember = new THREE.Mesh(
          new THREE.BoxGeometry(1.4, 0.55, 1.4),
          new THREE.MeshBasicMaterial({ color: '#ff9a3c', toneMapped: false }),
        );
        ember.position.set(o.x, 2.62, o.z);
        scene.add(ember);
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.6, 6), goldMetal);
            post.position.set(o.x + sx * 1.25, 2.3, o.z + sz * 1.25);
            scene.add(post);
          }
        }
        addGlow('#ff9a3c', 6.8, 0.6, o.x, 3.0, o.z);
        forgeLight = new THREE.PointLight('#ff8a3d', 58, 30, 2);
        forgeLight.position.set(o.x, 4.2, o.z);
        scene.add(forgeLight);
        break;
      }
      default:
        addBox(o.w, o.h, o.d, o.x, o.h / 2, o.z, stone);
        break;
    }
  }

  // ---------------- Ambient embers and dust motes over the whole arena
  const emberCount = 110;
  const emberGeo = new THREE.BufferGeometry();
  const emberPos = new Float32Array(emberCount * 3);
  const emberSeed: { x: number; y: number; z: number; speed: number; phase: number }[] = [];
  for (let i = 0; i < emberCount; i++) {
    emberSeed.push({
      x: (Math.random() - 0.5) * 72,
      y: Math.random() * 7,
      z: (Math.random() - 0.5) * 72,
      speed: 0.3 + Math.random() * 0.5,
      phase: Math.random() * 10,
    });
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      color: '#ffb060',
      size: 0.14,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  embers.frustumCulled = false;
  scene.add(embers);

  const moteCount = 90;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed: { x: number; y: number; z: number; phase: number; speed: number }[] = [];
  for (let i = 0; i < moteCount; i++) {
    moteSeed.push({
      x: (Math.random() - 0.5) * 64,
      y: 0.5 + Math.random() * 5,
      z: (Math.random() - 0.5) * 64,
      phase: Math.random() * 10,
      speed: 0.08 + Math.random() * 0.16,
    });
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      color: '#b8c8ff',
      size: 0.1,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  motes.frustumCulled = false;
  scene.add(motes);

  const update = (t: number, dt: number): void => {
    for (const gl of glows) {
      const f = 0.86 + 0.1 * Math.sin(t * gl.speed + gl.phase);
      gl.sprite.scale.setScalar(gl.base * (0.9 + f * 0.16));
    }
    if (forgeLight) forgeLight.intensity = 58 * (0.88 + 0.09 * Math.sin(t * 6.8) + 0.03 * Math.sin(t * 17.1));
    if (spireLight) spireLight.intensity = 48 * (0.85 + 0.12 * Math.sin(t * 2.2));
    if (portalLight) portalLight.intensity = 42 * (0.85 + 0.12 * Math.sin(t * 3.1 + 1));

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
      mp.setXYZ(
        i,
        s.x + Math.sin(t * 0.21 + s.phase) * 1.2,
        0.6 + ((s.y + t * s.speed) % 5.2),
        s.z + Math.cos(t * 0.17 + s.phase) * 1.0,
      );
    }
    mp.needsUpdate = true;
    void dt;
  };

  return { update };
}
