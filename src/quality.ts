// Quality presets (performance pass).
// LOW, MEDIUM and HIGH fix the render load. AUTO starts on LOW and steps up
// only when the frame time has plenty of room for a few seconds.
export type QualityId = 'low' | 'medium' | 'high';
export type QualityPref = 'auto' | QualityId;

export const QUALITY_KEY = 'neonRainQuality';

export interface QualityPreset {
  renderScale: number; // canvas pixel scale, on top of the DPR cap
  maxDpr: number; // devicePixelRatio cap
  vol: boolean; // volumetric light pass
  bloomRes: number; // bloom target scale (1 = the half-res default of the pass)
  mirror: number; // planar reflection target scale
  mirrorDist: number; // mirror pass draws only tiles this close to the car (metres)
  rain: number; // share of rain streaks drawn
  maxDprTouch: number; // devicePixelRatio cap on phones and tablets
}

export const QUALITY: Record<QualityId, QualityPreset> = {
  low: { renderScale: 0.6, maxDpr: 1.0, vol: false, bloomRes: 0.5, mirror: 0.35, mirrorDist: 130, rain: 0.4, maxDprTouch: 0.75 },
  medium: { renderScale: 0.8, maxDpr: 1.25, vol: true, bloomRes: 0.75, mirror: 0.7, mirrorDist: 180, rain: 0.7, maxDprTouch: 1.0 },
  high: { renderScale: 1.0, maxDpr: 1.5, vol: true, bloomRes: 1.0, mirror: 1.0, mirrorDist: 220, rain: 1.0, maxDprTouch: 1.25 },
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
    // Private mode: use AUTO.
  }
  return 'auto';
}

export function saveQualityPref(p: QualityPref): void {
  try {
    localStorage.setItem(QUALITY_KEY, p);
  } catch {
    // Ignore storage failures.
  }
}

/** Canvas pixel ratio for a quality level: device pixels capped, then scaled.
 *  Phones and tablets get a lower cap: their screens have a very high DPR. */
export function qualityDpr(q: QualityId, touch = false): number {
  const p = QUALITY[q];
  const cap = touch ? p.maxDprTouch : p.maxDpr;
  return Math.min(window.devicePixelRatio || 1, cap) * p.renderScale;
}
