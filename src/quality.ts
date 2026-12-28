// Quality presets (performance pass 3).
// LOW, MEDIUM and HIGH fix the render load. HIGH is the default on first load on every
// machine. AUTO is an option the player can pick: it starts on the tier the hardware
// guess picks (a weak machine starts LOW and may climb to MEDIUM only; a strong machine
// starts HIGH) and steps up and down with the frame time.
export type QualityId = 'low' | 'medium' | 'high';
export type QualityPref = 'auto' | QualityId;

export const QUALITY_KEY = 'neonRainQuality';

export interface QualityPreset {
  renderScale: number; // canvas pixel scale, on top of the DPR cap
  maxDpr: number; // devicePixelRatio cap (used when capRatio is 0)
  capRatio: number; // hard cap on the final canvas pixel ratio (0 = no hard cap); LOW caps at 0.7
  vol: boolean; // volumetric light pass
  bloomOn: boolean; // bloom pass on at all
  bloomRes: number; // bloom target scale (1 = the half-res default of the pass)
  mirrorOn: boolean; // planar wet-road mirror pass on at all
  mirror: number; // planar reflection target scale
  mirrorDist: number; // mirror pass draws only tiles this close to the car (metres)
  rain: number; // share of rain streaks drawn
  maxDprTouch: number; // devicePixelRatio cap on phones and tablets
  tileScale: number; // tile draw-range scale (city static meshes)
}

export const QUALITY: Record<QualityId, QualityPreset> = {
  // LOW: about 0.5-0.6 pixel ratio on a 1x screen and never above 0.7; no mirror, no bloom,
  // no volumetric pass, shorter tile reach, fewer rain streaks, lighter tile detail.
  low: { renderScale: 0.6, maxDpr: 0.7, capRatio: 0.7, vol: false, bloomOn: false, bloomRes: 0.5, mirrorOn: false, mirror: 0.3, mirrorDist: 110, rain: 0.25, maxDprTouch: 0.6, tileScale: 0.6 },
  medium: { renderScale: 0.8, maxDpr: 1.0, capRatio: 0, vol: true, bloomOn: true, bloomRes: 0.75, mirrorOn: true, mirror: 0.6, mirrorDist: 170, rain: 0.7, maxDprTouch: 0.9, tileScale: 0.85 },
  high: { renderScale: 1.0, maxDpr: 1.5, capRatio: 0, vol: true, bloomOn: true, bloomRes: 1.0, mirrorOn: true, mirror: 1.0, mirrorDist: 220, rain: 1.0, maxDprTouch: 1.25, tileScale: 1.0 },
};

export const QUALITY_LABEL: Record<QualityPref, string> = {
  auto: 'AUTO',
  low: 'LOW',
  medium: 'MEDIUM',
  high: 'HIGH',
};

export function isQualityPref(v: unknown): v is QualityPref {
  return v === 'auto' || v === 'low' || v === 'medium' || v === 'high';
}

export function loadQualityPref(): QualityPref {
  try {
    const v = localStorage.getItem(QUALITY_KEY);
    if (isQualityPref(v)) return v;
  } catch {
    // Private mode: use HIGH.
  }
  // First load, or no valid saved choice: always start at HIGH, on every machine.
  return 'high';
}

export function saveQualityPref(p: QualityPref): void {
  try {
    localStorage.setItem(QUALITY_KEY, p);
  } catch {
    // Ignore storage failures.
  }
}

export interface HardwareGuess {
  cores: number;
  memory: number; // GB, 0 when the browser does not report it
  renderer: string;
  weak: boolean;
  start: QualityId; // first tier for AUTO
  ceiling: QualityId; // highest tier AUTO may climb to
  why: string;
}

let guessCache: HardwareGuess | null = null;

/** First guess from the machine: CPU core count, reported memory and the WebGL renderer name. */
export function detectHardware(): HardwareGuess {
  if (guessCache) return guessCache;
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = Math.max(1, Number(nav.hardwareConcurrency) || 2);
  const memory = Number(nav.deviceMemory) || 0;
  let renderer = '';
  try {
    const cv = document.createElement('canvas');
    const gl = (cv.getContext('webgl2') || cv.getContext('webgl')) as WebGLRenderingContext | null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '';
    }
  } catch {
    renderer = '';
  }
  const why: string[] = [];
  let weak = false;
  if (cores <= 4) {
    weak = true;
    why.push(`cores=${cores}`);
  }
  if (memory > 0 && memory <= 4) {
    weak = true;
    why.push(`memory=${memory}GB`);
  }
  if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render Driver|Microsoft Basic/i.test(renderer)) {
    weak = true;
    why.push('software-gl');
  } else if (
    (/Intel/i.test(renderer) && /(HD|UHD|GMA|Iris|Graphics)/i.test(renderer)) ||
    /Mali|Adreno|PowerVR|Vivante|VideoCore|MediaTek/i.test(renderer)
  ) {
    // Integrated graphics (Intel HD/UHD/Iris/Graphics, or the ARM GPU of a Chromebook):
    // common on school Chromebooks and cheap laptops.
    weak = true;
    why.push('integrated-gpu');
  }
  // A machine that reports 4 or fewer cores, little memory or integrated graphics
  // starts LOW and never starts or climbs to HIGH.
  const guess: HardwareGuess = {
    cores,
    memory,
    renderer: renderer.slice(0, 96),
    weak,
    start: weak ? 'low' : 'high',
    ceiling: weak ? 'medium' : 'high',
    why: why.join(',') || 'strong',
  };
  guessCache = guess;
  return guess;
}

/** Canvas pixel ratio for a quality level. LOW caps the final ratio at 0.7. */
export function qualityDpr(q: QualityId, touch = false): number {
  const p = QUALITY[q];
  const dev = window.devicePixelRatio || 1;
  if (p.capRatio > 0) return Math.min(dev * p.renderScale, p.capRatio);
  const cap = touch ? p.maxDprTouch : p.maxDpr;
  return Math.min(dev, cap) * p.renderScale;
}
