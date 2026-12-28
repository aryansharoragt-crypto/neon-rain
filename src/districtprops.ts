// Street life for the new districts (step 2): trees, market stalls, benches,
// bus stops, trash bags, container yards, cranes, water towers, roof vents,
// car parks, construction lots, plaza markings and district lamp posts.
// Everything is plain data: boxes, cones, cylinders, ground quads and glow
// pools. The city mesh merges it into a few instanced-free meshes, and the
// ColBox list gives the car solid collisions for the props that stand in it.
import { HROADS, PLAZAS, SIDEWALK, VROADS } from './layout';
import { CITY_BLOCKS, DISTRICT_ACCENT, DISTRICT_BUILDING_BOXES, DISTRICT_BUILDINGS, districtZoneAt, type ColBox } from './districts';

export type RGB = [number, number, number];
export interface BoxPrim { x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number; c: RGB }
export interface ConePrim { x: number; y: number; z: number; r: number; h: number; c: RGB }
export interface CylPrim { x: number; y: number; z: number; r: number; h: number; c: RGB }
export interface QuadPrim { x: number; y: number; z: number; hx: number; hz: number; yaw: number; c: RGB }
export interface PoolPrim { x: number; z: number; r: number; c: RGB }

export const SOLID_BOX: BoxPrim[] = [];
export const SOLID_CONE: ConePrim[] = [];
export const SOLID_CYL: CylPrim[] = [];
export const EMIT_BOX: BoxPrim[] = [];
export const DECALS: QuadPrim[] = [];
export const POOLS: PoolPrim[] = [];
export const DISTRICT_BOXES: ColBox[] = [...DISTRICT_BUILDING_BOXES];

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rng = mulberry32(20261230);

export const col = (x: number, z: number, hx: number, hz: number, yaw = 0) => DISTRICT_BOXES.push({ x, z, yaw, hx, hz, rad: Math.hypot(hx, hz) });
export const sbox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, c: RGB) => SOLID_BOX.push({ x, y, z, sx, sy, sz, yaw, c });
export const ebox = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number, c: RGB) => EMIT_BOX.push({ x, y, z, sx, sy, sz, yaw, c });
export const cone = (x: number, y: number, z: number, r: number, h: number, c: RGB) => SOLID_CONE.push({ x, y, z, r, h, c });
export const cyl = (x: number, y: number, z: number, r: number, h: number, c: RGB) => SOLID_CYL.push({ x, y, z, r, h, c });
export const decal = (x: number, y: number, z: number, hx: number, hz: number, yaw: number, c: RGB) => DECALS.push({ x, y, z, hx, hz, yaw, c });
export const pool = (x: number, z: number, r: number, c: RGB) => POOLS.push({ x, z, r, c });

export const WOOD: RGB = [0.3, 0.2, 0.12];
export const METAL: RGB = [0.13, 0.14, 0.17];
export const DARK: RGB = [0.07, 0.075, 0.09];
export const LEAF_A: RGB = [0.06, 0.2, 0.08];
export const LEAF_B: RGB = [0.09, 0.27, 0.1];
const TRUNK: RGB = [0.16, 0.11, 0.07];
const STALL_COLS: RGB[] = [[1.85, 1.05, 0.32], [1.9, 0.5, 0.28], [0.38, 1.25, 1.45], [1.6, 0.9, 0.5], [1.2, 1.3, 0.4]];
export const SIGN_COLS: RGB[] = [[2.3, 0.5, 1.35], [0.35, 1.5, 2.1], [2.3, 1.1, 0.35], [2.0, 0.3, 0.4], [0.35, 1.9, 1.4], [1.6, 0.9, 2.2]];
const CONT_COLS: RGB[] = [[0.32, 0.12, 0.08], [0.07, 0.24, 0.26], [0.09, 0.15, 0.3], [0.38, 0.26, 0.07], [0.27, 0.28, 0.3], [0.1, 0.22, 0.13]];

