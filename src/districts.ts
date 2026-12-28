// District zones and the new-district buildings (step 2).
// The old core (DOWNTOWN) keeps the buildings from plan.ts. Blocks in the new
// districts get their own buildings here: market shophouses, dock warehouses,
// park pavilions and outer-ring sheds. The city mesh draws this list with its
// district facade shader, and DISTRICT_BOXES gives the car its collisions.
import { BLOCKS, HROADS, PLAZAS, SIDEWALK, VROADS, crosses, type Block } from './layout';

/**
 * Block list for the district work. The alleys end at z = 40, so layout.ts has
 * no blocks in the north centre (x -190..190, z 40..420); those blocks are
 * built here from the same rule, so the market district has real blocks.
 */
export const CITY_BLOCKS: Block[] = (() => {
  const out = [...BLOCKS];
  const pairs: [string, string][] = [['ringW', 'main'], ['main', 'ringE']];
  for (const [a, b] of pairs) {
    const w = VROADS.find((r) => r.id === a)!;
    const e = VROADS.find((r) => r.id === b)!;
    const crossing = HROADS.filter((h) => crosses(w, h) && crosses(e, h)).sort((p, q) => q.pos - p.pos);
    for (let j = 0; j < crossing.length - 1; j++) {
      const n = crossing[j]!;
      const s = crossing[j + 1]!;
      const x0 = w.pos + w.half + SIDEWALK[w.kind];
      const x1 = e.pos - e.half - SIDEWALK[e.kind];
      const z1 = n.pos - n.half - SIDEWALK[n.kind];
      const z0 = s.pos + s.half + SIDEWALK[s.kind];
      if (s.pos < 40) continue; // only north of Ring North: south blocks already exist
      const kinds = [w.kind, e.kind, n.kind, s.kind];
      const district = w.kind === 'main' || e.kind === 'main' ? 'main' : kinds.includes('alley') ? 'alley' : 'cross';
      out.push({ x0, x1, z0, z1, district, w, e, n, s });
    }
  }
  return out;
})();

export type DistrictId = 'downtown' | 'market' | 'docks' | 'park' | 'outer';

export const DISTRICT_NAMES: Record<DistrictId, string> = {
  downtown: 'DOWNTOWN',
  market: 'MARKET',
  docks: 'DOCKS',
  park: 'PARK',
  outer: 'OUTER RING',
};

/** District accent colours (r, g, b, 0..3 range is fine: the HDR look of the city). */
export const DISTRICT_ACCENT: Record<DistrictId, [number, number, number]> = {
  downtown: [2.6, 0.8, 1.7],
  market: [2.6, 1.45, 0.42],
  docks: [0.55, 1.75, 2.3],
  park: [1.15, 2.0, 0.8],
  outer: [2.6, 0.92, 0.32],
};

/** Which district a point belongs to. Outer ring band first, then the core, then the three new districts. */
export function districtZoneAt(x: number, z: number): DistrictId {
  if (Math.abs(x) >= 520 || z >= 380 || z <= -330) return 'outer';
  if (Math.abs(x) <= 200 && z > -330 && z < 50) return 'downtown';
  if (x < -200) return 'park';
  if (x > 200) return 'docks';
  return 'market';
}

