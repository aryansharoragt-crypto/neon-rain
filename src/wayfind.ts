// Wayfinding (open-city plan, step 3).
// 1. Road paint arrows at every road junction that show the way on (straight
//    where the road continues, left/right where it ends).
// 2. Street-name plates on the junction posts, district entry signs and a few
//    direction boards at big junctions.
// 3. The road-network logic for the HUD next-turn cue (heading based, no fixed
//    route) and for the race route cue.
// 4. The minimap base drawing (roads around one 300 m tile).
// All paint, plates and boards are instances of ONE instanced draw ("wayfind"):
// one atlas texture, per-instance uv rect, tilt and brightness.
import * as THREE from 'three';
import {
  ALPINE_PATH,
  HROADS,
  HW,
  JUNCTIONS,
  PLAZAS,
  VROADS,
  alpineNearest,
  hwDistance,
  hwX,
  type HRoad,
  type Junction,
  type VRoad,
} from './layout';
import { col, cyl, sbox } from './districtprops';
import { districtZoneAt } from './districts';

/* ================================================================== */
/* 1. Road network: the way on at every junction                      */
/* ================================================================== */

export type Turn = 'straight' | 'left' | 'right';
export interface WayOn {
  turn: Turn;
  onto: string;
  ontoId: string;
  tx: number; // travel direction after the junction
  tz: number;
}

const DIRS: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0]];
const dirIdx = (dx: number, dz: number) => (dx === 0 ? (dz > 0 ? 0 : 1) : dx > 0 ? 2 : 3);

function vOpen(v: VRoad, z: number, dirZ: number): boolean {
  return dirZ > 0 ? v.z1 > z + 3 : v.z0 < z - 3;
}
function hOpen(h: HRoad, x: number, dirX: number): boolean {
  return dirX > 0 ? h.x1 > x + 3 : h.x0 < x - 3;
}
function vRemain(v: VRoad, z: number, dirZ: number): number {
  return Math.max(0, dirZ > 0 ? v.z1 - z : z - v.z0);
}
function hRemain(h: HRoad, x: number, dirX: number): number {
  return Math.max(0, dirX > 0 ? h.x1 - x : x - h.x0);
}

/** The way on when arriving at junction j with travel direction (dx, dz). Left-hand traffic. */
function computeWay(j: Junction, dx: number, dz: number): WayOn {
  if (dx === 0) {
    if (vOpen(j.v, j.z, dz)) return { turn: 'straight', onto: j.v.name, ontoId: j.v.id, tx: 0, tz: dz };
    const leftDir = dz; // heading +Z: left is +X
    const lOk = hOpen(j.h, j.x, leftDir);
    const rOk = hOpen(j.h, j.x, -leftDir);
    let d = leftDir;
    if (lOk && rOk) d = hRemain(j.h, j.x, leftDir) >= hRemain(j.h, j.x, -leftDir) ? leftDir : -leftDir;
    else if (!lOk && rOk) d = -leftDir;
    return { turn: d === leftDir ? 'left' : 'right', onto: j.h.name, ontoId: j.h.id, tx: d, tz: 0 };
  }
  if (hOpen(j.h, j.x, dx)) return { turn: 'straight', onto: j.h.name, ontoId: j.h.id, tx: dx, tz: 0 };
  const leftDir = -dx; // heading +X: left is -Z
  const lOk = vOpen(j.v, j.z, leftDir);
  const rOk = vOpen(j.v, j.z, -leftDir);
  let d = leftDir;
  if (lOk && rOk) d = vRemain(j.v, j.z, leftDir) >= vRemain(j.v, j.z, -leftDir) ? leftDir : -leftDir;
  else if (!lOk && rOk) d = -leftDir;
  return { turn: d === leftDir ? 'left' : 'right', onto: j.v.name, ontoId: j.v.id, tx: 0, tz: d };
}

const WAY = new Map<number, [WayOn, WayOn, WayOn, WayOn]>();
for (const j of JUNCTIONS) {
  WAY.set(j.id, [0, 1, 2, 3].map((k) => computeWay(j, DIRS[k]![0], DIRS[k]![1])) as [WayOn, WayOn, WayOn, WayOn]);
}

export interface RoadHit {
  axis: 'z' | 'x';
  road: VRoad | HRoad;
  lateral: number;
}

/** The road the car is on (or the closest road within `reach` metres). */
export function roadAt(x: number, z: number, fx: number, fz: number, reach = 2.5): RoadHit | null {
  let best: RoadHit | null = null;
  let bestScore = Infinity;
  for (const v of VROADS) {
    if (z < v.z0 - 2 || z > v.z1 + 2) continue;
    const lat = Math.abs(x - v.pos);
    if (lat > v.half + reach) continue;
    const score = lat - (Math.abs(fz) >= Math.abs(fx) ? 2.5 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { axis: 'z', road: v, lateral: lat };
    }
  }
  for (const h of HROADS) {
    if (x < h.x0 - 2 || x > h.x1 + 2) continue;
    const lat = Math.abs(z - h.pos);
    if (lat > h.half + reach) continue;
    const score = lat - (Math.abs(fx) > Math.abs(fz) ? 2.5 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = { axis: 'x', road: h, lateral: lat };
    }
  }
  return best;
}

