// Street furniture plan: lamps, traffic-signal gantries, guardrails, overpasses
// and the solid poles. Drawn by the city mesh and collided by the car from the
// same lists, so poles and rails sit exactly where their collision is.
import { HW, HROADS, JUNCTIONS, LOOP, PLAZAS, VROADS, hwHeading, hwX, loopPillars, type HRoad, type VRoad } from './layout';
import type { BoxSpec } from './plan';

export interface LampSpec {
  px: number; // pole
  pz: number;
  hx: number; // lamp head (over the road)
  hz: number;
  yaw: number;
  warm: boolean;
}

export interface Gantry {
  px: number;
  pz: number;
  armYaw: number;
  armLen: number;
  faceYaw: number;
  heads: { x: number; z: number }[];
  ped: { x: number; z: number; yaw: number };
}

export interface RailSpec {
  x: number;
  z: number;
  yaw: number;
  len: number;
  red?: boolean;
}

export interface OverpassSpec {
  x: number;
  z: number;
  yaw: number;
}

export interface PoleSpec {
  x: number;
  z: number;
  r: number;
}

const nearCross = (along: number, road: VRoad | HRoad, axis: 'z' | 'x'): boolean => {
  const list = axis === 'z' ? HROADS : VROADS;
  for (const r of list as (HRoad | VRoad)[]) {
    const other = axis === 'z' ? (r as HRoad) : (r as VRoad);
    const inSpan =
      axis === 'z'
        ? (other as HRoad).x0 - 1 <= (road as VRoad).pos && (road as VRoad).pos <= (other as HRoad).x1 + 1
        : (other as VRoad).z0 - 1 <= (road as HRoad).pos && (road as HRoad).pos <= (other as VRoad).z1 + 1;
    if (inSpan && Math.abs(along - other.pos) < other.half + 2.0) return true;
  }
  return false;
};

// Lamp phases match the analytic light pools in the road shader:
// the positive kerb sits at along = 10 (mod 28), the negative kerb at -4 (mod 28).
const phaseAlong = (top: number, bottom: number, ph: number): number[] => {
  let a = top - ((((top - ph) % 28) + 28) % 28);
  if (a > top - 6) a -= 28;
  const out: number[] = [];
  while (a > bottom) {
    out.push(a);
    a -= 28;
  }
  return out;
};

export const LAMPS: LampSpec[] = (() => {
  const out: LampSpec[] = [];
  for (const v of VROADS) {
    for (const side of [1, -1] as const) {
      for (const along of phaseAlong(v.z1, v.z0 + 6, side > 0 ? 10 : -4)) {
        if (nearCross(along, v, 'z')) continue;
        out.push({ px: v.pos + side * v.half, pz: along, hx: v.pos + side * (v.half - 2.3), hz: along, yaw: 0, warm: side > 0 });
      }
    }
  }
  for (const h of HROADS) {
    for (const side of [1, -1] as const) {
      for (const along of phaseAlong(h.x1, h.x0 + 6, side > 0 ? 10 : -4)) {
        if (nearCross(along, h, 'x')) continue;
        out.push({ px: along, pz: h.pos + side * h.half, hx: along, hz: h.pos + side * (h.half - 2.3), yaw: Math.PI / 2, warm: side > 0 });
      }
    }
  }
  // Plaza floodlights: one pole at each corner, arm reaching into the square.
  for (const p of PLAZAS) {
    const d = p.half - 0.9;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        out.push({ px: p.x + sx * d, pz: p.z + sz * d, hx: p.x + sx * (d - 2.3), hz: p.z + sz * d, yaw: 0, warm: true });
      }
    }
  }
  // Expressway: same 28 m rhythm, follows the bends.
  for (const side of [1, -1] as const) {
    for (const along of phaseAlong(HW.z1, HW.z0 + 8, side > 0 ? 10 : -4)) {
      const yaw = hwHeading(along);
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      const cx = hwX(along);
      out.push({
        px: cx + side * HW.half * c,
        pz: along - side * HW.half * s,
        hx: cx + side * (HW.half - 2.3) * c,
        hz: along - side * (HW.half - 2.3) * s,
        yaw,
        warm: side > 0,
      });
    }
  }
  return out;
})();

/**
 * One gantry per approach and road at every junction: the pole stands on the
 * kerb corner, the arm reaches over the lanes that approach it, and the signal
 * faces look back at those drivers.
 */
