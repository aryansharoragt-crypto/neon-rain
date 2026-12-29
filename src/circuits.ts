import * as THREE from 'three';
import { buildCircuitWorld } from './circuitsWorld';

/* ------------------------------------------------------------------ */
/* Real race circuits: Monza, Spa-Francorchamps, Silverstone and      */
/* Interlagos. Each one is its own daylight world far outside the city */
/* and the Alpine Pass: a closed spline layout, its own tarmac, kerbs, */
/* run-off areas, barriers, grandstands, trees, hills and sky.         */
/* Everything is low-poly, vertex-coloured (sun baked, no lights) and  */
/* merged into a few draws, so it stays cheap on weak machines.        */
/* The world is built lazily, only when the car races on it.           */
/* ------------------------------------------------------------------ */

export type CircuitId = 'monza' | 'spa' | 'silverstone' | 'interlagos';

interface Look {
  skyTop: string;
  skyMid: string;
  skyLow: string;
  cloud: string;
  cloudAlpha: number;
  haze: [number, number, number]; // linear far colour
  sunDir: [number, number, number];
  lSky: [number, number, number];
  lGnd: [number, number, number];
  lSun: [number, number, number];
  sun: boolean;
  grass: number[];
  gravel: number[];
  tarmac: number;
  kerbA: number;
  kerbB: number;
  wall: number;
  wallTop: number;
  tree: number[];
  type: 'poplar' | 'pine' | 'round';
  hill: number;
  hillHaze: number;
  concrete: number;
  roof: number;
  seat: number[];
  accent: number;
  groundBase: string;
  groundStripe: string;
  groundPatch: string;
}

export interface CircuitDef {
  id: CircuitId;
  name: string;
  full: string;
  country: string;
  blurb: string;
  tag: 'EASY' | 'MEDIUM' | 'HARD';
  laps: number;
  length: number; // metres, real lap length
  half: number; // track half width
  runoff: number; // run-off width beyond the track edge (to the barrier)
  origin: [number, number]; // world position of local (0, 0)
  ctrl: [number, number][]; // local control points, start/finish first, in driving order
  trees: number;
  stands: number; // corner grandstands
  look: Look;
}

const MONZA_LOOK: Look = {
  skyTop: '#2d6ecf', skyMid: '#74a8e4', skyLow: '#c6ddf2', cloud: '236,242,250', cloudAlpha: 0.92,
  haze: [0.66, 0.76, 0.88],
  sunDir: [-0.42, 0.72, -0.55],
  lSky: [0.56, 0.63, 0.74], lGnd: [0.48, 0.53, 0.52], lSun: [1.0, 0.93, 0.8],
  sun: true,
  grass: [0x4e8a34, 0x5a9740, 0x447c2e], gravel: [0xcdb98a, 0xc2ad7c], tarmac: 0x3b3f45,
  kerbA: 0xc8322a, kerbB: 0xf2f2f2, wall: 0xd4d7da, wallTop: 0xd23a2a,
  tree: [0x2f6b2c, 0x3a7a33, 0x275c27], type: 'poplar', hill: 0x6f8f62, hillHaze: 0.45,
  concrete: 0xcfd2d6, roof: 0xe8ecef, seat: [0xd23a2a, 0xf2f2f2, 0x2a4f8f], accent: 0xc0221c,
  groundBase: '#4e8a34', groundStripe: '#5a9740', groundPatch: '#437a2c',
};

