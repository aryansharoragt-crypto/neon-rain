import * as THREE from 'three';

export interface PBRSet {
  map: THREE.Texture;
  normal: THREE.Texture;
  rough: THREE.Texture;
}

export interface SignAtlas {
  texture: THREE.CanvasTexture;
  cols: number;
  rows: number;
  count: number;
}

export interface GameTextures {
  asphalt: PBRSet;
  brick: PBRSet;
  concrete: PBRSet;
  rust: PBRSet;
  noise: THREE.DataTexture;
  glow: THREE.CanvasTexture;
  shadow: THREE.CanvasTexture;
  signsV: SignAtlas;
  signsH: SignAtlas;
}

// Resolve from Vite's base so assets load at /neon-rain/ on GitHub Pages and at
// the dev server's /neon-rain/ path alike.
const TEX = `${import.meta.env.BASE_URL}textures/`;

function makeLoader(renderer: THREE.WebGLRenderer) {
  const loader = new THREE.TextureLoader();
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return function load(name: string, srgb: boolean): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      loader.load(
        TEX + name,
        (t) => {
          t.wrapS = THREE.RepeatWrapping;
          t.wrapT = THREE.RepeatWrapping;
          t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          t.anisotropy = aniso;
          t.minFilter = THREE.LinearMipmapLinearFilter;
          t.magFilter = THREE.LinearFilter;
          resolve(t);
        },
        undefined,
        () => reject(new Error('Could not load texture: ' + name)),
      );
    });
  };
}

async function loadSet(load: (n: string, s: boolean) => Promise<THREE.Texture>, prefix: string, diffSuffix = 'diff'): Promise<PBRSet> {
  const [map, normal, rough] = await Promise.all([
    load(`${prefix}_${diffSuffix}_1k.jpg`, true),
    load(`${prefix}_nor_gl_1k.jpg`, false),
    load(`${prefix}_rough_1k.jpg`, false),
  ]);
  return { map, normal, rough };
}

