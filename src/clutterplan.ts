// Street clutter planning: pure data, shared with the renderer and the collision list.
import type { CarShape } from './traffic';
import { HROADS, HW, SIDEWALK, VROADS, hwHeading, hwX } from './layout';
import { BUILDINGS } from './plan';
import { LAMPS } from './street';
import { placeRoadside } from './clutterroad';
import { placeShoulder, placeCrashes, placeLamps, placeVending, placeDecals, placePosters, placeWires } from './clutterplan2';

export interface ClutterBox {
  x: number;
  z: number;
  yaw: number;
  hx: number;
  hz: number;
  rad: number;
}

/** Solid clutter boxes; filled by buildClutter() and read by the car collision. */
export const CLUTTER_BOXES: ClutterBox[] = [];

export type C3 = [number, number, number];

export interface Inst {
  x: number; y: number; z: number;
  rx: number; ry: number; rz: number;
  sx: number; sy: number; sz: number;
  c: C3;
}

export interface FlickerSpec {
  x: number; y: number; z: number; ry: number;
  sx: number; sy: number;
  seed: number; kind: number; gain: number;
  tint: C3;
}

export interface DecalSpec {
  x: number; y: number; z: number; ry: number;
  sx: number; sy: number; cell: number; shade: number;
}

export interface SplatSpec {
  x: number; z: number; yaw: number; sx: number; sz: number;
}

export interface ClutterPlan {
  boxes: Inst[];
  cyls: Inst[];
  cones: Inst[];
  balls: Inst[];
  flickers: FlickerSpec[];
  decals: DecalSpec[];
  puddles: SplatSpec[];
  oils: SplatSpec[];
  papers: { x: number; z: number; seed: number }[];
  weeds: { x: number; z: number; yaw: number; s: number; seed: number }[];
  crashed: { x: number; z: number; yaw: number; shape: CarShape; colour: C3 }[];
  wires: number[];
  colliders: ClutterBox[];
}

export const BARREL_COLS: C3[] = [[0.36, 0.07, 0.05], [0.07, 0.15, 0.32], [0.2, 0.24, 0.12], [0.3, 0.2, 0.1]];
export const SIGN_COLS: C3[] = [[0.06, 0.2, 0.56], [0.55, 0.07, 0.06], [0.62, 0.55, 0.12], [0.55, 0.57, 0.6]];
export const CAR_COLS: C3[] = [[0.09, 0.12, 0.18], [0.26, 0.06, 0.08], [0.16, 0.17, 0.12], [0.34, 0.35, 0.38]];

export interface Spot {
  x: number; z: number;
  yaw: number; // road direction
  nx: number; nz: number; // outward normal from the road centre
  half: number; // road half width
  hw: boolean;
  city: boolean;
}

export interface ClutterTools {
  inJunction(x: number, z: number, pad: number): boolean;
  insideBuilding(x: number, z: number, pad: number): boolean;
  nearPole(x: number, z: number, pad: number): boolean;
  addBox(x: number, z: number, yaw: number, hx: number, hz: number): void;
  box(x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, c: C3, rz?: number, rx?: number): void;
  cyl(x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, c: C3): void;
  cone(x: number, y: number, z: number, ry: number, rz: number, c: C3): void;
  ball(x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, c: C3): void;
}

function makeTools(p: ClutterPlan): ClutterTools {
  const inJunction = (x: number, z: number, pad: number) => {
    for (const v of VROADS) {
      for (const h of HROADS) {
        if (Math.abs(x - v.pos) < v.half + pad && Math.abs(z - h.pos) < h.half + pad) return true;
      }
    }
    return false;
  };
  const insideBuilding = (x: number, z: number, pad: number) => {
    for (const b of BUILDINGS) {
      const c = Math.cos(b.yaw);
      const s = Math.sin(b.yaw);
      const dx = x - b.cx;
      const dz = z - b.cz;
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      if (Math.abs(lx) < b.sx / 2 + pad && Math.abs(lz) < b.sz / 2 + pad) return true;
    }
    return false;
  };
  const nearPole = (x: number, z: number, pad: number) => {
    for (const l of LAMPS) {
      if (Math.abs(l.px - x) < pad && Math.abs(l.pz - z) < pad) return true;
    }
    return false;
  };

  const addBox = (x: number, z: number, yaw: number, hx: number, hz: number) => {
    p.colliders.push({ x, z, yaw, hx, hz, rad: Math.hypot(hx, hz) });
  };
  const box = (x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, c: C3, rz = 0, rx = 0) => {
    p.boxes.push({ x, y, z, rx, ry, rz, sx, sy, sz, c });
  };
  const cyl = (x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, c: C3) => {
    p.cyls.push({ x, y, z, rx, ry, rz, sx, sy, sz, c });
  };
  const cone = (x: number, y: number, z: number, ry: number, rz: number, c: C3) => {
    p.cones.push({ x, y, z, rx: 0, ry, rz, sx: 0.48, sy: 0.74, sz: 0.48, c });
  };
  const ball = (x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, c: C3) => {
    p.balls.push({ x, y, z, rx: 0, ry, rz: 0, sx, sy, sz, c });
  };
  return { inJunction, insideBuilding, nearPole, addBox, box, cyl, cone, ball };
}

/**
 * Pure placement plan. Deterministic for a given rng, so a headless check can
 * test the same spots the build draws.
 */
export function planClutter(rng: () => number): ClutterPlan {
  const p: ClutterPlan = {
    boxes: [], cyls: [], cones: [], balls: [], flickers: [], decals: [], puddles: [], oils: [],
    papers: [], weeds: [], crashed: [], wires: [], colliders: [],
  };
  const t = makeTools(p);
  const spots = placeRoadside(p, t, rng);
  placeShoulder(p, t, rng);
  placeCrashes(p, t);
  placeLamps(p, t);
  placeVending(p, t, rng, spots);
  placeDecals(p, rng);
  placePosters(p, t, rng);
  placeWires(p, t, rng);
  return p;
}
