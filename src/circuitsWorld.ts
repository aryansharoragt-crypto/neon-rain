import * as THREE from 'three';
import { circuitPath, nearestOn, type CircuitWorld } from './circuits';

/* ------------------------------------------------------------------ */
/* Circuit world builder: baked low-poly geometry for one real circuit */
/* (tarmac, kerbs, run-off, barriers, grandstands, trees, hills, sky). */
/* ------------------------------------------------------------------ */

/* ---------------- Baked low-poly facets (sun shaded) ---------------- */

interface Buf {
  pos: number[];
  col: number[];
}

let SUN = new THREE.Vector3(0, 1, 0);
let L_SKY: [number, number, number] = [0.56, 0.63, 0.74];
let L_GND: [number, number, number] = [0.48, 0.53, 0.5];
let L_SUN: [number, number, number] = [1, 0.93, 0.8];
let HAZE: [number, number, number] = [0.7, 0.78, 0.88];

const _tc = new THREE.Color();
const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
const _vc = new THREE.Vector3();
const _e1 = new THREE.Vector3();
const _e2 = new THREE.Vector3();
const _bm = new THREE.Matrix4();

function newBuf(): Buf {
  return { pos: [], col: [] };
}

function tri(buf: Buf, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, base: THREE.Color, fade = 0): void {
  _e1.set(bx - ax, by - ay, bz - az);
  _e2.set(cx - ax, cy - ay, cz - az);
  _e1.cross(_e2);
  const l = _e1.length() || 1;
  const nx = _e1.x / l;
  const ny = _e1.y / l;
  const nz = _e1.z / l;
  const up = 0.5 + 0.5 * Math.max(-1, Math.min(1, ny));
  const d = Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z);
  const lr = L_GND[0] + (L_SKY[0] - L_GND[0]) * up + L_SUN[0] * d;
  const lg = L_GND[1] + (L_SKY[1] - L_GND[1]) * up + L_SUN[1] * d;
  const lb = L_GND[2] + (L_SKY[2] - L_GND[2]) * up + L_SUN[2] * d;
  let r = Math.min(1.25, base.r * lr);
  let g = Math.min(1.25, base.g * lg);
  let b = Math.min(1.25, base.b * lb);
  if (fade > 0) {
    r += (HAZE[0] - r) * fade;
    g += (HAZE[1] - g) * fade;
    b += (HAZE[2] - b) * fade;
  }
  buf.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
  for (let k = 0; k < 3; k++) buf.col.push(r, g, b);
}

function appendGeo(buf: Buf, geo: THREE.BufferGeometry, color: THREE.Color, mat: THREE.Matrix4 | null = null): void {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 3) {
    _va.fromBufferAttribute(p, i);
    _vb.fromBufferAttribute(p, i + 1);
    _vc.fromBufferAttribute(p, i + 2);
    if (mat) {
      _va.applyMatrix4(mat);
      _vb.applyMatrix4(mat);
      _vc.applyMatrix4(mat);
    }
    tri(buf, _va.x, _va.y, _va.z, _vb.x, _vb.y, _vb.z, _vc.x, _vc.y, _vc.z, color);
  }
  if (g !== geo) g.dispose();
}

function bufGeo(buf: Buf): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(buf.col, 3));
  return g;
}

function boxAt(buf: Buf, w: number, h: number, d: number, x: number, y: number, z: number, hex: number, yaw = 0): void {
  const g = new THREE.BoxGeometry(w, h, d);
  _bm.makeRotationY(yaw);
  _bm.setPosition(x, y, z);
  appendGeo(buf, g, _tc.setHex(hex).clone(), _bm);
  g.dispose();
}

function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash1(n: number): number {
  const s = Math.sin(n * 12.9898 + 4.1414) * 43758.5453;
  return s - Math.floor(s);
}

function canvasTex(w: number, h: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d')!;
  draw(ctx, w, h);
  const tx = new THREE.CanvasTexture(cv);
  tx.colorSpace = THREE.SRGBColorSpace;
  return tx;
}

