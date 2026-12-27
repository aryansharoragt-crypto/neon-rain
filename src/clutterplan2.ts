// Shoulder clusters, crashed cars, leaning lamps, vending boxes, wall decals,
// lamp-post posters and hanging wires.
import { HW, VROADS, hwHeading, hwX } from './layout';
import { BUILDINGS } from './plan';
import { LAMPS, OVERPASSES } from './street';
import { SHAPE_HALF, type CarShape } from './traffic';
import { BARREL_COLS, CAR_COLS, SIGN_COLS, type C3, type ClutterPlan, type ClutterTools, type Spot } from './clutterplan';

export function placeShoulder(p: ClutterPlan, t: ClutterTools, rng: () => number): void {
  const { box, cyl, cone, addBox } = t;
  const shoulderZ = [-640, -905, -1180, -1435, -1715, -1985, -2255, -2540, -2810, -3085, -3290];
  for (let i = 0; i < shoulderZ.length; i++) {
    const z0 = shoulderZ[i]!;
    const side = i % 2 === 0 ? 1 : -1;
    const yaw = hwHeading(z0);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const at = (across: number, dz: number) => {
      const z = z0 + dz;
      const yy = hwHeading(z);
      const cc = Math.cos(yy);
      const ss = Math.sin(yy);
      return { x: hwX(z) + side * across * cc, z: z - side * across * ss, yaw: yy };
    };
    const nCone = 2 + Math.floor(rng() * 3);
    for (let k = 0; k < nCone; k++) {
      const q = at(8.98 + rng() * 0.62, k * 2.2 + rng() * 1.2);
      const ry = q.yaw + (rng() - 0.5) * 0.9;
      cone(q.x, 0.22, q.z, ry, 1.52, [0.95, 0.3, 0.04]);
      addBox(q.x, q.z, ry, 0.42, 0.26);
    }
    if (i % 2 === 0) {
      const q = at(9.2, 1.2 + rng());
      const cc = BARREL_COLS[i % BARREL_COLS.length]!;
      cyl(q.x, 0.3, q.z, 1.57, q.yaw + 0.4, 0, 0.6, 0.94, 0.6, cc);
      addBox(q.x, q.z, q.yaw + 0.4, 0.32, 0.48);
    } else {
      // Fallen sign on the shoulder, face down.
      const q = at(9.3, 0.6);
      box(q.x, 0.075, q.z, q.yaw + 0.1, 1.05, 0.07, 0.72, SIGN_COLS[i % SIGN_COLS.length]!, 0.06);
      cyl(q.x, 0.07, q.z + 0.7, 1.52, q.yaw + 0.3, 0, 0.07, 1.5, 0.07, [0.3, 0.32, 0.35]);
      addBox(q.x, q.z + 0.2, q.yaw + 0.1, 0.56, 0.7);
    }
    if (i % 3 === 0) {
      const q = at(9.35, -2.0);
      box(q.x, 0.5, q.z, q.yaw - 0.1, 0.2, 0.95, 0.2, [0.3, 0.24, 0.16], 1.35);
      box(q.x + 0.5, 0.09, q.z, q.yaw + 0.2, 1.05, 0.06, 0.5, [0.95, 0.42, 0.05], 0.05);
      addBox(q.x + 0.2, q.z, q.yaw, 0.7, 0.42);
    }
  }
}

export function placeCrashes(p: ClutterPlan, t: ClutterTools): void {
  const { box, addBox } = t;
  const crashSpots: { z: number; side: number; across: number; shape: CarShape; c: C3 }[] = [
    { z: -1310, side: 1, across: 9.6, shape: 'sedan', c: CAR_COLS[1]! },
    { z: -2680, side: -1, across: 9.6, shape: 'coupe', c: CAR_COLS[0]! },
    { z: -2340, side: 1, across: 9.62, shape: 'van', c: CAR_COLS[2]! },
  ];
  for (const cr of crashSpots) {
    const yaw = hwHeading(cr.z);
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const x = hwX(cr.z) + cr.side * cr.across * c;
    const z = cr.z - cr.side * cr.across * s;
    p.crashed.push({ x, z, yaw, shape: cr.shape, colour: cr.c });
    const [hx, hz] = SHAPE_HALF[cr.shape];
    const tilt = cr.side * 0.03;
    addBox(x, z, yaw + tilt, hx, hz);
    // A door hanging open on the road side of the car; its hinge sits on the body corner.
    const hxp = x - cr.side * hx * c;
    const hzp = z + cr.side * hx * s;
    const dry = yaw + cr.side * 0.95;
    const dx = hxp + Math.sin(dry) * 0.475;
    const dz = hzp + Math.cos(dry) * 0.475;
    box(dx, 0.62, dz, dry, 0.07, 0.72, 0.95, cr.c, 0.04);
    addBox(dx, dz, dry, 0.3, 0.44);
    // Broken window: dark cracked glass decal on the car side.
    p.decals.push({ x: hxp - cr.side * 0.02 * c, y: 1.05, z: hzp + cr.side * 0.02 * s, ry: yaw + cr.side * Math.PI / 2, sx: 0.85, sy: 0.5, cell: 8 + (cr.shape === 'van' ? 1 : 0), shade: 0.9 });
  }
}

