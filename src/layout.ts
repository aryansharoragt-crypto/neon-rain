/**
 * City road network and the Neon Expressway. One source of truth for the road
 * shader, buildings, traffic lanes, gates and collisions.
 *
 * Coordinates: x runs east, z runs south (the car starts facing -Z).
 * Left-hand traffic, like Tokyo: southbound lanes sit at x < 0 on the avenue.
 */

export type RoadKind = 'main' | 'ring' | 'cross' | 'alley' | 'hw';

export const KIND_CODE: Record<RoadKind, number> = { main: 0, cross: 1, ring: 2, alley: 3, hw: 4 };
export const SIDEWALK: Record<RoadKind, number> = { main: 5.5, ring: 8, cross: 4, alley: 2.5, hw: 5.5 };
export const TRAFFIC_SPEED: Record<RoadKind, number> = { main: 13, ring: 17.5, cross: 10.5, alley: 6.5, hw: 24 };

export interface VRoad {
  id: string;
  name: string;
  kind: RoadKind;
  pos: number; // x of the centre line
  half: number;
  z0: number; // south end
  z1: number; // north end
  lanes: number[]; // lane centre offsets from the middle line
}

export interface HRoad {
  id: string;
  name: string;
  kind: RoadKind;
  pos: number; // z of the centre line
  half: number;
  x0: number; // west end
  x1: number; // east end
  lanes: number[];
}

// Sorted by pos, low to high. The first five ids (ringW, alleyW, main, alleyE,
// ringE) and their original spans stay where they were: the race tracks, start
// lines and gate routes are cut to those coordinates. The outer ring (edgeW,
// edgeE, ringS, edgeN) is the world edge; side streets and the two outer
// avenues feed back into the old core.
export const VROADS: VRoad[] = [
  { id: 'edgeW', name: 'OUTER RING WEST', kind: 'ring', pos: -620, half: 6.5, z0: -360, z1: 420, lanes: [1.7, 4.0] },
  { id: 'aveW', name: 'WEST AVENUE', kind: 'main', pos: -470, half: 10, z0: -360, z1: 420, lanes: [2.4, 7.0] },
  { id: 'sideW', name: 'WEST SIDE', kind: 'cross', pos: -330, half: 7, z0: -360, z1: 420, lanes: [1.9, 4.4] },
  { id: 'ringW', name: 'RING WEST', kind: 'ring', pos: -190, half: 10, z0: -360, z1: 420, lanes: [2.0, 4.9] },
  { id: 'alleyW', name: 'WEST ALLEY', kind: 'alley', pos: -95, half: 5, z0: -360, z1: 40, lanes: [2.1] },
  { id: 'main', name: 'NEON AVE', kind: 'main', pos: 0, half: 9, z0: -420, z1: 420, lanes: [2.15, 6.45] },
  { id: 'alleyE', name: 'EAST ALLEY', kind: 'alley', pos: 95, half: 5, z0: -360, z1: 40, lanes: [2.1] },
  { id: 'ringE', name: 'RING EAST', kind: 'ring', pos: 190, half: 10, z0: -360, z1: 420, lanes: [2.0, 4.9] },
  { id: 'sideE', name: 'EAST SIDE', kind: 'cross', pos: 330, half: 7, z0: -360, z1: 420, lanes: [1.9, 4.4] },
  { id: 'aveE', name: 'EAST AVENUE', kind: 'main', pos: 470, half: 10, z0: -360, z1: 420, lanes: [2.4, 7.0] },
  { id: 'edgeE', name: 'OUTER RING EAST', kind: 'ring', pos: 620, half: 6.5, z0: -360, z1: 420, lanes: [1.7, 4.0] },
];