export function tree(x: number, z: number, s: number, leaf: RGB) {
  cyl(x, 1.35 * s, z, 0.17 * s, 2.7 * s, TRUNK);
  cone(x, 3.4 * s, z, 1.5 * s, 2.4 * s, leaf);
  cone(x, 4.9 * s, z, 1.1 * s, 1.9 * s, leaf);
  col(x, z, 0.42 * s, 0.42 * s);
}
export function bench(x: number, z: number, yaw: number) {
  sbox(x, 0.46, z, 1.9, 0.1, 0.52, yaw, WOOD);
  sbox(x, 0.78, z, 1.9, 0.46, 0.1, yaw, WOOD);
  sbox(x, 0.22, z, 1.6, 0.44, 0.42, yaw, METAL);
  col(x, z, 1.0, 0.35, yaw);
}
const BUS_BODY: RGB = [0.1, 0.3, 0.34];
const BUS_TRIM: RGB = [0.7, 0.56, 0.16];
const BUS_WIN: RGB = [0.34, 0.5, 0.6];
const BUS_DARK: RGB = [0.035, 0.04, 0.05];
const busPlaced: { x: number; z: number }[] = [];

/** Parked city bus beside a bus stop, when the kerb shoulder has room for it. Returns true when placed. */
function parkBusAtStop(sx: number, sz: number, yaw: number): boolean {
  // Outward normal from the shelter toward the road: local -z rotated by yaw.
  const nx = -Math.sin(yaw);
  const nz = -Math.cos(yaw);
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  let half = 0;
  let laneMax = 0;
  let dist = 0;
  let along = 0;
  let lo = 0;
  let hi = 0;
  let ok = false;
  let onV = false;
  if (Math.abs(nz) < 0.2) {
    // Stop on a vertical road (runs along z).
    for (const v of VROADS) {
      if (sz < v.z0 + 4 || sz > v.z1 - 4) continue;
      const d = Math.abs(sx - v.pos);
      if (d < v.half + 0.5 || d > v.half + SIDEWALK[v.kind] + 0.8) continue;
      if (Math.abs(v.pos - sx) > 0.2 && Math.sign(v.pos - sx) !== Math.sign(nx)) continue;
      half = v.half;
      dist = d;
      along = sz;
      lo = v.z0;
      hi = v.z1;
      ok = true;
      onV = true;
      for (const l of v.lanes) laneMax = Math.max(laneMax, Math.abs(l));
      break;
    }
  } else {
    // Stop on a horizontal road (runs along x).
    for (const h of HROADS) {
      if (sx < h.x0 + 4 || sx > h.x1 - 4) continue;
      const d = Math.abs(sz - h.pos);
      if (d < h.half + 0.5 || d > h.half + SIDEWALK[h.kind] + 0.8) continue;
      if (Math.abs(h.pos - sz) > 0.2 && Math.sign(h.pos - sz) !== Math.sign(nz)) continue;
      half = h.half;
      dist = d;
      along = sx;
      lo = h.x0;
      hi = h.x1;
      ok = true;
      for (const l of h.lanes) laneMax = Math.max(laneMax, Math.abs(l));
      break;
    }
  }
  if (!ok) return false;
  // Free shoulder outside the driving lanes: a small avenue bus fits in 2.05 m, city buses need a ring.
  const shoulder = half - (laneMax + 1.0);
  if (shoulder < 1.9) return false;
  const busL = 10.4;
  const busW = Math.min(2.5, shoulder - 0.15);
  if (along < lo + busL / 2 + 1.5 || along > hi - busL / 2 - 1.5) return false;
  // Keep clear of junctions: no crossing road inside the bus footprint.
  if (onV) {
    for (const h of HROADS) if (h.x0 <= sx && sx <= h.x1 && Math.abs(along - h.pos) < h.half + busL / 2 + 1.2) return false;
  } else {
    for (const v of VROADS) if (v.z0 <= sz && sz <= v.z1 && Math.abs(along - v.pos) < v.half + busL / 2 + 1.2) return false;
  }
  const lat = half - busW / 2 - 0.08;
  const bx = sx + nx * (dist - lat);
  const bz = sz + nz * (dist - lat);
  // Keep clear of the race kit: the circuit tunnel on ring east (z -344..-176, arch leg near x 181.6)
  // and the glowing ring gates on ring east (z -344) and ring west (z -110).
  if (bz > -348 && bz < -172 && Math.abs(bx - 181.6) < 3.2) return false;
  for (const g of [{ x: 193.6, z: -344 }, { x: -186.4, z: -110 }]) {
    if (Math.abs(bx - g.x) < 6.5 + busW / 2 + 0.4 && Math.abs(bz - g.z) < busL / 2 + 1.2) return false;
  }
  for (const b of busPlaced) if (Math.abs(b.x - bx) < 12 && Math.abs(b.z - bz) < 12) return false;
  busPlaced.push({ x: bx, z: bz });
  // Local (lx along the bus, lz across) to world, same rotation as the shelter.
  const L = (lx: number, lz: number): [number, number] => [bx + lx * c + lz * s, bz - lx * s + lz * c];
  sbox(bx, 1.62, bz, busL, 2.74, busW, yaw, BUS_BODY);
  sbox(bx, 3.04, bz, busL - 0.5, 0.12, busW - 0.16, yaw, [0.16, 0.17, 0.2]);
  sbox(bx, 0.72, bz, busL + 0.03, 0.34, busW + 0.03, yaw, BUS_TRIM);
  // Lit side windows on both sides.
  for (const sg of [-1, 1]) {
    const [wx, wz] = L(0, sg * (busW / 2 + 0.015));
    ebox(wx, 2.1, wz, busL - 2.4, 0.78, 0.06, yaw, BUS_WIN);
  }
  // Windscreen and rear window.
  for (const sg of [-1, 1]) {
    const [wx, wz] = L(sg * (busL / 2 + 0.01), 0);
    ebox(wx, 2.12, wz, 0.06, 0.86, busW - 0.36, yaw, [0.28, 0.4, 0.5]);
  }
  // Lit destination sign above the windscreen, and the doors on the kerb side.
  {
    const [wx, wz] = L(busL / 2 + 0.02, 0);
    ebox(wx, 2.74, wz, 0.06, 0.3, busW * 0.56, yaw, [2.0, 1.15, 0.3]);
  }
  {
    const [wx, wz] = L(2.5, -(busW / 2 + 0.015));
    ebox(wx, 1.36, wz, 1.24, 1.9, 0.06, yaw, [0.2, 0.28, 0.34]);
  }
  // Wheels.
  for (const lx of [-3.3, 3.25]) for (const sg of [-1, 1]) {
    const [wx, wz] = L(lx, sg * (busW / 2 - 0.04));
    sbox(wx, 0.5, wz, 1.05, 0.92, 0.34, yaw, BUS_DARK);
  }
  col(bx, bz, busL / 2, busW / 2, yaw);
  return true;
}

