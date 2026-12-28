// Static city tiling (performance round 2).
// Every static city mesh listed in CFG is bucketed into 300 m tiles at build time.
// Run time draws only tiles near the car (within the set's draw range) that the
// camera can see:
//   - Instanced sets keep ONE draw call: the near-tile instances are compacted to
//     the front of the instance buffers and the draw count is cut to them.
//   - Merged sets (district blocks and props) are split into one mesh per tile
//     and the far tiles are hidden.
// Bots, police, traffic, gates and the player car are NOT tiled here.
import * as THREE from 'three';

export const TILE_SIZE = 300;

interface TileCfg {
  range: number; // drawn when the car is this close to the tile (metres)
  mirror: number; // mirror pass reach (kept for tuning; the mirror sees the same near tiles)
  low: boolean; // drawn on LOW quality. Every set that carries collision (or hangs on something that does) must stay true, or LOW shows invisible walls.
}

const DEFAULT_CFG: TileCfg = { range: 320, mirror: 180, low: true };

const CFG: Record<string, Partial<TileCfg>> = {
  'instanced-buildings': { range: 260, mirror: 200, low: true },
  'vertical-neon-signs': { range: 285, mirror: 170, low: true },
  'vertical-sign-bodies': { range: 190, mirror: 0, low: false },
  'shopfront-signs': { range: 270, mirror: 160, low: true },
  'shopfront-sign-bodies': { range: 175, mirror: 0, low: false },
  'lamp-poles': { range: 300, mirror: 180, low: true }, // collides
  'lamp-arms': { range: 300, mirror: 0, low: true },
  'lamp-heads': { range: 340, mirror: 200, low: true },
  'lamp-cones-warm': { range: 150, mirror: 0, low: false },
  'lamp-cones-cool': { range: 150, mirror: 0, low: false },
  'signal-poles': { range: 220, mirror: 0, low: true }, // collides
  'signal-arms': { range: 220, mirror: 0, low: true },
  'signal-housings': { range: 220, mirror: 0, low: true },
  'signal-reds': { range: 300, mirror: 200, low: true },
  'signal-ped-lights': { range: 250, mirror: 0, low: true },
  'overpass-deck': { range: 280, mirror: 0, low: true }, // pillars collide
  'overpass-neon': { range: 280, mirror: 190, low: true },
  'overpass-neon-c': { range: 300, mirror: 180, low: true },
  'ad-boards': { range: 270, mirror: 170, low: false },
  'holo-boards': { range: 285, mirror: 0, low: false },
  'steam-vents': { range: 150, mirror: 0, low: false },
  'vent-grates': { range: 150, mirror: 0, low: false },
  'clutter-solids': { range: 170, mirror: 0, low: true }, // collides (baked boxes, barrels, cones, bags)
  'wayfind': { range: 240, mirror: 0, low: true },
  'clutter-boxes': { range: 200, mirror: 0, low: false },
  'clutter-barrels': { range: 180, mirror: 0, low: false },
  'clutter-cones': { range: 180, mirror: 0, low: false },
  'clutter-bags': { range: 150, mirror: 0, low: false },
  'clutter-puddles': { range: 110, mirror: 0, low: false },
  'clutter-oil': { range: 110, mirror: 0, low: false },
  'clutter-decals': { range: 110, mirror: 0, low: false },
  'clutter-flicker': { range: 130, mirror: 0, low: false },
  'clutter-paper': { range: 110, mirror: 0, low: false },
  'clutter-weeds': { range: 115, mirror: 0, low: false },
  'district-buildings': { range: 235, mirror: 135, low: true },
  'district-solid': { range: 205, mirror: 0, low: true }, // collides (trees, stalls, bins, containers, buses, quay walls...)
  'district-emit': { range: 230, mirror: 135, low: true },
  'district-decals': { range: 165, mirror: 0, low: true }, // water basins, gravel paths, lawns, car-park bays
  'district-pools': { range: 135, mirror: 0, low: false },
};

// Sets baked from instances into one merged mesh per tile (one material, vertex colours).
// Several source sets can share one output name.
const ALIAS: Record<string, string> = {
  'clutter-boxes': 'clutter-solids',
  'clutter-barrels': 'clutter-solids',
  'clutter-cones': 'clutter-solids',
  'clutter-bags': 'clutter-solids',
};
const BAKED = new Set(['clutter-solids']);