export function buildCircuitWorld(w: CircuitWorld): void {
  const def = w.def;
  const look = def.look;
  const p = circuitPath(def.id, w.layout);
  const M = p.pts.length;
  const half = def.half;
  const B = half + def.runoff;
  const [ox, oz] = def.origin;
  const rnd = rng32(0x51f0 + def.id.length * 7919 + def.name.charCodeAt(0) * 31);

  SUN = new THREE.Vector3(...look.sunDir).normalize();
  L_SKY = look.lSky;
  L_GND = look.lGnd;
  L_SUN = look.lSun;
  HAZE = look.haze;

  const buf = newBuf();
  const WHITE = new THREE.Color(0xf2f4f4);
  const BLACK = new THREE.Color(0x1b1d21);
  const TARMAC = new THREE.Color(look.tarmac);
  const GRAVEL = look.gravel.map((h) => new THREE.Color(h));
  const GRASS = look.grass.map((h) => new THREE.Color(h));
  const KERB_A = new THREE.Color(look.kerbA);
  const KERB_B = new THREE.Color(look.kerbB);
  const WALL = new THREE.Color(look.wall);
  const WALL_TOP = new THREE.Color(look.wallTop);

  const shade = (c: THREE.Color, f: number): THREE.Color => new THREE.Color(c.r * f, c.g * f, c.b * f);

  const at = (i: number, lat: number, y: number): [number, number, number] => {
    const k = ((i % M) + M) % M;
    const q = p.pts[k]!;
    const d = p.dirs[k]!;
    return [q.x - d.z * lat, y, q.z + d.x * lat];
  };
  const band = (i: number, latA: number, latB: number, yA: number, yB: number, col: THREE.Color, fade = 0): void => {
    const a = at(i, latA, yA);
    const b = at(i, latB, yB);
    const c = at(i + 1, latB, yB);
    const d = at(i + 1, latA, yA);
    tri(buf, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], col, fade);
    tri(buf, a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], col, fade);
  };
  const wallQuad = (i: number, lat: number, col: THREE.Color): void => {
    const a = at(i, lat, 0.02);
    const b = at(i, lat, 1.15);
    const c = at(i + 1, lat, 1.15);
    const d = at(i + 1, lat, 0.02);
    tri(buf, a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], col);
    tri(buf, a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2], col);
  };

  // Smoothed corner strength (used for kerbs and gravel): max |curvature| nearby.
  const strength: number[] = new Array(M);
  for (let i = 0; i < M; i++) {
    let s = 0;
    for (let o = -10; o <= 10; o++) {
      const v = Math.abs(p.curv[((i + o) % M + M) % M]!);
      if (v > s) s = v;
    }
    strength[i] = s;
  }

  /* ---------- Track ribbon: tarmac, edge lines, kerbs, run-off, barriers ---------- */
  const cells = Math.max(8, Math.round((2 * half) / 1.2));
  const cellW = (2 * half) / cells;
  for (let i = 0; i < M; i++) {
    const k = Math.abs(p.curv[i]!);
    const corner = k > 1 / 115;
    const big = strength[i]! > 1 / 75;
    const h1 = hash1(i * 1.31);
    // tarmac
    band(i, -half, half, 0, 0, shade(TARMAC, 0.93 + 0.13 * h1));
    // white edge lines
    band(i, half - 0.42, half - 0.1, 0.05, 0.05, WHITE);
    band(i, -half + 0.1, -half + 0.42, 0.05, 0.05, WHITE);
    // kerbs on both sides in the corners (red / white blocks)
    if (corner) {
      const kc = Math.floor(i / 1.6) % 2 ? KERB_A : KERB_B;
      band(i, half, half + 1.1, 0.07, 0.03, kc);
      band(i, -half - 1.1, -half, 0.03, 0.07, kc);
    }
    // gravel trap next to the corner, then grass out to the barrier
    const gW = big ? 6.5 : corner ? 3.5 : 0;
    const inEdge = half + 1.1;
    const gc = GRAVEL[(i >> 3) & 1]!;
    if (gW > 0) {
      band(i, inEdge, inEdge + gW, 0.02, 0.02, shade(gc, 0.95 + 0.1 * h1));
      band(i, -inEdge - gW, -inEdge, 0.02, 0.02, shade(gc, 0.93 + 0.1 * hash1(i * 2.7)));
    }
    const stripe = Math.floor(i / 16) % 2 ? 1 : 0;
    const gA = shade(GRASS[(stripe + 0) % 3]!, 0.95 + 0.1 * h1);
    const gB = shade(GRASS[(stripe + 1) % 3]!, 0.93 + 0.1 * hash1(i * 3.3));
    band(i, inEdge + gW, B + 3.4, 0.02, 0.02, gA);
    band(i, -B - 3.4, -inEdge - gW, 0.02, 0.02, gB);
    // barrier: wall, top cap, posts
    const wc = shade(WALL, 0.96 + 0.07 * hash1(i * 5.1));
    wallQuad(i, B, wc);
    wallQuad(i, -B, wc);
    band(i, B, B + 0.45, 1.15, 1.15, WALL_TOP);
    band(i, -B - 0.45, -B, 1.15, 1.15, WALL_TOP);
    if (i % 2 === 0) {
      const c = at(i, B + 0.5, 1.25);
      boxAt(buf, 0.2, 0.3, 0.2, c[0], c[1], c[2], look.wallTop);
      const c2 = at(i, -B - 0.5, 1.25);
      boxAt(buf, 0.2, 0.3, 0.2, c2[0], c2[1], c2[2], look.wallTop);
    }
  }
  // Start / finish checker across the tarmac at point 0.
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cells; c++) {
      const latA = -half + c * cellW;
      band(r, latA, latA + cellW, 0.075, 0.075, (c + r) % 2 ? WHITE : BLACK);
    }
  }

  /* ---------- Grandstands, pit building, advertising boards ---------- */
  const standSpots: { x: number; z: number; r: number }[] = [];
  w.stands = standSpots;
  const addStand = (startIdx: number, lenM: number, side: number, depth: number, rows: number): void => {
    const chunks = Math.max(2, Math.round(lenM / 16));
    const spanIdx = Math.max(1, Math.round(lenM / p.step));
    for (let r = 0; r < rows; r++) {
      const lat = side * (B + 5.2 + 1.3 + r * 2.6);
      const hh = 1.0 + r * 0.82;
      for (let c = 0; c < chunks; c++) {
        const i = (startIdx + Math.round(((c + 0.5) / chunks) * spanIdx)) % M;
        const q = p.pts[i]!;
        const d = p.dirs[i]!;
        const yaw = Math.atan2(d.x, d.z);
        const cx = q.x - d.z * lat;
        const cz = q.z + d.x * lat;
        const segLen = lenM / chunks + 0.6;
        boxAt(buf, 2.6, hh, segLen, cx, hh / 2, cz, look.concrete, yaw);
        // seat band on top of each step
        const sc = look.seat[(r + (c >> 1)) % look.seat.length]!;
        const top = at(i, lat, hh + 0.05);
        boxAt(buf, 2.3, 0.1, segLen, top[0], top[1], top[2], sc, yaw);
      }
    }
    // front advertising board, back wall, roof on posts
    const chunks2 = Math.max(2, Math.round(lenM / 12));
    const spanIdx2 = Math.max(1, Math.round(lenM / p.step));
    const latFront = side * (B + 4.4);
    const latBack = side * (B + 5.2 + rows * 2.6 + 0.3);
    const latMid = side * (B + 5.2 + (rows * 2.6) / 2);
    const roofY = 1.0 + rows * 0.82 + 3.0;
    const backH = 1.0 + rows * 0.82;
    const backCol = shade(new THREE.Color(look.concrete), 0.82);
    for (let c = 0; c < chunks2; c++) {
      const i = (startIdx + Math.round(((c + 0.5) / chunks2) * spanIdx2)) % M;
      const q = p.pts[i]!;
      const d = p.dirs[i]!;
      const yaw = Math.atan2(d.x, d.z);
      const segLen = lenM / chunks2 + 0.4;
      const fpt = at(i, latFront, 0);
      boxAt(buf, 0.22, 1.0, segLen, fpt[0], 1.5, fpt[2], c % 2 ? look.accent : look.wallTop, yaw);
      const bpt = at(i, latBack, 0);
      boxAt(buf, 0.4, backH + 0.4, segLen, bpt[0], (backH + 0.4) / 2, bpt[2], backCol.getHex(), yaw);
      const rpt = at(i, latMid, 0);
      boxAt(buf, rows * 2.6 + 3.4, 0.32, segLen + 0.3, rpt[0], roofY, rpt[2], look.roof, yaw);
      // roof posts at the front edge
      if (c % 2 === 0) {
        const ppt = at(i, side * (B + 5.4), 0);
        boxAt(buf, 0.3, roofY, 0.3, ppt[0], roofY / 2, ppt[2], look.concrete, yaw);
      }
    }
    // remember the area so no trees stand inside the stand
    for (let c = 0; c <= 4; c++) {
      const i = (startIdx + Math.round((c / 4) * spanIdx)) % M;
      const q = p.pts[i]!;
      const d = p.dirs[i]!;
      const lat = side * (B + 6 + depth);
      standSpots.push({ x: q.x - d.z * lat, z: q.z + d.x * lat, r: depth + 12 });
    }
  };
  // Main grandstand on the pit straight (left side of the start line).
  addStand((M - 26) % M, 130, -1, 22, 7);
  // Corner grandstands on the outside of the strongest corners.
  const peaks: { i: number; k: number }[] = [];
  for (let i = 0; i < M; i += 4) peaks.push({ i, k: Math.abs(p.curv[i]!) });
  peaks.sort((a, b) => b.k - a.k);
  const picked: number[] = [];
  for (const pk of peaks) {
    if (picked.length >= def.stands) break;
    if (picked.some((j) => Math.min(Math.abs(j - pk.i), M - Math.abs(j - pk.i)) < Math.round(230 / p.step))) continue;
    if (Math.min(pk.i, M - pk.i) * p.step < 95) continue; // keep the start straight clear
    picked.push(pk.i);
    const side = p.curv[pk.i]! > 0 ? -1 : 1; // outside of the turn
    addStand((pk.i - Math.round(42 / p.step) + M) % M, 84, side, 12, 6);
  }

  /* ---------- Trees (one instanced draw) ---------- */
  {
    const tb = newBuf();
    if (look.type === 'pine') {
      const trunk = new THREE.CylinderGeometry(0.28, 0.36, 2.4, 5);
      appendGeo(tb, trunk, new THREE.Color(look.tree[2]!));
      trunk.dispose();
      const c1 = new THREE.ConeGeometry(2.4, 5.2, 6);
      _bm.makeTranslation(0, 4.6, 0);
      appendGeo(tb, c1, new THREE.Color(look.tree[0]!), _bm);
      c1.dispose();
      const c2 = new THREE.ConeGeometry(1.7, 4.0, 6);
      _bm.makeTranslation(0, 7.4, 0);
      appendGeo(tb, c2, new THREE.Color(look.tree[1]!), _bm);
      c2.dispose();
    } else if (look.type === 'poplar') {
      const trunk = new THREE.CylinderGeometry(0.24, 0.32, 3.0, 5);
      appendGeo(tb, trunk, new THREE.Color(look.tree[2]!));
      trunk.dispose();
      const c1 = new THREE.ConeGeometry(1.9, 9.0, 6);
      _bm.makeTranslation(0, 6.6, 0);
      appendGeo(tb, c1, new THREE.Color(look.tree[0]!), _bm);
      c1.dispose();
      const c2 = new THREE.ConeGeometry(1.3, 5.0, 6);
      _bm.makeTranslation(0, 10.2, 0);
      appendGeo(tb, c2, new THREE.Color(look.tree[1]!), _bm);
      c2.dispose();
    } else {
      const trunk = new THREE.CylinderGeometry(0.3, 0.42, 3.0, 5);
      appendGeo(tb, trunk, new THREE.Color(0x5a4632));
      trunk.dispose();
      const c1 = new THREE.OctahedronGeometry(3.2, 0);
      _bm.makeScale(1.15, 0.95, 1.15);
      _bm.setPosition(0, 6.2, 0);
      appendGeo(tb, c1, new THREE.Color(look.tree[0]!), _bm);
      c1.dispose();
      const c2 = new THREE.OctahedronGeometry(2.2, 0);
      _bm.makeScale(1.1, 0.9, 1.1);
      _bm.setPosition(1.3, 7.6, 0.4);
      appendGeo(tb, c2, new THREE.Color(look.tree[1]!), _bm);
      c2.dispose();
    }
    const trees = new THREE.InstancedMesh(bufGeo(tb), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }), def.trees);
    trees.name = 'circuit-trees';
    trees.frustumCulled = false;
    const d = new THREE.Object3D();
    let n = 0;
    let tries = 0;
    const bx0 = p.bbox.x0 - 130;
    const bx1 = p.bbox.x1 + 130;
    const bz0 = p.bbox.z0 - 130;
    const bz1 = p.bbox.z1 + 130;
    while (n < def.trees && tries < def.trees * 10) {
      tries++;
      const x = bx0 + rnd() * (bx1 - bx0);
      const z = bz0 + rnd() * (bz1 - bz0);
      const nn = nearestOn(p, x, z);
      if (!nn || nn.dist < B + 7 + rnd() * 10) continue;
      if (standSpots.some((s) => Math.hypot(s.x - x, s.z - z) < s.r)) continue;
      let bad = false;
      for (let t = 0; t < n; t += 1) {
        // cheap spacing: check against every 4th tree
        if (t % 4 !== 0) continue;
        const m4 = trees.instanceMatrix.array as Float32Array;
        const tx = m4[t * 16 + 12]!;
        const tz = m4[t * 16 + 14]!;
        if ((tx - x) * (tx - x) + (tz - z) * (tz - z) < 49) {
          bad = true;
          break;
        }
      }
      if (bad) continue;
      const s = 0.8 + rnd() * 0.75;
      d.position.set(x, 0, z);
      d.rotation.set(0, rnd() * 6.28, 0);
      d.scale.set(s, s * (0.9 + rnd() * 0.4), s);
      d.updateMatrix();
      trees.setMatrixAt(n, d.matrix);
      n++;
    }
    trees.count = n;
    trees.instanceMatrix.needsUpdate = true;
    w.group.add(trees);
  }

  /* ---------- Hills round the circuit for a soft horizon ---------- */
  {
    const cx = (p.bbox.x0 + p.bbox.x1) / 2;
    const cz = (p.bbox.z0 + p.bbox.z1) / 2;
    const hx0 = (p.bbox.x1 - p.bbox.x0) / 2;
    const hz0 = (p.bbox.z1 - p.bbox.z0) / 2;
    // Hills stand well outside the track corridor: their near edge is at least HILL_CLEAR metres
    // beyond the circuit bounding box, so no hill can sit on or over the track or its run-off.
    const HILL_CLEAR = 150;
    const hillCol = new THREE.Color(look.hill);
    const addHill = (hx: number, hz: number, R: number, Hh: number): void => {
      // Push the hill further out along its ray until every track point is at least HILL_CLEAR + R away.
      for (let t = 0; t < 60; t++) {
        let ok = true;
        for (let i = 0; i < M; i += 2) {
          if ((p.pts[i]!.x - hx) ** 2 + (p.pts[i]!.z - hz) ** 2 < (HILL_CLEAR + R) ** 2) { ok = false; break; }
        }
        if (ok) break;
        const ux = hx - cx;
        const uz = hz - cz;
        hx += ux * 0.05;
        hz += uz * 0.05;
      }
      w.hills.push({ x: hx, z: hz, r: R, h: Hh });
      const nn = 9;
      const rot = rnd() * 6.28;
      const bx: number[] = [];
      const bz: number[] = [];
      for (let i = 0; i < nn; i++) {
        const a = rot + (i / nn) * Math.PI * 2;
        const rr = R * (0.78 + rnd() * 0.42);
        bx.push(hx + Math.cos(a) * rr);
        bz.push(hz + Math.sin(a) * rr);
      }
      const ax = hx + (rnd() - 0.5) * R * 0.3;
      const az = hz + (rnd() - 0.5) * R * 0.3;
      const fade = look.hillHaze + rnd() * 0.2;
      for (let i = 0; i < nn; i++) {
        const j = (i + 1) % nn;
        const base = i % 2 ? shade(hillCol, 0.92) : hillCol;
        tri(buf, bx[i]!, -1, bz[i]!, ax, Hh, az, bx[j]!, -1, bz[j]!, base, fade);
      }
    };
    const count = 26;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.1;
      const R = 70 + rnd() * 45;
      const Hh = 20 + rnd() * 30;
      const out = 0.96 + rnd() * 0.1; // only push further out, never in
      addHill(cx + Math.cos(a) * (hx0 + HILL_CLEAR + R) * out, cz + Math.sin(a) * (hz0 + HILL_CLEAR + R) * out, R, Hh);
    }
  }

  /* ---------- Ship the opaque world as ONE mesh ---------- */
  {
    const mesh = new THREE.Mesh(bufGeo(buf), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    mesh.name = 'circuit-world';
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    w.group.add(mesh);
  }

  /* ---------- Ground: big grass plane with mown stripes ---------- */
  {
    const S = 3400;
    const tex = canvasTex(512, 512, (ctx, cw, ch) => {
      ctx.fillStyle = look.groundBase;
      ctx.fillRect(0, 0, cw, ch);
      ctx.fillStyle = look.groundStripe;
      for (let i = 0; i < ch; i += 64) ctx.fillRect(0, i, cw, 32);
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = look.groundPatch;
      const rr = rng32(def.name.charCodeAt(1) * 977 + 13);
      for (let i = 0; i < 90; i++) {
        ctx.beginPath();
        ctx.ellipse(rr() * cw, rr() * ch, 12 + rr() * 46, 8 + rr() * 26, rr() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
    const cxm = (p.bbox.x0 + p.bbox.x1) / 2;
    const czm = (p.bbox.z0 + p.bbox.z1) / 2;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(S, S).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, fog: false }));
    ground.name = 'circuit-ground';
    ground.position.set(Math.round(cxm), -0.08, Math.round(czm));
    ground.matrixAutoUpdate = false;
    ground.updateMatrix();
    w.group.add(ground);
  }

  /* ---------- Sky dome and sun ---------- */
  {
    const skyTex = canvasTex(1024, 512, (ctx, sw, sh) => {
      const hz = sh * 0.5;
      const g = ctx.createLinearGradient(0, 0, 0, hz);
      g.addColorStop(0, look.skyTop);
      g.addColorStop(0.55, look.skyMid);
      g.addColorStop(0.88, look.skyLow);
      g.addColorStop(1, look.skyLow);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, sw, hz);
      const hzHex = '#' + new THREE.Color(...look.haze).getHexString();
      ctx.fillStyle = hzHex;
      ctx.fillRect(0, hz, sw, sh - hz);
      const g2 = ctx.createLinearGradient(0, hz, 0, sh);
      g2.addColorStop(0, look.skyLow);
      g2.addColorStop(0.25, hzHex);
      g2.addColorStop(1, hzHex);
      ctx.fillStyle = g2;
      ctx.fillRect(0, hz, sw, sh - hz);
      // Flat clouds on a straight base.
      const cloud = (cx0: number, cy: number, cw: number, ch: number, alpha: number) => {
        for (const off of [-sw, 0, sw]) {
          const x = cx0 + off;
          ctx.fillStyle = `rgba(${look.cloud},${alpha})`;
          ctx.beginPath();
          ctx.rect(x - cw * 0.5, cy, cw, ch * 0.22);
          for (let k = 0; k < 4; k++) ctx.arc(x - cw * 0.34 + k * cw * 0.225, cy + ch * 0.06, ch * (0.3 + (k % 2) * 0.14), 0, Math.PI * 2);
          ctx.fill();
        }
      };
      const rr = rng32(def.name.charCodeAt(2) * 613 + 7);
      for (let i = 0; i < 7; i++) cloud((i / 7) * sw + rr() * 60, 60 + rr() * 120, 130 + rr() * 120, 46 + rr() * 40, look.cloudAlpha * (0.7 + rr() * 0.3));
    });
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(520, 24, 12),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthTest: false, depthWrite: false, fog: false, toneMapped: false }),
    );
    sky.name = 'circuit-sky';
    sky.renderOrder = -100;
    sky.frustumCulled = false;
    w.group.add(sky);
    w.sky = sky;
    if (look.sun) {
      const sunTex = canvasTex(128, 128, (ctx, sw, sh) => {
        const gr = ctx.createRadialGradient(sw / 2, sh / 2, 0, sw / 2, sh / 2, sw / 2);
        gr.addColorStop(0, 'rgba(255,252,240,1)');
        gr.addColorStop(0.22, 'rgba(255,248,222,1)');
        gr.addColorStop(0.3, 'rgba(255,242,206,0.4)');
        gr.addColorStop(1, 'rgba(255,240,206,0)');
        ctx.fillStyle = gr;
        ctx.fillRect(0, 0, sw, sh);
      });
      const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
      sun.name = 'circuit-sun';
      sun.scale.set(60, 60, 1);
      sun.frustumCulled = false;
      w.group.add(sun);
      w.sun = sun;
    }
  }
}