const SPA_LOOK: Look = {
  skyTop: '#5f7ea8', skyMid: '#9db6d2', skyLow: '#d6e0ea', cloud: '232,238,244', cloudAlpha: 0.85,
  haze: [0.72, 0.78, 0.84],
  sunDir: [0.38, 0.55, 0.5],
  lSky: [0.58, 0.63, 0.68], lGnd: [0.42, 0.47, 0.44], lSun: [0.9, 0.86, 0.76],
  sun: false,
  grass: [0x3d7838, 0x46843f, 0x336a31], gravel: [0xb9a98a, 0xad9e80], tarmac: 0x393d43,
  kerbA: 0xc42e26, kerbB: 0xeef0f0, wall: 0xb9c2ca, wallTop: 0x2f5fbf,
  tree: [0x1f4a2e, 0x265836, 0x1a4028], type: 'pine', hill: 0x33543f, hillHaze: 0.42,
  concrete: 0xc6cbd0, roof: 0xdde3e8, seat: [0xd8b81e, 0xc42e26, 0x2f5fbf], accent: 0x2f5fbf,
  groundBase: '#3d7838', groundStripe: '#46843f', groundPatch: '#336a31',
};

const SILVERSTONE_LOOK: Look = {
  skyTop: '#6f93c2', skyMid: '#a8c2de', skyLow: '#dde6ef', cloud: '240,244,248', cloudAlpha: 0.95,
  haze: [0.76, 0.81, 0.87],
  sunDir: [-0.5, 0.6, 0.42],
  lSky: [0.6, 0.65, 0.72], lGnd: [0.48, 0.52, 0.47], lSun: [0.95, 0.92, 0.85],
  sun: false,
  grass: [0x5c9a48, 0x67a552, 0x528e40], gravel: [0xc8b58e, 0xbea982], tarmac: 0x40444a,
  kerbA: 0xc9302a, kerbB: 0xf0f2f2, wall: 0xc8ccd0, wallTop: 0xe0e4e8,
  tree: [0x3f7d3a, 0x4a8a42, 0x366f33], type: 'round', hill: 0x6f8f6a, hillHaze: 0.5,
  concrete: 0xd2d6da, roof: 0xedf0f3, seat: [0x2a4f8f, 0xd23a2a, 0xf2f2f2], accent: 0x1f4fa0,
  groundBase: '#5c9a48', groundStripe: '#67a552', groundPatch: '#528e40',
};

const INTERLAGOS_LOOK: Look = {
  skyTop: '#3a78c8', skyMid: '#8fb8e6', skyLow: '#f0d9b8', cloud: '255,244,228', cloudAlpha: 0.8,
  haze: [0.86, 0.82, 0.74],
  sunDir: [0.5, 0.62, 0.45],
  lSky: [0.62, 0.64, 0.66], lGnd: [0.5, 0.5, 0.44], lSun: [1.0, 0.88, 0.68],
  sun: true,
  grass: [0x6a8f3a, 0x779c42, 0x5d8132], gravel: [0xd8c090, 0xcdb482], tarmac: 0x44464c,
  kerbA: 0xd23a2a, kerbB: 0xf4f4f4, wall: 0xdcdcdc, wallTop: 0xd8402a,
  tree: [0x3c7a34, 0x488a3c, 0x33692e], type: 'round', hill: 0x8f8a6a, hillHaze: 0.5,
  concrete: 0xd8d5d0, roof: 0xf0ece6, seat: [0x1f8f4f, 0xf0c81e, 0x2a4f8f], accent: 0x1f8f4f,
  groundBase: '#6a8f3a', groundStripe: '#779c42', groundPatch: '#5d8132',
};