export function busStop(x: number, z: number, yaw: number) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (const lx of [-1.9, 1.9]) {
    sbox(x + lx * c, 1.35, z - lx * s, 0.12, 2.7, 0.12, yaw, METAL);
    col(x + lx * c, z - lx * s, 0.14, 0.14, yaw);
  }
  sbox(x, 2.74, z, 4.4, 0.14, 1.7, yaw, [0.2, 0.22, 0.27]);
  sbox(x - 0.2 * s * 0, 1.3, z - 0.72 * c, 4.0, 2.1, 0.08, yaw, [0.1, 0.12, 0.15]);
  ebox(x - 0.9 * s - 0.68 * c, 1.55, z + 0.9 * c - 0.68 * s, 1.3, 1.5, 0.06, yaw, [0.35, 1.05, 1.4]);
  ebox(x + 0.9 * s - 0.68 * c, 2.42, z - 0.9 * c - 0.68 * s, 1.1, 0.22, 0.08, yaw, [1.9, 1.1, 0.35]);
  parkBusAtStop(x, z, yaw);
}
export function trash(x: number, z: number) {
  for (let i = 0; i < 3; i++) sbox(x + (rng() - 0.5) * 1.2, 0.3, z + (rng() - 0.5) * 1.2, 0.62, 0.6 + rng() * 0.2, 0.62, rng() * 3, [0.045, 0.05, 0.06]);
  col(x, z, 0.9, 0.9);
}
function stall(x: number, z: number, yaw: number, c: RGB) {
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  for (const lx of [-1.7, 1.7]) for (const lz of [-1.1, 1.1]) sbox(x + lx * cs + lz * sn, 1.15, z - lx * sn + lz * cs, 0.1, 2.3, 0.1, yaw, DARK);
  sbox(x, 0.95, z, 3.2, 0.9, 1.9, yaw, WOOD);
  sbox(x, 0.09, z, 3.4, 0.18, 2.1, yaw, DARK);
  ebox(x, 2.42, z, 4.0, 0.22, 2.9, yaw, c);
  ebox(x, 2.05, z, 0.5, 0.14, 0.5, yaw, [2.6, 1.9, 1.0]);
  col(x, z, 1.9, 1.3, yaw);
}
function container(x: number, z: number, yaw: number, c: RGB, hi: boolean) {
  sbox(x, 1.3, z, 6.1, 2.6, 2.5, yaw, c);
  if (hi) sbox(x, 3.9, z, 6.1, 2.6, 2.5, yaw, c.map((v) => v * 0.8) as RGB);
  col(x, z, 3.05, 1.25, yaw);
}
export function waterTower(x: number, z: number, y: number) {
  for (const lx of [-0.7, 0.7]) for (const lz of [-0.7, 0.7]) sbox(x + lx, y + 0.8, z + lz, 0.12, 1.6, 0.18, 0, METAL);
  cyl(x, y + 2.3, z, 0.95, 1.7, [0.27, 0.23, 0.19]);
  cone(x, y + 3.5, z, 1.05, 0.7, [0.15, 0.13, 0.11]);
}
function crane(x: number, z: number) {
  const Y: RGB = [0.48, 0.32, 0.09];
  for (const lx of [-3.2, 3.2]) for (const lz of [-4.4, 4.4]) {
    sbox(x + lx, 7.5, z + lz, 0.55, 15, 0.55, 0, Y);
    col(x + lx, z + lz, 0.35, 0.35);
  }
  for (const lx of [-3.2, 3.2]) sbox(x + lx, 14.9, z, 0.55, 0.7, 9.4, 0, Y);
  sbox(x, 15.4, z, 21, 0.7, 0.9, 0, Y);
  sbox(x + 2.0, 14.5, z, 2.2, 1.3, 2.4, 0, [0.2, 0.22, 0.26]);
  sbox(x + 2.0, 9.4, z, 0.14, 8.8, 0.14, 0, DARK);
  sbox(x + 2.0, 4.9, z, 2.4, 0.35, 1.4, 0, [0.28, 0.3, 0.33]);
  ebox(x - 10.2, 15.9, z, 0.5, 0.3, 0.5, 0, [2.8, 0.3, 0.18]);
  ebox(x + 2.0, 13.7, z, 0.6, 0.25, 0.6, 0, [2.6, 1.3, 0.3]);
}

