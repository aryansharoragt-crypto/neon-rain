// Street life part 2 (step 2): street trees, hanging shop signs, district lamp
// posts, benches, bus stops, trash bags, plaza dressing, roof props and
// junction name posts. Same data lists as districtprops.ts.
import { HROADS, PLAZAS, SIDEWALK, VROADS } from './layout';
import { CITY_BLOCKS, DISTRICT_ACCENT, DISTRICT_BUILDINGS, districtZoneAt } from './districts';
import { DARK, EMIT_BOX, LEAF_A, LEAF_B, POOLS, SIGN_COLS, SOLID_BOX, SOLID_CYL, bench, busStop, col, cone, cyl, decal, ebox, pool, rng, sbox, tree, trash, waterTower, type RGB } from './districtprops';

/* ---------------- Street trees and hanging shop signs (market, park, docks) ---------------- */
for (const pos of [-470, -330, -190, 0, 190, 330, 470]) {
  const v = VROADS.find((r) => r.pos === pos);
  if (!v) continue;
  const z0 = Math.max(v.z0, 50) + 8;
  const z1 = Math.min(v.z1, 378) - 8;
  for (let along = z0; along <= z1; along += 24) {
    if (HROADS.some((h) => Math.abs(along - h.pos) < h.half + 6)) continue;
    for (const side of [-1, 1]) {
      const x = v.pos + side * (v.half + 1.9);
      const d = districtZoneAt(x, along);
      if (d === 'outer' || d === 'downtown' || SIDEWALK[v.kind] < 3) continue;
      tree(x, along, 0.78 + rng() * 0.3, rng() < 0.5 ? LEAF_A : LEAF_B);
      if (d === 'market' && SIDEWALK[v.kind] >= 3.5 && rng() < 0.6) {
        const fx = v.pos + side * (v.half + SIDEWALK[v.kind] - 0.15);
        const c = SIGN_COLS[Math.floor(rng() * SIGN_COLS.length)]!;
        sbox(fx - side * 0.45, 4.6, along + 4, 0.9, 0.07, 0.07, 0, DARK);
        ebox(fx - side * 0.72, 4.15, along + 4, 0.9, 1.0, 0.1, Math.PI / 2, c);
      }
    }
  }
}

/* ---------------- Every block: district lamp posts, benches, bus stops, trash ---------------- */
for (const blk of CITY_BLOCKS) {
  const mx = (blk.x0 + blk.x1) / 2;
  const mz = (blk.z0 + blk.z1) / 2;
  const d = districtZoneAt(mx, mz);
  if (d === 'downtown') continue;
  const accent = DISTRICT_ACCENT[d];
  for (const [lx, lz] of [[blk.x0 - 0.9, blk.z1 + 0.9], [blk.x1 + 0.9, blk.z0 - 0.9]] as const) {
    sbox(lx, 2.9, lz, 0.14, 5.8, 0.14, 0, [0.1, 0.11, 0.13]);
    sbox(lx, 5.84, lz, 0.62, 0.16, 0.62, 0, [0.09, 0.1, 0.12]);
    ebox(lx, 5.72, lz, 0.46, 0.1, 0.46, 0, accent);
    pool(lx, lz, 6.5, [accent[0] * 0.22, accent[1] * 0.22, accent[2] * 0.22]);
    col(lx, lz, 0.16, 0.16);
  }
  if (rng() < 0.34) trash(blk.x0 - 0.9, blk.z0 - 0.9);
  if (rng() < 0.3 && blk.z1 - blk.z0 > 30) bench(blk.x0 - 0.95, mz, Math.PI / 2);
  if (rng() < 0.24 && blk.x1 - blk.x0 > 40) busStop(blk.x0 - 0.95, mz + 9, Math.PI / 2);
}

/* ---------------- Old core (downtown): benches, trees, bins, bus stops and lamp accents ---------------- */
// The old core has its own buildings and road clutter; these pieces sit in the building-side
// strip of the wide avenues and ring road, where the road-side clutter (1 m..3.4 m off the
// kerb) never reaches. Narrow alley sidewalks are left clear.
let coreOrder = 0;
for (const blk of CITY_BLOCKS) {
  const mx = (blk.x0 + blk.x1) / 2;
  const mz = (blk.z0 + blk.z1) / 2;
  if (districtZoneAt(mx, mz) !== 'downtown') continue;
  coreOrder++;
  const accent = DISTRICT_ACCENT.downtown;
  const edges = [
    { road: blk.w, vertical: true, lo: blk.z0, hi: blk.z1, fixed: blk.x0 - 0.85, yaw: Math.PI / 2 },
    { road: blk.e, vertical: true, lo: blk.z0, hi: blk.z1, fixed: blk.x1 + 0.85, yaw: -Math.PI / 2 },
    { road: blk.s, vertical: false, lo: blk.x0, hi: blk.x1, fixed: blk.z0 - 0.85, yaw: 0 },
    { road: blk.n, vertical: false, lo: blk.x0, hi: blk.x1, fixed: blk.z1 + 0.85, yaw: Math.PI },
  ];
  for (const e of edges) {
    if (SIDEWALK[e.road.kind] < 5) continue; // avenue (5.5) and ring (8) only
    const crossings: { pos: number; half: number }[] = e.vertical
      ? HROADS.filter((h) => h.x0 <= e.road.pos && e.road.pos <= h.x1)
      : VROADS.filter((v) => v.z0 <= e.road.pos && e.road.pos <= v.z1);
    const mid = (e.lo + e.hi) / 2;
    const isBusEdge = e.road.kind === 'ring';
    // A bus stop on every other ring edge; the bus itself parks at the kerb when the shoulder fits.
    const hasStop = isBusEdge && coreOrder % 2 === 0 && !crossings.some((c) => Math.abs(mid - c.pos) < c.half + 11);
    if (hasStop) busStop(e.vertical ? e.fixed : mid, e.vertical ? mid : e.fixed, e.yaw);
    for (let a = e.lo + 6.5; a <= e.hi - 6.5; a += 19) {
      if (crossings.some((c) => Math.abs(a - c.pos) < c.half + 5.2)) continue;
      if (hasStop && Math.abs(a - mid) < 6.5) continue;
      const fx = e.vertical ? e.fixed : a;
      const fz = e.vertical ? a : e.fixed;
      const r = rng();
      if (r < 0.34) {
        bench(fx, fz, e.yaw);
      } else if (r < 0.6) {
        tree(fx, fz, 0.76 + rng() * 0.22, rng() < 0.5 ? LEAF_A : LEAF_B);
      } else if (r < 0.72) {
        trash(fx, fz);
      } else if (r < 0.84) {
        // Lamp accent in the downtown pink: post, glowing head and a ground pool.
        sbox(fx, 2.2, fz, 0.12, 4.4, 0.12, 0, [0.1, 0.11, 0.13]);
        ebox(fx, 4.42, fz, 0.42, 0.14, 0.42, 0, accent);
        pool(fx, fz, 5.5, [accent[0] * 0.2, accent[1] * 0.2, accent[2] * 0.2]);
        col(fx, fz, 0.14, 0.14);
      }
    }
  }
}