/** The circuits: real layouts (clockwise unless noted), real lap lengths. */
export const CIRCUITS: CircuitDef[] = [
  {
    id: 'monza',
    name: 'MONZA',
    full: 'AUTODROMO NAZIONALE MONZA',
    country: 'ITALY',
    blurb: 'LONG STRAIGHTS, RETTIFILO & ASCARI CHICANES, LESMO, PARABOLICA',
    tag: 'MEDIUM',
    laps: 2,
    length: 5793,
    half: 7.2,
    runoff: 15,
    origin: [5200, 0],
    trees: 620,
    stands: 5,
    look: MONZA_LOOK,
    ctrl: [
      [-100, -240], [100, -240], [300, -240], [452, -240],
      // Variante del Rettifilo (right-left chicane)
      [500, -238], [522, -216], [520, -188], [546, -170], [586, -166],
      // Curva Grande (long right sweeper)
      [632, -158], [674, -124], [702, -74], [708, -14], [694, 42], [664, 86],
      // Variante della Roggia (left-right)
      [636, 116], [598, 122], [562, 136], [548, 160], [568, 184], [600, 196],
      // Lesmo 1 and Lesmo 2 (rights)
      [636, 228], [644, 278], [622, 322], [572, 348], [512, 350],
      [454, 374], [410, 408], [354, 432], [286, 442],
      // Serraglio straight
      [160, 446], [-40, 446], [-210, 446],
      // Variante Ascari (left-right-left)
      [-278, 442], [-320, 418], [-310, 392], [-334, 370], [-376, 368],
      [-430, 372], [-500, 352], [-570, 310], [-628, 250],
      // Curva Parabolica (long right onto the main straight)
      [-664, 180], [-674, 104], [-654, 30], [-620, -36], [-604, -110], [-598, -172], [-588, -206], [-558, -232], [-512, -240],
      [-340, -240],
    ],
  },
  {
    id: 'spa',
    name: 'SPA',
    full: 'CIRCUIT DE SPA-FRANCORCHAMPS',
    country: 'BELGIUM',
    blurb: 'LA SOURCE, EAU ROUGE, KEMMEL STRAIGHT, POUNON, BLANCHIMONT',
    tag: 'HARD',
    laps: 1,
    length: 7004,
    half: 7.2,
    runoff: 17,
    origin: [9200, 0],
    trees: 1100,
    stands: 5,
    look: SPA_LOOK,
    ctrl: [
      // start/finish straight (north along the west side)
      [-480, -10], [-480, -44], [-480, -84],
      // La Source hairpin (right)
      [-470, -120], [-442, -140], [-410, -128], [-402, -88],
      // downhill to Eau Rouge (left) and Raidillon (right)
      [-420, -34], [-416, 16], [-386, 54],
      [-338, 74], [-288, 62], [-242, 30],
      // Kemmel straight (east)
      [-180, 14], [-40, 10], [140, 6], [330, 0],
      // Les Combes (right-left)
      [420, -2], [468, 8], [478, 40], [498, 64],
      // Malmedy, downhill south-east
      [544, 76], [584, 104], [602, 150],
      // Rivage (left) heading west
      [592, 204], [554, 240], [506, 246],
      // Pouhon (double left)
      [458, 262], [438, 306], [458, 354], [502, 372],
      // Fagnes and Campus
      [530, 408], [518, 456], [476, 482],
      // Stavelot (right) heading west
      [426, 502], [376, 512], [326, 502],
      [262, 480], [180, 458], [60, 450], [-80, 444],
      // run down to Blanchimont
      [-190, 440], [-290, 424], [-370, 396],
      // Blanchimont (fast left) up the west side
      [-432, 350], [-482, 300], [-528, 248],
      [-558, 190], [-562, 126], [-556, 84],
      // Bus Stop chicane (right-left) onto the straight
      [-548, 48], [-564, 22], [-552, -6], [-522, -6], [-496, 6],
    ],
  },
  {
    id: 'silverstone',
    name: 'SILVERSTONE',
    full: 'SILVERSTONE CIRCUIT',
    country: 'UNITED KINGDOM',
    blurb: 'ABBEY, VILLAGE HOOK, COPSE, MAGGOTTS-BECKETTS ESSES, HANGAR STRAIGHT',
    tag: 'MEDIUM',
    laps: 2,
    length: 5891,
    half: 7.4,
    runoff: 16,
    origin: [5200, 7600],
    trees: 420,
    stands: 5,
    look: SILVERSTONE_LOOK,
    ctrl: [
      // start/finish straight (west along the south side)
      [560, 330], [340, 330], [120, 330], [-80, 330],
      // Abbey (right) into Farm (left), heading north
      [-150, 322], [-200, 294], [-228, 248],
      [-242, 200], [-270, 158],
      // Village right hairpin bulb, then Aintree left, heading north again
      [-310, 136], [-356, 134], [-394, 112], [-404, 74], [-380, 44], [-336, 46],
      [-292, 40], [-264, 18], [-258, -18],
      // Wellington straight heading north-east, then the top sweep (Brooklands, Luffield)
      [-250, -64], [-226, -108], [-180, -142], [-110, -160], [-20, -164],
      // Woodcote, Copse and the Maggotts-Becketts-Chapel esses
      [56, -152], [110, -126], [156, -112], [198, -132],
      [244, -150], [286, -130], [310, -92],
      // Hangar straight heading south-east
      [352, -58], [420, -30], [500, 4], [580, 46],
      // Stowe (right), Vale (right), Club (left) back onto the pit straight
      [636, 84], [676, 128], [688, 176], [672, 222],
      [630, 246], [600, 270], [612, 304], [600, 336],
    ],
  },
  {
    id: 'interlagos',
    name: 'INTERLAGOS',
    full: 'AUTODROMO JOSÉ CARLOS PACE',
    country: 'BRAZIL',
    blurb: 'SENNA S, RETA OPOSTA, DESCIDA DO LAGO, MERGULHO, JUNÇÃO',
    tag: 'EASY',
    laps: 2,
    length: 4309,
    half: 7.2,
    runoff: 14,
    origin: [9200, 7600],
    trees: 360,
    stands: 5,
    look: INTERLAGOS_LOOK,
    // Anti-clockwise: S/F straight heading north along the west, Senna S (left-right), Curva do Sol (left),
    // Reta Oposta (south), Descida do Lago, Ferradura (right hairpin), Pinheirinho, Mergulho, Junção (left).
    ctrl: [
      [-360, 60], [-358, 0], [-348, -50],
      // Senna S (left-right)
      [-330, -96], [-298, -122], [-264, -112], [-244, -78],
      // Curva do Sol (long left) heading east
      [-216, -38], [-176, -8], [-118, 8], [-40, 10],
      // Reta Oposta (long straight east)
      [60, 10], [160, 6], [260, 2],
      // Descida do Lago heading south, Ferradura (right hairpin)
      [330, 10], [390, 40], [430, 90], [446, 146], [438, 200],
      [406, 242], [356, 260], [306, 246], [282, 206], [280, 160],
      // Pinheirinho, Mergulho and Juncao (left), back west along the bottom
      [280, 120], [252, 98], [206, 92], [150, 104],
      [80, 114], [0, 118], [-100, 114], [-200, 116],
      // back up to the pit straight
      [-280, 120], [-330, 112], [-354, 92],
    ],
  },
];