export const GANTRIES: Gantry[] = (() => {
  const out: Gantry[] = [];
  const add = (px: number, pz: number, armYaw: number, armLen: number, faceYaw: number, hx1: number, hz1: number, hx2: number, hz2: number) => {
    const dx = Math.cos(armYaw);
    const dz = -Math.sin(armYaw);
    out.push({
      px,
      pz,
      armYaw,
      armLen,
      faceYaw,
      heads: [
        { x: hx1, z: hz1 },
        { x: hx2, z: hz2 },
      ],
      ped: { x: px + dx * 0.34, z: pz + dz * 0.34, yaw: faceYaw + Math.PI / 2 },
    });
  };
  for (const j of JUNCTIONS) {
    const v = j.v;
    const h = j.h;
    const hv = v.half;
    const hh = h.half;
    const edge = 0.25;
    // Over the vertical road. Faces pointing +Z are seen by drivers heading -Z, who keep to x < j.x.
    // Each gantry stands on the kerb corner of its own approach; at a corner junction where
    // the road ends, it moves to the far side so its arm still hangs over asphalt.
    const zA = j.z + hh + 1.2 <= v.z1 - edge ? j.z + hh + 1.2 : j.z - hh - 1.2;
    add(j.x + hv + 1.2, zA, Math.PI, hv * 1.78 + 1.2, 0, j.x - hv * 0.3, zA, j.x - hv * 0.68, zA);
    const zB = j.z - hh - 1.2 >= v.z0 + edge ? j.z - hh - 1.2 : j.z + hh + 1.2;
    add(j.x - hv - 1.2, zB, 0, hv * 1.78 + 1.2, Math.PI, j.x + hv * 0.3, zB, j.x + hv * 0.68, zB);
    // Over the horizontal road. Drivers heading +X keep to z < j.z and see faces pointing -X.
    const xA = j.x - hv - 1.2 >= h.x0 + edge ? j.x - hv - 1.2 : j.x + hv + 1.2;
    add(xA, j.z + hh + 1.2, Math.PI / 2, hh * 1.78 + 1.2, -Math.PI / 2, xA, j.z - hh * 0.3, xA, j.z - hh * 0.68);
    const xB = j.x + hv + 1.2 <= h.x1 - edge ? j.x + hv + 1.2 : j.x - hv - 1.2;
    add(xB, j.z - hh - 1.2, -Math.PI / 2, hh * 1.78 + 1.2, Math.PI / 2, xB, j.z + hh * 0.3, xB, j.z + hh * 0.68);
  }
  return out;
})();

/** Overpasses across the expressway (bridge between the building rows). */
export const OVERPASSES: OverpassSpec[] = [-1524, -2471].map((z) => ({ x: hwX(z), z, yaw: hwHeading(z) }));

/** Guardrails: outer ring perimeter (the world edge) and the expressway end. */
export const RAILS: RailSpec[] = (() => {
  const out: RailSpec[] = [];
  const X = 627.5;
  const ZN = 428;
  const ZS = -371.5;
  const gap = 9.8; // Neon Ave leaves the city for the expressway through the south side
  out.push({ x: -X, z: (ZN + ZS) / 2, yaw: Math.PI / 2, len: ZN - ZS });
  out.push({ x: X, z: (ZN + ZS) / 2, yaw: Math.PI / 2, len: ZN - ZS });
  out.push({ x: 0, z: ZN, yaw: 0, len: 2 * X });
  for (const s of [-1, 1]) out.push({ x: s * (gap + X) / 2, z: ZS, yaw: 0, len: X - gap });
  const ez = HW.z0 + 14;
  out.push({ x: hwX(ez), z: ez, yaw: hwHeading(ez), len: 2 * HW.half + 2, red: true }); // far end of the expressway
  return out;
})();

/** Guardrail collision boxes (thin oriented boxes, same line and length as drawn). */
export const RAIL_BOXES: BoxSpec[] = RAILS.map((r) => ({
  x: r.x,
  z: r.z,
  yaw: r.yaw,
  hx: r.len / 2,
  hz: 0.21,
  rad: r.len / 2 + 0.3,
}));

/** Solid round poles: lamp posts, signal poles and overpass pillars. */
export const POLES: PoleSpec[] = (() => {
  const out: PoleSpec[] = [];
  for (const l of LAMPS) out.push({ x: l.px, z: l.pz, r: 0.16 });
  const seen = new Set<string>();
  for (const g of GANTRIES) {
    const key = `${g.px.toFixed(2)},${g.pz.toFixed(2)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ x: g.px, z: g.pz, r: 0.18 });
  }
  for (const o of OVERPASSES) {
    const c = Math.cos(o.yaw);
    const s = Math.sin(o.yaw);
    for (const side of [-1, 1]) {
      const off = side * (HW.half + 1.8);
      out.push({ x: o.x + off * c, z: o.z - off * s, r: 0.85 });
    }
  }
  // Raised loop pillars: they stand on the outer ring kerbs, clear of junctions.
  for (const p of loopPillars()) out.push({ x: p.x, z: p.z, r: 0.55 });
  return out;
})();