// Sorted by pos, low (south) to high (north). The original H roads keep their
// position and half width and now run the full width of the city.
export const HROADS: HRoad[] = [
  { id: 'ringS', name: 'RING SOUTH', kind: 'ring', pos: -360, half: 10, x0: -620, x1: 620, lanes: [2.0, 4.9] },
  { id: 'crossS', name: 'SOUTH CROSS', kind: 'cross', pos: -260, half: 7.5, x0: -620, x1: 620, lanes: [1.9, 4.7] },
  { id: 'alleyS', name: 'BACK ALLEY', kind: 'alley', pos: -210, half: 5, x0: -95, x1: 95, lanes: [2.1] },
  { id: 'crossM', name: 'MID CROSS', kind: 'cross', pos: -160, half: 7.5, x0: -620, x1: 620, lanes: [1.9, 4.7] },
  { id: 'alleyN', name: 'BACK ALLEY', kind: 'alley', pos: -110, half: 5, x0: -95, x1: 95, lanes: [2.1] },
  { id: 'crossN', name: 'NORTH CROSS', kind: 'cross', pos: -60, half: 7.5, x0: -620, x1: 620, lanes: [1.9, 4.7] },
  { id: 'ringN', name: 'RING NORTH', kind: 'ring', pos: 40, half: 10, x0: -620, x1: 620, lanes: [2.0, 4.9] },
  { id: 'north1', name: 'UPTOWN CROSS', kind: 'cross', pos: 130, half: 7.5, x0: -620, x1: 620, lanes: [1.9, 4.7] },
  { id: 'north2', name: 'UPTOWN AVENUE', kind: 'main', pos: 215, half: 10, x0: -620, x1: 620, lanes: [2.4, 7.0] },
  { id: 'north3', name: 'NORTH SIDE', kind: 'cross', pos: 305, half: 7.5, x0: -620, x1: 620, lanes: [1.9, 4.7] },
  { id: 'edgeN', name: 'OUTER RING NORTH', kind: 'ring', pos: 420, half: 6.5, x0: -620, x1: 620, lanes: [1.7, 4.0] },
];

/**
 * Neon Expressway: a long two-way highway that leaves the south end of Neon Ave
 * at z = HW.z1 and sweeps far away from the city with gentle bends.
 * Its centre line is x = hwX(z); the road is drawn and collided in that frame.
 */
export const HW = {
  id: 'hw',
  name: 'NEON EXPRESSWAY',
  kind: 'hw' as RoadKind,
  half: 10,
  lanes: [2.15, 6.45], // same lane geometry as Neon Ave, so the markings run straight through the join
  walk: 5.5,
  z0: -3380, // far end (barrier)
  z1: -420, // joins the south end of Neon Ave
  a1: 26, // main sweep amplitude (m)
  p1: 880, // main sweep length (m)
  a2: 8, // smaller secondary bend
  p2: 356,
  ease: 180, // easing length at the city join so the road leaves straight
};
const HW_W1 = (2 * Math.PI) / HW.p1;
const HW_W2 = (2 * Math.PI) / HW.p2;
const HW_PH2 = 0.9;
const hwEase = (t: number) => {
  const u = Math.min(1, Math.max(0, t / HW.ease));
  return u * u * (3 - 2 * u);
};

/** Centre line x of the expressway at z. Zero and straight at the city join. */
export function hwX(z: number): number {
  const t = HW.z1 - z;
  const w = hwEase(t);
  return w * (HW.a1 * Math.sin(HW_W1 * t) + HW.a2 * Math.sin(HW_W2 * t + HW_PH2));
}

/** dx/dz of the expressway centre line. */
export function hwSlope(z: number): number {
  const t = HW.z1 - z;
  const w = hwEase(t);
  const dw = t > 0 && t < HW.ease ? (6 * t * (HW.ease - t)) / (HW.ease * HW.ease * HW.ease) : 0;
  const g = HW.a1 * Math.sin(HW_W1 * t) + HW.a2 * Math.sin(HW_W2 * t + HW_PH2);
  const dg = HW.a1 * HW_W1 * Math.cos(HW_W1 * t) + HW.a2 * HW_W2 * Math.cos(HW_W2 * t + HW_PH2);
  return -(w * dg + dw * g);
}

/** Car heading (rotation about Y) for driving away from the city along the expressway. */
export function hwHeading(z: number): number {
  return Math.atan(hwSlope(z));
}

/** Signed lateral offset from the expressway centre line (positive = right of a car heading away from the city). */
export function hwAcross(x: number, z: number): number {
  return x - hwX(z);
}

/** Signed distance to the expressway corridor. Negative means on its asphalt. */
export function hwDistance(x: number, z: number): number {
  return Math.max(Math.abs(x - hwX(z)) - HW.half, HW.z0 - z, z - HW.z1);
}