/** District name for the HUD. */
export function districtName(x: number, z: number): string {
  return DISTRICT_NAMES[districtZoneAt(x, z)];
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface DistBuilding {
  cx: number;
  cz: number;
  sx: number;
  sz: number;
  yaw: number;
  h: number;
  style: number; // 0 shophouse, 1 warehouse, 2 park pavilion, 3 outer shed
  seed: number;
  lit: number;
  tone: number;
  c: [number, number, number]; // wall colour
}

export interface ColBox {
  x: number;
  z: number;
  yaw: number;
  hx: number;
  hz: number;
  rad: number;
}

const inPlaza = (cx: number, cz: number, sx: number, sz: number) =>
  PLAZAS.some((p) => Math.abs(p.x - cx) < p.half + sx / 2 && Math.abs(p.z - cz) < p.half + sz / 2);

const WALL: Record<string, [number, number, number]> = {
  market: [0.56, 0.38, 0.27],
  docks: [0.3, 0.35, 0.42],
  park: [0.42, 0.3, 0.2],
  outer: [0.38, 0.39, 0.42],
};

export const DISTRICT_BUILDINGS: DistBuilding[] = (() => {
  const rng = mulberry32(20261228);
  const out: DistBuilding[] = [];
  const push = (cx: number, cz: number, sx: number, sz: number, h: number, style: number, lit: number) => {
    if (inPlaza(cx, cz, sx, sz)) return;
    const d = districtZoneAt(cx, cz);
    const w = WALL[d] ?? WALL.outer!;
    const tone = rng();
    const k = 0.62 + 0.5 * tone;
    out.push({ cx, cz, sx, sz, yaw: 0, h, style, seed: rng(), lit, tone, c: [w[0] * k, w[1] * k, w[2] * k] });
  };
  const row = (a: number, b: number, minW: number, maxW: number, place: (c0: number, c1: number) => void) => {
    let p = a;
    let guard = 0;
    while (p < b - 3 && guard++ < 40) {
      let w = minW + rng() * (maxW - minW);
      if (p + w > b - 0.4) w = b - p;
      if (w < 3.4) break;
      place(p, p + w);
      p += w + (rng() < 0.22 ? 0.9 + rng() * 1.6 : 0.12); // some gaps become alleys or yards
    }
  };

  for (const blk of CITY_BLOCKS) {
    const mx = (blk.x0 + blk.x1) / 2;
    const mz = (blk.z0 + blk.z1) / 2;
    const d = districtZoneAt(mx, mz);
    if (d === 'downtown') continue; // old core: plan.ts builds it
    const spanX = blk.x1 - blk.x0;
    const spanZ = blk.z1 - blk.z0;
    const tag = rng(); // one roll per block for the lot layout

    if (d === 'park') {
      // Park blocks stay open: at most one small pavilion, and only in some blocks.
      if (tag < 0.3 && spanX > 20 && spanZ > 20) {
        const w = 8 + rng() * 3;
        const dp = 6.5 + rng() * 2.5;
        push(mx + (rng() - 0.5) * (spanX - w - 8), mz + (rng() - 0.5) * (spanZ - dp - 8), w, dp, 3.8 + rng() * 1.8, 2, 0.55);
      }
      continue;
    }

    if (d === 'market') {
      const dN = Math.min(7 + rng() * 2.4, spanZ * 0.33);
      const dS = Math.min(7 + rng() * 2.4, spanZ * 0.33);
      const dW = Math.min(6.2 + rng() * 2, spanX * 0.3);
      const dE = Math.min(6.2 + rng() * 2, spanX * 0.3);
      const hh = () => (rng() < 0.16 ? 13 + rng() * 3 : 6.2 + rng() * 4.2);
      row(blk.x0, blk.x1, 6, 11, (a, b) => push((a + b) / 2, blk.z1 - dN / 2, b - a, dN, hh(), 0, 0.3 + rng() * 0.24));
      row(blk.x0, blk.x1, 6, 11, (a, b) => push((a + b) / 2, blk.z0 + dS / 2, b - a, dS, hh(), 0, 0.3 + rng() * 0.24));
      row(blk.z0 + dS + 1, blk.z1 - dN - 1, 6, 10, (a, b) => push(blk.x0 + dW / 2, (a + b) / 2, dW, b - a, hh(), 0, 0.3 + rng() * 0.24));
      row(blk.z0 + dS + 1, blk.z1 - dN - 1, 6, 10, (a, b) => push(blk.x1 - dE / 2, (a + b) / 2, dE, b - a, hh(), 0, 0.3 + rng() * 0.24));
    } else if (d === 'docks') {
      const dN = Math.min(13 + rng() * 5, spanZ * 0.4);
      const dS = Math.min(13 + rng() * 5, spanZ * 0.4);
      const hh = () => 7.5 + rng() * 6;
      row(blk.x0, blk.x1, 14, 26, (a, b) => push((a + b) / 2, blk.z1 - dN / 2, b - a, dN, hh(), 1, 0.02 + rng() * 0.04));
      row(blk.x0, blk.x1, 14, 26, (a, b) => push((a + b) / 2, blk.z0 + dS / 2, b - a, dS, hh(), 1, 0.02 + rng() * 0.04));
    } else {
      // outer ring: low industrial sheds on all four edges.
      const dN = Math.min(9 + rng() * 3, spanZ * 0.33);
      const dS = Math.min(9 + rng() * 3, spanZ * 0.33);
      const dW = Math.min(8.5 + rng() * 3, spanX * 0.3);
      const dE = Math.min(8.5 + rng() * 3, spanX * 0.3);
      const hh = () => (rng() < 0.2 ? 11 + rng() * 3 : 6 + rng() * 3.4);
      row(blk.x0, blk.x1, 12, 22, (a, b) => push((a + b) / 2, blk.z1 - dN / 2, b - a, dN, hh(), 3, 0.03 + rng() * 0.05));
      row(blk.x0, blk.x1, 12, 22, (a, b) => push((a + b) / 2, blk.z0 + dS / 2, b - a, dS, hh(), 3, 0.03 + rng() * 0.05));
      row(blk.z0 + dS + 1, blk.z1 - dN - 1, 10, 18, (a, b) => push(blk.x0 + dW / 2, (a + b) / 2, dW, b - a, hh(), 3, 0.03 + rng() * 0.05));
      row(blk.z0 + dS + 1, blk.z1 - dN - 1, 10, 18, (a, b) => push(blk.x1 - dE / 2, (a + b) / 2, dE, b - a, hh(), 3, 0.03 + rng() * 0.05));
    }
  }
  return out;
})();

/** Collision boxes of the new-district buildings (solid, like the old-core ones). */
export const DISTRICT_BUILDING_BOXES: ColBox[] = DISTRICT_BUILDINGS.map((b) => ({
  x: b.cx,
  z: b.cz,
  yaw: b.yaw,
  hx: b.sx / 2,
  hz: b.sz / 2,
  rad: Math.hypot(b.sx, b.sz) / 2,
}));
