import * as THREE from 'three';
import balance from '../../shared/balance.json';
import { makeGlowSprite } from './fx';

const WORLD = 172; // ground plane size (world goes from -86 to 86)
const EDGE = 79.8; // boundary wall position
const ARENA_HALF = 76;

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

  // Base stone tiles: bright slate so the floor reads clearly on a phone outdoors
  g.fillStyle = '#39415a';
  g.fillRect(0, 0, S, S);
  const cells = 10;
  const step = S / cells;
  for (let row = 0; row < cells; row++) {
    for (let col = 0; col < cells; col++) {
      const shade = 64 + Math.floor(Math.random() * 22);
      g.fillStyle = `rgb(${shade},${shade + 7},${shade + 24})`;
      const inset = 2;
      g.fillRect(col * step + inset, row * step + inset, step - inset * 2, step - inset * 2);
      g.fillStyle = 'rgba(255,255,255,0.08)';
      g.fillRect(col * step + inset, row * step + inset, step - inset * 2, 3);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + Math.random() * 0.04})`;
        g.fillRect(
          col * step + Math.random() * step,
          row * step + Math.random() * step,
          2 + Math.random() * 14,
          1 + Math.random() * 3,
        );
      }
    }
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
    stripGrad.addColorStop(0.5, zone.color + '0.2)');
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
    padGrad.addColorStop(0, zone.color + '0.42)');
    padGrad.addColorStop(0.65, zone.color + '0.2)');
    padGrad.addColorStop(1, zone.color + '0.03)');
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

    g.strokeStyle = zone.color + '0.8)';
    g.lineWidth = 6;
    const e = u(6.5);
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

  // Center plaza (The Forge): gold rings and spokes, sized for the open middle
  const cx = px(0);
  const cz = pz(0);
  const ringGold = 'rgba(255,206,110,';
  const ringGlow = g.createRadialGradient(cx, cz, u(1), cx, cz, u(19));
  ringGlow.addColorStop(0, ringGold + '0.42)');
  ringGlow.addColorStop(0.7, ringGold + '0.16)');
  ringGlow.addColorStop(1, ringGold + '0.02)');
  g.fillStyle = ringGlow;
  g.beginPath();
  g.arc(cx, cz, u(19), 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ringGold + '0.9)';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(cx, cz, u(18), 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 3;
  g.strokeStyle = ringGold + '0.6)';
  g.beginPath();
  g.arc(cx, cz, u(15), 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = ringGold + '0.42)';
  g.lineWidth = 3;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * u(3.2), cz + Math.sin(a) * u(3.2));
    g.lineTo(cx + Math.cos(a) * u(17.4), cz + Math.sin(a) * u(17.4));
    g.stroke();
  }
  g.strokeStyle = ringGold + '0.7)';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(cx, cz, u(3.4), 0, Math.PI * 2);
  g.stroke();

  // Arena rim line so the play area edge reads clearly
  g.strokeStyle = 'rgba(180,202,255,0.4)';
  g.lineWidth = 5;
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
  g.fillStyle = '#96683f';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.13)' : 'rgba(255,220,160,0.12)';
    g.fillRect(0, i * (size / 5), size, 2);
  }
  g.strokeStyle = '#4a301c';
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
  update: (t: number, dt: number, px?: number, pz?: number) => void;
}

/**
 * The open arena: a 152 x 152 unit courtyard with four landmark zones around a
 * wide central forge plaza, plus walls, pillars, ruins, crates and crystals
 * matching the collision boxes in shared/balance.json. Built from simple
 * shapes, shadows off, with a light dusk haze hiding the far edge on phones.
 * Lights and colours are kept bright so the yard reads clearly on a phone screen
 * outdoors while the dusk mood stays.
 */
export function buildYard(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isMobile: boolean): Yard {
  scene.background = new THREE.Color('#2b3d66');
  scene.fog = new THREE.FogExp2('#34497a', isMobile ? 0.0072 : 0.0062);

  // ---------------- Lights (cheap: ambient + hemisphere + key + fill, no shadows)
  scene.add(new THREE.AmbientLight('#8ea4d6', 0.85));
  scene.add(new THREE.HemisphereLight('#d6e4ff', '#6f6274', 1.7));
  const moonLight = new THREE.DirectionalLight('#fff6e6', 3.0);
  moonLight.position.set(-24, 42, 30);
  scene.add(moonLight);
  const warmFill = new THREE.DirectionalLight('#ffbe8a', 1.0);
  warmFill.position.set(28, 14, -30);
  scene.add(warmFill);

  // ---------------- Lit sky dome (soft dusk gradient) and moon
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(230, 20, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color('#1f3766') },
        mid: { value: new THREE.Color('#5a78b4') },
        glow: { value: new THREE.Color('#f2b27a') },
      },
      vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader:
        'varying vec3 vPos; uniform vec3 top; uniform vec3 mid; uniform vec3 glow; void main(){ float h = normalize(vPos).y; vec3 c = mix(mid, top, smoothstep(0.0, 0.55, h)); c = mix(glow, c, smoothstep(-0.05, 0.22, h)); gl_FragColor = vec4(c, 1.0); }',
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
  for (let i = 0; i < 200; i++) {
    const a = Math.random() * Math.PI * 2;
    const el = 0.3 + Math.random() * 1.1;
    const r = 190 + Math.random() * 30;
    starPos.push(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r + 10, Math.sin(a) * Math.cos(el) * r - 20);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: '#e8f0ff', size: 1.0, transparent: true, opacity: 0.6, fog: false, sizeAttenuation: true }),
  );
  scene.add(stars);

  // Distant ridge silhouettes around the arena
  const ridgeMat = std('#3a4d7c', 1, 0, { flatShading: true });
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
    new THREE.MeshStandardMaterial({ map: groundTex, color: '#ffffff', roughness: 0.84, metalness: 0.05 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0);
  scene.add(floor);

  // ---------------- Shared materials (mid-bright stone so shapes read in daylight)
  const stone = std('#6a7390', 0.92, 0.08);
  const stoneLight = std('#909ab8', 0.88, 0.1);
  const stoneDark = std('#49506a', 0.94, 0.05);
  const goldMetal = std('#e2b45c', 0.35, 0.8);
  const darkMetal = std('#565d78', 0.5, 0.65);
  const crateMat = std('#ffffff', 0.86, 0.05, { map: makeCrateTexture() });
  const crateTrim = std('#4c3320', 0.8, 0.15);

  const crystalMats: Record<string, THREE.MeshStandardMaterial> = {
    cyan: std('#6feaff', 0.22, 0.2, { emissive: '#38d4ff', emissiveIntensity: 1.6, flatShading: true }),
    amber: std('#ffc061', 0.22, 0.2, { emissive: '#ffa62e', emissiveIntensity: 1.45, flatShading: true }),
    violet: std('#d3a4ff', 0.22, 0.2, { emissive: '#a56bff', emissiveIntensity: 1.6, flatShading: true }),
    orange: std('#ff9f58', 0.22, 0.2, { emissive: '#ff7a2c', emissiveIntensity: 1.6, flatShading: true }),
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
    for (let p = -72; p <= 72; p += 12) {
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
          zc > 44
            ? crystalMats.orange
            : zc < -44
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
          zc > 44 ? '#ff9a4a' : zc < -44 ? (xc < 0 ? '#70d6ff' : '#ffc061') : xc < 0 ? '#c58bff' : '#70d6ff',
          o.h * 1.35,
          0.55,
          xc,
          0.9 + o.h * 0.55,
          zc,
        );
        if (zc > 60 && Math.abs(xc) < 1) {
          portalLight = new THREE.PointLight('#ff8a3d', 55, 34, 2);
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
        spireLight = new THREE.PointLight('#70d6ff', 60, 40, 2);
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
        forgeLight = new THREE.PointLight('#ff8a3d', 70, 36, 2);
        forgeLight.position.set(o.x, 4.2, o.z);
        scene.add(forgeLight);
        break;
      }
      default:
        addBox(o.w, o.h, o.d, o.x, o.h / 2, o.z, stone);
        break;
    }
  }

  // ---------------- Ambient embers and dust motes: two clouds that follow the camera so
  // the whole bigger arena stays alive while only a small near field is drawn.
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
      size: 0.16,
      transparent: true,
      opacity: 0.6,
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

  const update = (t: number, dt: number, px = 0, pz = 0): void => {
    for (const gl of glows) {
      const f = 0.86 + 0.1 * Math.sin(t * gl.speed + gl.phase);
      gl.sprite.scale.setScalar(gl.base * (0.9 + f * 0.16));
    }
    // Keep the small ember and mote clouds centred on the player, wherever they walk in the big yard.
    embers.position.set(px, 0, pz);
    motes.position.set(px, 0, pz);
    if (forgeLight) forgeLight.intensity = 70 * (0.88 + 0.09 * Math.sin(t * 6.8) + 0.03 * Math.sin(t * 17.1));
    if (spireLight) spireLight.intensity = 60 * (0.85 + 0.12 * Math.sin(t * 2.2));
    if (portalLight) portalLight.intensity = 55 * (0.85 + 0.12 * Math.sin(t * 3.1 + 1));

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