/** Street name at a point, using the road corridors (never "JUNCTION"). */
export function roadNameAt(x: number, z: number, fx = 0, fz = -1): string {
  const hit = roadAt(x, z, fx, fz, 6);
  if (hit) return hit.road.name;
  if (hwDistance(x, z) < 16) return HW.name;
  return 'ROAD';
}

export interface Cue {
  turn: Turn;
  street: string; // the street to continue on / turn onto
  distM: number; // metres to the turn
  arrowDeg: number; // icon rotation: 0 straight, -90 left, +90 right
  bearingDeg: number; // angle from car forward to the turn point (positive = right)
  target: { x: number; z: number } | null;
  current: string; // street the car is on now
  kind: 'junction' | 'roadend' | 'expressway' | 'alpine' | 'offroad' | 'route' | 'none';
}

const NONE: Cue = { turn: 'straight', street: '', distM: 0, arrowDeg: 0, bearingDeg: 0, target: null, current: '', kind: 'none' };

function turnFromBearing(bearingRad: number): Turn {
  if (Math.abs(bearingRad) < 0.6) return 'straight';
  return bearingRad > 0 ? 'right' : 'left';
}

function alpineCue(x: number, z: number, fx: number, fz: number): Cue {
  const an = alpineNearest(x, z)!;
  const P = ALPINE_PATH;
  const fwd = an.tx * fx + an.tz * fz >= 0 ? 1 : -1;
  let i = an.i;
  const at = (k: number) => P[Math.max(0, Math.min(P.length - 1, k))]!;
  // Current travel direction over the next 6 m.
  let ahead = 0;
  let j = i;
  let dx = an.tx * fwd;
  let dz = an.tz * fwd;
  while (ahead < 6 && j + fwd >= 0 && j + fwd < P.length) {
    j += fwd;
    ahead++;
  }
  const p0 = at(i);
  const p1 = at(j);
  let l = Math.hypot(p1.x - p0.x, p1.z - p0.z) || 1;
  dx = ((p1.x - p0.x) / l) * fwd;
  dz = ((p1.z - p0.z) / l) * fwd;
  let dist = Math.hypot(p0.x - x, p0.z - z);
  let k = i;
  while (dist < 320) {
    const n = k + fwd * 3;
    if (n < 0 || n >= P.length) break;
    const a = at(k);
    const b = at(n);
    const dd = Math.hypot(b.x - a.x, b.z - a.z);
    dist += dd;
    k = n;
    const l2 = dd || 1;
    const ex = ((b.x - a.x) / l2) * fwd;
    const ez = ((b.z - a.z) / l2) * fwd;
    const cross = dx * ez - dz * ex;
    const dot = dx * ex + dz * ez;
    if (dot < 0.8 && Math.abs(cross) > 0.2) {
      const tp = at(k);
      const turn: Turn = cross < 0 ? 'left' : 'right';
      return {
        turn, street: 'ALPINE PASS', distM: Math.round(dist),
        arrowDeg: turn === 'left' ? -90 : 90, bearingDeg: bearingTo(x, z, fx, fz, tp.x, tp.z), target: { x: tp.x, z: tp.z }, current: 'ALPINE PASS', kind: 'alpine',
      };
    }
  }
  const tp = at(k);
  return { turn: 'straight', street: 'ALPINE PASS', distM: Math.round(dist), arrowDeg: 0, bearingDeg: bearingTo(x, z, fx, fz, tp.x, tp.z), target: { x: tp.x, z: tp.z }, current: 'ALPINE PASS', kind: 'alpine' };
}

function bearingTo(x: number, z: number, fx: number, fz: number, tx: number, tz: number): number {
  const dx = tx - x;
  const dz = tz - z;
  const along = dx * fx + dz * fz;
  const side = dx * -fz + dz * fx;
  return (Math.atan2(side, along) * 180) / Math.PI;
}

