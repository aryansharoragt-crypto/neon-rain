import * as THREE from 'three';

/**
 * Small canvas textures used by the cyberpunk neon layer and the car lights.
 * Everything is generated once at load; nothing here needs a render target.
 */

function pixelTexture(w: number, h: number, fn: (u: number, v: number) => [number, number, number, number]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const v = 1 - (y + 0.5) / h; // flipY: canvas top row is v = 1
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const [r, gr, b, a] = fn(u, v);
      const i = (y * w + x) * 4;
      img.data[i] = Math.max(0, Math.min(255, Math.round(r)));
      img.data[i + 1] = Math.max(0, Math.min(255, Math.round(gr)));
      img.data[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
      img.data[i + 3] = Math.max(0, Math.min(255, Math.round(a)));
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  return t;
}

/**
 * Headlight pool for the road: v = 0 at the car, v = 1 far ahead.
 * Two soft lobes merge into one pool that spreads and fades with distance.
 * White RGB, intensity in alpha, so an additive quad only needs a colour.
 */
export function makeBeamTexture(): THREE.CanvasTexture {
  return pixelTexture(64, 128, (u, v) => {
    const half = 0.24 + 0.4 * v;
    const du = (u - 0.5) / half;
    const gx = Math.exp(-du * du * 2.3);
    const along = Math.min(1, v * 16) * Math.exp(-v * 2.3) * (1 - v * v * 0.45);
    const twin = 0.8 + 0.2 * Math.cos(du * Math.PI * 1.5);
    const a = Math.max(0, Math.min(1, gx * along * twin * 1.25));
    return [255, 255, 255, a * 255];
  });
}

/** Soft steam puff: noisy radial blob, white RGB, alpha falloff. */
export function makeSteamTexture(): THREE.CanvasTexture {
  const h2 = (x: number, y: number) => {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const noise = (x: number, y: number) => {
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = h2(x0, y0), b = h2(x0 + 1, y0), c = h2(x0, y0 + 1), d = h2(x0 + 1, y0 + 1);
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
  return pixelTexture(64, 64, (u, v) => {
    const dx = u - 0.5, dy = v - 0.5;
    const r = Math.sqrt(dx * dx + dy * dy) * 2;
    const fall = Math.max(0, 1 - r);
    const n = noise(u * 5.0 + 1.3, v * 5.0 + 7.1) * 0.6 + noise(u * 11.0, v * 11.0) * 0.4;
    const a = Math.max(0, Math.min(1, fall * fall * (0.35 + 0.85 * n)));
    return [255, 255, 255, a * 255];
  });
}