interface TileRect {
  k: string;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

interface InstSet {
  kind: 'inst';
  name: string;
  mesh: THREE.InstancedMesh;
  cfg: TileCfg;
  tiles: (TileRect & { s: number; e: number; box: THREE.Box3 })[];
  sig: string;
  base: boolean;
  origMask: number;
  // master copies of the instance buffers, in tile order
  mat: Float32Array;
  col: Float32Array | null;
  attrs: { key: string; item: number; src: Float32Array }[];
}

interface MergedPiece extends TileRect {
  name: string;
  mesh: THREE.Mesh;
  box: THREE.Box3;
  cfg: TileCfg;
  base: boolean;
  origMask: number;
}

export interface Tiling {
  root: THREE.Group;
  setVisible(name: string, on: boolean): void;
  setMaterial(name: string, mat: THREE.Material): void;
  /** LOW: reflected detail set drops the sets marked low: false. */
  setMirror(maxDist: number, low: boolean): void;
  /** Per-quality detail: scale every draw range and skip the detail sets (low: false) when light. */
  setDetail(scale: number, light: boolean): void;
  update(x: number, z: number, frustum: THREE.Frustum, mirror: boolean): void;
  stats(): { tiles: number; visible: number };
}

function tileKey(x: number, z: number): string {
  return `${Math.floor(x / TILE_SIZE)},${Math.floor(z / TILE_SIZE)}`;
}

function rectOf(k: string): TileRect {
  const tx = Number(k.split(',')[0]);
  const tz = Number(k.split(',')[1]);
  return { k, x0: tx * TILE_SIZE, x1: (tx + 1) * TILE_SIZE, z0: tz * TILE_SIZE, z1: (tz + 1) * TILE_SIZE };
}

const REFLECT_BIT = 2; // layer 1

export function buildTiles(root: THREE.Object3D): Tiling {
  const troot = new THREE.Group();
  troot.name = 'city-tiles';
  root.add(troot);
  const instSets: InstSet[] = [];
  const merged: MergedPiece[] = [];
  const cands: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && (CFG[m.name] || ALIAS[m.name])) cands.push(m);
  });
  // Baked buckets: name -> tile -> raw arrays. Built into merged meshes after the loop.
  interface BakeBuf { pos: number[]; nor: number[]; col: number[] }
  const baked = new Map<string, { mat: THREE.Material; layers: number; renderOrder: number; userData: Record<string, unknown>; tiles: Map<string, BakeBuf> }>();
  const cfgOf = (name: string): TileCfg => ({ ...DEFAULT_CFG, ...(CFG[name] ?? {}) });

  for (const src of cands) {
    const name = ALIAS[src.name] ?? src.name;
    const cfg = cfgOf(name);
    const im = src as THREE.InstancedMesh;
    if (im.isInstancedMesh && BAKED.has(name)) {
      // Bake the instances into vertex-coloured triangles, grouped by tile.
      let b = baked.get(name);
      if (!b) {
        b = { mat: src.material as THREE.Material, layers: src.layers.mask, renderOrder: src.renderOrder, userData: { ...src.userData }, tiles: new Map() };
        baked.set(name, b);
      }
      const base = src.geometry.index ? src.geometry.toNonIndexed() : src.geometry;
      const bp = base.getAttribute('position') as THREE.BufferAttribute;
      const bn = base.getAttribute('normal') as THREE.BufferAttribute;
      const matColor = (src.material as THREE.MeshStandardMaterial).color ?? new THREE.Color(1, 1, 1);
      const useCol = (src.material as THREE.MeshStandardMaterial).vertexColors === true || !!im.instanceColor;
      const mats = im.instanceMatrix.array as Float32Array;
      const ic = im.instanceColor ? (im.instanceColor.array as Float32Array) : null;
      const e = new THREE.Matrix4();
      const nm = new THREE.Matrix3();
      const v = new THREE.Vector3();
      for (let i = 0; i < im.count; i++) {
        const k = tileKey(mats[i * 16 + 12]!, mats[i * 16 + 14]!);
        let tb = b.tiles.get(k);
        if (!tb) {
          tb = { pos: [], nor: [], col: [] };
          b.tiles.set(k, tb);
        }
        e.fromArray(mats, i * 16);
        nm.getNormalMatrix(e);
        const cr = (ic ? ic[i * 3]! : 1) * matColor.r;
        const cg = (ic ? ic[i * 3 + 1]! : 1) * matColor.g;
        const cb = (ic ? ic[i * 3 + 2]! : 1) * matColor.b;
        for (let q = 0; q < bp.count; q++) {
          v.set(bp.getX(q), bp.getY(q), bp.getZ(q)).applyMatrix4(e);
          tb.pos.push(v.x, v.y, v.z);
          v.set(bn.getX(q), bn.getY(q), bn.getZ(q)).applyMatrix3(nm).normalize();
          tb.nor.push(v.x, v.y, v.z);
          if (useCol) tb.col.push(cr, cg, cb);
        }
      }
      src.parent!.remove(src);
    } else if (im.isInstancedMesh) {
      const n = im.count;
      const matSrc = im.instanceMatrix.array as Float32Array;
      const colSrc = im.instanceColor ? (im.instanceColor.array as Float32Array) : null;
      // Instanced attributes on the geometry (signs, buildings, holo boards) stay on the geometry and are reordered too.
      const geoAttrs = im.geometry.attributes;
      const instAttrKeys = Object.keys(geoAttrs).filter((k) =>
        (geoAttrs[k] as unknown as { isInstancedBufferAttribute?: boolean }).isInstancedBufferAttribute,
      );
      const buckets = new Map<string, number[]>();
      for (let i = 0; i < n; i++) {
        const k = tileKey(matSrc[i * 16 + 12]!, matSrc[i * 16 + 14]!);
        const list = buckets.get(k) ?? [];
        list.push(i);
        buckets.set(k, list);
      }
      const keys = [...buckets.keys()].sort();
      const order: number[] = [];
      const tiles: InstSet['tiles'] = [];
      for (const k of keys) {
        const idx = buckets.get(k)!;
        const r = rectOf(k);
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const i of idx) {
          const x = matSrc[i * 16 + 12]!;
          const z = matSrc[i * 16 + 14]!;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
        tiles.push({
          ...r,
          s: order.length,
          e: order.length + idx.length,
          // Tile box for the frustum test: the tile cell plus a margin so big pieces do not pop.
          box: new THREE.Box3(new THREE.Vector3(Math.min(r.x0 - 40, minX - 25), -2, Math.min(r.z0 - 40, minZ - 25)), new THREE.Vector3(Math.max(r.x1 + 40, maxX + 25), 80, Math.max(r.z1 + 40, maxZ + 25))),
        });
        for (const i of idx) order.push(i);
      }
      // Reorder every instance buffer into tile order (master copies).
      const mat = new Float32Array(n * 16);
      const dstMat = im.instanceMatrix.array as Float32Array;
      const col = colSrc ? new Float32Array(n * 3) : null;
      const dstCol = im.instanceColor ? (im.instanceColor.array as Float32Array) : null;
      const attrs: InstSet['attrs'] = [];
      const dstAttrs: Float32Array[] = [];
      for (const key of instAttrKeys) {
        const a = geoAttrs[key] as THREE.InstancedBufferAttribute;
        attrs.push({ key, item: a.itemSize, src: new Float32Array(n * a.itemSize) });
        dstAttrs.push(a.array as Float32Array);
      }
      for (let j = 0; j < n; j++) {
        const i = order[j]!;
        for (let q = 0; q < 16; q++) mat[j * 16 + q] = matSrc[i * 16 + q]!;
        if (col) for (let q = 0; q < 3; q++) col[j * 3 + q] = colSrc![i * 3 + q]!;
        for (let ai = 0; ai < attrs.length; ai++) {
          const it = attrs[ai]!.item;
          for (let q = 0; q < it; q++) attrs[ai]!.src[j * it + q] = dstAttrs[ai]![i * it + q]!;
        }
      }
      dstMat.set(mat);
      if (dstCol && col) dstCol.set(col);
      attrs.forEach((a, ai) => dstAttrs[ai]!.set(a.src));
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      for (const a of attrs) (geoAttrs[a.key] as THREE.InstancedBufferAttribute).needsUpdate = true;
      im.frustumCulled = false;
      // Sets with mirror: 0 do not draw in the wet-road mirror pass at all.
      if (cfg.mirror === 0) im.layers.mask &= ~REFLECT_BIT;
      const origMask = im.layers.mask;
      instSets.push({
        kind: 'inst',
        name,
        mesh: im,
        cfg,
        tiles,
        sig: '',
        base: im.visible,
        origMask,
        mat,
        col,
        attrs,
      });
    } else {
      // Merged static geometry: split by triangle centre into one mesh per tile.
      const base = src.geometry.index ? src.geometry.toNonIndexed() : src.geometry;
      const pos = base.getAttribute('position') as THREE.BufferAttribute;
      const names = Object.keys(base.attributes);
      const triCount = Math.floor(pos.count / 3);
      const buckets = new Map<string, number[]>();
      for (let t = 0; t < triCount; t++) {
        const cx = (pos.getX(t * 3) + pos.getX(t * 3 + 1) + pos.getX(t * 3 + 2)) / 3;
        const cz = (pos.getZ(t * 3) + pos.getZ(t * 3 + 1) + pos.getZ(t * 3 + 2)) / 3;
        const k = tileKey(cx, cz);
        const list = buckets.get(k) ?? [];
        list.push(t);
        buckets.set(k, list);
      }
      for (const [k, tris] of buckets) {
        const g = new THREE.BufferGeometry();
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const n of names) {
          const a = base.getAttribute(n) as THREE.BufferAttribute;
          const item = a.itemSize;
          const arr = new Float32Array(tris.length * 3 * item);
          const asArr = a.array as ArrayLike<number>;
          let o = 0;
          for (const t of tris) {
            const s = t * 3 * item;
            for (let i = 0; i < 3 * item; i++) arr[o++] = asArr[s + i]!;
          }
          g.setAttribute(n, new THREE.BufferAttribute(arr, item));
          if (n === 'position') {
            for (let v = 0; v < tris.length * 3; v++) {
              const x = arr[v * 3]!;
              const z = arr[v * 3 + 2]!;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (z < minZ) minZ = z;
              if (z > maxZ) maxZ = z;
            }
          }
        }
        const m = new THREE.Mesh(g, src.material as THREE.Material);
        m.name = name;
        m.layers.mask = src.layers.mask;
        m.renderOrder = src.renderOrder;
        m.frustumCulled = false;
        m.matrixAutoUpdate = false;
        m.userData = { ...src.userData };
        if (cfg.mirror === 0) m.layers.mask &= ~REFLECT_BIT;
        const r = rectOf(k);
        troot.add(m);
        merged.push({
          ...r,
          name,
          mesh: m,
          box: new THREE.Box3(new THREE.Vector3(Math.min(r.x0 - 20, minX - 10), -2, Math.min(r.z0 - 20, minZ - 10)), new THREE.Vector3(Math.max(r.x1 + 20, maxX + 10), 80, Math.max(r.z1 + 20, maxZ + 10))),
          cfg,
          base: true,
          origMask: m.layers.mask,
        });
      }
      src.parent!.remove(src);
    }
  }

  // Build the baked merged meshes from their buckets.
  for (const [name, b] of baked) {
    const cfg = cfgOf(name);
    for (const [k, tb] of b.tiles) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(tb.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(tb.nor, 3));
      if (tb.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(tb.col, 3));
      let m: THREE.Mesh;
      if (tb.col.length && (b.mat as THREE.MeshStandardMaterial).vertexColors !== true) {
        // Instanced colour needs a vertex-coloured copy of the material so tiles share nothing mutable.
        const mc = (b.mat as THREE.MeshStandardMaterial).clone();
        mc.vertexColors = true;
        mc.color.setRGB(1, 1, 1);
        m = new THREE.Mesh(g, mc);
      } else {
        m = new THREE.Mesh(g, b.mat);
      }
      m.name = name;
      m.layers.mask = b.layers;
      m.renderOrder = b.renderOrder;
      m.frustumCulled = false;
      m.matrixAutoUpdate = false;
      m.userData = { ...b.userData };
      if (cfg.mirror === 0) m.layers.mask &= ~REFLECT_BIT;
      const r = rectOf(k);
      troot.add(m);
      merged.push({ ...r, name, mesh: m, box: new THREE.Box3(new THREE.Vector3(r.x0 - 20, -2, r.z0 - 20), new THREE.Vector3(r.x1 + 20, 80, r.z1 + 20)), cfg, base: true, origMask: m.layers.mask });
    }
  }

  let mirrorLow = false;
  let rangeScale = 1;
  let lightDetail = false;
  let lastVisible = 0;
  const tileKeysAll = new Set<string>();
  for (const s of instSets) for (const t of s.tiles) tileKeysAll.add(t.k);
  for (const p of merged) tileKeysAll.add(p.k);

  function distTo(x: number, z: number, r: TileRect): number {
    const dx = x < r.x0 ? r.x0 - x : x > r.x1 ? x - r.x1 : 0;
    const dz = z < r.z0 ? r.z0 - z : z > r.z1 ? z - r.z1 : 0;
    return Math.hypot(dx, dz);
  }

  function compact(s: InstSet, chosen: InstSet['tiles']): void {
    const dstMat = s.mesh.instanceMatrix.array as Float32Array;
    let o = 0;
    for (const t of chosen) {
      dstMat.set(s.mat.subarray(t.s * 16, t.e * 16), o * 16);
      o += t.e - t.s;
    }
    if (s.col && s.mesh.instanceColor) {
      const dstCol = s.mesh.instanceColor.array as Float32Array;
      o = 0;
      for (const t of chosen) {
        dstCol.set(s.col.subarray(t.s * 3, t.e * 3), o * 3);
        o += t.e - t.s;
      }
      s.mesh.instanceColor.needsUpdate = true;
    }
    for (const a of s.attrs) {
      const dst = (s.mesh.geometry.attributes[a.key] as THREE.InstancedBufferAttribute).array as Float32Array;
      o = 0;
      for (const t of chosen) {
        dst.set(a.src.subarray(t.s * a.item, t.e * a.item), o * a.item);
        o += t.e - t.s;
      }
      (s.mesh.geometry.attributes[a.key] as THREE.InstancedBufferAttribute).needsUpdate = true;
    }
    s.mesh.count = o;
    s.mesh.instanceMatrix.needsUpdate = true;
  }

  const tiling: Tiling = {
    root: troot,
    setVisible(name, on) {
      for (const s of instSets) if (s.name === name) s.base = on;
      for (const p of merged) if (p.name === name) {
        p.base = on;
        p.mesh.visible = on && p.mesh.visible;
      }
    },
    setMaterial(name, mat) {
      for (const s of instSets) if (s.name === name) s.mesh.material = mat;
      for (const p of merged) if (p.name === name) p.mesh.material = mat;
    },
    setMirror(_maxDist, low) {
      if (low === mirrorLow) return;
      mirrorLow = low;
      // LOW mirror: drop the reflected detail sets (clutter, bodies, cones, signs on poles...).
      for (const s of instSets) {
        if (!(s.origMask & REFLECT_BIT)) continue;
        s.mesh.layers.mask = low && !s.cfg.low ? s.origMask & ~REFLECT_BIT : s.origMask;
      }
      for (const p of merged) {
        if (!(p.origMask & REFLECT_BIT)) continue;
        p.mesh.layers.mask = low && !p.cfg.low ? p.origMask & ~REFLECT_BIT : p.origMask;
      }
    },
    setDetail(scale, light) {
      if (scale === rangeScale && light === lightDetail) return;
      rangeScale = scale;
      lightDetail = light;
      for (const s of instSets) s.sig = '';
    },
    update(x, z, frustum, mirror) {
      if (mirror) {
        // Mirror pass: instanced sets keep the main pass's near-tile instances (their layer mask decides);
        // merged pieces draw only within their own mirror reach.
        for (const p of merged) {
          p.mesh.visible = p.base && p.cfg.mirror > 0 && (p.origMask & REFLECT_BIT) !== 0 && distTo(x, z, p) <= p.cfg.mirror && (!mirrorLow || p.cfg.low);
        }
        return;
      }
      let vis = 0;
      const seen = new Set<string>();
      for (const s of instSets) {
        const chosen: InstSet['tiles'] = [];
        if (lightDetail && !s.cfg.low) {
          if (s.sig !== '') {
            s.sig = '';
            s.mesh.count = 0;
          }
          s.mesh.visible = false;
          continue;
        }
        const reach = s.cfg.range * rangeScale;
        for (const t of s.tiles) {
          if (distTo(x, z, t) > reach) continue;
          if (!frustum.intersectsBox(t.box)) continue;
          chosen.push(t);
          seen.add(t.k);
        }
        const sig = chosen.map((t) => t.k).join(',');
        if (sig !== s.sig) {
          s.sig = sig;
          compact(s, chosen);
        }
        s.mesh.visible = s.base && chosen.length > 0;
        if (s.mesh.visible) vis++;
      }
      for (const p of merged) {
        const show = p.base && !(lightDetail && !p.cfg.low) && distTo(x, z, p) <= p.cfg.range * rangeScale && frustum.intersectsBox(p.box);
        p.mesh.visible = show;
        if (show) {
          vis++;
          seen.add(p.k);
        }
      }
      lastVisible = seen.size;
      void tileKeysAll;
    },
    stats() {
      return { tiles: tileKeysAll.size, visible: lastVisible };
    },
  };
  return tiling;
}