/* ---------------- Docks water basin: dark water, ripples, quay wall, jetty ---------------- */
const WATER_DARK: RGB = [0.016, 0.05, 0.088];
const WATER_MID: RGB = [0.05, 0.14, 0.2];
const WATER_GLINT: RGB = [0.3, 0.52, 0.62];
const QUAY: RGB = [0.15, 0.16, 0.19];
const GRAVEL: RGB = [0.3, 0.27, 0.21];
function waterBasin(x0: number, z0: number, x1: number, z1: number): void {
  const mx = (x0 + x1) / 2;
  const mz = (z0 + z1) / 2;
  const iw = x1 - x0;
  const id = z1 - z0;
  // Water surface at the ground edge: dark navy with a soft cool glow.
  decal(mx, 0.022, mz, iw / 2, id / 2, 0, WATER_DARK);
  pool(mx, mz, Math.min(iw, id) * 0.62, [0.05, 0.13, 0.18]);
  // Ripple streaks and small glints so the basin reads as water, not a flat hole.
  const rows = Math.max(3, Math.min(7, Math.floor(id / 5)));
  for (let r = 0; r < rows; r++) {
    const z = z0 + ((r + 0.5) / rows) * id + (rng() - 0.5) * 2;
    const len = (0.18 + rng() * 0.3) * iw;
    const x = x0 + 6 + rng() * Math.max(1, iw - 12 - len) + len / 2;
    decal(x, 0.03, z, len, 0.11 + rng() * 0.09, 0, WATER_MID);
    if (rng() < 0.75) decal(x + (rng() - 0.5) * len * 0.5, 0.034, z + (rng() - 0.5) * 2.4, len * (0.2 + rng() * 0.25), 0.05, 0, WATER_GLINT);
  }
  // Quay wall around the basin (also a guard so the car cannot drive into the water).
  const t = 0.5;
  const rims: [number, number, number, number][] = [
    [mx, z0 - t / 2, iw / 2 + t, t / 2],
    [mx, z1 + t / 2, iw / 2 + t, t / 2],
    [x0 - t / 2, mz, t / 2, id / 2],
    [x1 + t / 2, mz, t / 2, id / 2],
  ];
  for (const [cx, cz, hx, hz] of rims) {
    sbox(cx, 0.34, cz, hx * 2, 0.68, hz * 2, 0, QUAY);
    col(cx, cz, hx, hz);
  }
  // Wooden jetty from the north quay out over the water.
  const jw = 2.4;
  const jl = Math.min(id * 0.62, 22);
  const jx = mx + iw * 0.14;
  sbox(jx, 0.38, z0 + jl / 2, jw, 0.16, jl, 0, WOOD);
  for (const pz of [z0 + 2, z0 + jl * 0.55, z0 + jl - 0.6]) for (const sg of [-1, 1]) {
    cyl(jx + sg * (jw / 2 - 0.16), 0.34, pz, 0.13, 1.3, [0.12, 0.085, 0.055]);
  }
  // A dock lamp post at the jetty root throws cyan light on the water.
  const lx = jx + jw / 2 + 0.5;
  const lz = z0 + 1.0;
  sbox(lx, 2.4, lz, 0.12, 4.8, 0.12, 0, [0.1, 0.11, 0.13]);
  ebox(lx, 4.75, lz, 0.4, 0.14, 0.4, 0, [0.5, 1.5, 1.9]);
  pool(lx, lz, 8, [0.06, 0.16, 0.2]);
}

