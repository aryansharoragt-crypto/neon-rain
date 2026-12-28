// Building plan: every block, tower and highway frontage is placed here once.
// The city mesh, the neon signs and the car collision all read this same list,
// so what you see is exactly what you hit.
import { BLOCKS, HW, PLAZAS, SIDEWALK, hwHeading, hwX, type RoadKind } from './layout';
import { districtZoneAt } from './districts';

export type FacadeDir = 'N' | 'S' | 'E' | 'W'; // outward normal in the building's own frame: N = +Z, S = -Z, E = +X, W = -X

export interface Facade {
  dir: FacadeDir;
  road: RoadKind;
  mid: number;
}

export interface BoxSpec {
  x: number;
  z: number;
  yaw: number;
  hx: number; // half size along local x
  hz: number; // half size along local z
  rad: number; // bounding circle radius
}

export interface BuildingSpec {
  cx: number;
  cz: number;
  sx: number; // size along local x
  sz: number; // size along local z
  yaw: number;
  h: number;
  style: number;
  seed: number;
  lit: number;
  tone: number;
  front: boolean;
  facade?: Facade;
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

export const BUILDINGS: BuildingSpec[] = (() => {
  const rng = mulberry32(20261227);
  const out: BuildingSpec[] = [];

  const lotWidth = (kind: RoadKind) =>
    kind === 'main' ? 6.6 + rng() * 4.6 : kind === 'ring' ? 11 + rng() * 9 : 7.5 + rng() * 5.5;
  const rowDepth = (kind: RoadKind) =>
    kind === 'ring' ? 9 + rng() * 4.5 : kind === 'alley' ? 7 + rng() * 2.2 : 8.5 + rng() * 3.5;

  const heightFor = (kind: RoadKind): number => {
    const r = rng();
    if (kind === 'main' || kind === 'hw') return r < 0.1 ? 16 + rng() * 5 : r < 0.4 ? 24 + rng() * 9 : r < 0.74 ? 32 + rng() * 11 : 43 + rng() * 15;
    if (kind === 'ring') return r < 0.7 ? 8 + rng() * 6 : r < 0.92 ? 15 + rng() * 8 : 26 + rng() * 14;
    if (kind === 'alley') return 8.5 + rng() * 9 + (r < 0.15 ? 8 : 0);
    return r < 0.45 ? 13 + rng() * 8 : r < 0.85 ? 21 + rng() * 9 : 30 + rng() * 12;
  };

  const styleFor = (): number => (rng() < 0.56 ? 0 : rng() < 0.86 ? 1 : 2);

  const pushBuilding = (cx: number, cz: number, sx: number, sz: number, h: number, yaw = 0, facade?: Facade) => {
    // Keep the open plazas clear: no tower footprint may cover a plaza square.
    for (const p of PLAZAS) {
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const dx = p.x - cx;
      const dz = p.z - cz;
      const lx = Math.abs(dx * c - dz * s);
      const lz = Math.abs(dx * s + dz * c);
      if (lx < p.half + sx / 2 && lz < p.half + sz / 2) return out[out.length - 1]!;
    }
    const kind = facade?.road ?? 'cross';
    out.push({
      cx,
      cz,
      sx,
      sz,
      yaw,
      h,
      style: styleFor(),
      seed: rng(),
      lit: kind === 'main' || kind === 'hw' ? 0.14 + rng() * 0.24 : kind === 'ring' ? 0.08 + rng() * 0.12 : 0.11 + rng() * 0.18,
      tone: rng(),
      front: kind === 'main' || kind === 'cross',
      facade,
    });
    return out[out.length - 1]!;
  };

  // A row of lots between a..b; calls place(c0, c1) for each lot.
  const lots = (a: number, b: number, kind: RoadKind, place: (c0: number, c1: number) => void) => {
    let p = a;
    let guard = 0;
    while (p < b - 1 && guard++ < 60) {
      let w = lotWidth(kind);
      if (w > 4 && p + w > b - 3.2) w = b - p;
      if (w < 3.6) break;
      place(p, p + w);
      p += w + (rng() < 0.1 ? 0.5 + rng() * 1.2 : 0.08);
      if (b - p < 3.6) break;
    }
  };

  /* ---------------- City blocks ---------------- */
  for (const blk of BLOCKS) {
    // Step 2: the old core keeps these buildings; the new districts build their own (districts.ts).
    if (districtZoneAt((blk.x0 + blk.x1) / 2, (blk.z0 + blk.z1) / 2) !== 'downtown') continue;
    const spanX = blk.x1 - blk.x0;
    const spanZ = blk.z1 - blk.z0;
    let dN = Math.min(rowDepth(blk.n.kind), spanZ * 0.34);
    let dS = Math.min(rowDepth(blk.s.kind), spanZ * 0.34);
    let dW = Math.min(rowDepth(blk.w.kind), spanX * 0.3);
    let dE = Math.min(rowDepth(blk.e.kind), spanX * 0.3);

    if (dN + dS > spanZ - 4) {
      const k = (spanZ - 4) / (dN + dS);
      dN *= k;
      dS *= k;
    }
    if (dW + dE > spanX - 4) {
      const k = (spanX - 4) / (dW + dE);
      dW *= k;
      dE *= k;
    }
    const midN = blk.z1 - dN;
    const midS = blk.z0 + dS;
    const midW = blk.x0 + dW;
    const midE = blk.x1 - dE;

    lots(blk.x0, blk.x1, blk.n.kind, (a, b) => {
      pushBuilding((a + b) / 2, blk.z1 - dN / 2, b - a, dN, heightFor(blk.n.kind), 0, { dir: 'N', road: blk.n.kind, mid: (a + b) / 2 });
    });
    lots(blk.x0, blk.x1, blk.s.kind, (a, b) => {
      pushBuilding((a + b) / 2, blk.z0 + dS / 2, b - a, dS, heightFor(blk.s.kind), 0, { dir: 'S', road: blk.s.kind, mid: (a + b) / 2 });
    });
    lots(midS, midN, blk.w.kind, (a, b) => {
      pushBuilding(blk.x0 + dW / 2, (a + b) / 2, dW, b - a, heightFor(blk.w.kind), 0, { dir: 'W', road: blk.w.kind, mid: (a + b) / 2 });
    });
    lots(midS, midN, blk.e.kind, (a, b) => {
      pushBuilding(blk.x1 - dE / 2, (a + b) / 2, dE, b - a, heightFor(blk.e.kind), 0, { dir: 'E', road: blk.e.kind, mid: (a + b) / 2 });
    });

    // Interior towers fill the middle of the larger blocks.
    const ix0 = midW;
    const ix1 = midE;
    const iz0 = midS;
    const iz1 = midN;
    const iw = ix1 - ix0;
    const id = iz1 - iz0;
    if (iw > 12 && id > 12) {
      const count = iw * id > 1800 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const along = count === 2 && iw >= id;
        const w = along ? iw / count : iw;
        const d = along ? id : id / count;
        const cx = ix0 + (along ? (i + 0.5) * w : 0.5 * iw);
        const cz = iz0 + (along ? 0.5 * id : (i + 0.5) * d);
        pushBuilding(cx, cz, w - 0.6, d - 0.6, 28 + rng() * 32, 0);
      }
    }
  }

  /* ---------------- Flanking rows on the avenue approach to the expressway ---------------- */
  for (const side of [-1, 1]) {
    let z = -372;
    const stubEnd = -418.5;
    while (z > stubEnd + 0.5) {
      let len = 8 + rng() * 6;
      if (z - len < stubEnd) len = z - stubEnd;
      if (len < 2) break;
      const zc = z - len / 2;
      const depth = 11 + rng() * 4;
      const xc = side * (9 + SIDEWALK.main + depth / 2);
      const dir: FacadeDir = side < 0 ? 'E' : 'W';
      pushBuilding(xc, zc, depth, len, 11 + rng() * 13, 0, { dir, road: 'main', mid: zc });
      z -= len + 0.15;
    }
  }

  /* ---------------- Neon Expressway canyon: both sides follow every bend ---------------- */
  for (const side of [-1, 1] as const) {
    let z = HW.z1 - 1.5;
    while (z > HW.z0 + 70) {
      const len = 10 + rng() * 6;
      const low = rng() < 0.2;
      const h = low ? 11 + rng() * 8 : heightFor('hw');
      const depth = 10 + rng() * 5;
      const zc = z - len / 2;
      const yaw = hwHeading(zc);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const off = side * (HW.half + HW.walk + depth / 2);
      const cx = hwX(zc) + off * c;
      const cz = zc - off * s;
      pushBuilding(cx, cz, depth, len, h, yaw, { dir: side > 0 ? 'W' : 'E', road: 'main', mid: zc });
      // Wider gap than the city: on the inside of a bend the fronts close up.
      z -= len + 0.45 + len * 0.1;
    }
  }

  return out;
})();

/** Solid footprints of every building, for the car collision. */
export const BUILDING_BOXES: BoxSpec[] = BUILDINGS.map((b) => ({
  x: b.cx,
  z: b.cz,
  yaw: b.yaw,
  hx: b.sx / 2,
  hz: b.sz / 2,
  rad: Math.hypot(b.sx, b.sz) / 2,
}));
