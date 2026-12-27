/**
 * City road network. One source of truth for the road shader, buildings,
 * traffic lanes, gates and collisions.
 *
 * Coordinates: x runs east, z runs south (the car starts facing -Z).
 * Left-hand traffic, like Tokyo: southbound lanes sit at x < 0 on the avenue.
 */

export type RoadKind = 'main' | 'ring' | 'cross' | 'alley';

export const KIND_CODE: Record<RoadKind, number> = { main: 0, cross: 1, ring: 2, alley: 3 };
export const SIDEWALK: Record<RoadKind, number> = { main: 5.5, ring: 8, cross: 4, alley: 2.5 };
export const TRAFFIC_SPEED: Record<RoadKind, number> = { main: 13, ring: 17.5, cross: 10.5, alley: 6.5 };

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

// Sorted by pos, low to high.
export const VROADS: VRoad[] = [
  { id: 'ringW', name: 'RING WEST', kind: 'ring', pos: -190, half: 10, z0: -360, z1: 40, lanes: [2.0, 4.9] },
  { id: 'alleyW', name: 'WEST ALLEY', kind: 'alley', pos: -95, half: 5, z0: -360, z1: 40, lanes: [2.1] },
  { id: 'main', name: 'NEON AVE', kind: 'main', pos: 0, half: 9, z0: -420, z1: 52, lanes: [2.15, 6.45] },
  { id: 'alleyE', name: 'EAST ALLEY', kind: 'alley', pos: 95, half: 5, z0: -360, z1: 40, lanes: [2.1] },
  { id: 'ringE', name: 'RING EAST', kind: 'ring', pos: 190, half: 10, z0: -360, z1: 40, lanes: [2.0, 4.9] },
];

// Sorted by pos, low (south) to high (north).
export const HROADS: HRoad[] = [
  { id: 'ringS', name: 'RING SOUTH', kind: 'ring', pos: -360, half: 10, x0: -190, x1: 190, lanes: [2.0, 4.9] },
  { id: 'crossS', name: 'SOUTH CROSS', kind: 'cross', pos: -260, half: 7.5, x0: -190, x1: 190, lanes: [1.9, 4.7] },
  { id: 'alleyS', name: 'BACK ALLEY', kind: 'alley', pos: -210, half: 5, x0: -95, x1: 95, lanes: [2.1] },
  { id: 'crossM', name: 'MID CROSS', kind: 'cross', pos: -160, half: 7.5, x0: -190, x1: 190, lanes: [1.9, 4.7] },
  { id: 'alleyN', name: 'BACK ALLEY', kind: 'alley', pos: -110, half: 5, x0: -95, x1: 95, lanes: [2.1] },
  { id: 'crossN', name: 'NORTH CROSS', kind: 'cross', pos: -60, half: 7.5, x0: -190, x1: 190, lanes: [1.9, 4.7] },
  { id: 'ringN', name: 'RING NORTH', kind: 'ring', pos: 40, half: 10, x0: -190, x1: 190, lanes: [2.0, 4.9] },
];

/** Playable edge: outer kerb of the ring road, plus the two avenue dead ends. */
export const WORLD = { minX: -200, maxX: 200, minZ: -420, maxZ: 52 };
/** Ground plane covers a little more than the playable area. */
export const GROUND = { minX: -232, maxX: 232, minZ: -452, maxZ: 112 };

export const SPAWN = { x: -2.15, z: 8 };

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
    const crossing = HROADS.filter((h) => h.x0 <= w.pos + 0.01 && h.x1 >= e.pos - 0.01).sort((a, b) => b.pos - a.pos);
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
  let best = Infinity;
  for (const v of VROADS) {
    const d = Math.max(Math.abs(x - v.pos) - v.half, v.z0 - z, z - v.z1);
    if (d < best) best = d;
  }
  for (const h of HROADS) {
    const d = Math.max(Math.abs(z - h.pos) - h.half, h.x0 - x, x - h.x1);
    if (d < best) best = d;
  }
  return best;
}

/** Name of the street the player is on, for the HUD. */
export function districtAt(x: number, z: number): string {
  if (junctionAt(x, z)) return 'JUNCTION';
  let best = Infinity;
  let name = 'PAVEMENT';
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