/* ---------------- Block interiors: parks, yards, car parks, stalls, construction ---------------- */
let containers = 0;
let stalls = 0;
let towers = 0;
let construction = 0;
let docksBlocks = 0;
let basins = 0;
let parkCars = 0;
for (const blk of CITY_BLOCKS) {
  const mx = (blk.x0 + blk.x1) / 2;
  const mz = (blk.z0 + blk.z1) / 2;
  const d = districtZoneAt(mx, mz);
  if (d === 'downtown') continue;
  const spanX = blk.x1 - blk.x0;
  const spanZ = blk.z1 - blk.z0;
  const insetX = d === 'market' ? 8.6 : d === 'docks' ? 2.5 : d === 'outer' ? 13.5 : 3;
  const insetZ = d === 'market' ? 9.8 : d === 'docks' ? 18.5 : d === 'outer' ? 13.5 : 3;
  const ix0 = blk.x0 + insetX;
  const ix1 = blk.x1 - insetX;
  const iz0 = blk.z0 + insetZ;
  const iz1 = blk.z1 - insetZ;
  const iw = ix1 - ix0;
  const id = iz1 - iz0;
  const roll = rng();

  if (d === 'park') {
    const LAWN: RGB = [0.035, 0.075, 0.04];
    const x0 = blk.x0 + 0.3, x1 = blk.x1 - 0.3, z0 = blk.z0 + 0.3, z1 = blk.z1 - 0.3;
    const pz0 = PLAZAS.find((p) => Math.abs(p.x - mx) < spanX / 2 && Math.abs(p.z - mz) < spanZ / 2);
    let px0 = 0, px1 = 0, pza = 0, pzb = 0;
    if (pz0) {
      // Keep the plaza asphalt clear: lawn fills the block around the square.
      px0 = pz0.x - pz0.half; px1 = pz0.x + pz0.half; pza = pz0.z - pz0.half; pzb = pz0.z + pz0.half;
      decal((x0 + x1) / 2, 0.035, (z0 + pza) / 2, (x1 - x0) / 2, (pza - z0) / 2, 0, LAWN);
      decal((x0 + x1) / 2, 0.035, (pzb + z1) / 2, (x1 - x0) / 2, (z1 - pzb) / 2, 0, LAWN);
      decal((x0 + px0) / 2, 0.035, pz0.z, (px0 - x0) / 2, pz0.half, 0, LAWN);
      decal((px1 + x1) / 2, 0.035, pz0.z, (x1 - px1) / 2, pz0.half, 0, LAWN);
    } else {
      decal(mx, 0.035, mz, spanX / 2 - 0.3, spanZ / 2 - 0.3, 0, LAWN);
    }
    // Pale gravel paths: a cross from sidewalk to sidewalk (stopping at the plaza edge) and a loop.
    const pw = 1.35; // half width of a path
    if (pz0) {
      decal(mx, 0.045, (z0 + pza) / 2, pw, Math.max(0, pza - z0) / 2, 0, GRAVEL);
      decal(mx, 0.045, (pzb + z1) / 2, pw, Math.max(0, z1 - pzb) / 2, 0, GRAVEL);
      decal((x0 + px0) / 2, 0.045, mz, Math.max(0, px0 - x0) / 2, pw, 0, GRAVEL);
      decal((px1 + x1) / 2, 0.045, mz, Math.max(0, x1 - px1) / 2, pw, 0, GRAVEL);
    } else {
      decal(mx, 0.045, mz, pw, (z1 - z0) / 2, 0, GRAVEL);
      decal(mx, 0.045, mz, (x1 - x0) / 2, pw, 0, GRAVEL);
    }
    const lx0 = x0 + 7.5, lx1 = x1 - 7.5, lz0 = z0 + 7.5, lz1 = z1 - 7.5;
    const loopOn = lx1 - lx0 > 8 && lz1 - lz0 > 8;
    if (loopOn) {
      decal((lx0 + lx1) / 2, 0.045, lz0, (lx1 - lx0) / 2, 1.05, 0, GRAVEL);
      decal((lx0 + lx1) / 2, 0.045, lz1, (lx1 - lx0) / 2, 1.05, 0, GRAVEL);
      decal(lx0, 0.045, (lz0 + lz1) / 2, 1.05, (lz1 - lz0) / 2, 0, GRAVEL);
      decal(lx1, 0.045, (lz0 + lz1) / 2, 1.05, (lz1 - lz0) / 2, 0, GRAVEL);
    }
    const n = Math.min(22, Math.max(6, Math.round((spanX * spanZ) / 520)));
    for (let i = 0; i < n; i++) {
      const x = blk.x0 + 4 + rng() * (spanX - 8);
      const z = blk.z0 + 4 + rng() * (spanZ - 8);
      if (PLAZAS.some((p) => Math.abs(p.x - x) < p.half + 3 && Math.abs(p.z - z) < p.half + 3)) continue;
      if (DISTRICT_BUILDINGS.some((b) => Math.abs(b.cx - x) < b.sx / 2 + 1.5 && Math.abs(b.cz - z) < b.sz / 2 + 1.5)) continue;
      // Keep trees off the gravel paths.
      if (Math.abs(x - mx) < pw + 2.4 || Math.abs(z - mz) < pw + 2.4) continue;
      if (loopOn && (Math.abs(x - lx0) < 2.4 || Math.abs(x - lx1) < 2.4 || Math.abs(z - lz0) < 2.4 || Math.abs(z - lz1) < 2.4)) continue;
      tree(x, z, 0.85 + rng() * 0.75, rng() < 0.5 ? LEAF_A : LEAF_B);
    }
    if (roll < 0.4 && spanX > 24) bench(blk.x0 + 1.4, mz + (roll - 0.2) * 20, Math.PI / 2);
    continue;
  }
  if (iw < 10 || id < 10) continue;

  // Docks: every other block without a plaza is a tidal water basin with a quay and jetty.
  if (d === 'docks') {
    docksBlocks++;
    const hasPlaza = PLAZAS.some((p) => Math.abs(p.x - mx) < spanX / 2 && Math.abs(p.z - mz) < spanZ / 2);
    if (!hasPlaza && docksBlocks % 2 === 1 && iw > 30 && id > 14 && basins < 7) {
      basins++;
      waterBasin(ix0, iz0, ix1, iz1);
      continue;
    }
  }

  // Construction lots: a few big interiors get dirt, fencing, a cabin and beacons.
  if (roll < 0.12 && construction < 4) {
    construction++;
    decal(mx, 0.04, mz, iw / 2, id / 2, 0, [0.14, 0.095, 0.06]);
    const F: RGB = [0.2, 0.22, 0.27];
    const fy = 1.1;
    sbox(mx, fy, iz1 - 0.1, iw, 2.2, 0.14, 0, F);
    col(mx, iz1 - 0.1, iw / 2, 0.2);
    sbox(ix0 + 0.1, fy, mz, 0.14, 2.2, id, 0, F);
    col(ix0 + 0.1, mz, 0.2, id / 2);
    sbox(ix1 - 0.1, fy, mz, 0.14, 2.2, id, 0, F);
    col(ix1 - 0.1, mz, 0.2, id / 2);
    const gate = Math.min(5, iw / 4);
    const half = (iw - gate) / 4;
    for (const sx of [-1, 1]) {
      const cx = sx * (gate / 2 + half / 2);
      sbox(mx + cx, fy, iz0 + 0.1, half, 2.2, 0.14, 0, F);
      col(mx + cx, iz0 + 0.1, half / 2, 0.2);
      ebox(mx + sx * (gate / 2 + 0.3), 2.45, iz0 + 0.1, 0.34, 0.34, 0.34, 0, [2.5, 1.25, 0.28]);
    }
    if (id > 16) {
      sbox(ix0 + 3, 1.3, iz1 - 4, 3.2, 2.6, 2.4, 0, [0.3, 0.34, 0.4]);
      ebox(ix0 + 3, 1.7, iz1 - 5.22, 1.8, 0.7, 0.06, 0, [1.5, 1.2, 0.6]);
      col(ix0 + 3, iz1 - 4, 1.7, 1.3);
    }
    ebox(mx, 1.9, mz, 1.2, 0.25, 1.2, 0, [2.4, 1.1, 0.3]);
    continue;
  }

  // Container yards on docks and outer blocks.
  if ((d === 'docks' || d === 'outer') && roll < 0.5 && containers < 170) {
    const rows = Math.min(4, Math.floor(id / 3.6));
    const cols = Math.floor(iw / 6.9);
    if (rows >= 1 && cols >= 1) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols && containers < 170; c++) {
          if (rng() < 0.24) continue;
          container(ix0 + 3.4 + c * 6.9, iz0 + 1.8 + r * 3.7, 0, CONT_COLS[Math.floor(rng() * CONT_COLS.length)]!, rng() < 0.28);
          containers++;
        }
      }
      if (d === 'docks' && rng() < 0.5 && id > 34) crane(mx, iz0 + id - 7);
      continue;
    }
  }

  // Car park: painted bays and wheel stops.
  if (roll < (d === 'market' ? 0.4 : 0.62) && iw > 16 && id > 14) {
    decal(mx, 0.04, mz, iw / 2, id / 2, 0, [0.032, 0.036, 0.046]);
    const bays = Math.min(9, Math.floor(iw / 2.9));
    for (let r = 0; r < 2; r++) {
      const z = r === 0 ? iz0 + 3.2 : iz1 - 3.2;
      for (let i = 0; i <= bays; i++) decal(ix0 + 1.2 + i * ((iw - 2.4) / bays), 0.05, z, 0.07, 2.5, 0, [0.42, 0.44, 0.46]);
      for (let i = 0; i < bays; i++) sbox(ix0 + 1.2 + (i + 0.5) * ((iw - 2.4) / bays), 0.12, z + (r === 0 ? 2.3 : -2.3), 1.4, 0.2, 0.2, 0, [0.35, 0.33, 0.3]);
    }
    // A few cars parked nose-in in the bays (muted colours, wheels and tail lights).
    const carCols: RGB[] = [[0.22, 0.24, 0.28], [0.3, 0.09, 0.09], [0.1, 0.2, 0.24], [0.34, 0.32, 0.28], [0.13, 0.14, 0.2], [0.26, 0.2, 0.12]];
    const bayStep = (iw - 2.4) / bays;
    for (let r = 0; r < 2 && parkCars < 72; r++) {
      const z = r === 0 ? iz0 + 3.2 : iz1 - 3.2;
      for (let i = 0; i < bays && parkCars < 72; i++) {
        if (rng() > 0.32) continue;
        const cx = ix0 + 1.2 + (i + 0.5) * bayStep;
        const body = carCols[Math.floor(rng() * carCols.length)]!;
        parkCars++;
        sbox(cx, 0.62, z, 1.66, 0.62, 4.0, 0, body);
        sbox(cx, 1.12, z - 0.2, 1.46, 0.48, 2.0, 0, [0.045, 0.06, 0.08]);
        sbox(cx, 1.4, z - 0.2, 1.38, 0.1, 1.7, 0, body.map((v) => v * 0.86) as RGB);
        for (const wx of [-0.82, 0.82]) for (const wz of [-1.22, 1.22]) sbox(cx + wx, 0.34, z + wz, 0.2, 0.66, 0.66, 0, DARK);
        for (const sg of [-1, 1]) ebox(cx + sg * 0.55, 0.74, z + 2.01, 0.34, 0.11, 0.05, 0, [0.55, 0.06, 0.05]);
        col(cx, z, 0.9, 2.05);
      }
    }
    continue;
  }

  // Market stall rows fill the middle of market blocks.
  if (d === 'market' && iw >= 12 && id >= 12) {
    const nx = Math.max(1, Math.floor((iw - 2) / 8.4));
    const nz = Math.max(1, Math.floor((id - 2) / 7.2));
    for (let a = 0; a < nx; a++) for (let b = 0; b < nz && stalls < 230; b++) {
      if (rng() < 0.3) continue;
      stalls++;
      stall(ix0 + 4.2 + a * 8.4, iz0 + 3.6 + b * 7.2, rng() < 0.5 ? 0 : Math.PI, STALL_COLS[Math.floor(rng() * STALL_COLS.length)]!);
    }
    ebox(mx, 0.03, mz, 2.2, 0.04, 2.2, 0, [0.5, 0.36, 0.2]);
  }
}
