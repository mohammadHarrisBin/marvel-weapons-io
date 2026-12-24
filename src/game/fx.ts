import * as THREE from 'three';

let sharedGlow: THREE.CanvasTexture | null = null;

/** Soft round glow texture, generated once. */
export function glowTexture(): THREE.CanvasTexture {
  if (sharedGlow) return sharedGlow;
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.85)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.32)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  sharedGlow = new THREE.CanvasTexture(c);
  sharedGlow.colorSpace = THREE.SRGBColorSpace;
  return sharedGlow;
}

export function makeGlowSprite(color: THREE.ColorRepresentation, size: number, opacity = 0.85): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(),
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}

const PARTICLE_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 140.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const PARTICLE_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vColor, vAlpha * soft * soft);
  }
`;

type SpawnOpts = {
  gravity?: number;
  drag?: number;
  alpha?: number;
  grow?: number;
};

/** Pooled additive or normal-blended point particles. */
export class ParticlePool {
  readonly points: THREE.Points;
  private max: number;
  private pos: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private alpha: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private maxLife: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private size0: Float32Array;
  private alpha0: Float32Array;
  private grow: Float32Array;
  private cursor = 0;
  private material: THREE.ShaderMaterial;
  private geo: THREE.BufferGeometry;

  constructor(max: number, additive: boolean) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.alpha0 = new Float32Array(max);
    this.grow = new Float32Array(max);

    for (let i = 0; i < max; i++) {
      this.pos[i * 3 + 1] = -999;
      this.alpha[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.geo = geo;

    this.material = new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERT,
      fragmentShader: PARTICLE_FRAG,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
  }

  setViewport(heightPx: number, fovDeg: number): void {
    const f = (fovDeg * Math.PI) / 180;
    this.material.uniforms.uScale.value = heightPx / (2 * Math.tan(f / 2));
  }

  spawn(
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    color: THREE.ColorRepresentation,
    size: number,
    lifetime: number,
    opts: SpawnOpts = {},
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = px;
    this.pos[i * 3 + 1] = py;
    this.pos[i * 3 + 2] = pz;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    const c = color instanceof THREE.Color ? color : new THREE.Color(color);
    this.col[i * 3] = c.r;
    this.col[i * 3 + 1] = c.g;
    this.col[i * 3 + 2] = c.b;
    this.size0[i] = size;
    this.size[i] = size;
    this.life[i] = lifetime;
    this.maxLife[i] = lifetime;
    this.grav[i] = opts.gravity ?? -6;
    this.drag[i] = opts.drag ?? 0.8;
    this.alpha0[i] = opts.alpha ?? 0.9;
    this.alpha[i] = this.alpha0[i];
    this.grow[i] = opts.grow ?? 0;
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      any = true;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        this.size[i] = 0;
        this.pos[i * 3 + 1] = -999;
        continue;
      }
      const i3 = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= d;
      this.vel[i3 + 1] = this.vel[i3 + 1] * d + this.grav[i] * dt;
      this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const k = this.life[i] / this.maxLife[i];
      const grow = this.grow[i];
      this.size[i] = this.size0[i] * (grow > 0 ? 1 + (1 - k) * grow : 0.45 + 0.55 * k);
      this.alpha[i] = this.alpha0[i] * Math.pow(k, 0.7) * Math.min(1, (1 - k) * 14 + 0.25);
    }
    if (any || this.points.visible) {
      this.geo.attributes.position.needsUpdate = true;
      this.geo.attributes.aColor.needsUpdate = true;
      this.geo.attributes.aSize.needsUpdate = true;
      this.geo.attributes.aAlpha.needsUpdate = true;
    }
  }

  clear(): void {
    for (let i = 0; i < this.max; i++) {
      this.life[i] = 0;
      this.alpha[i] = 0;
      this.size[i] = 0;
      this.pos[i * 3 + 1] = -999;
    }
  }
}

export type FxUpdate = (obj: THREE.Object3D, age: number, k: number, dt: number) => void;

export interface FxItem {
  obj: THREE.Object3D;
  age: number;
  life: number;
  update?: FxUpdate;
  onEnd?: () => void;
}

/** Shared unit primitives for stretchy bolts and beams. */
let boltGeo: THREE.CylinderGeometry | null = null;
export function unitCylinder(): THREE.CylinderGeometry {
  if (!boltGeo) boltGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, false);
  return boltGeo;
}

let beamGeo: THREE.CylinderGeometry | null = null;
export function unitBeam(): THREE.CylinderGeometry {
  if (!beamGeo) beamGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
  return beamGeo;
}

const Y_AXIS = new THREE.Vector3(0, 1, 0);

/** Place a unit cylinder mesh so it spans from a to b with the given radius. */
export function spanCylinder(mesh: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, radius: number): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(0.001, dir.length());
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(Y_AXIS, dir.normalize());
  mesh.scale.set(radius, len, radius);
}