function h2(x: number, y: number, seed: number) {
  let h = Math.imul(x + seed * 37, 374761393) ^ Math.imul(y + seed * 91, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function valueNoise(x: number, y: number, period: number, seed: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const wrap = (v: number) => ((v % period) + period) % period;
  const a = h2(wrap(x0), wrap(y0), seed);
  const b = h2(wrap(x0 + 1), wrap(y0), seed);
  const c = h2(wrap(x0), wrap(y0 + 1), seed);
  const d = h2(wrap(x0 + 1), wrap(y0 + 1), seed);
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function makeNoiseTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const f1 = valueNoise(u * 4, v * 4, 4, 11) * 0.58 + valueNoise(u * 8, v * 8, 8, 12) * 0.28 + valueNoise(u * 16, v * 16, 16, 13) * 0.14;
      const f2 = valueNoise(u * 12, v * 12, 12, 21) * 0.62 + valueNoise(u * 24, v * 24, 24, 22) * 0.38;
      const f3 = valueNoise(u * 6, v * 6, 6, 31) * 0.55 + valueNoise(u * 21, v * 21, 21, 32) * 0.45;
      const i = (y * size + x) * 4;
      data[i] = Math.round(f1 * 255);
      data[i + 1] = Math.round(f2 * 255);
      data[i + 2] = Math.round(f3 * 255);
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.12, 'rgba(255,255,255,0.92)');
  grd.addColorStop(0.3, 'rgba(255,255,255,0.38)');
  grd.addColorStop(0.62, 'rgba(255,255,255,0.09)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 128, 256);
  // Draw nested rounded blobs, clipped, with radial falloff.
  g.save();
  g.filter = 'blur(10px)';
  g.fillStyle = 'rgba(0,0,0,0.82)';
  g.beginPath();
  g.roundRect(28, 46, 72, 164, 26);
  g.fill();
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

type SignEntry = [text: string, color: string, lang: 'jp' | 'en'];

const VERT_ENTRIES: SignEntry[] = [
  ['ラーメン', '#ff2e8b', 'jp'],
  ['カラオケ', '#24e6ff', 'jp'],
  ['居酒屋', '#ffae2b', 'jp'],
  ['寿司', '#ff4538', 'jp'],
  ['焼肉', '#ff7a1f', 'jp'],
  ['ホテル', '#b16bff', 'jp'],
  ['薬局', '#43ff9b', 'jp'],
  ['漫画喫茶', '#2fd7ff', 'jp'],
  ['深夜営業', '#ff3d9b', 'jp'],
  ['焼鳥', '#ff5146', 'jp'],
  ['定食', '#ffbf39', 'jp'],
  ['餃子', '#58ff9f', 'jp'],
  ['酒場', '#ff4aa5', 'jp'],
  ['雀荘', '#3f9bff', 'jp'],
  ['サウナ', '#ff8f2a', 'jp'],
  ['古着', '#c27aff', 'jp'],
  ['映画館', '#ffc04a', 'jp'],
  ['ゲームセンター', '#2fe1ff', 'jp'],
  ['24時間営業', '#69ff9d', 'jp'],
  ['入口', '#5aa2ff', 'jp'],
  ['RAMEN', '#ffb43a', 'en'],
  ['KARAOKE', '#ff48a5', 'en'],
  ['HOTEL', '#35dcff', 'en'],
  ['ARCADE', '#bb7bff', 'en'],
  ['NOODLES', '#5cff9e', 'en'],
  ['CLUB', '#ff4d93', 'en'],
  ['TOKYO', '#35e0ff', 'en'],
  ['DRIFT', '#ff5545', 'en'],
  ['OPEN', '#5a9dff', 'en'],
  ['SAKE', '#ff5fb7', 'en'],
  ['LOUNGE', '#ff9b36', 'en'],
  ['JAZZ', '#b681ff', 'en'],
];

const HORIZ_ENTRIES: [string, string, string][] = [
  ['ラーメン', 'RAMEN', '#ffb43a'],
  ['カラオケ', 'KARAOKE', '#ff48a5'],
  ['居酒屋', 'IZAKAYA', '#ff5545'],
  ['寿司', 'SUSHI', '#35dcff'],
  ['深夜営業', 'OPEN 24H', '#5cff9e'],
  ['喫茶', 'COFFEE', '#ffb43a'],
  ['ゲーム', 'ARCADE', '#bb7bff'],
  ['ホテル', 'HOTEL', '#5a9dff'],
];

function drawVerticalCell(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, e: SignEntry, idx: number) {
  const [text, color, lang] = e;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  const bg = g.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, '#0b0d17');
  bg.addColorStop(0.5, '#070810');
  bg.addColorStop(1, '#11101c');
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);

  // Faint panel texture / diagonal streaks.
  g.globalAlpha = 0.07;
  g.strokeStyle = '#ffffff';
  g.lineWidth = 1;
  for (let i = 0; i < 9; i++) {
    g.beginPath();
    g.moveTo(x, y + 30 + i * 54 + (idx % 3) * 11);
    g.lineTo(x + w, y + i * 54 - 30);
    g.stroke();
  }
  g.globalAlpha = 1;

  // Neon tube border.
  const bx = x + 12, by = y + 12, bw = w - 24, bh = h - 24;
  g.save();
  g.shadowColor = color;
  g.shadowBlur = 22;
  g.strokeStyle = color;
  g.lineWidth = 6;
  rr(g, bx, by, bw, bh, 20);
  g.stroke();
  g.shadowBlur = 8;
  g.strokeStyle = 'rgba(255,255,255,0.72)';
  g.lineWidth = 1.6;
  rr(g, bx + 5, by + 5, bw - 10, bh - 10, 15);
  g.stroke();
  g.restore();

  // Top ornament.
  g.save();
  g.shadowColor = color;
  g.shadowBlur = 12;
  g.strokeStyle = color;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x + 62, y + 46);
  g.lineTo(x + w / 2, y + 34);
  g.lineTo(x + w - 62, y + 46);
  g.stroke();
  g.fillStyle = color;
  g.beginPath();
  g.arc(x + w / 2, y + 38, 5, 0, Math.PI * 2);
  g.fill();
  g.restore();

  // Main text, stacked vertically.
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const n = text.length;
  const top = y + 62;
  const bottom = y + h - 60;
  const avail = bottom - top;
  if (lang === 'jp') {
    const step = Math.min(112, avail / n);
    const fs = Math.min(112, step * 0.94);
    g.font = `${fs}px SignJP, "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif`;
    for (let i = 0; i < n; i++) {
      const cy = top + step * (i + 0.5);
      g.save();
      g.shadowColor = color;
      g.shadowBlur = 26;
      g.fillStyle = color;
      g.fillText(text[i]!, x + w / 2, cy + 2);
      g.shadowBlur = 9;
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillText(text[i]!, x + w / 2, cy + 2);
      g.restore();
    }
  } else {
    const step = Math.min(86, avail / n);
    const fs = Math.min(104, step * 1.06);
    g.font = `${fs}px SignEN, "Arial Narrow", Impact, sans-serif`;
    for (let i = 0; i < n; i++) {
      const cy = top + step * (i + 0.5);
      g.save();
      g.shadowColor = color;
      g.shadowBlur = 24;
      g.fillStyle = color;
      g.fillText(text[i]!, x + w / 2, cy + 2);
      g.shadowBlur = 8;
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.fillText(text[i]!, x + w / 2, cy + 2);
      g.restore();
    }
  }

  // Bottom small caption.
  g.save();
  g.font = '24px SignEN, "Arial Narrow", sans-serif';
  g.fillStyle = color;
  g.globalAlpha = 0.9;
  g.shadowColor = color;
  g.shadowBlur = 10;
  g.fillText(lang === 'jp' ? 'OPEN' : '24H', x + w / 2, y + h - 40);
  g.restore();

  // Inner edge vignette, so the panel does not look pasted on.
  const vg = g.createLinearGradient(x, y, x, y + h);
  vg.addColorStop(0, 'rgba(0,0,0,0.35)');
  vg.addColorStop(0.12, 'rgba(0,0,0,0)');
  vg.addColorStop(0.88, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.42)');
  g.fillStyle = vg;
  g.fillRect(x, y, w, h);
  g.restore();
}