export function placeLamps(p: ClutterPlan, t: ClutterTools): void {
  const { box, addBox, nearPole, insideBuilding, inJunction } = t;
  const leanSpots = [-96, -238, -338];
  for (let i = 0; i < leanSpots.length; i++) {
    const z = leanSpots[i]!;
    const side = i % 2 === 0 ? -1 : 1;
    const px = side * (9 + 1.3);
    if (nearPole(px, z, 1.6) || insideBuilding(px, z, 1.0) || inJunction(px, z, 6)) continue;
    // Pole leans toward the road (about the z axis for the avenue).
    p.cyls.push({ x: px - side * 0.9, y: 3.1, z, rx: 0, ry: 0, rz: side * 0.27, sx: 0.18, sy: 6.6, sz: 0.18, c: [0.2, 0.22, 0.27] });
    box(px - side * 1.95, 6.2, z, 0, 0.5, 0.16, 1.5, [0.18, 0.2, 0.25], side * 0.05);
    box(px - side * 2.5, 6.08, z, 0, 0.6, 0.06, 0.24, [0.95, 0.55, 0.2], 0);
    addBox(px, z, 0, 0.38, 0.38);
  }
}

export function placeVending(p: ClutterPlan, t: ClutterTools, rng: () => number, spots: Spot[]): void {
  const { box, addBox, nearPole } = t;
  const vend: Spot[] = [];
  for (const sp of spots) {
    if (vend.length >= 9) break;
    if (!sp.city) continue;
    if (Math.abs(sp.nx) > 0.1 && sp.half >= 9) {
      if (rng() < 0.16 && !nearPole(sp.x, sp.z, 1.2)) vend.push(sp);
    }
  }
  for (let i = 0; i < vend.length; i++) {
    const sp = vend[i]!;
    const ry = Math.atan2(-sp.nx, -sp.nz); // panel faces the road
    const bodyCol: C3 = i % 3 === 0 ? [0.07, 0.1, 0.2] : i % 3 === 1 ? [0.3, 0.06, 0.08] : [0.08, 0.16, 0.14];
    const panel: C3 = i % 3 === 0 ? [0.25, 1.1, 1.5] : i % 3 === 1 ? [1.4, 0.28, 0.78] : [1.25, 0.8, 0.25];
    box(sp.x, 0.98, sp.z, ry, 1.02, 1.92, 0.74, bodyCol);
    box(sp.x, 1.93, sp.z, ry, 1.06, 0.08, 0.78, [0.14, 0.15, 0.18]);
    const px = sp.x + Math.sin(ry) * 0.372;
    const pz = sp.z + Math.cos(ry) * 0.372;
    p.flickers.push({ x: px, y: 1.12, z: pz, ry, sx: 0.84, sy: 1.42, seed: rng(), kind: 0, gain: 1.5, tint: panel });
    addBox(sp.x, sp.z, ry, 0.54, 0.4);
  }
}

