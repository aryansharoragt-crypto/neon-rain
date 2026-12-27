import * as THREE from 'three';
import { REFLECT_LAYER } from './config';
import { BLOCKS, HROADS, JUNCTIONS, segmentHitsBlock, VROADS } from './layout';
import type { GameTextures } from './textures';
import { makeCarGeometry } from './traffic';

export interface ChasePlayer {
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  speed: number; // forward speed, m/s
}

export interface CopContact {
  impact: number;
  bust: number;
  copIndex: number;
}

export interface PoliceFrame {
  contacts: CopContact[];
  nearestDist: number;
  nearestX: number;
  nearestZ: number;
  siren: number; // 0..1, loudness for the audio
  pinned: boolean;
  seen: boolean;
  active: number;
}

export interface Cop {
  index: number;
  active: boolean;
  group: THREE.Group;
  x: number;
  z: number;
  heading: number;
  speed: number;
  vx: number;
  vz: number;
  role: number;
  stun: number;
  hitCd: number;
  stuck: number;
  via: boolean;
  viaX: number;
  viaZ: number;
  lastX: number;
  lastZ: number;
  lost: number;
}

export interface PoliceSystem {
  cops: Cop[];
  spawn(x: number, z: number, heading: number, role: number): Cop | null;
  removeFarthest(x: number, z: number): Cop | null;
  clear(): void;
  update(dt: number, time: number, p: ChasePlayer, stars: number, canMove: boolean): PoliceFrame;
  applyEnvMap(env: THREE.Texture): void;
  nearest(x: number, z: number): { dist: number; cop: Cop } | null;
}

export const MAX_COPS = 4;
const COP_R = 1.12;
const PLAYER_R = 1.3;

