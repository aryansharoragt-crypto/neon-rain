import * as THREE from 'three';
import { REFLECT_LAYER } from './config';
import {
  crosses,
  HROADS,
  JUNCTIONS,
  TRAFFIC_SPEED,
  VROADS,
  type HRoad,
  type VRoad,
} from './layout';
import type { GameTextures } from './textures';

/* ------------------------------------------------------------------ */
/* Shared low-poly night car geometry (one draw call for all of them)  */
/* ------------------------------------------------------------------ */

type RGB = [number, number, number];

export function makeCarGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const faces: { n: RGB; v: [number, number, number][] }[] = [
    { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
    { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
    { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
    { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
    { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
    { n: [0, -1, 0], v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  ];
  const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, c: RGB) => {
    for (const f of faces) {
      const base = pos.length / 3;
      for (const v of f.v) {
        pos.push(cx + (v[0] * sx) / 2, cy + (v[1] * sy) / 2, cz + (v[2] * sz) / 2);
        nor.push(f.n[0], f.n[1], f.n[2]);
        col.push(c[0], c[1], c[2]);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  };
  const body: RGB = [1, 1, 1];
  const glass: RGB = [0.05, 0.065, 0.095];
  const dark: RGB = [0.022, 0.024, 0.03];
  const trim: RGB = [0.08, 0.085, 0.1];
  // Lower body, cabin, roof, bumpers and wheels. Forward is -Z.
  box(0, 0.56, 0, 1.86, 0.52, 4.3, body);
  box(0, 0.9, -1.25, 1.8, 0.2, 1.75, body);
  box(0, 1.03, 0.18, 1.62, 0.46, 2.2, glass);
  box(0, 1.285, 0.18, 1.52, 0.08, 1.95, body);
  box(0, 0.36, -2.17, 1.9, 0.26, 0.16, trim);
  box(0, 0.36, 2.17, 1.9, 0.26, 0.16, trim);
  for (const sx of [-0.87, 0.87]) {
    for (const sz of [-1.36, 1.36]) box(sx, 0.31, sz, 0.23, 0.62, 0.68, dark);
  }
  // Headlight and tail-light bars on the body itself (tiny bright faces).
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/* ------------------------------------------------------------------ */
/* Traffic AI                                                          */
/* ------------------------------------------------------------------ */

interface PathPoint {
  x: number;
  z: number;
  lim: number;
}

type AnyRoad = VRoad | HRoad;

interface TrafficCar {
  id: number;
  path: PathPoint[];
  idx: number;
  x: number;
  z: number;
  heading: number;
  speed: number;
  slow: number;
  color: RGB;
  hScale: number;
  lScale: number;
  // State at the end of the generated path.
  endRoad: AnyRoad;
  endAxis: 'z' | 'x';
  endDir: 1 | -1;
  endLane: number;
  endAlong: number;
}

export interface ParkedCar {
  x: number;
  z: number;
  heading: number;
  color: RGB;
  hScale: number;
  lScale: number;
}

export interface TrafficObstacle {
  x: number;
  z: number;
  speed: number;
  /** Other traffic sets this; the player leaves it out so cars always yield to the player. */
  heading?: number;
}

export interface TrafficSystem {
  cars: TrafficCar[];
  parked: ParkedCar[];
  carCount: number;
  update(dt: number, time: number, player: TrafficObstacle, playerOnRoad: boolean): void;
  /** Nearest traffic car overlapping a circle at x,z. */
  hitCar(x: number, z: number, r: number): { nx: number; nz: number; pen: number; index: number; id: number; speed: number } | null;
  hitParked(x: number, z: number, r: number): { nx: number; nz: number; pen: number; index: number } | null;
  pathOf(index: number): { idx: number; len: number; x: number; z: number; heading: number; next: { x: number; z: number; lim: number }[]; end: { axis: string; dir: number; lane: number; road: string } };
  applyEnvMap(env: THREE.Texture): void;
  setCinematic(on: boolean): void;
  setVisible(on: boolean): void;
  maskedGlow: THREE.Points;
  lights: { head: THREE.Points; tail: THREE.Points };
  debug(): { x: number; z: number; speed: number; heading: number }[];
}

const CAR_COLORS: RGB[] = [
  [0.82, 0.84, 0.88],
  [0.42, 0.46, 0.52],
  [0.1, 0.14, 0.3],
  [0.95, 0.72, 0.12],
  [0.4, 0.06, 0.07],
  [0.06, 0.065, 0.075],
  [0.08, 0.3, 0.32],
  [0.7, 0.72, 0.76],
];

const wrapAngle = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
const approachNum = (v: number, t: number, s: number) => (v < t ? Math.min(t, v + s) : Math.max(t, v - s));

function crossingsFor(road: AnyRoad, axis: 'z' | 'x'): { pos: number; half: number; road: AnyRoad; axis: 'z' | 'x' }[] {
  if (axis === 'z') {
    return HROADS.filter((h) => crosses(road as VRoad, h)).map((h) => ({ pos: h.pos, half: h.half, road: h as AnyRoad, axis: 'x' as const }));
  }
  return VROADS.filter((v) => crosses(v, road as HRoad)).map((v) => ({ pos: v.pos, half: v.half, road: v as AnyRoad, axis: 'z' as const }));
}

function laneAcross(axis: 'z' | 'x', dir: number, off: number) {
  return axis === 'z' ? dir * off : -dir * off;
}

function worldPoint(road: AnyRoad, axis: 'z' | 'x', along: number, across: number): { x: number; z: number } {
  return axis === 'z' ? { x: road.pos + across, z: along } : { x: along, z: road.pos + across };
}

// Traffic only uses the street network between junctions. The avenue stubs
// beyond the ring road are dead ends for the player, not part of the AI graph.
function trafficEnds(v: VRoad): [number, number] {
  return v.id === 'main' ? [-360, 40] : [v.z0, v.z1];
}

function canTravel(road: AnyRoad, axis: 'z' | 'x', nodePos: number, dir: number): boolean {
  if (axis === 'z') {
    const [lo, hi] = trafficEnds(road as VRoad);
    return dir > 0 ? hi > nodePos + 3 : lo < nodePos - 3;
  }
  const h = road as HRoad;
  return dir > 0 ? h.x1 > nodePos + 3 : h.x0 < nodePos - 3;
}

function extendPath(car: TrafficCar, rng: () => number, nodes: number) {
  let { endRoad: road, endAxis: axis, endDir: dir, endLane: lane, endAlong: along } = car;
  let guard = 0;
  while (nodes > 0 && guard++ < 8) {
    const crossings = crossingsFor(road, axis);
    // Next crossing in the direction of travel.
    let next: { pos: number; half: number; road: AnyRoad; axis: 'z' | 'x' } | null = null;
    for (const c of crossings) {
      const ahead = (c.pos - along) * dir;
      if (ahead > 0.6 && (!next || (c.pos - next.pos) * dir < 0)) next = c;
    }
    if (!next && crossings.length) {
      // Past the last node: nothing more to do on this road.
      const last = crossings.reduce((a, b) => (Math.abs(b.pos - along) < Math.abs(a.pos - along) ? b : a));
      next = last;
    }
    if (!next) break;
    const nPos = next.pos;
    const nRoad = next.road;
    const nAxis = next.axis;
    const crossHalf = next.half;

    // Options at this node: straight, left, right.
    const straightOk = canTravel(road, axis, nPos, dir);
    const leftDir = (axis === 'z' ? dir : -dir) as 1 | -1;
    const rightDir = -leftDir as 1 | -1;
    // On the crossing road this junction sits at the incoming road's position.
    const outNode = road.pos;
    const leftOk = canTravel(nRoad, nAxis, outNode, leftDir);
    const rightOk = canTravel(nRoad, nAxis, outNode, rightDir);

    // If we are already beyond the node (only possible on a fresh road), skip ahead.
    if ((along - nPos) * dir > -0.6) {
      if (straightOk) {
        along = nPos + dir * (crossHalf + 1.0);
        continue;
      }
    }

    const options: ('s' | 'l' | 'r')[] = [];
    if (straightOk) options.push('s', 's', 's', 's', 's');
    if (leftOk) options.push('l', 'l');
    if (rightOk) options.push('r', 'r');
    if (!options.length) break;
    const pick = options[Math.floor(rng() * options.length)]!;

    const lim = TRAFFIC_SPEED[road.kind];
    if (pick === 's') {
      // Straight through: lane points up to the next node approach.
      const target = nPos - dir * (crossHalf + 2.2);
      appendStraight(car.path, road, axis, along, target, dir, laneAcross(axis, dir, road.lanes[lane]!), lim, true);
      along = target;
      nodes--;
      continue;
    }

    // Turn onto the crossing road.
    const ndir = (pick === 'l' ? leftDir : rightDir) as 1 | -1;
    const newLane = nRoad.lanes.length > 1 ? (rng() < 0.7 ? 0 : 1) : 0;
    const aIn = laneAcross(axis, dir, road.lanes[lane]!);
    const aOut = laneAcross(nAxis, ndir, nRoad.lanes[newLane]!);
    // Incoming stop point and outgoing start point, both just outside the junction box.
    // Along the incoming road the node sits at the crossing road's position (nPos).
    // Along the outgoing road it sits at the incoming road's own position (road.pos).
    const inAlong = nPos - dir * (crossHalf + 0.35);
    appendStraight(car.path, road, axis, along, inAlong, dir, aIn, lim, true);
    const A = worldPoint(road, axis, inAlong, aIn);
    const outAlongStart = road.pos + ndir * (road.half + 0.35);
    const B = worldPoint(nRoad, nAxis, outAlongStart, aOut);
    const C = axis === 'z' ? { x: road.pos + aIn, z: nRoad.pos + aOut } : { x: nRoad.pos + aOut, z: road.pos + aIn };
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      const u = 1 - t;
      car.path.push({
        x: u * u * A.x + 2 * u * t * C.x + t * t * B.x,
        z: u * u * A.z + 2 * u * t * C.z + t * t * B.z,
        lim: 6.8,
      });
    }
    // Continue on the new road: first point a little way past the corner.
    const newLim = TRAFFIC_SPEED[nRoad.kind];
    appendStraight(car.path, nRoad, nAxis, outAlongStart, outAlongStart + ndir * 12, ndir, aOut, newLim, false);
    road = nRoad;
    axis = nAxis;
    dir = ndir;
    lane = newLane;
    along = outAlongStart + ndir * 12;
    nodes--;
  }
  car.endRoad = road;
  car.endAxis = axis;
  car.endDir = dir;
  car.endLane = lane;
  car.endAlong = along;
}

function appendStraight(
  path: PathPoint[],
  road: AnyRoad,
  axis: 'z' | 'x',
  fromAlong: number,
  toAlong: number,
  dir: number,
  across: number,
  lim: number,
  skipFirst: boolean,
) {
  const span = (toAlong - fromAlong) * dir;
  if (span <= 0.2) return;
  const steps = Math.max(1, Math.round(span / 4));
  for (let i = 0; i < steps; i++) {
    const f = skipFirst ? (i + 1) / steps : (i + 0.5) / steps;
    const s = fromAlong + span * f * dir;
    const p = worldPoint(road, axis, s, across);
    path.push({ x: p.x, z: p.z, lim });
  }
}

function allRoads(): { road: AnyRoad; axis: 'z' | 'x' }[] {
  return [...VROADS.map((r) => ({ road: r as AnyRoad, axis: 'z' as const })), ...HROADS.map((r) => ({ road: r as AnyRoad, axis: 'x' as const }))];
}

function roadRange(r: { road: AnyRoad; axis: 'z' | 'x' }): [number, number] {
  return r.axis === 'z' ? [(r.road as VRoad).z0, (r.road as VRoad).z1] : [(r.road as HRoad).x0, (r.road as HRoad).x1];
}

function makeTrafficCar(id: number, rng: () => number, color: RGB): TrafficCar {
  const roads = allRoads();
  for (let attempt = 0; attempt < 30; attempt++) {
    const r = roads[Math.floor(rng() * roads.length)]!;
    const lanes = r.road.lanes;
    const lane = Math.floor(rng() * lanes.length);
    const dir = (rng() < 0.5 ? 1 : -1) as 1 | -1;
    const [lo, hi] = roadRange(r);
    // Keep spawns on the part of the road that lies between junctions.
    const crossings = crossingsFor(r.road, r.axis);
    const posList = crossings.map((c) => c.pos).sort((a, b) => a - b);
    if (posList.length < 2) continue;
    const seg = Math.floor(rng() * (posList.length - 1));
    const a = posList[seg]!;
    const b = posList[seg + 1]!;
    const along = a + (b - a) * (0.15 + rng() * 0.7);
    if (along < lo + 6 || along > hi - 6) continue;
    // Keep the first stretch of Neon Ave clear for the player start and title shot,
    // and keep spawns on the avenue inside the traffic network (between the ring roads).
    if (r.road === VROADS[2] && along > -72 && along < 44) continue;
    if (r.road === VROADS[2] && (along < -345 || along > 30)) continue;
    // Leave room to reach the next junction before the first turn decision.
    const nextAhead = crossings
      .map((c) => c.pos)
      .filter((p) => (p - along) * dir > 0)
      .sort((p, q) => (p - q) * dir)[0];
    if (nextAhead === undefined || (nextAhead - along) * dir < 15) continue;
    const across = laneAcross(r.axis, dir, lanes[lane]!);
    const p = worldPoint(r.road, r.axis, along, across);
    const car: TrafficCar = {
      id,
      path: [],
      idx: 0,
      x: p.x,
      z: p.z,
      heading: r.axis === 'z' ? (dir < 0 ? 0 : Math.PI) : dir > 0 ? -Math.PI / 2 : Math.PI / 2,
      speed: TRAFFIC_SPEED[r.road.kind] * 0.6,
      slow: 0,
      color,
      hScale: 0.92 + rng() * 0.22,
      lScale: 0.92 + rng() * 0.16,
      endRoad: r.road,
      endAxis: r.axis,
      endDir: dir,
      endLane: lane,
      endAlong: along,
    };
    appendStraight(car.path, r.road, r.axis, along, along + dir * 8, dir, across, TRAFFIC_SPEED[r.road.kind], false);
    car.endAlong = along + dir * 8;
    extendPath(car, rng, 7);
    if (car.path.length > 3) return car;
  }
  // Fallback: a car on the avenue heading south.
  const v = VROADS[2]!;
  const car: TrafficCar = {
    id, path: [], idx: 0, x: v.pos - 2.15, z: -40, heading: 0, speed: 8, slow: 0, color,
    hScale: 1, lScale: 1, endRoad: v, endAxis: 'z', endDir: -1, endLane: 0, endAlong: -40,
  };
  extendPath(car, rng, 7);
  return car;
}

export function createTraffic(
  scene: THREE.Scene,
  tex: GameTextures,
  opts: { count: number; parked: number; seed?: number },
): TrafficSystem {
  let seed = (opts.seed ?? 99) >>> 0;
  const rng = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const cars: TrafficCar[] = [];
  for (let i = 0; i < opts.count; i++) cars.push(makeTrafficCar(i, rng, CAR_COLORS[i % CAR_COLORS.length]!));

  /* ---------------- Parked cars along the kerbs of cross streets and the ring ---------------- */
  const parked: ParkedCar[] = [];
  const tryPark = (x: number, z: number, heading: number) => {
    for (const p of parked) if (Math.hypot(p.x - x, p.z - z) < 9) return false;
    parked.push({ x, z, heading, color: CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)]!, hScale: 0.92 + rng() * 0.2, lScale: 0.94 + rng() * 0.12 });
    return true;
  };
  for (let guard = 0; guard < 300 && parked.length < opts.parked; guard++) {
    const useRing = rng() < 0.35;
    const r: { road: AnyRoad; axis: 'z' | 'x' } = useRing
      ? rng() < 0.5
        ? { road: VROADS[rng() < 0.5 ? 0 : 4]!, axis: 'z' }
        : { road: HROADS[rng() < 0.5 ? 0 : 6]!, axis: 'x' }
      : { road: HROADS[[1, 3, 5][Math.floor(rng() * 3)]!]!, axis: 'x' };
    const [lo, hi] = roadRange(r);
    const along = lo + 12 + rng() * (hi - lo - 24);
    // Keep clear of junctions.
    const crossings = crossingsFor(r.road, r.axis);
    if (crossings.some((c) => Math.abs(c.pos - along) < c.half + 7)) continue;
    const side = rng() < 0.5 ? 1 : -1;
    const across = side * (r.road.half - (useRing ? 1.6 : 0.95));
    const p = worldPoint(r.road, r.axis, along, across);
    // Left-hand traffic: the kerb on the negative side carries traffic moving in the positive direction.
    let heading: number;
    if (r.axis === 'x') heading = across < 0 ? -Math.PI / 2 : Math.PI / 2;
    else heading = across < 0 ? 0 : Math.PI;
    tryPark(p.x, p.z, heading);
  }

  const geo = makeCarGeometry();
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xffffff, roughness: 0.42, metalness: 0.45, envMapIntensity: 0.75 });
  const nTotal = cars.length + parked.length;
  const mesh = new THREE.InstancedMesh(geo, bodyMat, Math.max(1, nTotal));
  mesh.name = 'traffic-cars';
  mesh.frustumCulled = false;
  mesh.layers.enable(REFLECT_LAYER);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const tmpColor = new THREE.Color();
  cars.forEach((c, i) => {
    tmpColor.setRGB(c.color[0], c.color[1], c.color[2]);
    mesh.setColorAt(i, tmpColor);
  });
  parked.forEach((p, i) => {
    tmpColor.setRGB(p.color[0], p.color[1], p.color[2]);
    mesh.setColorAt(cars.length + i, tmpColor);
  });
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);

  // Parked cars never move, so write their matrices once.
  const dummy = new THREE.Object3D();
  parked.forEach((p, i) => {
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, p.heading, 0);
    dummy.scale.set(1, p.hScale, p.lScale);
    dummy.updateMatrix();
    mesh.setMatrixAt(cars.length + i, dummy.matrix);
  });

  /* ---------------- Head and tail lights as two additive Points clouds ---------------- */
  const nCap = Math.max(1, cars.length);
  const mkLights = (size: number, rgb: RGB, opacity: number) => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(nCap * 3);
    p.fill(9999);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const c = new Float32Array(nCap * 3);
    for (let i = 0; i < nCap; i++) c.set(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.PointsMaterial({
      size, map: tex.glow, vertexColors: true, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false, fog: false,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.layers.enable(REFLECT_LAYER);
    pts.renderOrder = 5;
    scene.add(pts);
    return pts;
  };
  const headLights = mkLights(2.1, [1.35, 1.12, 0.82], 0.95);
  const tailLights = mkLights(1.35, [1.5, 0.16, 0.08], 0.95);

  const ENV: THREE.MeshStandardMaterial[] = [bodyMat];
  let cinematic = true;

  function hitCar(x: number, z: number, r: number) {
    let best: { nx: number; nz: number; pen: number; index: number; id: number; speed: number } | null = null;
    const R = r + 1.22;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!;
      const dx = x - c.x;
      const dz = z - c.z;
      const d = Math.hypot(dx, dz);
      if (d < R) {
        const pen = R - d;
        if (!best || pen > best.pen) {
          const inv = d > 1e-4 ? 1 / d : 0;
          best = { nx: dx * inv, nz: dz * inv, pen, index: i, id: c.id, speed: c.speed };
        }
      }
    }
    return best;
  }

  function hitParked(x: number, z: number, r: number) {
    let best: { nx: number; nz: number; pen: number; index: number } | null = null;
    const R = r + 1.26;
    for (let i = 0; i < parked.length; i++) {
      const c = parked[i]!;
      // Parked cars are long: test against their oriented box with a circle approximation stretched along the car.
      const ca = Math.cos(c.heading);
      const sa = Math.sin(c.heading);
      const dx = x - c.x;
      const dz = z - c.z;
      const lx = dx * ca - dz * sa;
      const lz = dx * sa + dz * ca;
      const cx = Math.max(-0.95, Math.min(0.95, lx));
      const cz = Math.max(-2.15, Math.min(2.15, lz));
      const ddx = lx - cx;
      const ddz = lz - cz;
      const d = Math.hypot(ddx, ddz);
      if (d < R) {
        const pen = R - d;
        if (!best || pen > best.pen) {
          let nx: number;
          let nz: number;
          if (d > 1e-4) {
            nx = ddx / d;
            nz = ddz / d;
          } else {
            nx = lx > 0 ? 1 : -1;
            nz = 0;
          }
          // Rotate back to world axes.
          const wx = nx * ca + nz * sa;
          const wz = -nx * sa + nz * ca;
          best = { nx: wx, nz: wz, pen, index: i };
        }
      }
    }
    return best;
  }

  function update(dt: number, _time: number, player: TrafficObstacle, playerOnRoad: boolean) {
    const obstacles: TrafficObstacle[] = [];
    for (const c of cars) obstacles.push({ x: c.x, z: c.z, speed: c.speed, heading: c.heading });
    if (playerOnRoad) obstacles.push(player);
    const nObs = obstacles.length;

    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]!;
      c.slow = Math.max(0, c.slow - dt);
      if (c.idx > c.path.length - 12) {
        extendPath(c, rng, 2);
        if (c.idx > 70) {
          c.path.splice(0, 40);
          c.idx -= 40;
        }
      }
      let p = c.path[c.idx];
      if (!p) {
        extendPath(c, rng, 3);
        p = c.path[c.idx];
        if (!p) continue;
      }
      let dx = p.x - c.x;
      let dz = p.z - c.z;
      let dist = Math.hypot(dx, dz);
      while (dist < 2.0 && c.idx < c.path.length - 1) {
        c.idx++;
        p = c.path[c.idx]!;
        dx = p.x - c.x;
        dz = p.z - c.z;
        dist = Math.hypot(dx, dz);
      }
      const desiredHeading = Math.atan2(-dx, -dz);
      const diff = wrapAngle(desiredHeading - c.heading);
      c.heading = wrapAngle(c.heading + diff * Math.min(1, dt * 6.5));

      // Speed: waypoint limit, slower in tight corners, then brake for whatever is ahead.
      let desired = p.lim;
      if (Math.abs(diff) > 0.45) desired *= 0.55;
      if (c.slow > 0) desired = 0;
      const fx = -Math.sin(c.heading);
      const fz = -Math.cos(c.heading);
      const rx = -fz;
      const rz = fx;
      for (let j = 0; j < nObs; j++) {
        if (j === i) continue;
        const o = obstacles[j]!;
        const ox = o.x - c.x;
        const oz = o.z - c.z;
        const fd = ox * fx + oz * fz;
        if (fd < 0.3 || fd > 14) continue;
        const lat = Math.abs(ox * rx + oz * rz);
        if (lat > (o.heading === undefined ? 2.1 : 1.85)) continue;
        // Only follow traffic that points roughly the same way. Crossing traffic
        // would otherwise freeze both cars at a junction in a mutual stand-off.
        if (o.heading !== undefined && -fz * Math.sin(o.heading) - fx * Math.cos(o.heading) < 0.45) continue;
        if (fd < 5.6) desired = Math.min(desired, 0);
        else desired = Math.min(desired, Math.max(0, (fd - 5.2) * 2.2));
        if (o.speed > 1 && fd > 5.6) desired = Math.min(desired, Math.max(3.0, o.speed * 0.92 + (fd - 5.6) * 0.8));
      }
      const accel = desired > c.speed ? 4.6 : 11;
      c.speed = approachNum(c.speed, desired, accel * dt);
      c.x += fx * c.speed * dt;
      c.z += fz * c.speed * dt;

      // Write the instance matrix.
      dummy.position.set(c.x, 0, c.z);
      dummy.rotation.set(0, c.heading, 0);
      dummy.scale.set(1, c.hScale, c.lScale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      const hp = headLights.geometry.getAttribute('position') as THREE.BufferAttribute;
      const tp = tailLights.geometry.getAttribute('position') as THREE.BufferAttribute;
      hp.setXYZ(i, c.x + fx * 2.2, 0.68, c.z + fz * 2.2);
      tp.setXYZ(i, c.x - fx * 2.2, 0.74, c.z - fz * 2.2);
    }
    mesh.instanceMatrix.needsUpdate = true;
    (headLights.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (tailLights.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  // Initial matrices so that cars are in place before the first update tick.
  cars.forEach((c, i) => {
    dummy.position.set(c.x, 0, c.z);
    dummy.rotation.set(0, c.heading, 0);
    dummy.scale.set(1, c.hScale, c.lScale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;

  const system: TrafficSystem = {
    cars,
    parked,
    carCount: cars.length,
    update,
    hitCar,
    hitParked,
    pathOf(index: number) {
      const c = cars[Math.max(0, Math.min(cars.length - 1, index))]!;
      return {
        idx: c.idx, len: c.path.length, x: +c.x.toFixed(2), z: +c.z.toFixed(2), heading: +c.heading.toFixed(3),
        next: c.path.slice(c.idx, c.idx + 10).map((p) => ({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), lim: p.lim })),
        end: { axis: c.endAxis, dir: c.endDir, lane: c.endLane, road: c.endRoad.id },
      };
    },
    applyEnvMap(env: THREE.Texture) {
      for (const m of ENV) {
        m.envMap = env;
        m.needsUpdate = true;
      }
    },
    setCinematic(on: boolean) {
      cinematic = on;
      void cinematic;
    },
    setVisible(on: boolean) {
      mesh.visible = on;
      headLights.visible = on;
      tailLights.visible = on;
    },
    maskedGlow: headLights,
    lights: { head: headLights, tail: tailLights },
    debug() {
      return cars.map((c) => ({ x: +c.x.toFixed(2), z: +c.z.toFixed(2), speed: +c.speed.toFixed(2), heading: +c.heading.toFixed(3) }));
    },
  };
  return system;
}
