// Street life for the new districts (step 2): trees, market stalls, benches,
// bus stops, trash bags, container yards, cranes, water towers, roof vents,
// car parks, construction lots, plaza markings and district lamp posts.
// Everything is plain data: boxes, cones, cylinders, ground quads and glow
// pools. The city mesh merges it into a few instanced-free meshes, and the
// ColBox list gives the car solid collisions for the props that stand in it.
import { PLAZAS, SIDEWALK, VROADS } from './layout';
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
  for (const lx of [-0.7, 0.7]) for (const lz of [-0.7, 0.7]) sbox(x + lx, y + 0.8, z + lz, 0.12, 1.6, 0.12, 0, METAL);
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

/* ---------------- Block interiors: parks, yards, car parks, stalls, construction ---------------- */
let containers = 0;
let stalls = 0;
let towers = 0;
let construction = 0;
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
    const pz0 = PLAZAS.find((p) => Math.abs(p.x - mx) < spanX / 2 && Math.abs(p.z - mz) < spanZ / 2);
    if (pz0) {
      // Keep the plaza asphalt clear: lawn fills the block around the square.
      const x0 = blk.x0 + 0.3, x1 = blk.x1 - 0.3, z0 = blk.z0 + 0.3, z1 = blk.z1 - 0.3;
      const px0 = pz0.x - pz0.half, px1 = pz0.x + pz0.half, pza = pz0.z - pz0.half, pzb = pz0.z + pz0.half;
      decal((x0 + x1) / 2, 0.035, (z0 + pza) / 2, (x1 - x0) / 2, (pza - z0) / 2, 0, LAWN);
      decal((x0 + x1) / 2, 0.035, (pzb + z1) / 2, (x1 - x0) / 2, (z1 - pzb) / 2, 0, LAWN);
      decal((x0 + px0) / 2, 0.035, pz0.z, (px0 - x0) / 2, pz0.half, 0, LAWN);
      decal((px1 + x1) / 2, 0.035, pz0.z, (x1 - px1) / 2, pz0.half, 0, LAWN);
    } else {
      decal(mx, 0.035, mz, spanX / 2 - 0.3, spanZ / 2 - 0.3, 0, LAWN);
    }
    const n = Math.min(22, Math.max(6, Math.round((spanX * spanZ) / 520)));
    for (let i = 0; i < n; i++) {
      const x = blk.x0 + 4 + rng() * (spanX - 8);
      const z = blk.z0 + 4 + rng() * (spanZ - 8);
      if (PLAZAS.some((p) => Math.abs(p.x - x) < p.half + 3 && Math.abs(p.z - z) < p.half + 3)) continue;
      if (DISTRICT_BUILDINGS.some((b) => Math.abs(b.cx - x) < b.sx / 2 + 1.5 && Math.abs(b.cz - z) < b.sz / 2 + 1.5)) continue;
      tree(x, z, 0.85 + rng() * 0.75, rng() < 0.5 ? LEAF_A : LEAF_B);
    }
    if (roll < 0.4 && spanX > 24) bench(blk.x0 + 1.4, mz + (roll - 0.2) * 20, Math.PI / 2);
    continue;
  }
  if (iw < 10 || id < 10) continue;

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
