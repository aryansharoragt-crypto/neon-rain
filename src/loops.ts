// Open plazas and the raised highway loop: heights and deck walls for the car.
// Kept in its own module so layout.ts stays the plain road list.
import { HROADS, VROADS } from './layout';

/**
 * Open plazas: wide asphalt squares inside three blocks, drawn by the road
 * shader as extra road area (no lanes, no pavements in the middle).
 */
export const PLAZAS = [
  { x: -398, z: 170, half: 18 },
  { x: 398, z: 88, half: 18 },
  { x: 263, z: 262, half: 18 },
];

/**
 * Raised highway loop: a 16 m wide deck 8 m above the outer ring road, with
 * two ramps on its north leg that come down to the north ring road between
 * x = -470 and x = -330 (west) and x = 330 and x = 470 (east). The outer ring
 * stays a normal road at ground level under the deck, so it is the underpass.
 */
export const LOOP = {
  h: 8, // deck top height above the road
  half: 8, // deck half width on the west, east and north legs
  halfS: 11, // south leg deck is wider: it covers the whole ring south road
  thick: 0.9, // slab thickness
  wall: 6.2, // how far the car centre may drift from the centre line on a deck
  wallS: 9.2,
  xW: -620,
  xE: 620,
  zS: -360,
  zN: 420,
  rampLo: 330, // |x| where the north-leg ramps meet the ground road
  rampHi: 450, // |x| where the ramps meet the deck (the outer avenues pass under the deck at |x| = 470)
  outer: 628, // outer edge of the deck ring (legs are 16 m wide)
};

/** Top surface height of the raised loop at (x, z); 0 where there is no deck or ramp. */
export function loopHeightAt(x: number, z: number): number {
  if (Math.abs(z - LOOP.zN) <= LOOP.half) {
    const ax = Math.abs(x);
    if (ax >= LOOP.rampHi) return LOOP.h;
    if (ax > LOOP.rampLo) return (LOOP.h * (ax - LOOP.rampLo)) / (LOOP.rampHi - LOOP.rampLo);
    return 0;
  }
  if (Math.abs(z - LOOP.zS) <= LOOP.halfS && Math.abs(x) <= LOOP.outer) return LOOP.h;
  if ((Math.abs(x - LOOP.xW) <= LOOP.half || Math.abs(x - LOOP.xE) <= LOOP.half) && z >= -371 && z <= 428) return LOOP.h;
  return 0;
}

/**
 * Drivable surface under the car: the raised deck or ramp when the car is on
 * it (or close enough to climb onto it), else the ground road.
 */
export function groundHeightAt(x: number, z: number, y: number): number {
  const lh = loopHeightAt(x, z);
  return lh > 0 && lh <= y + 0.8 ? lh : 0;
}

/** Deck edge walls of the raised loop: push back when the car leaves the deck or ramp. */
export function loopWall(x: number, z: number, y: number): { nx: number; nz: number; pen: number } | null {
  if (y < 0.8) return null;
  let best: { nx: number; nz: number; pen: number } | null = null;
  const hit = (nx: number, nz: number, over: number) => {
    if (over > 0 && (!best || over > best.pen)) best = { nx, nz, pen: over };
  };
  // The west and east legs run the full length of the deck, so each corner square belongs to
  // a vertical leg and to the north or south leg. A car in a vertical leg lane may drive
  // through the corner: the north and south rules then guard only the outer edge there.
  const inLeg = Math.abs(x - LOOP.xW) <= LOOP.wall || Math.abs(x - LOOP.xE) <= LOOP.wall;
  // North leg: ramps and deck along z = LOOP.zN.
  if (Math.abs(x) >= LOOP.rampLo - 12 && Math.abs(x) <= LOOP.outer + 12 && Math.abs(z - LOOP.zN) <= 12) {
    const over = Math.abs(z - LOOP.zN) - LOOP.wall;
    if (over > 0 && !(z < LOOP.zN && inLeg)) hit(0, z > LOOP.zN ? -1 : 1, over);
  }
  // West and east legs along x = LOOP.xW / LOOP.xE. The outer edge is a wall for the whole
  // length; the inner edge is a wall only between the north and south legs, because the corner
  // openings (where the north and south legs join) are open road on the deck.
  for (const sgn of [-1, 1]) {
    const cx = sgn < 0 ? LOOP.xW : LOOP.xE;
    const dx = x - cx;
    if (Math.abs(dx) > 12 || z < LOOP.zS - LOOP.halfS || z > LOOP.zN + LOOP.half) continue;
    const outerOver = sgn < 0 ? cx - LOOP.wall - x : x - (cx + LOOP.wall);
    if (outerOver > 0) hit(sgn < 0 ? 1 : -1, 0, outerOver);
    const innerOver = sgn < 0 ? x - (cx + LOOP.wall) : cx - LOOP.wall - x;
    if (z > LOOP.zS + LOOP.halfS - 1 && z < LOOP.zN - LOOP.half + 1 && innerOver > 0) hit(sgn < 0 ? -1 : 1, 0, innerOver);
  }
  // South leg: wider deck, so its pillars stand on the ring road kerbs.
  if (Math.abs(z - LOOP.zS) <= 14 && Math.abs(x) <= LOOP.outer + 12) {
    const over = Math.abs(z - LOOP.zS) - LOOP.wallS;
    if (over > 0 && !(z > LOOP.zS && inLeg)) hit(0, z > LOOP.zS ? -1 : 1, over);
  }
  return best;
}

/** Pillar positions of the raised loop: on the kerbs of the outer ring roads, clear of junctions. */
export function loopPillars(): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const nearH = (z: number) => HROADS.some((h) => Math.abs(z - h.pos) < h.half + 5);
  const nearV = (x: number) => VROADS.some((v) => Math.abs(x - v.pos) < v.half + 5);
  for (const cx of [LOOP.xW, LOOP.xE]) {
    for (const off of [-7.2, 7.2]) {
      for (let z = -336; z <= 398; z += 26) {
        if (nearH(z)) continue;
        out.push({ x: cx + off, z });
      }
    }
  }
  for (const off of [-10.7, 10.7]) {
    for (let x = -598; x <= 598; x += 26) {
      if (nearV(x)) continue;
      out.push({ x, z: LOOP.zS + off });
    }
  }
  for (const off of [-7.2, 7.2]) {
    for (let x = -598; x <= 598; x += 26) {
      if (Math.abs(x) < 430 || nearV(x)) continue;
      out.push({ x, z: LOOP.zN + off });
    }
  }
  return out;
}
