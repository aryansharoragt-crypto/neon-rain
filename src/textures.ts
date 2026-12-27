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
  tailLed: THREE.CanvasTexture;
  number07: THREE.CanvasTexture;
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

// Warm white, red, amber and cyan panels match the reference reel. The text
// stays the same as before, so the bundled font subset still covers every glyph.
const VERT_ENTRIES: SignEntry[] = [
  ['ラーメン', '#ff3b30', 'jp'],
  ['カラオケ', '#35dcff', 'jp'],
  ['居酒屋', '#ffb43a', 'jp'],
  ['寿司', '#ff4a3a', 'jp'],
  ['焼肉', '#ff7a2a', 'jp'],
  ['ホテル', '#ff3b30', 'jp'],
  ['薬局', '#35dcff', 'jp'],
  ['漫画喫茶', '#ffe6c8', 'jp'],
  ['深夜営業', '#ff3b30', 'jp'],
  ['焼鳥', '#ff5546', 'jp'],
  ['定食', '#ffbf4d', 'jp'],
  ['餃子', '#35dcff', 'jp'],
  ['酒場', '#ff4a3a', 'jp'],
  ['雀荘', '#3fc8ff', 'jp'],
  ['サウナ', '#ff8f2a', 'jp'],
  ['古着', '#ffe6c8', 'jp'],
  ['映画館', '#ffc04a', 'jp'],
  ['ゲームセンター', '#35dcff', 'jp'],
  ['24時間営業', '#ff4a3a', 'jp'],
  ['入口', '#ffb43a', 'jp'],
  ['RAMEN', '#ffb43a', 'en'],
  ['KARAOKE', '#ff3b30', 'en'],
  ['HOTEL', '#35dcff', 'en'],
  ['ARCADE', '#ffe6c8', 'en'],
  ['NOODLES', '#ffb43a', 'en'],
  ['CLUB', '#ff4a3a', 'en'],
  ['TOKYO', '#35dcff', 'en'],
  ['DRIFT', '#ff5545', 'en'],
  ['OPEN', '#ffb43a', 'en'],
  ['SAKE', '#ff3b30', 'en'],
  ['LOUNGE', '#ff9b36', 'en'],
  ['JAZZ', '#35dcff', 'en'],
];

const HORIZ_ENTRIES: [string, string, string][] = [
  ['ラーメン', 'RAMEN', '#ffb43a'],
  ['カラオケ', 'KARAOKE', '#ff3b30'],
  ['居酒屋', 'IZAKAYA', '#ff5545'],
  ['寿司', 'SUSHI', '#ffe0b0'],
  ['深夜営業', 'OPEN 24H', '#ffb43a'],
  ['喫茶', 'COFFEE', '#ff3b30'],
  ['ゲーム', 'ARCADE', '#35dcff'],
  ['ホテル', 'HOTEL', '#ffe6c8'],
];

