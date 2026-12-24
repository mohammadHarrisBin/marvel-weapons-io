import * as THREE from 'three';
import { makeGlowSprite } from './fx';

function std(color: THREE.ColorRepresentation, roughness = 0.8, metalness = 0.1, extra: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function cast(mesh: THREE.Mesh, receive = true): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = receive;
  return mesh;
}

function makeStoneTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#12151f';
  g.fillRect(0, 0, size, size);
  const tiles = 4;
  const step = size / tiles;
  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const shade = 24 + Math.floor(Math.random() * 14);
      const r = shade + Math.floor(Math.random() * 4);
      const gg = shade + 4 + Math.floor(Math.random() * 4);
      const b = shade + 14 + Math.floor(Math.random() * 8);
      g.fillStyle = `rgb(${r},${gg},${b})`;
      const inset = 3;
      const off = row % 2 === 0 ? 0 : step / 2;
      g.fillRect((col * step + off) % size + inset, row * step + inset, step - inset * 2, step - inset * 2);
      // subtle tile highlight and speckles
      g.fillStyle = 'rgba(255,255,255,0.035)';
      g.fillRect((col * step + off) % size + inset, row * step + inset, step - inset * 2, 3);
      for (let k = 0; k < 14; k++) {
        g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + Math.random() * 0.05})`;
        const px = (col * step + off) % size + inset + Math.random() * (step - inset * 2);
        const py = row * step + inset + Math.random() * (step - inset * 2);
        g.fillRect(px, py, 1 + Math.random() * 4, 1 + Math.random() * 2);
      }
    }
  }
  // cracks
  g.strokeStyle = 'rgba(5,7,12,0.55)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 7; i++) {
    let x = Math.random() * size;
    let y = Math.random() * size;
    g.beginPath();
    g.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (Math.random() - 0.5) * 60;
      y += (Math.random() - 0.5) * 60;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeCrateTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  g.fillStyle = '#5d3d24';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.13)' : 'rgba(255,220,160,0.06)';
    g.fillRect(0, i * (size / 5), size, 2);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(i * (size / 5), 0, 2, size);
  }
  for (let k = 0; k < 250; k++) {
    g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,225,180' : '20,10,0'},${0.03 + Math.random() * 0.06})`;
    g.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 28, 1);
  }
  g.strokeStyle = '#2e1d10';
  g.lineWidth = 18;
  g.strokeRect(0, 0, size, size);
  g.strokeStyle = 'rgba(40,25,12,0.8)';
  g.lineWidth = 12;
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