/** Next turn on the road network for the current heading (free roam, gate run, chase). */
export function nextCue(x: number, z: number, heading: number): Cue {
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  if (hwDistance(x, z) < 12) {
    const towardCity = fz > 0 && z < HW.z1;
    const tx = towardCity ? hwX(HW.z1) : hwX(HW.z0);
    const tz = towardCity ? HW.z1 : HW.z0;
    const dist = Math.abs(tz - z);
    return {
      turn: 'straight', street: HW.name, distM: Math.round(dist), arrowDeg: 0, bearingDeg: bearingTo(x, z, fx, fz, tx, tz),
      target: { x: tx, z: tz }, current: HW.name, kind: 'expressway',
    };
  }
  const hit = roadAt(x, z, fx, fz);
  if (!hit) {
    // The Alpine Pass is off the street grid: cue its bends when the car is near it.
    const an = alpineNearest(x, z);
    if (an && an.dist < 30) return alpineCue(x, z, fx, fz);
    // Off the road (yard, plaza, pavement): aim for the nearest junction.
    let best: Junction | null = null;
    let bd = 260;
    for (const j of JUNCTIONS) {
      const d = Math.hypot(j.x - x, j.z - z);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (!best) return NONE;
    const bearing = bearingTo(x, z, fx, fz, best.x, best.z);
    const br = (bearing * Math.PI) / 180;
    const turn = turnFromBearing(br);
    const ox = best.x + fx * 12;
    const oz = best.z + fz * 12;
    return {
      turn, street: roadNameAt(ox, oz, fx, fz), distM: Math.round(bd), arrowDeg: turn === 'straight' ? 0 : turn === 'left' ? -90 : 90,
      bearingDeg: bearing, target: { x: best.x, z: best.z }, current: roadNameAt(x, z, fx, fz), kind: 'offroad',
    };
  }
  const axisZ = hit.axis === 'z';
  const dir = axisZ ? (fz >= 0 ? 1 : -1) : (fx >= 0 ? 1 : -1);
  let next: Junction | null = null;
  let bestAhead = Infinity;
  for (const j of JUNCTIONS) {
    if (axisZ ? j.v !== hit.road : j.h !== hit.road) continue;
    const ahead = axisZ ? (j.z - z) * dir : (j.x - x) * dir;
    if (ahead > 1 && ahead < bestAhead) {
      bestAhead = ahead;
      next = j;
    }
  }
  const cur = hit.road.name;
  if (!next) {
    // No junction ahead: the road ends (outer ring, expressway join, alley end).
    const road = hit.road;
    const tx = axisZ ? road.pos : dir > 0 ? (road as HRoad).x1 : (road as HRoad).x0;
    const tz = axisZ ? (dir > 0 ? (road as VRoad).z1 : (road as VRoad).z0) : road.pos;
    const dist = axisZ ? vRemain(road as VRoad, z, dir) : hRemain(road as HRoad, x, dir);
    return {
      turn: 'straight', street: cur, distM: Math.round(dist), arrowDeg: 0, bearingDeg: bearingTo(x, z, fx, fz, tx, tz),
      target: { x: tx, z: tz }, current: cur, kind: 'roadend',
    };
  }
  const crossHalf = axisZ ? next.h.half : next.v.half;
  const way = WAY.get(next.id)![axisZ ? dirIdx(0, dir) : dirIdx(dir, 0)]!;
  const dist = Math.max(0, bestAhead - crossHalf);
  return {
    turn: way.turn, street: way.onto, distM: Math.round(dist), arrowDeg: way.turn === 'straight' ? 0 : way.turn === 'left' ? -90 : 90,
    bearingDeg: bearingTo(x, z, fx, fz, next.x, next.z), target: { x: next.x, z: next.z }, current: cur, kind: 'junction',
  };
}

/** Next turn ahead on a race route (keeps the HUD cue on the race route). */
export function routeCue(pts: { x: number; z: number }[], x: number, z: number, heading: number): Cue {
  const n = pts.length;
  if (n < 4) return NONE;
  const fx = -Math.sin(heading);
  const fz = -Math.cos(heading);
  const loop = Math.hypot(pts[0]!.x - pts[n - 1]!.x, pts[0]!.z - pts[n - 1]!.z) < 20;
  let k = 0;
  let bd = Infinity;
  for (let i = 0; i < n; i++) {
    const d = (pts[i]!.x - x) * (pts[i]!.x - x) + (pts[i]!.z - z) * (pts[i]!.z - z);
    if (d < bd) {
      bd = d;
      k = i;
    }
  }
  const P = (i: number) => pts[((i % n) + n) % n]!;
  // Distance from the car to the route point plus the path walked from there.
  let dist = Math.sqrt(bd);
  // Direction reference: the next 12 m of route from k.
  const dirOver = (i: number, span: number): [number, number, number] => {
    let walked = 0;
    let j = i;
    let px = P(i).x;
    let pz = P(i).z;
    while (walked < span) {
      const nx = P(j + 1).x;
      const nz = P(j + 1).z;
      walked += Math.hypot(nx - px, nz - pz);
      px = nx;
      pz = nz;
      j++;
      if (j - i > 400) break;
    }
    const dx = px - P(i).x;
    const dz = pz - P(i).z;
    const l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l, walked];
  };
  const [bx, bz] = dirOver(k, 12);
  let i = k;
  let guard = 0;
  while (guard++ < 260) {
    const [ex, ez, w] = dirOver(i, 12);
    const cross = bx * ez - bz * ex;
    const dot = bx * ex + bz * ez;
    if (dot < 0.78 && Math.abs(cross) > 0.2) {
      const tp = P(i);
      const turn: Turn = cross < 0 ? 'left' : 'right';
      return {
        turn, street: roadNameAt(tp.x + ex * 14, tp.z + ez * 14, ex, ez), distM: Math.round(dist), arrowDeg: turn === 'left' ? -90 : 90,
        bearingDeg: bearingTo(x, z, fx, fz, tp.x, tp.z), target: { x: tp.x, z: tp.z }, current: 'RACE ROUTE', kind: 'route',
      };
    }
    const p = P(i);
    const q = P(i + 1);
    dist += Math.hypot(q.x - p.x, q.z - p.z);
    i++;
    if (!loop && i >= n - 1) break;
    if (dist > 420) break;
  }
  const tp = P(i);
  return {
    turn: 'straight', street: roadNameAt(tp.x, tp.z, fx, fz), distM: Math.round(dist), arrowDeg: 0, bearingDeg: bearingTo(x, z, fx, fz, tp.x, tp.z),
    target: { x: tp.x, z: tp.z }, current: 'RACE ROUTE', kind: 'route',
  };
}