export function placeDecals(p: ClutterPlan, rng: () => number): void {
  for (const b of BUILDINGS) {
    const f = b.facade;
    if (!f) continue;
    const c = Math.cos(b.yaw);
    const s = Math.sin(b.yaw);
    // Local facade frame: outward normal and tangent.
    let lnx = 0, lnz = 0, ltx = 1, ltz = 0;
    if (f.dir === 'N') { lnx = 0; lnz = 1; ltx = 1; ltz = 0; }
    else if (f.dir === 'S') { lnx = 0; lnz = -1; ltx = 1; ltz = 0; }
    else if (f.dir === 'E') { lnx = 1; lnz = 0; ltx = 0; ltz = 1; }
    else { lnx = -1; lnz = 0; ltx = 0; ltz = 1; }
    const lcx = lnx * b.sx * 0.5;
    const lcz = lnz * b.sz * 0.5;
    const fx = b.cx + lcx * c + lcz * s;
    const fz = b.cz - lcx * s + lcz * c;
    const nx = lnx * c + lnz * s;
    const nz = -lnx * s + lnz * c;
    const tx = ltx * c + ltz * s;
    const tz = -ltx * s + ltz * c;
    const ry = Math.atan2(nx, nz);
    const span = Math.abs(ltx) * b.sx + Math.abs(ltz) * b.sz;
    const along = (off: number) => ({ x: fx + nx * 0.04 + tx * off, z: fz + nz * 0.04 + tz * off });

    // Graffiti tags on walls, near eye level.
    if (rng() < 0.24 && span > 5 && p.decals.length < 320) {
      const off = (rng() - 0.5) * (span - 4.2);
      const q = along(off);
      const sw = 1.8 + rng() * 1.5;
      p.decals.push({ x: q.x, y: 1.3 + rng() * 1.6, z: q.z, ry, sx: sw, sy: sw * (0.5 + rng() * 0.2), cell: Math.floor(rng() * 4), shade: 0.5 + rng() * 0.4 });
    }
    // Taped posters at street level.
    if (f.road === 'main' && rng() < 0.26 && span > 5 && p.decals.length < 320) {
      const off = (rng() - 0.5) * (span - 4.2);
      const q = along(off);
      p.decals.push({ x: q.x, y: 1.7 + rng() * 0.7, z: q.z, ry, sx: 0.62, sy: 0.84, cell: 4 + Math.floor(rng() * 4), shade: 0.75 });
    }
    // Broken screens on some facades.
    if (b.h >= 10 && rng() < 0.05 && span > 6 && p.flickers.length < 34) {
      const off = (rng() - 0.5) * (span - 4.5);
      const q = along(off);
      const sw = 1.5 + rng() * 0.9;
      p.decals.push({ x: q.x - nx * 0.02, y: 3.4 + rng() * 1.6, z: q.z - nz * 0.02, ry, sx: sw + 0.18, sy: sw * 0.58 + 0.18, cell: -1, shade: 0.2 });
      p.flickers.push({
        x: q.x, y: 3.4 + 0, z: q.z, ry, sx: sw, sy: sw * 0.58, seed: rng(), kind: 1,
        gain: 1.1 + rng() * 0.5,
        tint: rng() < 0.5 ? [0.35, 0.8, 1.25] : [1.3, 0.3, 0.7],
      });
    }
    // Dim flickering tube lights low on alley and cross street walls.
    if ((f.road === 'alley' || f.road === 'cross') && rng() < 0.12 && span > 4 && p.flickers.length < 70) {
      const off = (rng() - 0.5) * (span - 3.0);
      const q = along(off);
      p.flickers.push({
        x: q.x, y: 2.7 + rng() * 0.8, z: q.z, ry, sx: 1.0 + rng() * 0.5, sy: 0.14, seed: rng(), kind: 2,
        gain: 1.1 + rng() * 0.5, tint: rng() < 0.5 ? [1.2, 0.72, 0.3] : [0.6, 0.9, 1.1],
      });
    }
  }

  // Overpass pillars: graffiti, a broken screen and a dim tube on each road-facing side.
  for (const o of OVERPASSES) {
    const c = Math.cos(o.yaw);
    const s = Math.sin(o.yaw);
    for (const side of [-1, 1]) {
      for (const facing of [-1, 1]) {
        const px = o.x + side * (HW.half + 1.8) * c + facing * 0.5 * s;
        const pz = o.z - side * (HW.half + 1.8) * s + facing * 0.5 * c;
        // Normal facing along the road axis (toward oncoming traffic).
        const nx = facing * s;
        const nz = facing * c;
        const ry = Math.atan2(nx, nz);
        p.decals.push({ x: px + nx * 0.68, y: 1.7, z: pz + nz * 0.68, ry: ry, sx: 1.25, sy: 1.35, cell: Math.floor(rng() * 4), shade: 0.55 + rng() * 0.3 });
        if (side === 1) {
          p.flickers.push({ x: px + nx * 0.66, y: 3.3, z: pz + nz * 0.66, ry, sx: 1.1, sy: 0.14, seed: rng(), kind: 2, gain: 1.2, tint: [0.65, 0.88, 1.1] });
        }
      }
    }
  }
}

