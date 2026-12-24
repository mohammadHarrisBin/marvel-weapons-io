import * as THREE from 'three';

/**
 * Procedural canvas textures. Everything is generated in code once and cached,
 * so the yard has real surface detail (blocks, grime, cracks, brushed metal,
 * cloth banners, runes) without image files. Every texture is cheap to sample
 * and shares one cache across props.
 */

const cache = new Map<string, THREE.CanvasTexture>();

function makeCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finish(key: string, canvas: HTMLCanvasElement, repeatX = 1, repeatY = repeatX): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 4;
  cache.set(key, t);
  return t;
}

/** Small deterministic random generator so textures look the same on every load. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex: string, amount: number): string {
  const [r, g, b] = hexToRgb(hex);
  const f = (v: number): number => Math.max(0, Math.min(255, Math.round(v + amount)));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
}

function speckle(g: CanvasRenderingContext2D, w: number, h: number, count: number, rand: () => number): void {
  for (let i = 0; i < count; i++) {
    const light = rand() > 0.5;
    g.fillStyle = light ? `rgba(255,255,255,${0.03 + rand() * 0.07})` : `rgba(0,0,0,${0.04 + rand() * 0.1})`;
    const s = 1 + rand() * 2.2;
    g.fillRect(rand() * w, rand() * h, s, s);
  }
}

function crack(g: CanvasRenderingContext2D, x: number, y: number, len: number, rand: () => number): void {
  g.strokeStyle = 'rgba(10,14,26,0.55)';
  g.lineWidth = 1.2;
  g.beginPath();
  g.moveTo(x, y);
  let px = x;
  let py = y;
  for (let i = 0; i < 6; i++) {
    px += (rand() - 0.5) * len * 0.5;
    py += rand() * len * 0.32;
    g.lineTo(px, py);
    if (rand() < 0.35) {
      g.moveTo(px, py);
      g.lineTo(px + (rand() - 0.5) * len * 0.45, py + rand() * len * 0.25);
      g.moveTo(px, py);
    }
  }
  g.stroke();
}

/** Ashlar stone blocks with mortar, grime, chips and cracks. */
export function stoneTexture(base = '#6b7696', seed = 7): THREE.CanvasTexture {
  const key = `stone:${base}:${seed}`;
  if (cache.has(key)) return cache.get(key)!;
  const S = 256;
  const [c, g] = makeCanvas(S);
  const rand = rng(seed);
  g.fillStyle = shade(base, -52);
  g.fillRect(0, 0, S, S);
  const rows = 4;
  const rowH = S / rows;
  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 3 : 4;
    const off = r % 2 === 0 ? 0 : -S / cols / 2;
    const colW = S / cols;
    for (let i = -1; i <= cols; i++) {
      const x = off + i * colW;
      const delta = (rand() - 0.5) * 34;
      g.fillStyle = shade(base, delta);
      g.fillRect(x + 2, r * rowH + 2, colW - 4, rowH - 4);
      // raised top edge and dark bottom edge for depth
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(x + 2, r * rowH + 2, colW - 4, 3);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(x + 2, (r + 1) * rowH - 5, colW - 4, 3);
      // chipped corners
      if (rand() < 0.5) {
        g.fillStyle = 'rgba(0,0,0,0.18)';
        const cs = 4 + rand() * 7;
        g.fillRect(x + 2, r * rowH + 2, cs, cs * 0.7);
      }
    }
  }
  // grime streaks running down
  for (let i = 0; i < 16; i++) {
    const x = rand() * S;
    const y = rand() * S * 0.5;
    const h = 30 + rand() * 80;
    const grad = g.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, 'rgba(12,18,34,0.22)');
    grad.addColorStop(1, 'rgba(12,18,34,0)');
    g.fillStyle = grad;
    g.fillRect(x, y, 3 + rand() * 8, h);
  }
  speckle(g, S, S, 900, rand);
  crack(g, 30 + rand() * 60, 20 + rand() * 40, 40, rand);
  crack(g, 120 + rand() * 90, 110 + rand() * 40, 34, rand);
  return finish(key, c);
}