function drawVerticalCell(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, e: SignEntry, idx: number) {
  const [text, , lang] = e;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();

  // Five panel styles taken from the reel: lit cream, red, dark neon, amber, cream.
  const style = idx % 5;
  const neon = ['#35dcff', '#ffb43a', '#ff4438', '#ffe6c8'][Math.floor(idx / 5) % 4]!;
  let bgTop = '#fff7e8';
  let bgBot = '#e9d8bd';
  let fg = '#cf1a16';
  let accent = '#d01818';
  let edge = '#2a2018';
  let neonPanel = false;
  if (style === 0) {
    bgTop = '#fff9ec';
    bgBot = '#ead9be';
    fg = '#c91616';
    accent = '#d01818';
    edge = '#2a2018';
  } else if (style === 1) {
    bgTop = '#f22a1e';
    bgBot = '#b40e12';
    fg = '#fff4e2';
    accent = '#ffd9a0';
    edge = '#ffe2b4';
  } else if (style === 2) {
    bgTop = '#0d0e16';
    bgBot = '#04050a';
    fg = neon;
    accent = neon;
    edge = neon;
    neonPanel = true;
  } else if (style === 3) {
    bgTop = '#ffc642';
    bgBot = '#e39512';
    fg = '#1a1105';
    accent = '#3a2408';
    edge = '#2a1b08';
  } else {
    bgTop = '#fffaf0';
    bgBot = '#f0e4d1';
    fg = '#18130f';
    accent = '#d01818';
    edge = '#c91818';
  }

  const bg = g.createLinearGradient(x, y, x + w, y + h);
  bg.addColorStop(0, bgTop);
  bg.addColorStop(0.55, bgBot);
  bg.addColorStop(1, neonPanel ? '#0e0d18' : bgBot);
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);

  // Faint panel texture / diagonal streaks on the dark panels only.
  if (neonPanel) {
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
  }

  // Frame: neon tube on dark panels, painted metal on lit panels.
  const bx = x + 12, by = y + 12, bw = w - 24, bh = h - 24;
  g.save();
  if (neonPanel) {
    g.shadowColor = edge;
    g.shadowBlur = 22;
    g.strokeStyle = edge;
    g.lineWidth = 6;
    rr(g, bx, by, bw, bh, 20);
    g.stroke();
    g.shadowBlur = 8;
    g.strokeStyle = 'rgba(255,255,255,0.72)';
    g.lineWidth = 1.6;
    rr(g, bx + 5, by + 5, bw - 10, bh - 10, 15);
    g.stroke();
  } else {
    g.strokeStyle = edge;
    g.lineWidth = 10;
    rr(g, bx, by, bw, bh, 18);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 2;
    rr(g, bx + 9, by + 9, bw - 18, bh - 18, 12);
    g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(bx + 12, by + 12, bw - 24, 10);
  }
  g.restore();

  // Top ornament.
  g.save();
  g.strokeStyle = accent;
  g.fillStyle = accent;
  if (neonPanel) {
    g.shadowColor = accent;
    g.shadowBlur = 12;
  }
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x + 62, y + 46);
  g.lineTo(x + w / 2, y + 34);
  g.lineTo(x + w - 62, y + 46);
  g.stroke();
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
  const jp = lang === 'jp';
  const step = jp ? Math.min(112, avail / n) : Math.min(86, avail / n);
  const fs = jp ? Math.min(112, step * 0.94) : Math.min(104, step * 1.06);
  g.font = jp
    ? `${fs}px SignJP, "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif`
    : `${fs}px SignEN, "Arial Narrow", Impact, sans-serif`;
  for (let i = 0; i < n; i++) {
    const cy = top + step * (i + 0.5);
    g.save();
    if (neonPanel) {
      g.shadowColor = fg;
      g.shadowBlur = 26;
      g.fillStyle = fg;
      g.fillText(text[i]!, x + w / 2, cy + 2);
      g.shadowBlur = 9;
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.fillText(text[i]!, x + w / 2, cy + 2);
    } else {
      g.fillStyle = 'rgba(0,0,0,0.16)';
      g.fillText(text[i]!, x + w / 2 + 3, cy + 4);
      g.fillStyle = fg;
      g.fillText(text[i]!, x + w / 2, cy + 2);
    }
    g.restore();
  }

  // Bottom small caption.
  g.save();
  g.font = '24px SignEN, "Arial Narrow", sans-serif';
  g.fillStyle = accent;
  g.globalAlpha = 0.92;
  if (neonPanel) {
    g.shadowColor = accent;
    g.shadowBlur = 10;
  }
  g.fillText(jp ? 'OPEN' : '24H', x + w / 2, y + h - 40);
  g.restore();

  // Soft top/bottom shading on lit panels so they read as physical light boxes.
  if (!neonPanel) {
    const vg = g.createLinearGradient(x, y, x, y + h);
    vg.addColorStop(0, 'rgba(0,0,0,0.22)');
    vg.addColorStop(0.1, 'rgba(0,0,0,0)');
    vg.addColorStop(0.9, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    g.fillStyle = vg;
    g.fillRect(x, y, w, h);
  }
  g.restore();
}