/** Playable edge: the outer ring guardrail plus the expressway. */
export const WORLD = { minX: -633, maxX: 633, minZ: HW.z0, maxZ: 433 };
/** Ground plane covers a little more than the playable area. */
export const GROUND = { minX: -670, maxX: 670, minZ: HW.z0 - 44, maxZ: 470 };

import { LOOP, PLAZAS, groundHeightAt, loopHeightAt, loopPillars, loopWall } from './loops';

export { LOOP, PLAZAS, groundHeightAt, loopHeightAt, loopPillars, loopWall } from './loops';

export const SPAWN = { x: -2.15, z: 8 };
/** Free roam starts on the expressway just past the city, heading down the long road. */
export const FREE_SPAWN = { x: hwX(-438) - HW.lanes[0]!, z: -438, heading: hwHeading(-438) };

export interface Block {
  x0: number; // building zone, west
  x1: number; // east
  z0: number; // south
  z1: number; // north
  district: RoadKind;
  w: VRoad;
  e: VRoad;
  n: HRoad;
  s: HRoad;
}

export const BLOCKS: Block[] = (() => {
  const out: Block[] = [];
  for (let i = 0; i < VROADS.length - 1; i++) {
    const w = VROADS[i]!;
    const e = VROADS[i + 1]!;
    const crossing = HROADS.filter((h) => crosses(w, h) && crosses(e, h)).sort((a, b) => b.pos - a.pos);
    for (let j = 0; j < crossing.length - 1; j++) {
      const n = crossing[j]!;
      const s = crossing[j + 1]!;
      const x0 = w.pos + w.half + SIDEWALK[w.kind];
      const x1 = e.pos - e.half - SIDEWALK[e.kind];
      const z1 = n.pos - n.half - SIDEWALK[n.kind];
      const z0 = s.pos + s.half + SIDEWALK[s.kind];
      const kinds = [w.kind, e.kind, n.kind, s.kind];
      const district: RoadKind =
        w.kind === 'main' || e.kind === 'main'
          ? 'main'
          : w.kind === 'ring' || e.kind === 'ring'
            ? 'ring'
            : kinds.includes('alley')
              ? 'alley'
              : 'cross';
      out.push({ x0, x1, z0, z1, district, w, e, n, s });
    }
  }
  return out;
})();

export interface Junction {
  id: number;
  x: number;
  z: number;
  v: VRoad;
  h: HRoad;
}

export function crosses(v: VRoad, h: HRoad): boolean {
  return h.x0 <= v.pos && v.pos <= h.x1 && v.z0 <= h.pos && h.pos <= v.z1;
}

export const JUNCTIONS: Junction[] = (() => {
  const out: Junction[] = [];
  for (const v of VROADS) {
    for (const h of HROADS) {
      if (crosses(v, h)) out.push({ id: out.length, x: v.pos, z: h.pos, v, h });
    }
  }
  return out;
})();

/** True if the point is inside the asphalt box of a junction. */
export function junctionAt(x: number, z: number): Junction | null {
  for (const j of JUNCTIONS) {
    if (Math.abs(x - j.x) <= j.v.half && Math.abs(z - j.z) <= j.h.half) return j;
  }
  return null;
}

/** Signed distance to the nearest road corridor. Negative means on a road. */
export function roadDistance(x: number, z: number): number {
  let best = hwDistance(x, z);
  for (const v of VROADS) {
    const d = Math.max(Math.abs(x - v.pos) - v.half, v.z0 - z, z - v.z1);
    if (d < best) best = d;
  }
  for (const h of HROADS) {
    const d = Math.max(Math.abs(z - h.pos) - h.half, h.x0 - x, x - h.x1);
    if (d < best) best = d;
  }
  for (const p of PLAZAS) {
    const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) - p.half;
    if (d < best) best = d;
  }
  const al = alpineRoadDistance(x, z);
  if (al < best) best = al;
  return best;
}

/* ---------------- Alpine Pass: a snowy mountain road west of the city ---------------- */