function drawHorizCell(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, e: [string, string, string], idx: number) {
  const [jp, en, color] = e;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const bg = g.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, '#0b0d17');
  bg.addColorStop(1, '#05060c');
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);

  g.save();
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.strokeStyle = color;
  g.lineWidth = 5;
  rr(g, x + 12, y + 11, w - 24, h - 22, 18);
  g.stroke();
  g.restore();

  // Accent circle.
  g.save();
  g.shadowColor = color;
  g.shadowBlur = 20;
  g.fillStyle = color;
  g.beginPath();
  g.arc(x + 74, y + h / 2, 18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#06070c';
  g.beginPath();
  g.arc(x + 74, y + h / 2, 8, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.save();
  g.font = '68px SignJP, "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif';
  g.shadowColor = color;
  g.shadowBlur = 22;
  g.fillStyle = color;
  g.fillText(jp, x + 112, y + h / 2 + 3);
  g.shadowBlur = 6;
  g.fillStyle = 'rgba(255,255,255,0.72)';
  g.fillText(jp, x + 112, y + h / 2 + 3);
  g.restore();

  g.save();
  g.textAlign = 'right';
  g.font = '66px SignEN, "Arial Narrow", Impact, sans-serif';
  g.shadowColor = color;
  g.shadowBlur = 18;
  g.fillStyle = color;
  g.fillText(en, x + w - 44, y + h / 2 + 4);
  g.shadowBlur = 5;
  g.fillStyle = 'rgba(255,255,255,0.68)';
  g.fillText(en, x + w - 44, y + h / 2 + 4);
  g.restore();

  // small separators
  g.globalAlpha = 0.35;
  g.fillStyle = color;
  for (let i = 0; i < 4; i++) g.fillRect(x + w - 314 - i * 12, y + 42 + i * 14, 5, 5);
  g.globalAlpha = 1;
  g.restore();
}

function finalizeAtlas(canvas: HTMLCanvasElement, cols: number, rows: number, count: number): SignAtlas {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  return { texture, cols, rows, count };
}

function makeSignAtlases(): { vertical: SignAtlas; horizontal: SignAtlas } {
  const cV = document.createElement('canvas');
  cV.width = 2048;
  cV.height = 2048;
  const gV = cV.getContext('2d')!;
  const colsV = 8, rowsV = 4;
  const cwV = cV.width / colsV, chV = cV.height / rowsV;
  VERT_ENTRIES.forEach((e, i) => {
    drawVerticalCell(gV, (i % colsV) * cwV, Math.floor(i / colsV) * chV, cwV, chV, e, i);
  });

  const cH = document.createElement('canvas');
  cH.width = 2048;
  cH.height = 512;
  const gH = cH.getContext('2d')!;
  const colsH = 2, rowsH = 4;
  const cwH = cH.width / colsH, chH = cH.height / rowsH;
  HORIZ_ENTRIES.forEach((e, i) => {
    drawHorizCell(gH, (i % colsH) * cwH, Math.floor(i / colsH) * chH, cwH, chH, e, i);
  });

  return {
    vertical: finalizeAtlas(cV, colsV, rowsV, VERT_ENTRIES.length),
    horizontal: finalizeAtlas(cH, colsH, rowsH, HORIZ_ENTRIES.length),
  };
}

export async function loadGameTextures(renderer: THREE.WebGLRenderer, progress?: (p: number, label: string) => void): Promise<GameTextures> {
  const load = makeLoader(renderer);
  progress?.(0.08, 'Loading brick and rain-soaked asphalt');
  const [brick, asphalt, concrete, rust] = await Promise.all([
    loadSet(load, 'brick_wall_001', 'diffuse'),
    loadSet(load, 'asphalt_02'),
    loadSet(load, 'painted_concrete_02'),
    loadSet(load, 'rusty_metal'),
  ]);

  progress?.(0.55, 'Painting neon signboards');
  try {
    await Promise.all([
      document.fonts.load('100px SignJP', 'ラーメン寿司カラオケホテル居酒屋'),
      document.fonts.load('100px SignEN', 'RAMEN KARAOKE HOTEL'),
    ]);
  } catch {
    // Canvas falls back to system fonts if the bundled subset does not load.
  }
  const { vertical, horizontal } = makeSignAtlases();

  progress?.(0.8, 'Building the street');
  return {
    asphalt,
    brick,
    concrete,
    rust,
    noise: makeNoiseTexture(),
    glow: makeGlowTexture(),
    shadow: makeShadowTexture(),
    signsV: vertical,
    signsH: horizontal,
  };
}
