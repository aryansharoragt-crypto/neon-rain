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
/** A circuit has two layouts: the full lap and a short lap that keeps the best real corners. */
export type CircuitLayout = 'full' | 'short';

export interface ShortLayout {
  length: number; // metres of the shortened loop
  laps: number; // laps in a short-lap race
  blurb: string; // setup card line: the corners this short lap keeps
  keeps: string; // corner names kept, for the setup note
  drops: string; // corner names left out, for the setup note
  ctrl: [number, number][]; // control points, start/finish first, in driving order
}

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
    blurb: 'RETTIFILO & ASCARI CHICANES, LESMO, SERRAGLIO, PARABOLICA',
    tag: 'MEDIUM',
    laps: 3,
    length: 1650,
    half: 7.2,
    runoff: 15,
    origin: [5200, 0],
    trees: 520,
    stands: 5,
    look: MONZA_LOOK,
    ctrl: [
      // main straight, start/finish at ctrl[0] (heading east)
      [-40, -160], [60, -160], [150, -160],
      // Variante del Rettifilo (right-left chicane)
      [170, -160], [192, -154], [202, -140], [204, -124], [216, -112], [236, -108],
      // Curva Grande (long right sweeper)
      [260, -98], [284, -76], [295, -42], [298, -6], [290, 28],
      // Variante della Roggia (left-right)
      [268, 46], [246, 52], [236, 68], [246, 88], [270, 95],
      // Lesmo 1 and Lesmo 2 (rights)
      [292, 112], [304, 138], [292, 164], [262, 178], [222, 182],
      // Serraglio straight
      [160, 184], [70, 186], [-10, 186],
      // Variante Ascari (left-right-left)
      [-40, 184], [-62, 164], [-50, 138], [-70, 118], [-102, 110], [-136, 122],
      // Curva Parabolica (long right onto the main straight)
      [-170, 124], [-202, 102], [-218, 66], [-222, 22], [-210, -30],
      [-184, -78], [-148, -112], [-108, -140], [-62, -157],
    ],
  },
  {
    id: 'spa',
    name: 'SPA',
    full: 'CIRCUIT DE SPA-FRANCORCHAMPS',
    country: 'BELGIUM',
    blurb: 'LA SOURCE, EAU ROUGE, KEMMEL, POUNON, STAVELOT, BUS STOP',
    tag: 'HARD',
    laps: 2,
    length: 2350,
    half: 7.2,
    runoff: 17,
    origin: [9200, 0],
    trees: 900,
    stands: 5,
    look: SPA_LOOK,
    ctrl: [
      // start/finish straight (north along the west side)
      [-430, 60], [-430, 0],
      // La Source hairpin (right)
      [-434, -44], [-428, -74], [-404, -92], [-378, -80], [-364, -52],
      // downhill to Eau Rouge (left) and Raidillon (right)
      [-344, -20], [-314, -2], [-304, 22], [-306, 44], [-282, 54],
      // Kemmel straight (east)
      [-200, 54], [-80, 50], [40, 42], [120, 36],
      // Les Combes (right-left)
      [164, 28], [194, 34], [202, 58], [226, 70],
      // Malmedy, downhill south-east
      [252, 94], [282, 118], [296, 150],
      // Rivage (left) heading west
      [278, 178], [244, 186],
      // Pouhon (double left)
      [206, 194], [178, 216], [166, 246], [176, 276], [204, 292],
      // Fagnes
      [244, 300], [280, 314],
      // Stavelot (right) heading west
      [308, 338], [304, 370], [276, 390], [240, 390],
      [170, 378], [90, 358], [10, 328], [-70, 294], [-150, 252], [-230, 208], [-310, 170],
      // Blanchimont (fast left) and the Bus Stop chicane onto the straight
      [-356, 176], [-396, 180], [-426, 170], [-438, 148], [-414, 128], [-418, 106], [-438, 92],
    ],
  },
  {
    id: 'silverstone',
    name: 'SILVERSTONE',
    full: 'SILVERSTONE CIRCUIT',
    country: 'UNITED KINGDOM',
    blurb: 'ABBEY, VILLAGE, WELLINGTON, MAGGOTTS-BECKETTS, HANGAR, STOWE',
    tag: 'MEDIUM',
    laps: 3,
    length: 1750,
    half: 7.4,
    runoff: 16,
    origin: [5200, 7600],
    trees: 380,
    stands: 5,
    look: SILVERSTONE_LOOK,
    ctrl: [
      // start/finish straight (west along the south side)
      [60, 150], [-20, 150], [-100, 150], [-152, 148],
      // Abbey (right) into Farm (left), heading north
      [-186, 138], [-212, 116], [-224, 86], [-230, 58], [-256, 40],
      // Village right bulb, then Aintree left, heading north-east
      [-288, 36], [-316, 26], [-334, 2], [-330, -24], [-304, -38], [-272, -34], [-248, -24],
      // Wellington straight, then the top sweep (Brooklands)
      [-228, -42], [-212, -72], [-190, -104], [-160, -134], [-126, -154], [-86, -160],
      // Copse and the Maggotts-Becketts-Chapel esses
      [-46, -152], [-10, -140], [30, -148], [70, -164], [112, -158], [150, -138], [178, -106],
      // Hangar straight heading south-east
      [216, -76], [270, -48], [322, -18],
      // Stowe (right), Vale (right), Club (left) back onto the pit straight
      [360, 12], [382, 44], [378, 80], [346, 102], [306, 108],
      [266, 118], [228, 132], [196, 144], [168, 150],
    ],
  },
  {
    id: 'interlagos',
    name: 'INTERLAGOS',
    full: 'AUTODROMO JOSÉ CARLOS PACE',
    country: 'BRAZIL',
    blurb: 'SENNA S, CURVA DO SOL, RETA OPOSTA, FERRADURA, JUNÇÃO',
    tag: 'EASY',
    laps: 3,
    length: 2150,
    half: 7.2,
    runoff: 14,
    origin: [9200, 7600],
    trees: 320,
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

/* ------------------------------------------------------------------ */
/* Short layouts: a shortened loop in the same circuit area that keeps  */
/* real corners of the full lap (same control points), one long straight */
/* and at least two tight corners where the clean-corner boost can fire. */
/* Each loop closes with a new link road, so it never uses missing tarmac.*/
/* ------------------------------------------------------------------ */
export const SHORT_LAYOUTS: Record<CircuitId, ShortLayout> = {
  monza: {
    length: 1375,
    laps: 2,
    blurb: 'RETTIFILO, CURVA GRANDE, ROGGIA, LESMO 1 & 2, NEW BACK STRAIGHT & FINAL LEFT',
    keeps: 'Variante del Rettifilo, Curva Grande, Variante della Roggia, Lesmo 1, Lesmo 2',
    drops: 'Serraglio, Variante Ascari, Curva Parabolica',
    ctrl: [
      [-40, -160], [60, -160], [150, -160],
      // Variante del Rettifilo (right-left chicane)
      [170, -160], [192, -154], [202, -140], [204, -124], [216, -112], [236, -108],
      // Curva Grande (long right sweeper)
      [260, -98], [284, -76], [295, -42], [298, -6], [290, 28],
      // Variante della Roggia (left-right)
      [268, 46], [246, 52], [236, 68], [246, 88], [270, 95],
      // Lesmo 1 and Lesmo 2 (rights)
      [292, 112], [304, 138], [292, 164], [262, 178],
      // New back straight from Lesmo 2 to a new final left onto the main straight
      [232, 172], [170, 130], [100, 78], [30, 24], [-40, -30], [-98, -76], [-130, -112],
      [-138, -140], [-118, -158], [-82, -163],
    ],
  },
  spa: {
    length: 1835,
    laps: 2,
    blurb: 'LA SOURCE, EAU ROUGE, RAIDILLON, KEMMEL, LES COMBES, NEW HAIRPIN, BUS STOP',
    keeps: 'La Source, Eau Rouge, Raidillon, Kemmel straight, Les Combes, Bus Stop',
    drops: 'Malmedy, Rivage, Pouhon, Fagnes, Stavelot, Blanchimont',
    ctrl: [
      // start/finish straight (north along the west side)
      [-430, 60], [-430, 0],
      // La Source hairpin (right)
      [-434, -44], [-428, -74], [-404, -92], [-378, -80], [-364, -52],
      // downhill to Eau Rouge (left) and Raidillon (right)
      [-344, -20], [-314, -2], [-304, 22], [-306, 44], [-282, 54],
      // Kemmel straight (east)
      [-200, 54], [-80, 50], [40, 42], [120, 36],
      // Les Combes (right-left)
      [164, 28], [194, 34], [202, 58], [226, 70],
      // New hairpin at the end of Kemmel, then the new return straight west
      [248, 84], [262, 110], [255, 138], [232, 156],
      [170, 162], [80, 164], [-20, 166], [-120, 168], [-220, 170], [-310, 170],
      // Bus Stop chicane onto the start straight
      [-356, 176], [-396, 180], [-426, 170], [-438, 148], [-414, 128], [-418, 106], [-438, 92],
    ],
  },
  silverstone: {
    length: 1504,
    laps: 2,
    blurb: 'ABBEY, FARM, VILLAGE, AINTREE, COPSE, MAGGOTTS-BECKETTS-CHAPEL, NEW FINAL RIGHT',
    keeps: 'Abbey, Farm, Village, Aintree, Copse, Maggotts, Becketts, Chapel',
    drops: 'Wellington straight, Brooklands, Hangar straight, Stowe, Vale, Club (a new slow final right takes its place)',
    ctrl: [
      // start/finish straight (west along the south side)
      [60, 150], [-20, 150], [-100, 150], [-152, 148],
      // Abbey (right) into Farm (left), heading north
      [-186, 138], [-212, 116], [-224, 86], [-230, 58], [-256, 40],
      // Village right bulb, then Aintree left (a slow arc), heading north
      [-288, 36], [-316, 26], [-334, 2], [-330, -24], [-304, -38],
      [-280, -40], [-254, -40], [-244.8, -41.8], [-237, -47], [-231.8, -54.8], [-230, -64],
      // New link north to the top sweep (in place of Wellington and Brooklands)
      [-226, -92], [-212, -114], [-190, -128], [-160, -134],
      // Top sweep into Copse and the Maggotts-Becketts-Chapel esses
      [-126, -154], [-86, -160],
      [-46, -152], [-10, -140], [30, -148], [70, -164], [112, -158], [150, -138], [178, -106],
      // New east sweep into a new slow final right onto the pit straight (in place of Hangar, Stowe, Vale, Club)
      [208, -84], [228, -54], [236, -20], [230, 14], [212, 46], [196, 68], [178, 86], [164, 104], [155, 112],
      [150, 128], [148, 137], [143, 144], [136, 148], [128, 150], [100, 150],
    ],
  },
  interlagos: {
    length: 1656,
    laps: 2,
    blurb: 'SENNA S, CURVA DO SOL, RETA OPOSTA, NEW HAIRPIN, PINHEIRINHO, MERGULHO, JUNÇÃO',
    keeps: 'Senna S, Curva do Sol, Reta Oposta, Pinheirinho, Mergulho, Junção',
    drops: 'Descida do Lago, Ferradura',
    ctrl: [
      // start/finish straight heading north along the west, then Senna S (left-right)
      [-360, 60], [-358, 0], [-348, -50],
      [-330, -96], [-298, -122], [-264, -112], [-244, -78],
      // Curva do Sol (long left) heading east
      [-216, -38], [-176, -8], [-118, 8], [-40, 10],
      // Reta Oposta (long straight east)
      [60, 10], [160, 6], [250, 2],
      // New right hairpin at the end of Reta Oposta (in place of Descida do Lago and Ferradura)
      [286, 8], [310, 24], [316, 48], [302, 70], [276, 82], [252, 90],
      // Pinheirinho, Mergulho and Junção (left), back west along the bottom
      [206, 92], [150, 104],
      [80, 114], [0, 118], [-100, 114], [-200, 116],
      // back up to the pit straight
      [-280, 120], [-330, 112], [-354, 92],
    ],
  },
};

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

const PATHS = new Map<string, PathData>();

/** Key of one layout's path data and world (for example 'monza' or 'monza:short'). */
export function layoutKey(id: CircuitId, layout: CircuitLayout = 'full'): string {
  return layout === 'short' ? `${id}:short` : id;
}

/** The definition (path points, length, laps, blurb) of one layout of a circuit. */
function layoutDef(id: CircuitId, layout: CircuitLayout): CircuitDef {
  const base = circuitDef(id);
  if (layout !== 'short') return base;
  const s = SHORT_LAYOUTS[id];
  return { ...base, ctrl: s.ctrl, length: s.length, laps: s.laps, blurb: s.blurb, trees: Math.round(base.trees * 0.62) };
}

/** Lap count, length, blurb and corner names of a layout, for the race setup sheet. */
export function circuitLayoutInfo(
  id: CircuitId,
  layout: CircuitLayout = 'full',
): { id: CircuitId; layout: CircuitLayout; name: string; blurb: string; laps: number; length: number; keeps: string; drops: string } {
  const d = circuitDef(id);
  if (layout !== 'short') return { id, layout: 'full', name: d.name, blurb: d.blurb, laps: d.laps, length: d.length, keeps: d.blurb, drops: '' };
  const s = SHORT_LAYOUTS[id];
  return { id, layout: 'short', name: d.name, blurb: s.blurb, laps: s.laps, length: s.length, keeps: s.keeps, drops: s.drops };
}

// The layout chosen for the current race: the circuit zone, surface and wall checks follow it.
let selectedLayout: CircuitLayout = 'full';

/** Pick the layout the circuit checks use (called when a race is set up). */
export function setCircuitLayout(layout: CircuitLayout): void {
  selectedLayout = layout === 'short' ? 'short' : 'full';
}

/** The layout in use right now: 'full' or 'short'. */
export function circuitLayout(): CircuitLayout {
  return selectedLayout;
}

function pathOf(id: CircuitId, layout: CircuitLayout = selectedLayout): PathData {
  const key = layoutKey(id, layout);
  let p = PATHS.get(key);
  if (!p) {
    p = buildPath(layoutDef(id, layout));
    PATHS.set(key, p);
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

/** Full path data of a circuit layout (points, directions, curvature, bounding box). */
export function circuitPath(id: CircuitId, layout?: CircuitLayout): PathData {
  return pathOf(id, layout);
}

/** World route of a circuit layout, one point every ~2.5 m, closed loop (start/finish first). */
export function circuitPts(id: CircuitId, layout?: CircuitLayout): { x: number; z: number }[] {
  return pathOf(id, layout).pts;
}

/** The circuit zone under a world point, or null. */
export function circuitZoneAt(x: number, z: number): CircuitId | null {
  for (const def of CIRCUITS) {
    const id = def.id;
    const p = pathOf(id);
    if (x >= p.bbox.x0 - 140 && x <= p.bbox.x1 + 140 && z >= p.bbox.z0 - 140 && z <= p.bbox.z1 + 140) {
      // Both layouts of a circuit share the same area: a point inside the full track's box but
      // far from the short loop still belongs to the circuit (grass around the short loop).
      return id;
    }
  }
  return null;
}

/** What is under a world point on a circuit: tarmac, kerb, gravel or grass; null outside a circuit. */
export type CircuitSurface = 'tarmac' | 'kerb' | 'gravel' | 'grass';

export function circuitSurface(x: number, z: number): { id: CircuitId; lat: number; surface: CircuitSurface } | null {
  const id = circuitZoneAt(x, z);
  if (!id) return null;
  const def = circuitDef(id);
  const p = pathOf(id);
  const n = nearestOn(p, x, z);
  if (!n) return null;
  const al = Math.abs(n.lat);
  if (al <= def.half) return { id, lat: n.lat, surface: 'tarmac' };
  if (al <= def.half + 1.1) return { id, lat: n.lat, surface: 'kerb' };
  // Same rule as the world builder: gravel traps sit next to the corners (wider in the big ones).
  const M = p.pts.length;
  let strength = 0;
  for (let o = -10; o <= 10; o++) {
    const v = Math.abs(p.curv[((n.i + o) % M + M) % M]!);
    if (v > strength) strength = v;
  }
  const corner = Math.abs(p.curv[n.i]!) > 1 / 115;
  const big = strength > 1 / 75;
  const gW = big ? 6.5 : corner ? 3.5 : 0;
  return { id, lat: n.lat, surface: al <= def.half + 1.1 + gW ? 'gravel' : 'grass' };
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
  layout: CircuitLayout; // the layout this world is built for
  key: string; // layoutKey(def.id, layout)
  group: THREE.Group;
  sky: THREE.Mesh;
  sun: THREE.Sprite | null;
  built: boolean;
  hills: { x: number; z: number; r: number; h: number }[]; // scenery discs kept outside the track corridor
  stands: { x: number; z: number; r: number }[]; // grandstand footprints (no trees inside)
}

const WORLDS = new Map<string, CircuitWorld>();
let active: CircuitId | null = null;
let activeKey: string | null = null;
let activeWorld: CircuitWorld | null = null;

/** The circuit the camera is in right now (the city and Alpine are hidden then), or null. */
export function circuitActive(): CircuitId | null {
  return active;
}

function mkWorld(id: CircuitId, layout: CircuitLayout, scene: THREE.Scene): CircuitWorld {
  const group = new THREE.Group();
  const key = layoutKey(id, layout);
  group.name = `circuit-${key}`;
  group.visible = false;
  scene.add(group);
  const w: CircuitWorld = { def: layoutDef(id, layout), layout, key, group, sky: null as unknown as THREE.Mesh, sun: null, built: false, hills: [], stands: [] };
  WORLDS.set(key, w);
  return w;
}

/** Build a circuit world for the selected layout (idempotent). Heavy: call it before the race needs it. */
export function ensureCircuit(id: CircuitId, scene: THREE.Scene, layout: CircuitLayout = selectedLayout): void {
  const key = layoutKey(id, layout);
  let w = WORLDS.get(key);
  if (!w) w = mkWorld(id, layout, scene);
  if (w.built) return;
  w.built = true;
  buildCircuitWorld(w);
}

/** Per-frame: show the circuit world the camera is in (for the selected layout), move its sky with the camera. */
export function circuitFrame(_dt: number, _time: number, camera: THREE.Camera): void {
  const cam = camera.position;
  const id = circuitZoneAt(cam.x, cam.z);
  const key = id ? layoutKey(id, selectedLayout) : null;
  if (id !== active || key !== activeKey) {
    active = id;
    activeKey = key;
    activeWorld = key ? (WORLDS.get(key) ?? null) : null;
    for (const w of WORLDS.values()) w.group.visible = w.key === key;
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
    layout: selectedLayout,
    built: [...WORLDS.values()].filter((w) => w.built).map((w) => w.key),
    defs: CIRCUITS.map((d) => ({ id: d.id, name: d.name, len: d.length, origin: d.origin, shortLen: SHORT_LAYOUTS[d.id].length, shortLaps: SHORT_LAYOUTS[d.id].laps })),
    pathLen: active ? pathOf(active).len : 0,
    hills: activeWorld ? activeWorld.hills : [],
    stands: activeWorld ? activeWorld.stands : [],
  };
}