function drawHorizCell(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, e: [string, string, string], idx: number) {
  const [jp, en] = e;
  const style = idx % 3;
  const dark = style === 2;
  const bgCol = style === 0 ? '#d91c18' : style === 1 ? '#fff2dc' : '#090b12';
  const fg = dark ? '#ffbe55' : style === 0 ? '#fff6e6' : '#1b1209';
  const accent = dark ? '#ffbe55' : style === 0 ? '#ffe2b0' : '#c91818';
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  const bg = g.createLinearGradient(x, y, x, y + h);
  bg.addColorStop(0, bgCol);
  bg.addColorStop(1, style === 1 ? '#e7cfae' : style === 0 ? '#9c0e0f' : '#04050a');
  g.fillStyle = bg;
  g.fillRect(x, y, w, h);

  g.save();
  if (dark) {
    g.shadowColor = accent;
    g.shadowBlur = 16;
  }
  g.strokeStyle = dark ? accent : 'rgba(30,18,10,0.85)';
  g.lineWidth = dark ? 5 : 9;
  rr(g, x + 12, y + 11, w - 24, h - 22, 16);
  g.stroke();
  g.restore();

  // Accent roundel.
  g.save();
  g.fillStyle = accent;
  if (dark) {
    g.shadowColor = accent;
    g.shadowBlur = 18;
  }
  g.beginPath();
  g.arc(x + 74, y + h / 2, 18, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = bgCol;
  g.beginPath();
  g.arc(x + 74, y + h / 2, 8, 0, Math.PI * 2);
  g.fill();
  g.restore();

  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.save();
  g.font = '68px SignJP, "Hiragino Kaku Gothic ProN", "Yu Gothic", "Noto Sans JP", sans-serif';
  if (dark) {
    g.shadowColor = 'rgba(255,190,85,0.8)';
    g.shadowBlur = 18;
  }
  g.fillStyle = fg;
  g.fillText(jp, x + 112, y + h / 2 + 3);
  g.restore();

  g.save();
  g.textAlign = 'right';
  g.font = '66px SignEN, "Arial Narrow", Impact, sans-serif';
  if (dark) {
    g.shadowColor = 'rgba(255,190,85,0.8)';
    g.shadowBlur = 16;
  }
  g.fillStyle = fg;
  g.fillText(en, x + w - 44, y + h / 2 + 4);
  g.restore();

  g.globalAlpha = 0.4;
  g.fillStyle = accent;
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

function makeTailLedTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#160203';
  g.fillRect(0, 0, 512, 64);
  // Two rows of red LED cells, the lower row brighter, with dark gaps between.
  for (let row = 0; row < 2; row++) {
    const y = row === 0 ? 14 : 32;
    const hh = row === 0 ? 11 : 18;
    for (let i = 0; i < 28; i++) {
      const x = 10 + i * 17.8;
      const grad = g.createLinearGradient(0, y, 0, y + hh);
      grad.addColorStop(0, row === 0 ? '#ff8a5c' : '#ff6a3a');
      grad.addColorStop(0.45, row === 0 ? '#ff2a18' : '#ff2314');
      grad.addColorStop(1, row === 0 ? '#b80a08' : '#c81008');
      g.fillStyle = grad;
      g.fillRect(x, y, 12, hh);
    }
  }
  g.fillStyle = 'rgba(255,120,80,0.5)';
  for (let i = 0; i < 28; i++) g.fillRect(10 + i * 17.8 + 4, 17, 4, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeNumberTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = '#14110c';
  g.font = 'italic 800 150px SignEN, "Arial Narrow", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('07', 128, 118);
  g.fillRect(58, 206, 140, 10);
  g.fillStyle = '#c91818';
  g.fillRect(58, 222, 88, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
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
    tailLed: makeTailLedTexture(),
    number07: makeNumberTexture(),
  };
}