/** Bounding box, road half width and corridor limit of the Alpine Pass district. */
export const ALPINE = {
  x0: -2060,
  x1: -700, // east edge stays clear of the city (outer ring west is at x = -620)
  z0: -1580,
  z1: -20,
  half: 6.5,
  wall: 5.6,
};

/**
 * True only inside the Alpine Pass district. The city ends at x = -633 (world rail);
 * its chase camera reaches about x = -645 at most, so no city position or camera
 * can enter this zone. Keeps the Alpine snow banks, the stage switch and the
 * Alpine build trigger away from the city's west side.
 */
export function inAlpineZone(x: number, z: number): boolean {
  return x < ALPINE.x1 + 20 && x > ALPINE.x0 - 80 && z < ALPINE.z1 + 70 && z > ALPINE.z0 - 80;
}

/** Control points of the Alpine Pass road, start run-in first, finish run-off last. */
export const ALPINE_CTRL: [number, number][] = [
  [-1080, -60], [-1080, -90],
  [-1080, -120], [-1080, -220], [-1080, -310],
  [-1094, -390], [-1142, -458], [-1222, -505], [-1322, -528], [-1430, -528],
  [-1535, -548], [-1615, -604], [-1658, -692], [-1670, -790],
  [-1670, -880], [-1670, -975], [-1670, -1055],
  [-1666, -1108], [-1646, -1146], [-1618, -1148], [-1596, -1110],
  [-1590, -1040], [-1568, -958], [-1520, -892], [-1440, -848], [-1345, -815], [-1240, -790],
  [-1140, -755], [-1050, -705], [-995, -620], [-975, -500],
  [-970, -385], [-970, -250],
];

/** Centre line of the Alpine Pass road: Catmull-Rom spline, one point about every 2 m. */
export const ALPINE_PATH: { x: number; z: number }[] = (() => {
  const c = ALPINE_CTRL;
  const n = c.length;
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = c[Math.max(0, i - 1)]!;
    const p1 = c[i]!;
    const p2 = c[i + 1]!;
    const p3 = c[Math.min(n - 1, i + 2)]!;
    const steps = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        z: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  out.push({ x: c[n - 1]![0], z: c[n - 1]![1] });
  return out;
})();

const ALPINE_STEP = 8;
const ALPINE_COARSE = ALPINE_PATH.filter((_, i) => i % ALPINE_STEP === 0);

/** Nearest point on the Alpine Pass road. `lat` is the side offset: positive is right of the road direction. */
export function alpineNearest(x: number, z: number): { i: number; dist: number; lat: number; qx: number; qz: number; tx: number; tz: number } | null {
  if (x < ALPINE.x0 - 60 || x > ALPINE.x1 + 20 || z < ALPINE.z0 - 60 || z > ALPINE.z1 + 20) return null;
  const P = ALPINE_PATH;
  let bi = 0;
  let bd = Infinity;
  for (let c = 0; c < ALPINE_COARSE.length; c++) {
    const p = ALPINE_COARSE[c]!;
    const d2 = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (d2 < bd) { bd = d2; bi = c * ALPINE_STEP; }
  }
  let best = bi;
  let bestD = bd;
  for (let i = Math.max(0, bi - ALPINE_STEP); i <= Math.min(P.length - 1, bi + ALPINE_STEP); i++) {
    const p = P[i]!;
    const d2 = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
    if (d2 < bestD) { bestD = d2; best = i; }
  }
  let dist = Math.sqrt(bestD);
  let qx = P[best]!.x;
  let qz = P[best]!.z;
  let tx = 1;
  let tz = 0;
  for (let s = best - 1; s <= best; s++) {
    if (s < 0 || s >= P.length - 1) continue;
    const a = P[s]!;
    const b = P[s + 1]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    const cx = a.x + dx * t;
    const cz = a.z + dz * t;
    const d = Math.hypot(x - cx, z - cz);
    if (d < dist) {
      dist = d;
      qx = cx;
      qz = cz;
      const l = Math.sqrt(l2);
      tx = dx / l;
      tz = dz / l;
    }
  }
  return { i: best, dist, lat: tx * (z - qz) - tz * (x - qx), qx, qz, tx, tz };
}

