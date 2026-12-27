// Roadside clutter: kerb spots along every street, one item per spot, plus
// edge puddles, oil stains and loose paper. Never on a driving lane.
import { HROADS, HW, SIDEWALK, VROADS, hwHeading, hwX } from './layout';
import { BUILDINGS } from './plan';
import { BARREL_COLS, SIGN_COLS, type C3, type ClutterPlan, type ClutterTools, type Spot } from './clutterplan';

export function placeRoadside(p: ClutterPlan, t: ClutterTools, rng: () => number): Spot[] {
  const { box, cyl, cone, ball, addBox, inJunction, insideBuilding } = t;

  const spots: Spot[] = [];
  // Vertical roads: kerb strip on both sides.
  for (const v of VROADS) {
    for (let z = v.z0 + 8; z < v.z1 - 8; z += 4.4 + rng() * 5.0) {
      if (inJunction(v.pos, z, 6)) continue;
      const side = rng() < 0.5 ? -1 : 1;
      const maxOff = Math.max(0.5, Math.min(2.4, SIDEWALK[v.kind] - 1.9));
      const off = v.half + 1.0 + rng() * maxOff;
      const x = v.pos + side * off;
      if (insideBuilding(x, z, 0.5)) continue;
      spots.push({ x, z, yaw: 0, nx: side, nz: 0, half: v.half, hw: false, city: true });
    }
  }
  // Horizontal roads.
  for (const h of HROADS) {
    for (let x = h.x0 + 8; x < h.x1 - 8; x += 4.4 + rng() * 5.0) {
      if (inJunction(x, h.pos, 6)) continue;
      const side = rng() < 0.5 ? -1 : 1;
      const maxOff = Math.max(0.5, Math.min(2.4, SIDEWALK[h.kind] - 1.9));
      const off = h.half + 1.0 + rng() * maxOff;
      const z = h.pos + side * off;
      if (insideBuilding(x, z, 0.5)) continue;
      spots.push({ x, z, yaw: Math.PI / 2, nx: 0, nz: side, half: h.half, hw: false, city: true });
    }
  }
  // Expressway: pavement behind the shoulder.
  for (let z = HW.z1 - 26; z > HW.z0 + 70; z -= 5.0 + rng() * 6.0) {
    const side = rng() < 0.5 ? -1 : 1;
    const yaw = hwHeading(z);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const off = HW.half + 0.9 + rng() * 3.0;
    const x = hwX(z) + side * off * c;
    const zz = z - side * off * s;
    if (insideBuilding(x, zz, 0.6)) continue;
    spots.push({ x, z: zz, yaw, nx: side * c, nz: -side * s, half: HW.half, hw: true, city: false });
  }

  /* ---------------- Roadside spots: one item per spot ---------------- */
  for (const sp of spots) {
    const r = rng();
    const jit = (rng() - 0.5) * 1.1;
    const yaw = sp.yaw + jit;
    if (r < 0.16) {
      // Toppled traffic cone, lying on its side.
      cone(sp.x, 0.22, sp.z, yaw, 1.52, [0.95, 0.3, 0.04]);
      addBox(sp.x, sp.z, yaw, 0.44, 0.28);
    } else if (r < 0.25) {
      // Barrel: sometimes on its side.
      const c = BARREL_COLS[Math.floor(rng() * BARREL_COLS.length)]!;
      if (rng() < 0.45) {
        cyl(sp.x, 0.3, sp.z, 1.57, yaw, 0, 0.6, 0.94, 0.6, c);
        addBox(sp.x, sp.z, yaw, 0.32, 0.48);
      } else {
        cyl(sp.x, 0.47, sp.z, 0, yaw, 0, 0.6, 0.94, 0.6, c);
        addBox(sp.x, sp.z, yaw, 0.32, 0.32);
      }
    } else if (r < 0.32) {
      // Fallen road sign, face down, post lying beside it.
      const c = SIGN_COLS[Math.floor(rng() * SIGN_COLS.length)]!;
      box(sp.x, 0.075, sp.z, yaw, 1.05, 0.07, 0.72, c, 0.07);
      cyl(sp.x + sp.nx * 0.66, 0.07, sp.z + sp.nz * 0.66, 1.52, yaw + 0.18, 0, 0.07, 1.5, 0.07, [0.3, 0.32, 0.35]);
      addBox(sp.x, sp.z, yaw, 0.58, 0.62);
    } else if (r < 0.39) {
      // Tipped barricade: orange and pale boards, legs in the air.
      box(sp.x, 0.09, sp.z, yaw + 0.1, 1.28, 0.06, 0.5, [0.95, 0.42, 0.05], 0.04);
      box(sp.x, 0.3, sp.z + 0.08, yaw - 0.08, 1.1, 0.2, 0.06, [0.72, 0.7, 0.64], 1.15);
      cyl(sp.x - 0.5, 0.16, sp.z - 0.12, 1.5, yaw, 0.4, 0.06, 0.7, 0.06, [0.3, 0.31, 0.33]);
      cyl(sp.x + 0.52, 0.5, sp.z - 0.1, 0.2, yaw, 0.9, 0.06, 0.7, 0.06, [0.3, 0.31, 0.33]);
      addBox(sp.x, sp.z, yaw, 0.7, 0.44);
    } else if (r < 0.48) {
      // Spilled crates and a pallet.
      const w: C3 = [0.33, 0.24, 0.15];
      box(sp.x, 0.05, sp.z, yaw, 1.0, 0.1, 0.84, [0.38, 0.29, 0.18]);
      box(sp.x - 0.18, 0.3, sp.z + 0.1, yaw + 0.3, 0.52, 0.46, 0.52, w, 0.12);
      box(sp.x + 0.26, 0.27, sp.z - 0.16, yaw - 0.5, 0.5, 0.44, 0.5, [0.4, 0.3, 0.19], 0.06);
      addBox(sp.x, sp.z, yaw, 0.64, 0.55);
    } else if (r < 0.62) {
      // Pile of rubbish bags.
      const n = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const a = rng() * 6.283;
        const d = i === 0 ? 0 : 0.22 + rng() * 0.32;
        const sx = 0.56 + rng() * 0.26;
        const sy = 0.42 + rng() * 0.2;
        const g = 0.018 + rng() * 0.035;
        ball(sp.x + Math.cos(a) * d, sy * 0.42, sp.z + Math.sin(a) * d, rng() * 3, sx, sy, sx * (0.9 + rng() * 0.2), [g + 0.01, g + 0.015, g + 0.03]);
      }
      box(sp.x + 0.35, 0.05, sp.z + 0.3, yaw + 0.7, 0.66, 0.06, 0.46, [0.36, 0.28, 0.18], 0.06);
      addBox(sp.x, sp.z, yaw, 0.64, 0.56);
    } else if (r < 0.7) {
      // Soaked cardboard sheets.
      box(sp.x, 0.045, sp.z, yaw + 0.3, 0.72, 0.06, 0.5, [0.4, 0.31, 0.2], 0.03);
      box(sp.x + 0.18, 0.09, sp.z - 0.14, yaw - 0.5, 0.62, 0.05, 0.44, [0.47, 0.39, 0.27], 0.04);
    } else if (r < 0.82) {
      // Weeds pushing through the kerb.
      p.weeds.push({ x: sp.x - sp.nx * 0.8, z: sp.z - sp.nz * 0.8, yaw: rng() * 3.14, s: 0.6 + rng() * 0.7, seed: rng() });
    } else if (r < 0.88) {
      // Puddle or oil stain at the road edge.
      const s = 2.0 + rng() * 1.7;
      const spec = { x: sp.x - sp.nx * 1.0, z: sp.z - sp.nz * 1.0, yaw: rng() * 3.14, sx: s, sz: s * (0.45 + rng() * 0.35) };
      if (rng() < 0.55) p.puddles.push(spec);
      else p.oils.push({ ...spec, sx: s * 0.55, sz: s * 0.3 });
    } else if (r < 0.94) {
      // Cracked kerb chunk.
      box(sp.x - sp.nx * 0.72, 0.06, sp.z - sp.nz * 0.72, sp.yaw + (rng() - 0.5) * 0.4, 0.55, 0.15, 0.26, [0.15, 0.16, 0.18], (rng() - 0.5) * 0.3);
    }
  }

  /* ---------------- More puddles and oil stains along the road edges ---------------- */
  for (const sp of spots) {
    if (p.puddles.length + p.oils.length >= 140) break;
    if (rng() < 0.3) {
      const s = 2.0 + rng() * 2.0;
      const spec = { x: sp.x - sp.nx * 1.15, z: sp.z - sp.nz * 1.15, yaw: rng() * 3.14, sx: s, sz: s * (0.4 + rng() * 0.35) };
      if (rng() < 0.6) p.puddles.push(spec);
      else p.oils.push({ ...spec, sx: s * 0.5, sz: s * 0.28 });
    }
  }

  /* ---------------- Loose paper (no collision, blows in the wind) ---------------- */
  for (const sp of spots) {
    if (p.papers.length >= 170) break;
    if (rng() < 0.42) {
      p.papers.push({
        x: sp.x + sp.nx * 0.6,
        z: sp.z + sp.nz * 0.6,
        seed: rng(),
      });
    }
  }
  return spots;
}