/** Brushed metal with a soft vertical sheen and rivets. */
export function metalTexture(base = '#d3a14a', seed = 3): THREE.CanvasTexture {
  const key = `metal:${base}:${seed}`;
  if (cache.has(key)) return cache.get(key)!;
  const S = 128;
  const [c, g] = makeCanvas(S);
  const rand = rng(seed);
  const grad = g.createLinearGradient(0, 0, 0, S);
  grad.addColorStop(0, shade(base, 34));
  grad.addColorStop(0.45, base);
  grad.addColorStop(1, shade(base, -46));
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
    g.fillRect(0, rand() * S, S, 1);
  }
  // soft dents
  for (let i = 0; i < 5; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 6 + rand() * 14;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(0,0,0,0.16)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // rivet line
  for (let i = 0; i < 4; i++) {
    const x = 16 + i * 32;
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.beginPath();
    g.arc(x + 1, 12, 3.4, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = shade(base, 52);
    g.beginPath();
    g.arc(x, 11, 3, 0, Math.PI * 2);
    g.fill();
  }
  return finish(key, c);
}

/** Dark forged iron with violet-blue temper marks. */
export function ironTexture(seed = 11): THREE.CanvasTexture {
  const key = `iron:${seed}`;
  if (cache.has(key)) return cache.get(key)!;
  const S = 128;
  const [c, g] = makeCanvas(S);
  const rand = rng(seed);
  g.fillStyle = '#39415c';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    const x = rand() * S;
    const y = rand() * S;
    const r = 8 + rand() * 26;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rand() > 0.5 ? 'rgba(130,160,220,0.14)' : 'rgba(10,14,26,0.24)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(g, S, S, 500, rand);
  crack(g, 20 + rand() * 60, 20 + rand() * 60, 26, rand);
  return finish(key, c);
}

/** Wooden planks for crates and posts. */
export function woodTexture(seed = 5): THREE.CanvasTexture {
  const key = `wood:${seed}`;
  if (cache.has(key)) return cache.get(key)!;
  const S = 128;
  const [c, g] = makeCanvas(S);
  const rand = rng(seed);
  g.fillStyle = '#9a6c42';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,160,0.12)';
    g.fillRect(0, i * (S / 5), S, 2);
  }
  for (let i = 0; i < 50; i++) {
    g.fillStyle = 'rgba(60,36,16,0.16)';
    g.fillRect(rand() * S, rand() * S, 12 + rand() * 40, 1);
  }
  g.strokeStyle = '#4a301c';
  g.lineWidth = 10;
  g.strokeRect(0, 0, S, S);
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(S, S);
  g.moveTo(S, 0);
  g.lineTo(0, S);
  g.stroke();
  // gold corner brackets
  g.strokeStyle = '#d9a94f';
  g.lineWidth = 3;
  g.strokeRect(6, 6, S - 12, S - 12);
  return finish(key, c);
}

/** Cloth banner with a simple emblem and trim, used on the yard walls. */
export function bannerTexture(color: string, emblem: 'chevron' | 'star' | 'hex' | 'diamond'): THREE.CanvasTexture {
  const key = `banner:${color}:${emblem}`;
  if (cache.has(key)) return cache.get(key)!;
  const W = 96;
  const H = 192;
  const [c, g] = makeCanvas(W, H);
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, shade(color, 26));
  grad.addColorStop(0.6, color);
  grad.addColorStop(1, shade(color, -46));
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  // swallow-tail cut at the bottom
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.moveTo(0, H);
  g.lineTo(W / 2, H - 26);
  g.lineTo(W, H);
  g.closePath();
  g.fill();
  g.globalCompositeOperation = 'source-over';
  // weave lines
  for (let y = 0; y < H; y += 4) {
    g.fillStyle = 'rgba(0,0,0,0.08)';
    g.fillRect(0, y, W, 1);
  }
  // gold trim
  g.strokeStyle = '#f1c25c';
  g.lineWidth = 4;
  g.strokeRect(6, 6, W - 12, H - 52);
  g.fillStyle = '#f1c25c';
  g.strokeStyle = '#f1c25c';
  g.lineWidth = 5;
  g.beginPath();
  const cx = W / 2;
  const cy = 72;
  if (emblem === 'chevron') {
    g.moveTo(cx, cy - 26);
    g.lineTo(cx + 22, cy + 18);
    g.lineTo(cx, cy + 6);
    g.lineTo(cx - 22, cy + 18);
    g.closePath();
    g.fill();
  } else if (emblem === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 26 : 11;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
  } else if (emblem === 'hex') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const x = cx + Math.cos(a) * 25;
      const y = cy + Math.sin(a) * 25;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.stroke();
  } else {
    g.moveTo(cx, cy - 28);
    g.lineTo(cx + 22, cy);
    g.lineTo(cx, cy + 28);
    g.lineTo(cx - 22, cy);
    g.closePath();
    g.stroke();
  }
  return finish(key, c);
}

/** Soft round contact shadow (black blur disc). */
export function shadowTexture(): THREE.CanvasTexture {
  const key = 'shadow';
  if (cache.has(key)) return cache.get(key)!;
  const S = 128;
  const [c, g] = makeCanvas(S);
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.52, 'rgba(0,0,0,0.42)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0.14)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, t);
  return t;
}

/** Radial gold/teal rune ring for the forge plaza and portal arch. */
export function runeRingTexture(color: string): THREE.CanvasTexture {
  const key = `rune:${color}`;
  if (cache.has(key)) return cache.get(key)!;
  const S = 256;
  const [c, g] = makeCanvas(S);
  const rand = rng(21);
  g.translate(S / 2, S / 2);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.lineWidth = 5;
  g.beginPath();
  g.arc(0, 0, 116, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 2;
  g.beginPath();
  g.arc(0, 0, 96, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 4;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    g.save();
    g.rotate(a);
    g.translate(0, -106);
    g.beginPath();
    if (i % 3 === 0) {
      g.moveTo(-5, -5);
      g.lineTo(5, 5);
      g.moveTo(5, -5);
      g.lineTo(-5, 5);
    } else if (i % 3 === 1) {
      g.moveTo(0, -6);
      g.lineTo(4, 5);
      g.lineTo(-4, 5);
      g.closePath();
    } else {
      g.arc(0, 0, 4, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
    }
    g.stroke();
    g.restore();
  }
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    g.beginPath();
    g.arc(Math.cos(a) * 50, Math.sin(a) * 50, 3, 0, Math.PI * 2);
    g.fill();
  }
  return finish(key, c);
}