export function placePosters(p: ClutterPlan, t: ClutterTools, rng: () => number): void {
  const { insideBuilding } = t;
  for (const l of LAMPS) {
    if (rng() > 0.32 || p.decals.length >= 400) continue;
    const roadZ = Math.abs(l.px) > 80 ? 0 : 1; // avenue lamps: poster faces along the avenue
    const ry = roadZ ? (rng() < 0.5 ? 0 : Math.PI) : Math.PI / 2;
    const ox = roadZ ? 0 : (l.px > 0 ? 0.19 : -0.19);
    const oz = roadZ ? (l.pz > 0 ? 0.19 : -0.19) : 0;
    const qx = l.px + ox;
    const qz = l.pz + oz;
    if (insideBuilding(qx, qz, 0.3)) continue;
    p.decals.push({ x: qx, y: 1.35 + rng() * 0.45, z: qz, ry, sx: 0.32, sy: 0.44, cell: 4 + Math.floor(rng() * 4), shade: 0.6 });
    if (rng() < 0.5) {
      p.decals.push({ x: qx, y: 2.0 + rng() * 0.25, z: qz, ry, sx: 0.26, sy: 0.2, cell: 10 + Math.floor(rng() * 2), shade: 0.7 });
    }
  }
}

export function placeWires(p: ClutterPlan, t: ClutterTools, rng: () => number): void {
  const { inJunction } = t;
  const wire = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag: number) => {
    const n = 9;
    let px = ax, py = ay, pz = az;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t - sag * 4 * t * (1 - t);
      const z = az + (bz - az) * t;
      p.wires.push(px, py, pz, x, y, z);
      px = x; py = y; pz = z;
    }
  };
  // Across Neon Ave: lamp to wall, with a few snapped cables hanging down.
  for (const l of LAMPS) {
    if (Math.abs(l.px) > 10 || l.pz < -416 || l.pz > 36) continue;
    const toEast = l.px < 0;
    const wx = toEast ? 14.6 : -14.6;
    if (rng() < 0.55) {
      const wz = l.pz + (rng() - 0.5) * 6;
      wire(l.px, 7.3 + rng() * 0.6, l.pz, wx, 5.6 + rng() * 2.2, wz, 0.8 + rng() * 0.7);
    }
    if (rng() < 0.18) {
      // Snapped cable: one end drops to the pavement.
      const gx = l.px + (toEast ? 4 + rng() * 5 : -(4 + rng() * 5));
      wire(l.px, 7.4, l.pz + (rng() - 0.5) * 3, gx, 0.08, l.pz + (rng() - 0.5) * 5, 0.5);
    }
  }
  // Across the two alleys.
  for (const v of VROADS) {
    if (v.kind !== 'alley') continue;
    for (let z = v.z0 + 16; z < v.z1 - 12; z += 18 + rng() * 16) {
      if (inJunction(v.pos, z, 5)) continue;
      if (rng() < 0.6) wire(v.pos - 5.6, 6.4 + rng() * 1.5, z, v.pos + 5.6, 6.2 + rng() * 1.5, z + (rng() - 0.5) * 4, 0.7 + rng() * 0.6);
    }
  }
  // Expressway: lamp to the building fronts behind the pavement.
  for (const l of LAMPS) {
    if (l.pz > HW.z1 - 20 || l.pz < HW.z0 + 30) continue;
    if (rng() > 0.35) continue;
    const toEast = l.px < hwX(l.pz);
    const wOff = (toEast ? 1 : -1) * (HW.half + 5.3);
    const ws = Math.sin(l.yaw);
    const wc = Math.cos(l.yaw);
    wire(l.px, 7.2 + rng() * 0.5, l.pz, hwX(l.pz) + wOff + (rng() - 0.5) * 5 * ws, 5.4 + rng() * 2, l.pz + (rng() - 0.5) * 5 * wc, 0.8 + rng() * 0.6);
  }
}