export function circuitDef(id: CircuitId): CircuitDef {
  return CIRCUITS.find((c) => c.id === id) ?? CIRCUITS[0]!;
}

export function isCircuitId(v: unknown): v is CircuitId {
  return v === 'monza' || v === 'spa' || v === 'silverstone' || v === 'interlagos';
}

/* ---------------- Path: closed spline, real length, world coordinates ---------------- */

interface V2 {
  x: number;
  z: number;
}

export interface PathData {
  pts: V2[]; // world coordinates, one point every ~2.5 m, closed loop
  dirs: V2[];
  curv: number[]; // signed 1/m, positive = right turn
  len: number;
  step: number;
  bbox: { x0: number; x1: number; z0: number; z1: number };
}

function buildPath(def: CircuitDef): PathData {
  const raw: V2[] = [];
  const c = def.ctrl;
  const n = c.length;
  for (let i = 0; i < n; i++) {
    const p0 = c[(i - 1 + n) % n]!;
    const p1 = c[i]!;
    const p2 = c[(i + 1) % n]!;
    const p3 = c[(i + 2) % n]!;
    const steps = Math.max(3, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 4));
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      raw.push({
        x: 0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        z: 0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
  const rawLen: number[] = [0];
  for (let i = 1; i <= raw.length; i++) {
    const a = raw[i - 1]!;
    const b = raw[i % raw.length]!;
    rawLen.push(rawLen[i - 1]! + Math.hypot(b.x - a.x, b.z - a.z));
  }
  const L0 = rawLen[raw.length]!;
  const f = def.length / L0;
  const spacing = 2.5;
  const m = Math.max(16, Math.round(def.length / spacing));
  const step = def.length / m;
  const pts: V2[] = [];
  let seg = 0;
  for (let i = 0; i < m; i++) {
    const d = (i / m) * L0;
    while (seg < raw.length - 1 && rawLen[seg + 1]! < d) seg++;
    const a = raw[seg]!;
    const b = raw[(seg + 1) % raw.length]!;
    const l0 = rawLen[seg]!;
    const l1 = rawLen[seg + 1]!;
    const t = l1 > l0 ? (d - l0) / (l1 - l0) : 0;
    pts.push({ x: (a.x + (b.x - a.x) * t) * f + def.origin[0], z: (a.z + (b.z - a.z) * t) * f + def.origin[1] });
  }
  const dirs: V2[] = [];
  for (let i = 0; i < m; i++) {
    const a = pts[(i - 1 + m) % m]!;
    const b = pts[(i + 1) % m]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l = Math.hypot(dx, dz) || 1;
    dirs.push({ x: dx / l, z: dz / l });
  }
  const curv: number[] = [];
  const k = 3;
  for (let i = 0; i < m; i++) {
    const va = dirs[(i - k + m) % m]!;
    const vb = dirs[(i + k) % m]!;
    const ang = Math.atan2(va.x * vb.z - va.z * vb.x, va.x * vb.x + va.z * vb.z);
    curv.push(ang / (2 * k * step));
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const p of pts) {
    if (p.x < x0) x0 = p.x;
    if (p.x > x1) x1 = p.x;
    if (p.z < z0) z0 = p.z;
    if (p.z > z1) z1 = p.z;
  }
  return { pts, dirs, curv, len: def.length, step, bbox: { x0, x1, z0, z1 } };
}

const PATHS = new Map<CircuitId, PathData>();
function pathOf(id: CircuitId): PathData {
  let p = PATHS.get(id);
  if (!p) {
    p = buildPath(circuitDef(id));
    PATHS.set(id, p);
  }
  return p;
}

interface Nearest {
  i: number;
  dist: number;
  lat: number; // positive is right of the driving direction
  qx: number;
  qz: number;
  tx: number;
  tz: number;
}

export function nearestOn(p: PathData, x: number, z: number): Nearest | null {
  if (x < p.bbox.x0 - 160 || x > p.bbox.x1 + 160 || z < p.bbox.z0 - 160 || z > p.bbox.z1 + 160) return null;
  const P = p.pts;
  const m = P.length;
  let bi = 0;
  let bd = Infinity;
  for (let i = 0; i < m; i += 6) {
    const q = P[i]!;
    const d = (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z);
    if (d < bd) {
      bd = d;
      bi = i;
    }
  }
  let best = bi;
  let bestD = bd;
  for (let o = -6; o <= 6; o++) {
    const i = (bi + o + m) % m;
    const q = P[i]!;
    const d = (q.x - x) * (q.x - x) + (q.z - z) * (q.z - z);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  let dist = Math.sqrt(bestD);
  let qx = P[best]!.x;
  let qz = P[best]!.z;
  let tx = 1;
  let tz = 0;
  for (const s of [(best - 1 + m) % m, best]) {
    const a = P[s]!;
    const b = P[(s + 1) % m]!;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
    const cx = a.x + dx * t;
    const cz = a.z + dz * t;
    const d = Math.hypot(x - cx, z - cz);
    if (d < dist) {
      dist = d;
      qx = cx;
      qz = cz;
      const l = Math.sqrt(l2);
      tx = dx / l;
      tz = dz / l;
    }
  }
  return { i: best, dist, lat: tx * (z - qz) - tz * (x - qx), qx, qz, tx, tz };
}

/** Full path data of a circuit (points, directions, curvature, bounding box). */
export function circuitPath(id: CircuitId): PathData {
  return pathOf(id);
}

/** World route of a circuit, one point every ~2.5 m, closed loop (start/finish first). */
export function circuitPts(id: CircuitId): { x: number; z: number }[] {
  return pathOf(id).pts;
}

/** The circuit zone under a world point, or null. */
export function circuitZoneAt(x: number, z: number): CircuitId | null {
  for (const def of CIRCUITS) {
    const p = pathOf(def.id);
    if (x >= p.bbox.x0 - 140 && x <= p.bbox.x1 + 140 && z >= p.bbox.z0 - 140 && z <= p.bbox.z1 + 140) return def.id;
  }
  return null;
}

/** Circuit barrier wall: push back when the car leaves the track and its run-off. */
export function circuitWall(x: number, z: number): { nx: number; nz: number; pen: number } | null {
  const id = circuitZoneAt(x, z);
  if (!id) return null;
  const def = circuitDef(id);
  const n = nearestOn(pathOf(id), x, z);
  if (!n) return null;
  const lim = def.half + def.runoff - 1.35;
  if (Math.abs(n.lat) <= lim) return null;
  const s = n.lat < 0 ? -1 : 1;
  return { nx: n.tz * s, nz: -n.tx * s, pen: Math.abs(n.lat) - lim };
}

/* ---------------- World state (built lazily, one world per circuit) ---------------- */

export interface CircuitWorld {
  def: CircuitDef;
  group: THREE.Group;
  sky: THREE.Mesh;
  sun: THREE.Sprite | null;
  built: boolean;
}

const WORLDS = new Map<CircuitId, CircuitWorld>();
let active: CircuitId | null = null;
let activeWorld: CircuitWorld | null = null;

/** The circuit the camera is in right now (the city and Alpine are hidden then), or null. */
export function circuitActive(): CircuitId | null {
  return active;
}

function mkWorld(id: CircuitId, scene: THREE.Scene): CircuitWorld {
  const group = new THREE.Group();
  group.name = `circuit-${id}`;
  group.visible = false;
  scene.add(group);
  const w: CircuitWorld = { def: circuitDef(id), group, sky: null as unknown as THREE.Mesh, sun: null, built: false };
  WORLDS.set(id, w);
  return w;
}

/** Build a circuit world (idempotent). Heavy: call it before the race needs it. */
export function ensureCircuit(id: CircuitId, scene: THREE.Scene): void {
  let w = WORLDS.get(id);
  if (!w) w = mkWorld(id, scene);
  if (w.built) return;
  w.built = true;
  buildCircuitWorld(w);
}

/** Per-frame: show the circuit the camera is in, move its sky with the camera. */
export function circuitFrame(_dt: number, _time: number, camera: THREE.Camera): void {
  const cam = camera.position;
  const id = circuitZoneAt(cam.x, cam.z);
  if (id !== active) {
    active = id;
    activeWorld = id ? (WORLDS.get(id) ?? null) : null;
    for (const w of WORLDS.values()) w.group.visible = w.def.id === id;
    document.body.classList.toggle('circuit-day', id !== null);
  }
  const w = activeWorld;
  if (!w) return;
  w.sky.position.copy(cam);
  if (w.sun) {
    // Sun sprite sits in the look's sun direction, far out, and follows the camera.
    const sd = w.def.look.sunDir;
    const l = Math.hypot(sd[0], sd[1], sd[2]) || 1;
    w.sun.position.set(cam.x + (sd[0] / l) * 460, cam.y + (sd[1] / l) * 460, cam.z + (sd[2] / l) * 460);
  }
}

/** Debug: state of the circuit worlds for checks. */
export function circuitDebug(): unknown {
  return {
    active,
    built: [...WORLDS.values()].filter((w) => w.built).map((w) => w.def.id),
    defs: CIRCUITS.map((d) => ({ id: d.id, name: d.name, len: d.length, origin: d.origin })),
  };
}