export function buildYard(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isMobile: boolean): Yard {
  scene.background = new THREE.Color('#050812');
  scene.fog = new THREE.FogExp2('#060a15', 0.0145);

  // ---------------- Lights
  const hemi = new THREE.HemisphereLight('#6f8bd8', '#1c1310', 0.72);
  scene.add(hemi);

  const moonLight = new THREE.DirectionalLight('#a9c2ff', 2.5);
  moonLight.position.set(-7, 15, 11);
  moonLight.target.position.set(0, 0, -4.5);
  moonLight.castShadow = true;
  const sm = isMobile ? 1024 : 2048;
  moonLight.shadow.mapSize.set(sm, sm);
  moonLight.shadow.camera.left = -13;
  moonLight.shadow.camera.right = 13;
  moonLight.shadow.camera.top = 15;
  moonLight.shadow.camera.bottom = -12;
  moonLight.shadow.camera.near = 1;
  moonLight.shadow.camera.far = 48;
  moonLight.shadow.bias = -0.0005;
  moonLight.shadow.normalBias = 0.035;
  scene.add(moonLight, moonLight.target);

  const warmFill = new THREE.DirectionalLight('#ff9d5c', 0.42);
  warmFill.position.set(8, 5, 12);
  scene.add(warmFill);

  // ---------------- Sky
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(3.1, 24, 18),
    new THREE.MeshBasicMaterial({ color: '#f2e2c2', fog: false }),
  );
  moon.position.set(-9.5, 15.5, -40);
  scene.add(moon);
  const moonGlow = makeGlowSprite('#ffe6bd', 17, 0.4);
  moonGlow.material.fog = false;
  moonGlow.position.copy(moon.position);
  scene.add(moonGlow);

  // Stars
  const starGeo = new THREE.BufferGeometry();
  const starPos: number[] = [];
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2;
    const el = 0.1 + Math.random() * 1.2;
    const r = 55 + Math.random() * 25;
    starPos.push(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r + 3, Math.sin(a) * Math.cos(el) * r - 15);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: '#cfdcff', size: 0.32, transparent: true, opacity: 0.75, fog: false, sizeAttenuation: true }),
  );
  scene.add(stars);

  // Distant ridge silhouettes
  const ridgeMat = std('#0a1120', 1, 0, { flatShading: true });
  const ridgeData: [number, number, number, number][] = [
    [-26, -46, 13, 17],
    [-14, -49, 12, 21],
    [-2, -50, 11, 15],
    [10, -48, 14, 20],
    [24, -45, 12, 17],
  ];
  for (const [x, z, radius, height] of ridgeData) {
    const peak = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 5), ridgeMat);
    peak.position.set(x, height / 2 - 0.2, z);
    peak.rotation.y = Math.random() * Math.PI;
    scene.add(peak);
  }

  // ---------------- Floor
  const floorTex = makeStoneTexture(renderer);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(38, 46),
    new THREE.MeshStandardMaterial({ map: floorTex, color: '#9aa3c0', roughness: 0.72, metalness: 0.28 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -4);
  floor.receiveShadow = true;
  scene.add(floor);

  // ---------------- Training circle markings
  const ringMatGold = new THREE.MeshBasicMaterial({
    color: '#e2ac4d',
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const ringMatDim = ringMatGold.clone();
  ringMatDim.opacity = 0.16;
  const ringMatCyan = new THREE.MeshBasicMaterial({
    color: '#58c8e8',
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const addArenaRing = (inner: number, outer: number, mat: THREE.Material, z = -5.0) => {
    const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 96), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.022, z);
    scene.add(ring);
  };
  addArenaRing(5.55, 5.75, ringMatGold);
  addArenaRing(5.95, 6.02, ringMatDim);
  addArenaRing(3.25, 3.36, ringMatDim);
  addArenaRing(1.18, 1.26, ringMatCyan);
  addArenaRing(0.45, 0.51, ringMatGold);
  // Tick marks around the ring
  for (let i = 0; i < 12; i++) {
    const tick = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.62), i % 3 === 0 ? ringMatGold : ringMatDim);
    const a = (i / 12) * Math.PI * 2;
    tick.rotation.x = -Math.PI / 2;
    tick.rotation.z = -a;
    tick.position.set(Math.sin(a) * 4.65, 0.023, -5.0 + Math.cos(a) * 4.65);
    scene.add(tick);
  }
  // Central diamond emblem
  for (const offset of [0, Math.PI / 2]) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 1.25), ringMatGold);
    bar.rotation.x = -Math.PI / 2;
    bar.rotation.z = Math.PI / 4 + offset;
    bar.position.set(0, 0.026, -5.0);
    scene.add(bar);
  }

  // ---------------- Walls
  const stone = std('#2a2e3d', 0.92, 0.08);
  const stoneLight = std('#3b4054', 0.88, 0.1);
  const stoneDark = std('#1a1d29', 0.94, 0.05);
  const goldMetal = std('#c7963e', 0.35, 0.85);

  const addBlock = (size: [number, number, number], pos: [number, number, number], mat: THREE.Material, receive = true) => {
    const mesh = cast(new THREE.Mesh(new THREE.BoxGeometry(...size), mat), receive);
    mesh.position.set(...pos);
    scene.add(mesh);
    return mesh;
  };

  // Side walls
  for (const side of [-1, 1]) {
    addBlock([0.8, 2.6, 34], [side * 8.95, 1.3, -4.2], stone);
    addBlock([1.05, 0.24, 34], [side * 8.95, 2.7, -4.2], stoneLight);
    addBlock([0.16, 0.14, 34], [side * 8.5, 2.15, -4.2], stoneDark);
    // Buttresses
    for (let z = -14; z <= 8; z += 4.4) {
      addBlock([0.75, 3.0, 0.8], [side * 8.45, 1.5, z], stoneLight);
      addBlock([0.95, 0.28, 1.0], [side * 8.45, 3.1, z], stone);
    }
  }

  // Back wall
  addBlock([18.7, 4.0, 0.9], [0, 2.0, -16.5], stone);
  addBlock([19.1, 0.3, 1.15], [0, 4.1, -16.5], stoneLight);
  addBlock([18.9, 0.6, 1.0], [0, 0.3, -16.35], stoneDark);
  addBlock([18.8, 0.16, 0.16], [0, 3.3, -16.02], stoneLight);
  for (let x = -8; x <= 8; x += 4) {
    addBlock([1.0, 4.5, 1.25], [x === 0 ? 3.2 : x, 2.25, -16.05], stoneLight);
    addBlock([1.25, 0.3, 1.45], [x === 0 ? 3.2 : x, 4.55, -16.05], stone);
  }

  // Crimson banners on the back wall
  const bannerMat = std('#70141f', 0.9, 0.05, { side: THREE.DoubleSide });
  const bannerGold = std('#d0a04a', 0.5, 0.6, { side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const banner = cast(new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.7, 0.06), bannerMat), false);
    banner.position.set(side * 6.3, 2.55, -15.95);
    scene.add(banner);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.2, 0.07), bannerGold);
    stripe.position.set(side * 6.3, 2.55, -15.9);
    scene.add(stripe);
    const emblem = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.39, 24), new THREE.MeshBasicMaterial({ color: '#e3b45c', side: THREE.DoubleSide, toneMapped: false }));
    emblem.position.set(side * 6.3, 2.78, -15.88);
    scene.add(emblem);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.06), bannerMat);
    tail.position.set(side * 6.3, 1.04, -15.95);
    tail.rotation.z = Math.PI / 4;
    scene.add(tail);
  }

  // ---------------- Gate at the back
  const gateX = 3.3;
  for (const side of [-1, 1]) {
    addBlock([1.0, 5.2, 1.2], [side * gateX, 2.6, -15.65], stoneLight);
    addBlock([1.3, 0.5, 1.5], [side * gateX, 0.25, -15.65], stoneDark);
    addBlock([1.25, 0.35, 1.4], [side * gateX, 5.35, -15.65], stone);
    addBlock([0.4, 4.2, 0.1], [side * (gateX - 0.56), 2.7, -15.0], goldMetal);
  }
  addBlock([8.3, 0.55, 1.3], [0, 5.95, -15.6], stoneLight);
  addBlock([9.3, 0.34, 1.9], [0, 6.4, -15.6], stoneDark);
  addBlock([10.2, 0.25, 2.3], [0, 6.74, -15.6], std('#202433', 0.7, 0.25));
  // Upturned roof tips
  for (const side of [-1, 1]) {
    const tip = addBlock([1.5, 0.22, 2.2], [side * 5.6, 6.92, -15.6], stoneDark);
    tip.rotation.z = side * 0.32;
  }
  // Gate plaque
  addBlock([1.75, 0.92, 0.14], [0, 5.95, -14.92], stoneDark);
  const plaqueRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.29, 0.045, 8, 28),
    new THREE.MeshBasicMaterial({ color: '#e8b75a', toneMapped: false }),
  );
  plaqueRing.position.set(0, 5.95, -14.84);
  scene.add(plaqueRing);
  const plaqueGem = new THREE.Mesh(
    new THREE.CircleGeometry(0.12, 20),
    new THREE.MeshBasicMaterial({ color: '#ff9d3d', toneMapped: false }),
  );
  plaqueGem.position.set(0, 5.95, -14.83);
  scene.add(plaqueGem);

  // Lanterns hanging under the gate
  const lanternMat = new THREE.MeshStandardMaterial({
    color: '#ff8b3a',
    emissive: '#ff6a1c',
    emissiveIntensity: 2.4,
    roughness: 0.4,
  });
  for (const side of [-1, 1]) {
    const cord = addBlock([0.035, 0.75, 0.035], [side * 1.85, 5.1, -14.75], stoneDark, false);
    cord.castShadow = false;
    const lantern = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.58, 8), lanternMat), false);
    lantern.position.set(side * 1.85, 4.45, -14.75);
    scene.add(lantern);
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.2, 8), stoneDark);
    top.position.set(side * 1.85, 4.82, -14.75);
    scene.add(top);
    const glow = makeGlowSprite('#ff8b3a', 2.2, 0.55);
    glow.position.set(side * 1.85, 4.45, -14.7);
    scene.add(glow);
  }
  const gateLight = new THREE.PointLight('#ff8a3d', 55, 17, 2);
  gateLight.position.set(0, 4.3, -13.6);
  scene.add(gateLight);

  // ---------------- Pillars and braziers
  const torches: { light?: THREE.PointLight; flame?: THREE.Mesh; base: number; phase: number; glow?: THREE.Sprite }[] = [];
  const addPillar = (x: number, z: number, height: number, withLight: boolean) => {
    addBlock([1.25, 0.5, 1.25], [x, 0.25, z], stoneDark);
    addBlock([1.0, 0.28, 1.0], [x, 0.62, z], stone);
    const shaft = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.48, height - 1.4, 10), stoneLight));
    shaft.position.set(x, 0.76 + (height - 1.4) / 2, z);
    scene.add(shaft);
    const band = cast(new THREE.Mesh(new THREE.TorusGeometry(0.435, 0.06, 8, 18), goldMetal), false);
    band.rotation.x = Math.PI / 2;
    band.position.set(x, 1.35, z);
    scene.add(band);
    addBlock([1.25, 0.28, 1.25], [x, height - 0.5, z], stone);
    addBlock([0.92, 0.3, 0.92], [x, height - 0.25, z], stoneDark);
    const bowl = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.26, 0.3, 10), std('#2c2f3c', 0.5, 0.7)));
    bowl.position.set(x, height, z);
    scene.add(bowl);
    const flameMat = new THREE.MeshBasicMaterial({ color: '#ff9a3c', toneMapped: false });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.66, 7), flameMat);
    flame.position.set(x, height + 0.5, z);
    scene.add(flame);
    const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 6), new THREE.MeshBasicMaterial({ color: '#ffe2a0', toneMapped: false }));
    flameCore.position.set(x, height + 0.42, z);
    scene.add(flameCore);
    const glow = makeGlowSprite('#ff8f3d', 2.6, 0.6);
    glow.position.set(x, height + 0.45, z);
    scene.add(glow);
    let light: THREE.PointLight | undefined;
    if (withLight) {
      light = new THREE.PointLight('#ff8a3d', 62, 19, 2);
      light.position.set(x, height + 0.7, z);
      scene.add(light);
    }
    torches.push({ light, flame, base: height + 0.5, phase: Math.random() * 10, glow });
  };

  // Front pair with light, back pair without.
  addPillar(-7.45, 1.2, 5.0, true);
  addPillar(7.45, 1.2, 5.0, true);
  addPillar(-7.55, -13.0, 5.4, false);
  addPillar(7.55, -13.0, 5.4, false);

  // ---------------- Crates and barrels
  const crateTex = makeCrateTexture();
  const crateMat = std('#ffffff', 0.86, 0.05, { map: crateTex });
  const crateTrim = std('#2a1a0f', 0.8, 0.15);
  const metalBand = std('#5a6070', 0.45, 0.75);

  const addCrate = (x: number, y: number, z: number, size: number, rot = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = rot;
    const box = cast(new THREE.Mesh(new THREE.BoxGeometry(size, size, size), crateMat));
    g.add(box);
    // Corner posts on four vertical edges
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = cast(new THREE.Mesh(new THREE.BoxGeometry(size * 0.09, size * 1.01, size * 0.09), metalBand), false);
        post.position.set(sx * size * 0.46, 0, sz * size * 0.46);
        g.add(post);
      }
    }
    for (const sy of [-1, 1]) {
      const band = cast(new THREE.Mesh(new THREE.BoxGeometry(size * 1.02, size * 0.075, size * 1.02), crateTrim), false);
      band.position.y = sy * size * 0.4;
      g.add(band);
    }
    scene.add(g);
  };

  addCrate(-6.15, 0.55, -2.9, 1.1, 0.15);
  addCrate(-5.05, 0.42, -3.65, 0.84, -0.3);
  addCrate(-6.05, 1.47, -3.0, 0.74, -0.35);
  addCrate(6.35, 0.6, -7.5, 1.2, 0.3);
  addCrate(6.5, 0.42, -6.25, 0.84, -0.2);
  addCrate(6.25, 1.32, -7.45, 0.84, 0.62);
  addCrate(-6.75, 0.48, 4.3, 0.96, 0.25);
  addCrate(6.85, 0.45, 4.0, 0.9, -0.4);
  addCrate(5.9, 0.36, 4.7, 0.72, 0.7);

  const addBarrel = (x: number, z: number) => {
    const barrel = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.95, 14), std('#4c3322', 0.8, 0.15)));
    barrel.position.set(x, 0.475, z);
    scene.add(barrel);
    for (const y of [0.22, 0.72]) {
      const hoop = cast(new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.035, 6, 18), metalBand), false);
      hoop.rotation.x = Math.PI / 2;
      hoop.position.set(x, y, z);
      scene.add(hoop);
    }
  };
  addBarrel(-7.5, 5.3);
  addBarrel(5.0, -3.85);

  // Weapon rack by the right wall
  const rack = new THREE.Group();
  rack.position.set(8.25, 0, -4.2);
  const rackWood = std('#3d2a1c', 0.85, 0.05);
  const rPostA = cast(new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.0, 0.14), rackWood));
  rPostA.position.set(0, 1.0, -0.9);
  rack.add(rPostA);
  const rPostB = cast(new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.0, 0.14), rackWood));
  rPostB.position.set(0, 1.0, 0.9);
  rack.add(rPostB);
  for (const y of [0.75, 1.65]) {
    const bar = cast(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 2.0), rackWood));
    bar.position.set(0, y, 0);
    rack.add(bar);
  }
  for (let i = 0; i < 3; i++) {
    const staff = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.3, 8), std('#6b4b31', 0.8, 0.1)));
    staff.position.set(-0.28, 1.15, -0.55 + i * 0.55);
    staff.rotation.x = 0.08 * (i - 1);
    staff.rotation.z = 0.08;
    rack.add(staff);
    const tip = cast(new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.3, 7), std('#aab2c0', 0.3, 0.9)));
    tip.position.set(-0.36, 2.35, -0.55 + i * 0.55);
    rack.add(tip);
  }
  scene.add(rack);

  // Stone benches along the sides
  for (const side of [-1, 1]) {
    addBlock([0.9, 0.18, 2.4], [side * 7.7, 0.55, -8.4], stone);
    addBlock([0.65, 0.46, 0.5], [side * 7.7, 0.23, -9.3], stoneDark);
    addBlock([0.65, 0.46, 0.5], [side * 7.7, 0.23, -7.5], stoneDark);
  }

  // ---------------- Ambient embers
  const emberCount = 70;
  const emberGeo = new THREE.BufferGeometry();
  const emberPos = new Float32Array(emberCount * 3);
  const emberSeed: { x: number; y: number; z: number; speed: number; phase: number; drift: number }[] = [];
  for (let i = 0; i < emberCount; i++) {
    emberSeed.push({
      x: (Math.random() - 0.5) * 17,
      y: Math.random() * 6,
      z: -15 + Math.random() * 23,
      speed: 0.25 + Math.random() * 0.5,
      phase: Math.random() * 10,
      drift: (Math.random() - 0.5) * 0.5,
    });
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(
    emberGeo,
    new THREE.PointsMaterial({
      color: '#ffb060',
      size: 0.075,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  embers.frustumCulled = false;
  scene.add(embers);

  // Drifting dust motes in the light
  const moteCount = 90;
  const moteGeo = new THREE.BufferGeometry();
  const motePos = new Float32Array(moteCount * 3);
  const moteSeed: { x: number; y: number; z: number; phase: number; speed: number }[] = [];
  for (let i = 0; i < moteCount; i++) {
    moteSeed.push({
      x: (Math.random() - 0.5) * 14,
      y: 0.4 + Math.random() * 4,
      z: -12 + Math.random() * 17,
      phase: Math.random() * 10,
      speed: 0.08 + Math.random() * 0.16,
    });
  }
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({
      color: '#b8c8ff',
      size: 0.055,
      transparent: true,
      opacity: 0.38,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  motes.frustumCulled = false;
  scene.add(motes);

  const update = (t: number) => {
    // Torch flicker
    for (const tr of torches) {
      const f = 0.82 + 0.12 * Math.sin(t * 11 + tr.phase) + 0.06 * Math.sin(t * 23.7 + tr.phase * 2.1);
      if (tr.light) tr.light.intensity = 62 * f;
      if (tr.flame) {
        tr.flame.scale.set(0.85 + f * 0.2, 0.8 + f * 0.35, 0.85 + f * 0.2);
        tr.flame.rotation.y = t * 1.7 + tr.phase;
      }
      if (tr.glow) tr.glow.scale.setScalar(2.35 + f * 0.55);
    }
    gateLight.intensity = 55 * (0.9 + 0.07 * Math.sin(t * 7.3) + 0.03 * Math.sin(t * 19.1));

    // Embers rise and wrap
    const ep = emberGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < emberCount; i++) {
      const s = emberSeed[i];
      const y = (s.y + t * s.speed) % 6.5;
      ep.setXYZ(i, s.x + Math.sin(t * 0.6 + s.phase) * 0.7 + t * s.drift * 0.2, y + 0.1, s.z + Math.cos(t * 0.45 + s.phase) * 0.5);
    }
    ep.needsUpdate = true;

    // Motes drift softly
    const mp = moteGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < moteCount; i++) {
      const s = moteSeed[i];
      mp.setXYZ(
        i,
        s.x + Math.sin(t * 0.21 + s.phase) * 0.9,
        0.5 + ((s.y + t * s.speed) % 4.2),
        s.z + Math.cos(t * 0.17 + s.phase) * 0.8,
      );
    }
    mp.needsUpdate = true;
  };

  return { update };
}