/* ================================================================== */
/* 2. The wayfind atlas: arrows, street plates, district signs, boards */
/* ================================================================== */

const ATLAS_W = 1024;
const ATLAS_H = 2048;

interface Cell {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

interface Atlas {
  canvas: HTMLCanvasElement;
  cells: Record<string, Cell>;
}

function fitFont(c: CanvasRenderingContext2D, text: string, weight: number, size: number, maxW: number, family = 'Arial, Helvetica, sans-serif'): number {
  let s = size;
  for (let i = 0; i < 12; i++) {
    c.font = `${weight} ${s}px ${family}`;
    if (c.measureText(text).width <= maxW) break;
    s *= 0.93;
  }
  return s;
}

function buildAtlas(): Atlas {
  const cv = document.createElement('canvas');
  cv.width = ATLAS_W;
  cv.height = ATLAS_H;
  const c = cv.getContext('2d')!;
  c.clearRect(0, 0, ATLAS_W, ATLAS_H);
  const cells: Record<string, Cell> = {};
  const rect = (key: string, px: number, py: number, pw: number, ph: number) => {
    cells[key] = { u0: px / ATLAS_W, u1: (px + pw) / ATLAS_W, v0: 1 - (py + ph) / ATLAS_H, v1: 1 - py / ATLAS_H };
  };

  // --- Road paint arrows (128 x 256): warm yellow paint with a dark edge so the
  // shape still reads against wet reflections and bright junction light.
  const arrow = (key: string, px: number, kind: 'straight' | 'left' | 'right') => {
    rect(key, px, 0, 128, 256);
    c.save();
    c.translate(px, 0);
    c.lineJoin = 'round';
    const shapes = (mode: 'stroke' | 'fill') => {
      if (kind === 'straight') {
        if (mode === 'fill') {
          c.fillRect(48, 96, 32, 150);
          c.beginPath();
          c.moveTo(64, 10);
          c.lineTo(120, 106);
          c.lineTo(8, 106);
          c.closePath();
          c.fill();
        } else {
          c.strokeRect(48, 96, 32, 150);
          c.beginPath();
          c.moveTo(64, 10);
          c.lineTo(120, 106);
          c.lineTo(8, 106);
          c.closePath();
          c.stroke();
        }
      } else {
        const s = kind === 'left' ? -1 : 1;
        // Shaft up the middle, then a bent head to the left or right.
        if (mode === 'fill') c.fillRect(48, 132, 32, 114);
        else c.strokeRect(48, 132, 32, 114);
        c.beginPath();
        c.moveTo(48, 150);
        c.lineTo(48, 92);
        c.lineTo(64, 70);
        c.lineTo(64 + s * 34, 70);
        c.lineTo(64 + s * 34, 40);
        c.lineTo(64 + s * 100, 92);
        c.lineTo(64 + s * 34, 144);
        c.lineTo(64 + s * 34, 112);
        c.lineTo(64 + s * 8, 112);
        c.closePath();
        if (mode === 'fill') c.fill();
        else c.stroke();
      }
    };
    c.strokeStyle = '#0d1016';
    c.lineWidth = 14;
    shapes('stroke');
    c.fillStyle = '#fff0ae';
    c.strokeStyle = '#fff0ae';
    c.lineWidth = 4;
    shapes('stroke');
    shapes('fill');
    c.restore();
  };
  arrow('arrowS', 0, 'straight');
  arrow('arrowL', 128, 'left');
  arrow('arrowR', 256, 'right');

  // --- Street-name plates (320 x 72).
  const PLATE_W = 320;
  const PLATE_H = 72;
  const plateNames: string[] = [];
  for (const v of VROADS) plateNames.push(v.name);
  for (const h of HROADS) if (!plateNames.includes(h.name)) plateNames.push(h.name);
  plateNames.forEach((name, i) => {
    const px = (i % 2) * PLATE_W;
    const py = 256 + Math.floor(i / 2) * PLATE_H;
    rect('plate:' + name, px, py, PLATE_W, PLATE_H);
    c.save();
    c.translate(px, py);
    c.fillStyle = '#0e3d3a';
    c.fillRect(0, 0, PLATE_W, PLATE_H);
    c.strokeStyle = '#e8f4f0';
    c.lineWidth = 5;
    c.strokeRect(4, 4, PLATE_W - 8, PLATE_H - 8);
    c.fillStyle = '#f4fbf8';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const s = fitFont(c, name, 800, 34, PLATE_W - 34);
    c.font = `800 ${s}px Arial, Helvetica, sans-serif`;
    c.fillText(name, PLATE_W / 2, PLATE_H / 2 + 2);
    c.restore();
  });
  const plateRows = Math.ceil(plateNames.length / 2);
  const afterPlates = 256 + plateRows * PLATE_H;

  // --- District entry signs (320 x 100).
  const DIST_W = 320;
  const DIST_H = 100;
  const DIST_COL: Record<string, string> = {
    DOWNTOWN: '#ff3fa4',
    MARKET: '#ff9b2e',
    DOCKS: '#2fc7ff',
    PARK: '#7fe06a',
    'OUTER RING': '#ffb347',
  };
  const distNames = ['DOWNTOWN', 'MARKET', 'DOCKS', 'PARK', 'OUTER RING'];
  distNames.forEach((name, i) => {
    const px = (i % 2) * DIST_W;
    const py = afterPlates + Math.floor(i / 2) * DIST_H;
    rect('dist:' + name, px, py, DIST_W, DIST_H);
    c.save();
    c.translate(px, py);
    c.fillStyle = '#0b1220';
    c.fillRect(0, 0, DIST_W, DIST_H);
    c.fillStyle = DIST_COL[name] ?? '#ffffff';
    c.fillRect(0, 0, 14, DIST_H);
    c.strokeStyle = '#dfeaf5';
    c.lineWidth = 4;
    c.strokeRect(6, 6, DIST_W - 12, DIST_H - 12);
    c.fillStyle = '#f6fbff';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    const s = fitFont(c, name, 900, 44, DIST_W - 50);
    c.font = `900 ${s}px Arial, Helvetica, sans-serif`;
    c.fillText(name, 28, 40);
    c.fillStyle = DIST_COL[name] ?? '#ffffff';
    c.font = '700 20px Arial, Helvetica, sans-serif';
    c.fillText('DISTRICT', 30, 76);
    c.restore();
  });
  const afterDist = afterPlates + Math.ceil(distNames.length / 2) * DIST_H;

  // --- Direction boards (384 x 192): up to three lines, arrow glyphs first.
  const BOARD_W = 384;
  const BOARD_H = 192;
  const boards: string[][] = [
    ['↑ NEON AVE · DOWNTOWN', '← RING WEST · PARK', 'RING EAST · DOCKS →'],
    ['↑ NEON AVE · CITY', '← RING WEST', 'RING EAST →'],
    ['↑ NEON AVE · MARKET', '← UPTOWN CROSS · PARK', 'RING EAST → DOCKS'],
    ['↑ RING WEST · RING NORTH', '← WEST SIDE · PARK', 'MID CROSS → NEON AVE'],
    ['↑ RING EAST · DOCKS', '← MID CROSS · NEON AVE', 'RING SOUTH →'],
    ['↑ MARKET · UPTOWN', '← RING WEST', 'RING EAST →'],
  ];
  boards.forEach((lines, i) => {
    const px = (i % 2) * BOARD_W;
    const py = afterDist + Math.floor(i / 2) * BOARD_H;
    rect('board:' + i, px, py, BOARD_W, BOARD_H);
    c.save();
    c.translate(px, py);
    c.fillStyle = '#0b1a30';
    c.fillRect(0, 0, BOARD_W, BOARD_H);
    c.strokeStyle = '#e6f1ff';
    c.lineWidth = 6;
    c.strokeRect(5, 5, BOARD_W - 10, BOARD_H - 10);
    c.fillStyle = '#9fe8ff';
    c.fillRect(12, 12, BOARD_W - 24, 8);
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    lines.forEach((ln, k) => {
      const y = 46 + k * 50;
      const s = fitFont(c, ln, 800, 27, BOARD_W - 44);
      c.font = `800 ${s}px Arial, Helvetica, sans-serif`;
      c.fillStyle = k === 0 ? '#ffffff' : '#d6e8ff';
      c.fillText(ln, 22, y);
    });
    c.restore();
  });

  return { canvas: cv, cells };
}

/* ================================================================== */
/* 3. Instance list: junction arrows, plates, district signs, boards  */
/* ================================================================== */

interface Inst {
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
  h: number;
  flat: boolean;
  cell: string;
  gain: number;
}

function rightYaw(dx: number, dz: number): number {
  // Plane defaul normal is +Z. Face the sign back at the drivers who travel (dx, dz).
  return Math.atan2(-dx, -dz);
}

interface BoardSpec {
  cell: string;
  x: number;
  z: number;
  dx: number;
  dz: number;
  w: number;
  h: number;
  y: number;
}

const DISTRICT_SIGNS: BoardSpec[] = [
  { cell: 'dist:DOWNTOWN', x: -13.5, z: 26, dx: 0, dz: 1, w: 4.0, h: 1.25, y: 3.3 },
  { cell: 'dist:DOWNTOWN', x: 13.5, z: -336, dx: 0, dz: -1, w: 4.0, h: 1.25, y: 3.3 },
  { cell: 'dist:MARKET', x: 13.5, z: 62, dx: 0, dz: -1, w: 4.0, h: 1.25, y: 3.3 },
  { cell: 'dist:MARKET', x: -208, z: 141.5, dx: 1, dz: 0, w: 4.0, h: 1.25, y: 3.3 },
  { cell: 'dist:DOCKS', x: 192, z: 51.5, dx: 1, dz: 0, w: 4.0, h: 1.25, y: 3.3 },
  { cell: 'dist:PARK', x: -192, z: 28.5, dx: -1, dz: 0, w: 4.0, h: 1.25, y: 3.3 },
  { cell: 'dist:OUTER RING', x: 512, z: 226.5, dx: 1, dz: 0, w: 4.0, h: 1.25, y: 3.3 },
  { cell: 'dist:DOCKS', x: 178, z: -336, dx: 0, dz: 1, w: 4.0, h: 1.25, y: 3.3 },
];

const DIR_BOARDS: BoardSpec[] = [
  { cell: 'board:0', x: -13.6, z: 20, dx: 0, dz: 1, w: 5.0, h: 2.4, y: 4.6 },
  { cell: 'board:1', x: -13.6, z: -380, dx: 0, dz: 1, w: 5.0, h: 2.4, y: 4.6 },
  { cell: 'board:2', x: -13.6, z: 114, dx: 0, dz: 1, w: 5.0, h: 2.4, y: 4.6 },
  { cell: 'board:3', x: -204, z: -176, dx: 0, dz: 1, w: 5.0, h: 2.4, y: 4.6 },
  { cell: 'board:4', x: 204, z: -144, dx: 0, dz: -1, w: 5.0, h: 2.4, y: 4.6 },
  { cell: 'board:5', x: 13.6, z: 56, dx: 0, dz: -1, w: 5.0, h: 2.4, y: 4.6 },
];

const FRAME: [number, number, number] = [0.06, 0.07, 0.1];
const POST: [number, number, number] = [0.16, 0.17, 0.2];

/** Backing frame and two posts for a free-standing sign (merged into the district solid props). */
function postsFor(s: BoardSpec): void {
  const r = rightYaw(s.dx, s.dz);
  const rx = Math.cos(r);
  const rz = -Math.sin(r);
  const half = s.w / 2 - 0.3;
  const postH = s.y + s.h / 2 + 0.1;
  for (const side of [-1, 1]) {
    const px = s.x + rx * half * side;
    const pz = s.z + rz * half * side;
    sbox(px, postH / 2, pz, 0.13, postH, 0.13, 0, POST);
    col(px, pz, 0.15, 0.15);
  }
  sbox(s.x, s.y, s.z, s.w + 0.14, s.h + 0.12, 0.08, r, FRAME);
}

function buildInstances(): { list: Inst[]; arrows: number; plates: number; districts: number; boards: number } {
  const list: Inst[] = [];
  let arrows = 0;
  for (const j of JUNCTIONS) {
    const v = j.v;
    const h = j.h;
    // Road paint arrows: skip junctions with a tiny side street (alleys).
    if (v.kind !== 'alley' && h.kind !== 'alley') {
      for (const [dx, dz] of DIRS) {
        const axisZ = dx === 0;
        const road = axisZ ? v : h;
        const cross = axisZ ? h : v;
        const lanes = road.lanes;
        if (lanes.length < 2) continue;
        // Does the approach arm exist?
        const arm = axisZ
          ? dz > 0 ? v.z0 < j.z - (h.half + 6) : v.z1 > j.z + (h.half + 6)
          : dx > 0 ? h.x0 < j.x - (v.half + 6) : h.x1 > j.x + (v.half + 6);
        if (!arm) continue;
        const way = WAY.get(j.id)![dirIdx(dx, dz)];
        const off = lanes[0]!;
        const laneW = lanes[1]! - lanes[0]!;
        const w = Math.min(2.9, laneW * 0.78);
        const len = w * 3.0;
        const along = cross.half + 1.6 + len / 2;
        const x = axisZ ? j.x + dz * off : j.x - dx * along;
        const z = axisZ ? j.z - dz * along : j.z - dx * off;
        const yaw = Math.atan2(-dx, -dz);
        list.push({ x, y: 0.085, z, yaw, w, h: len, flat: true, cell: way.turn === 'straight' ? 'arrowS' : way.turn === 'left' ? 'arrowL' : 'arrowR', gain: 1.05 });
        arrows++;
      }
    }
    // Street-name plates at the two corner posts (same corners as the district posts).
    for (const [sx, sz] of [[1, 1], [-1, -1]] as const) {
      const x = v.pos + sx * (v.half + 2.5);
      const z = h.pos + sz * (h.half + 2.5);
      if (districtZoneAt(x, z) === 'downtown') {
        // The old core had blank posts only in the new districts: give it the same post + plates.
        cyl(x, 1.6, z, 0.055, 3.2, [0.12, 0.13, 0.16]);
        col(x, z, 0.12, 0.12);
        sbox(x, 2.95, z, 1.05, 0.24, 0.05, 0, [0.72, 0.78, 0.74]);
        sbox(x, 2.66, z, 0.85, 0.2, 0.05, Math.PI / 2, [0.66, 0.72, 0.7]);
      }
      const cellV = 'plate:' + v.name;
      const cellH = 'plate:' + h.name;
      // Face +Z and -Z (bigger plate, names the street that runs along Z).
      for (const face of [0, Math.PI]) {
        const o = face === 0 ? 0.034 : -0.034;
        list.push({ x, y: 2.95, z: z + o, yaw: face, w: 1.05, h: 0.24, flat: false, cell: cellV, gain: 1.18 });
        list.push({ x: x + o, y: 2.66, z, yaw: face + Math.PI / 2, w: 0.85, h: 0.2, flat: false, cell: cellH, gain: 1.12 });
      }
    }
  }
  for (const s of DISTRICT_SIGNS) {
    postsFor(s);
    const yaw = rightYaw(s.dx, s.dz);
    const nx = Math.sin(yaw) * 0.05;
    const nz = Math.cos(yaw) * 0.05;
    list.push({ x: s.x + nx, y: s.y, z: s.z + nz, yaw, w: s.w, h: s.h, flat: false, cell: s.cell, gain: 1.15 });
    list.push({ x: s.x - nx, y: s.y, z: s.z - nz, yaw: yaw + Math.PI, w: s.w, h: s.h, flat: false, cell: s.cell, gain: 1.15 });
  }
  for (const s of DIR_BOARDS) {
    postsFor(s);
    const yaw = rightYaw(s.dx, s.dz);
    const nx = Math.sin(yaw) * 0.05;
    const nz = Math.cos(yaw) * 0.05;
    list.push({ x: s.x + nx, y: s.y, z: s.z + nz, yaw, w: s.w, h: s.h, flat: false, cell: s.cell, gain: 1.12 });
    list.push({ x: s.x - nx, y: s.y, z: s.z - nz, yaw: yaw + Math.PI, w: s.w, h: s.h, flat: false, cell: s.cell, gain: 1.12 });
  }
  return { list, arrows, plates: list.filter((i) => !i.flat && i.cell.startsWith('plate:')).length, districts: DISTRICT_SIGNS.length, boards: DIR_BOARDS.length };
}

let cached: { mesh: THREE.InstancedMesh | null; info: ReturnType<typeof buildInstances> } | null = null;

/** ONE instanced draw for all wayfinding paint and signs: tile-culled by tiles.ts (name "wayfind"). */
export function makeWayfindMesh(): THREE.InstancedMesh {
  const atlas = buildAtlas();
  const info = buildInstances();
  cached = { mesh: null, info };
  const tex = new THREE.CanvasTexture(atlas.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;

  const list = info.list;
  const geo = new THREE.PlaneGeometry(1, 1);
  const n = list.length;
  const uv0 = new Float32Array(n * 2);
  const uv1 = new Float32Array(n * 2);
  const gain = new Float32Array(n);
  list.forEach((it, i) => {
    const cell = atlas.cells[it.cell]!;
    uv0[i * 2] = cell.u0;
    uv0[i * 2 + 1] = cell.v0;
    uv1[i * 2] = cell.u1;
    uv1[i * 2 + 1] = cell.v1;
    gain[i] = it.gain;
  });
  geo.setAttribute('aUv0', new THREE.InstancedBufferAttribute(uv0, 2));
  geo.setAttribute('aUv1', new THREE.InstancedBufferAttribute(uv1, 2));
  geo.setAttribute('aGain', new THREE.InstancedBufferAttribute(gain, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex } },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec2 aUv0;
      attribute vec2 aUv1;
      attribute float aGain;
      varying vec2 vUv;
      varying float vGain;
      void main() {
        vUv = vec2(mix(aUv0.x, aUv1.x, uv.x), mix(aUv0.y, aUv1.y, uv.y));
        vGain = aGain;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D map;
      varying vec2 vUv;
      varying float vGain;
      void main() {
        vec4 c = texture2D(map, vUv);
        if (c.a < 0.06) discard;
        gl_FragColor = vec4(c.rgb * vGain, c.a);
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.name = 'wayfind';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 3;
  const d = new THREE.Object3D();
  list.forEach((it, i) => {
    d.position.set(it.x, it.y, it.z);
    if (it.flat) {
      d.rotation.order = 'YXZ';
      d.rotation.set(-Math.PI / 2, it.yaw, 0);
      d.scale.set(it.w, it.h, 1);
    } else {
      d.rotation.order = 'YXZ';
      d.rotation.set(0, it.yaw, 0);
      d.scale.set(it.w, it.h, 1);
    }
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  cached.mesh = mesh;
  mesh.userData.wayfind = {
    arrows: info.arrows,
    plates: info.plates,
    districts: info.districts,
    boards: info.boards,
    instances: n,
    junctions: JUNCTIONS.length,
  };
  return mesh;
}

/** Instance positions (per kind) for checks. */
export function wayfindInstances(): Inst[] {
  if (!cached) makeWayfindMesh();
  return cached!.info.list;
}

export interface JunctionWay {
  id: number;
  x: number;
  z: number;
  v: string;
  h: string;
  vKind: string;
  hKind: string;
  painted: boolean;
  ways: Record<string, { turn: Turn; onto: string }>;
}

/** Every junction with the way on for each approach (for checks). */
export function junctionWays(): JunctionWay[] {
  const key = ['S', 'N', 'E', 'W'];
  return JUNCTIONS.map((j) => {
    const w = WAY.get(j.id)!;
    const ways: Record<string, { turn: Turn; onto: string }> = {};
    for (let k = 0; k < 4; k++) ways[key[k]!] = { turn: w[k]!.turn, onto: w[k]!.onto };
    return { id: j.id, x: j.x, z: j.z, v: j.v.name, h: j.h.name, vKind: j.v.kind, hKind: j.h.kind, painted: j.v.kind !== 'alley' && j.h.kind !== 'alley', ways };
  });
}

/* ================================================================== */
/* 4. Minimap base: roads around one tile centre                      */
/* ================================================================== */

const MAP_COL: Record<string, string> = {
  main: '#7c8aa5',
  ring: '#6d7c96',
  cross: '#4d5c74',
  alley: '#35425a',
  hw: '#87b7cf',
};

/** Draw the roads of the map window centred on (cx, cz) that spans 2*halfM metres across into a size x size canvas. */
export function drawMinimapBase(ctx: CanvasRenderingContext2D, size: number, cx: number, cz: number, halfM: number): void {
  const s = size / (2 * halfM);
  const X = (x: number) => (x - cx) * s + size / 2;
  const Z = (z: number) => (z - cz) * s + size / 2;
  ctx.save();
  ctx.fillStyle = '#0b1119';
  ctx.fillRect(0, 0, size, size);
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  ctx.clip();
  // Plazas.
  ctx.fillStyle = '#16202e';
  for (const p of PLAZAS) ctx.fillRect(X(p.x - p.half), Z(p.z - p.half), 2 * p.half * s, 2 * p.half * s);
  // City streets.
  for (const v of VROADS) {
    ctx.fillStyle = MAP_COL[v.kind] ?? '#4d5c74';
    ctx.fillRect(X(v.pos - v.half), Z(v.z0), Math.max(1, 2 * v.half * s), (v.z1 - v.z0) * s);
  }
  for (const h of HROADS) {
    ctx.fillStyle = MAP_COL[h.kind] ?? '#4d5c74';
    ctx.fillRect(X(h.x0), Z(h.pos - h.half), (h.x1 - h.x0) * s, Math.max(1, 2 * h.half * s));
  }
  // Neon Expressway.
  ctx.strokeStyle = MAP_COL.hw!;
  ctx.lineWidth = Math.max(1.5, 2 * HW.half * s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const z0 = Math.max(HW.z0, cz - halfM - 40);
  const z1 = Math.min(HW.z1, cz + halfM + 40);
  if (z1 > z0) {
    ctx.beginPath();
    for (let z = z0; z <= z1 + 0.01; z += 20) {
      const x = hwX(Math.min(z, z1));
      if (z === z0) ctx.moveTo(X(x), Z(z));
      else ctx.lineTo(X(x), Z(z));
    }
    ctx.stroke();
  }
  // Alpine Pass road.
  if (cx < -560 && cz < 60) {
    ctx.strokeStyle = '#a9c2d6';
    ctx.lineWidth = Math.max(1.5, 2 * 6.5 * s);
    ctx.beginPath();
    let first = true;
    for (let i = 0; i < ALPINE_PATH.length; i += 3) {
      const p = ALPINE_PATH[i]!;
      if (first) {
        ctx.moveTo(X(p.x), Z(p.z));
        first = false;
      } else ctx.lineTo(X(p.x), Z(p.z));
    }
    ctx.lineTo(X(ALPINE_PATH[ALPINE_PATH.length - 1]!.x), Z(ALPINE_PATH[ALPINE_PATH.length - 1]!.z));
    ctx.stroke();
  }
  ctx.restore();
}