/* ---------------- Plaza: markings, pools, benches, trees, fountain ---------------- */
for (const p of PLAZAS) {
  const W: RGB = [0.5, 0.52, 0.54];
  const Y: RGB = [0.62, 0.48, 0.1];
  const h = p.half;
  for (const s of [-1, 1]) {
    decal(p.x, 0.055, p.z + s * (h - 1.4), h - 1.4, 0.14, 0, W);
    decal(p.x + s * (h - 1.4), 0.055, p.z, 0.14, h - 1.4, 0, W);
    decal(p.x + s * 5.5, 0.055, p.z, 0.16, 5.5, 0, Y);
    decal(p.x, 0.055, p.z + s * 5.5, 5.5, 0.16, 0, Y);
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) {
    pool(p.x + s * (h - 3), p.z + t * h, 15, [0.44, 0.34, 0.22]);
    tree(p.x + s * (h - 4.2), p.z + t * (h - 4.2), 1.05, LEAF_B);
    sbox(p.x + s * (h - 4.2), 0.28, p.z + t * (h - 4.2), 1.7, 0.56, 1.7, 0, [0.16, 0.17, 0.2]);
    bench(p.x + (s > 0 ? 11.5 : -11.5), p.z + t * 4.5, Math.PI / 2);
  }
}
// Fountain in the park plaza.
{
  const p = PLAZAS[0]!;
  cyl(p.x, 0.32, p.z, 2.9, 0.64, [0.3, 0.31, 0.34]);
  cyl(p.x, 0.68, p.z, 2.4, 0.1, [0.16, 0.42, 0.55]);
  ebox(p.x, 0.75, p.z, 4.2, 0.06, 4.2, 0, [0.07, 0.26, 0.34]);
  ebox(p.x, 1.25, p.z, 0.5, 1.1, 0.5, 0, [0.3, 0.72, 0.9]);
  ebox(p.x, 1.9, p.z, 0.22, 0.5, 0.22, 0, [0.5, 0.95, 1.1]);
  col(p.x, p.z, 2.95, 2.95);
  pool(p.x, p.z, 11, [0.1, 0.26, 0.3]);
}

/* ---------------- Roof props: water towers and vents on market and dock roofs ---------------- */
let towers = 0;
for (const b of DISTRICT_BUILDINGS) {
  if (b.style === 2) continue;
  if (b.sx * b.sz < 70) continue;
  if (b.style === 1 || b.style === 0) {
    if (towers < 80 && rng() < (b.style === 1 ? 0.42 : 0.24)) {
      waterTower(b.cx + (rng() - 0.5) * b.sx * 0.4, b.cz + (rng() - 0.5) * b.sz * 0.4, b.h);
      towers++;
    }
  }
  if (rng() < 0.6) {
    const n = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const vx = b.cx + (rng() - 0.5) * b.sx * 0.7;
      const vz = b.cz + (rng() - 0.5) * b.sz * 0.7;
      sbox(vx, b.h + 0.3, vz, 0.8, 0.6, 0.8, 0, [0.19, 0.21, 0.24]);
      cyl(vx + 0.3, b.h + 0.75, vz, 0.16, 0.7, [0.15, 0.16, 0.19]);
    }
  }
}

/* ---------------- Street-name signs at junctions: two corner posts each ---------------- */
for (const v of VROADS) {
  for (const h of HROADS) {
    if (!(h.x0 <= v.pos && v.pos <= h.x1 && v.z0 <= h.pos && h.pos <= v.z1)) continue;
    for (const [sx, sz] of [[1, 1], [-1, -1]] as const) {
      const x = v.pos + sx * (v.half + 2.5);
      const z = h.pos + sz * (h.half + 2.5);
      if (districtZoneAt(x, z) === 'downtown') continue; // the old core keeps its own furniture
      cyl(x, 1.6, z, 0.055, 3.2, [0.12, 0.13, 0.16]);
      sbox(x, 2.95, z, 1.05, 0.24, 0.05, 0, [0.72, 0.78, 0.74]);
      sbox(x, 2.66, z, 0.85, 0.2, 0.05, Math.PI / 2, [0.66, 0.72, 0.7]);
      col(x, z, 0.12, 0.12);
    }
  }
}