/** Signed distance to the Alpine Pass road (negative on the road, large when far away). */
export function alpineRoadDistance(x: number, z: number): number {
  const n = alpineNearest(x, z);
  return n ? n.dist - ALPINE.half : 9999;
}

/** Snow bank wall of the Alpine Pass road: push back vector when the car leaves the corridor. */
export function alpineWall(x: number, z: number): { nx: number; nz: number; pen: number } | null {
  const n = alpineNearest(x, z);
  if (!n) return null;
  if (Math.abs(n.lat) <= ALPINE.wall) return null;
  const s = n.lat < 0 ? -1 : 1;
  return { nx: n.tz * s, nz: -n.tx * s, pen: Math.abs(n.lat) - ALPINE.wall };
}

/** Name of the street the player is on, for the HUD. */
export function districtAt(x: number, z: number): string {
  if (junctionAt(x, z)) return 'JUNCTION';
  let best = Infinity;
  let name = 'PAVEMENT';
  const hw = hwDistance(x, z);
  if (hw <= 0 && -hw < best) {
    best = -hw;
    name = HW.name;
  }
  for (const v of VROADS) {
    const d = Math.max(Math.abs(x - v.pos) - v.half, v.z0 - z, z - v.z1);
    if (d <= 0 && -d < best) {
      best = -d;
      name = v.name;
    }
  }
  for (const h of HROADS) {
    const d = Math.max(Math.abs(z - h.pos) - h.half, h.x0 - x, x - h.x1);
    if (d <= 0 && -d < best) {
      best = -d;
      name = h.name;
    }
  }
  for (const p of PLAZAS) {
    const d = Math.max(Math.abs(x - p.x), Math.abs(z - p.z)) - p.half;
    if (d <= 0 && -d < best) {
      best = -d;
      name = 'PLAZA';
    }
  }
  return name;
}

/** Does the segment a-b pass through any building zone? (Line of sight, AI.) */
export function segmentHitsBlock(ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  for (const b of BLOCKS) {
    let t0 = 0;
    let t1 = 1;
    let ok = true;
    for (let axis = 0; axis < 2 && ok; axis++) {
      const p = axis === 0 ? ax : az;
      const d = axis === 0 ? dx : dz;
      const lo = axis === 0 ? b.x0 : b.z0;
      const hi = axis === 0 ? b.x1 : b.z1;
      if (Math.abs(d) < 1e-6) {
        if (p < lo || p > hi) ok = false;
      } else {
        let u0 = (lo - p) / d;
        let u1 = (hi - p) / d;
        if (u0 > u1) [u0, u1] = [u1, u0];
        t0 = Math.max(t0, u0);
        t1 = Math.min(t1, u1);
        if (t0 > t1) ok = false;
      }
    }
    if (ok && t0 <= t1) return true;
  }
  return false;
}

/** Gate route: a lap down the avenue, around the ring, back onto the avenue. */
export interface GateSpec {
  x: number;
  z: number;
  rotY: number; // 0 faces traffic along z, PI/2 faces traffic along x
  r?: number; // collection radius (default 2.35)
  scale?: number; // ring size (default 1)
}
export const GATE_ROUTE: GateSpec[] = [
  { x: -2.15, z: -66, rotY: 0 },
  { x: -2.15, z: -170, rotY: 0 },
  { x: -2.15, z: -320, rotY: 0 },
  { x: 60, z: -362, rotY: Math.PI / 2 },
  { x: 150, z: -362, rotY: Math.PI / 2 },
  { x: 192, z: -300, rotY: 0 },
  { x: 192, z: -180, rotY: 0 },
  { x: 192, z: -60, rotY: 0 },
  { x: 192, z: 20, rotY: 0 },
  { x: 120, z: 42, rotY: Math.PI / 2 },
  { x: 40, z: 42, rotY: Math.PI / 2 },
  { x: -2.15, z: -30, rotY: 0 },
];

/** Free roam route: twelve wide gates down the expressway's open lanes. */
export const HW_GATE_ROUTE: GateSpec[] = (() => {
  const out: GateSpec[] = [];
  for (let i = 0; i < 12; i++) {
    const z = -612 - i * 243;
    out.push({ x: hwX(z) - 4.0, z, rotY: hwHeading(z), r: 4.6, scale: 1.75 });
  }
  return out;
})();