export function createPolice(scene: THREE.Scene, tex: GameTextures): PoliceSystem {
  const geo = makeCarGeometry();
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, color: 0xe9eef7, roughness: 0.4, metalness: 0.45, envMapIntensity: 0.8 });
  const redMat = new THREE.MeshBasicMaterial({ color: 0x220404, toneMapped: false, fog: false });
  const blueMat = new THREE.MeshBasicMaterial({ color: 0x040a22, toneMapped: false, fog: false });
  const headMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 2.1, 1.6), toneMapped: false, fog: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.4, 0.2, 0.12), toneMapped: false, fog: false });
  const sirenRedMat = new THREE.SpriteMaterial({ map: tex.glow, color: new THREE.Color().setRGB(1.8, 0.16, 0.1), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const sirenBlueMat = new THREE.SpriteMaterial({ map: tex.glow, color: new THREE.Color().setRGB(0.16, 0.4, 1.9), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  const barGeo = new THREE.BoxGeometry(0.56, 0.15, 0.3);
  const frontBarGeo = new THREE.BoxGeometry(1.45, 0.1, 0.06);
  const rearBarGeo = new THREE.BoxGeometry(1.55, 0.09, 0.06);

  const cops: Cop[] = [];
  for (let i = 0; i < MAX_COPS; i++) {
    const g = new THREE.Group();
    g.name = `police-${i}`;
    g.visible = false;
    const body = new THREE.Mesh(geo, bodyMat);
    body.layers.enable(REFLECT_LAYER);
    g.add(body);
    const rBar = new THREE.Mesh(barGeo, redMat);
    rBar.position.set(0.31, 1.4, 0.1);
    g.add(rBar);
    const bBar = new THREE.Mesh(barGeo, blueMat);
    bBar.position.set(-0.31, 1.4, 0.1);
    g.add(bBar);
    const front = new THREE.Mesh(frontBarGeo, headMat);
    front.position.set(0, 0.66, -2.18);
    g.add(front);
    const rear = new THREE.Mesh(rearBarGeo, tailMat);
    rear.position.set(0, 0.72, 2.18);
    g.add(rear);
    const sr = new THREE.Sprite(sirenRedMat);
    sr.position.set(0.31, 1.62, 0.1);
    sr.scale.set(3.0, 3.0, 1);
    sr.layers.enable(REFLECT_LAYER);
    g.add(sr);
    const sb = new THREE.Sprite(sirenBlueMat);
    sb.position.set(-0.31, 1.62, 0.1);
    sb.scale.set(3.0, 3.0, 1);
    sb.layers.enable(REFLECT_LAYER);
    g.add(sb);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.layers.enable(REFLECT_LAYER);
    });
    scene.add(g);
    cops.push({ index: i, active: false, group: g, x: 0, z: 0, heading: 0, speed: 0, vx: 0, vz: 0, role: 0, stun: 0, hitCd: 0, stuck: 0, via: false, viaX: 0, viaZ: 0, lastX: NaN, lastZ: NaN, lost: 0 });
  }

  const wrap = (a: number) => {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };

  function bestJunction(x: number, z: number, px: number, pz: number, px2: number, pz2: number) {
    let best: { x: number; z: number; cost: number } | null = null;
    for (const j of JUNCTIONS) {
      const cost = Math.hypot(j.x - x, j.z - z) + Math.hypot(px - j.x, pz - j.z) + (segmentHitsBlock(j.x, j.z, px2, pz2) ? 60 : 0);
      if (!best || cost < best.cost) best = { x: j.x, z: j.z, cost };
    }
    return best!;
  }

  // Keep a unit on the asphalt: pick the street corridor it is in, then move along
  // that corridor toward the target's coordinate. This stops units wedging on block corners.
  function roadWaypoint(x: number, z: number, tx: number, tz: number, px: number, pz: number): { x: number; z: number } {
    let best: { axis: 'z' | 'x'; pos: number; half: number; lo: number; hi: number; d: number } | null = null;
    for (const v of VROADS) {
      if (z < Math.min(v.z0, -360) - 2 || z > Math.max(v.z1, 40) + 2) continue;
      const d = Math.abs(x - v.pos) - v.half;
      if (d <= 0.8 && (!best || d < best.d)) best = { axis: 'z', pos: v.pos, half: v.half, lo: v.id === 'main' ? -418 : v.z0, hi: v.id === 'main' ? 50 : v.z1, d };
    }
    for (const h of HROADS) {
      if (x < h.x0 - 2 || x > h.x1 + 2) continue;
      const d = Math.abs(z - h.pos) - h.half;
      if (d <= 0.8 && (!best || d < best.d)) best = { axis: 'x', pos: h.pos, half: h.half, lo: h.x0, hi: h.x1, d };
    }
    if (!best) return { x: px, z: pz };
    const r = best;
    if (r.axis === 'z') {
      // Center of the corridor, nudged toward the target side.
      const side = Math.max(-r.half + 2.0, Math.min(r.half - 2.0, x - r.pos));
      const cx = r.pos + side * 0.82;
      const dirZ = Math.sign(tz - z) || 1;
      const nz = Math.max(r.lo + 3, Math.min(r.hi - 3, z + dirZ * 11));
      return { x: cx, z: nz };
    }
    const side = Math.max(-r.half + 2.0, Math.min(r.half - 2.0, z - r.pos));
    const cz = r.pos + side * 0.82;
    const dirX = Math.sign(tx - x) || 1;
    const nx = Math.max(r.lo + 3, Math.min(r.hi - 3, x + dirX * 11));
    return { x: nx, z: cz };
  }

  function resolveBlocks(o: { x: number; z: number }, r: number): boolean {
    let hit = false;
    for (const b of BLOCKS) {
      const cx = Math.max(b.x0, Math.min(b.x1, o.x));
      const cz = Math.max(b.z0, Math.min(b.z1, o.z));
      const dx = o.x - cx;
      const dz = o.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        hit = true;
        if (d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const push = r - d;
          o.x += (dx / d) * push;
          o.z += (dz / d) * push;
        } else {
          // Centre is inside the block: push out through the nearest face.
          const l = o.x - b.x0;
          const rr = b.x1 - o.x;
          const t = o.z - b.z0;
          const bb = b.z1 - o.z;
          const m = Math.min(l, rr, t, bb);
          if (m === l) o.x = b.x0 - r;
          else if (m === rr) o.x = b.x1 + r;
          else if (m === t) o.z = b.z0 - r;
          else o.z = b.z1 + r;
        }
      }
    }
    return hit;
  }

  const frame: PoliceFrame = { contacts: [], nearestDist: 9999, nearestX: 0, nearestZ: 0, siren: 0, pinned: false, seen: false, active: 0 };

  function update(dt: number, time: number, p: ChasePlayer, stars: number, canMove: boolean): PoliceFrame {
    frame.contacts.length = 0;
    frame.nearestDist = 9999;
    frame.nearestX = 0;
    frame.nearestZ = 0;
    frame.siren = 0;
    frame.pinned = false;
    frame.seen = false;
    frame.active = 0;

    // Light bar strobe, shared by every unit.
    const strobe = Math.floor(time * 9) % 2 === 0;
    redMat.color.setRGB(strobe ? 3.4 : 0.16, strobe ? 0.14 : 0.01, strobe ? 0.06 : 0.0);
    blueMat.color.setRGB(strobe ? 0.05 : 0.12, strobe ? 0.08 : 0.3, strobe ? 0.03 : 3.6);
    sirenRedMat.opacity = strobe ? 0.9 : 0.14;
    sirenBlueMat.opacity = strobe ? 0.14 : 0.9;

    const pfx = -Math.sin(p.heading);
    const pfz = -Math.cos(p.heading);
    const prx = -pfz;
    const prz = pfx;

    for (const c of cops) {
      if (!c.active) continue;
      frame.active++;
      c.stun = Math.max(0, c.stun - dt);
      c.hitCd = Math.max(0, c.hitCd - dt);
      const dxp = p.x - c.x;
      const dzp = p.z - c.z;
      const dist = Math.hypot(dxp, dzp);
      if (dist < frame.nearestDist) {
        frame.nearestDist = dist;
        frame.nearestX = c.x;
        frame.nearestZ = c.z;
      }
      const level = Math.max(0, Math.min(1, 1 - dist / 75));
      frame.siren = Math.max(frame.siren, level);
      // Units keep sight of the player on a clear line up to 160 m (well past the fog line).
      // Without sight they only know the last place they saw the player, so ducking
      // behind a block or leaving the area lets the heat cool.
      if (!isFinite(c.lastX)) {
        c.lastX = p.x;
        c.lastZ = p.z;
      }
      const los = dist < 160 && !segmentHitsBlock(c.x, c.z, p.x, p.z);
      if (los) {
        frame.seen = true;
        c.lastX = p.x;
        c.lastZ = p.z;
        c.lost = 0;
      } else {
        c.lost += dt;
      }
      let qx = los ? p.x : c.lastX;
      let qz = los ? p.z : c.lastZ;
      let qDist = Math.hypot(qx - c.x, qz - c.z);
      // Reached the last known spot and still nothing in sight: sweep to another junction nearby.
      if (!los && qDist < 7) {
        let bx = qx;
        let bz = qz;
        let bestSc = -1e9;
        for (const j of JUNCTIONS) {
          const dq = Math.hypot(j.x - qx, j.z - qz);
          const dc = Math.hypot(j.x - c.x, j.z - c.z);
          if (dq < 14 || dq > 140 || dc < 14) continue;
          const sc = Math.random() * 70 - dq * 0.35 - Math.max(0, dc - 80) * 0.4;
          if (sc > bestSc) {
            bestSc = sc;
            bx = j.x;
            bz = j.z;
          }
        }
        c.lastX = bx;
        c.lastZ = bz;
        c.via = false;
        qx = bx;
        qz = bz;
        qDist = Math.hypot(qx - c.x, qz - c.z);
      }

      // ---- Target selection ----
      let tx = qx + (los ? p.vx * 0.28 : 0);
      let tz = qz + (los ? p.vz * 0.28 : 0);
      const interceptBlocked = segmentHitsBlock(c.x, c.z, qx, qz);
      if (interceptBlocked) {
        // Follow the grid: keep the current via-junction until it is reached, then
        // pick the junction that shortens the route most. Keeps units from dithering.
        if (!c.via || Math.hypot(c.viaX - c.x, c.viaZ - c.z) < 7) {
          const j = bestJunction(c.x, c.z, qx, qz, qx, qz);
          c.via = true;
          c.viaX = j.x;
          c.viaZ = j.z;
        }
        tx = c.viaX;
        tz = c.viaZ;
      } else if (los && dist > 13 && c.role > 0) {
        c.via = false;
        // Box the player in: one unit cuts ahead on the left, another on the right.
        const side = c.role % 2 === 1 ? 1 : -1;
        const ahead = 7 + c.role * 2.2;
        tx = p.x + pfx * ahead + prx * 4.8 * side;
        tz = p.z + pfz * ahead + prz * 4.8 * side;
        if (segmentHitsBlock(c.x, c.z, tx, tz)) {
          tx = p.x;
          tz = p.z;
        }
      } else {
        c.via = false;
      }
      // When the straight line to the target crosses a building, follow the street grid.
      if (segmentHitsBlock(c.x, c.z, tx, tz) || c.stuck > 0.25) {
        const wp = roadWaypoint(c.x, c.z, tx, tz, p.x, p.z);
        tx = wp.x;
        tz = wp.z;
      }
      const tdx = tx - c.x;
      const tdz = tz - c.z;
      const desiredHeading = Math.atan2(-tdx, -tdz);
      const diff = wrap(desiredHeading - c.heading);
      const copMax = 35 + stars * 3.0 + (c.role === 0 ? 2.0 : 0);
      let targetSpeed = copMax;
      if (Math.abs(diff) > 0.3) targetSpeed *= Math.max(0.28, 1 - (Math.abs(diff) - 0.3) * 0.95);
      if (Math.abs(diff) > 0.9) targetSpeed = Math.min(targetSpeed, 12);
      if (los && dist < 7) targetSpeed = Math.min(targetSpeed, Math.max(8, Math.abs(p.speed) + 4));
      if (!los) targetSpeed *= 0.8;
      if (c.stun > 0 || !canMove) targetSpeed = 0;
      const accel = targetSpeed > c.speed ? 15 : 26;
      c.speed = targetSpeed > c.speed ? Math.min(targetSpeed, c.speed + accel * dt) : Math.max(targetSpeed, c.speed - accel * dt);
      // Reverse out if we are nose-in against a wall and nearly stopped.
      const turnRate = 2.15;
      if (c.stun <= 0) c.heading += Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
      const fx = -Math.sin(c.heading);
      const fz = -Math.cos(c.heading);
      const nx = c.x + fx * c.speed * dt;
      const nz = c.z + fz * c.speed * dt;
      const test = { x: nx, z: nz };
      const hit = resolveBlocks(test, COP_R);
      test.x = Math.max(-199, Math.min(199, test.x));
      test.z = Math.max(-419, Math.min(51, test.z));
      if (hit) {
        c.stuck += dt;
        c.speed *= Math.max(0, 1 - 2.8 * dt);
        if (c.stuck > 0.4) {
          // Slip around the corner: steer toward the open side of the road grid.
          c.heading += (c.role % 2 === 0 ? 1 : -1) * 1.3 * dt + Math.sign(diff) * 0.9 * dt;
        }
      } else {
        c.stuck = Math.max(0, c.stuck - dt * 2);
      }
      c.vx = (test.x - c.x) / Math.max(dt, 1e-4);
      c.vz = (test.z - c.z) / Math.max(dt, 1e-4);
      c.x = test.x;
      c.z = test.z;

      // ---- Contact with the player: push, ram damage, pin ----
      const ddx = p.x - c.x;
      const ddz = p.z - c.z;
      const dd = Math.hypot(ddx, ddz);
      const R = PLAYER_R + COP_R;
      if (dd < R && dd > 1e-4) {
        const nx2 = ddx / dd;
        const nz2 = ddz / dd;
        const pen = R - dd;
        p.x += nx2 * pen * 0.8;
        p.z += nz2 * pen * 0.8;
        c.x -= nx2 * pen * 0.2;
        c.z -= nz2 * pen * 0.2;
        const rvx = p.vx - c.vx;
        const rvz = p.vz - c.vz;
        const closing = -(rvx * nx2 + rvz * nz2);
        if (closing > 0) {
          const j = closing * 0.95;
          p.vx += nx2 * j * 0.85;
          p.vz += nz2 * j * 0.85;
          c.speed *= 0.6;
          c.vx -= nx2 * j * 0.3;
          c.vz -= nz2 * j * 0.3;
          if (c.hitCd <= 0) {
            c.hitCd = 0.55;
            c.stun = 0.4;
            frame.contacts.push({ impact: closing, bust: Math.max(0.07, Math.min(0.32, closing / 24)), copIndex: c.index });
          }
        }
      }
      if (dd < 5.6 && Math.abs(p.speed) < 4.4) frame.pinned = true;

      // ---- Visuals ----
      c.group.position.set(c.x, 0, c.z);
      c.group.rotation.y = c.heading;
    }
    return frame;
  }

  function spawn(x: number, z: number, heading: number, role: number): Cop | null {
    const c = cops.find((k) => !k.active);
    if (!c) return null;
    c.active = true;
    c.x = x;
    c.z = z;
    c.heading = heading;
    c.speed = 6;
    c.vx = 0;
    c.vz = 0;
    c.role = role;
    c.stun = 0;
    c.hitCd = 0.8;
    c.stuck = 0;
    c.via = false;
    c.lastX = NaN;
    c.lastZ = NaN;
    c.lost = 0;
    c.group.position.set(x, 0, z);
    c.group.rotation.y = heading;
    c.group.visible = true;
    return c;
  }

  function removeFarthest(x: number, z: number): Cop | null {
    let best: Cop | null = null;
    let bd = -1;
    for (const c of cops) {
      if (!c.active) continue;
      const d = Math.hypot(c.x - x, c.z - z);
      if (d > bd) {
        bd = d;
        best = c;
      }
    }
    if (best) {
      best.active = false;
      best.group.visible = false;
    }
    return best;
  }

  return {
    cops,
    spawn,
    removeFarthest,
    clear() {
      for (const c of cops) {
        c.active = false;
        c.group.visible = false;
      }
    },
    update,
    applyEnvMap(env: THREE.Texture) {
      bodyMat.envMap = env;
      bodyMat.needsUpdate = true;
    },
    nearest(x: number, z: number) {
      let best: { dist: number; cop: Cop } | null = null;
      for (const c of cops) {
        if (!c.active) continue;
        const dist = Math.hypot(c.x - x, c.z - z);
        if (!best || dist < best.dist) best = { dist, cop: c };
      }
      return best;
    },
  };
}
