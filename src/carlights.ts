import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { CarVisual } from './car';
import { makeBeamTexture } from './neon';

export interface CarLights {
  update(brake: boolean, dir: number, time: number): void;
}

/**
 * Extra night lights for the player car, kept out of car.ts so the body model
 * stays untouched: a headlight beam on the wet road, a red wash behind the tail
 * lights, amber indicators that blink on the turning side, and brake glows that
 * brighten when the car slows.
 */
export function attachCarLights(car: CarVisual, tex: { glow: THREE.Texture }): CarLights {
  const body = car.body;
  const beamTex = makeBeamTexture();

  /* ---------------- Headlight beam ahead and red wash behind ---------------- */
  const beamGeo = new THREE.PlaneGeometry(1, 1);
  beamGeo.rotateX(-Math.PI / 2); // uv v = 1 now points forward (-Z)
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex, color: new THREE.Color(0.62, 0.55, 0.42), transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(beamGeo, beamMat);
  beam.position.set(0, 0.055, -8.6);
  beam.scale.set(6.0, 1, 15.5);
  beam.renderOrder = 3;
  body.add(beam);

  const washMat = new THREE.MeshBasicMaterial({
    map: beamTex, color: new THREE.Color(0.75, 0.07, 0.04), transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
  });
  const wash = new THREE.Mesh(beamGeo, washMat);
  wash.rotation.y = Math.PI;
  wash.position.set(0, 0.06, 6.6);
  wash.scale.set(2.9, 1, 9.0);
  wash.renderOrder = 3;
  body.add(wash);

  /* ---------------- Brake glows at the tail bar ---------------- */
  const glowMat = new THREE.SpriteMaterial({
    map: tex.glow, color: new THREE.Color(1.25, 0.2, 0.1), transparent: true, opacity: 0.4,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  });
  const glows: THREE.Sprite[] = [];
  for (const sx of [-0.6, 0.6]) {
    const s = new THREE.Sprite(glowMat);
    s.position.set(sx, 0.86, 2.47);
    s.scale.set(1.3, 1.3, 1);
    body.add(s);
    glows.push(s);
  }
  const glowMat2 = glowMat.clone();

  /* ---------------- Amber indicator lamps: front and rear corners ---------------- */
  const lampGeo = new RoundedBoxGeometry(1, 1, 1, 1, 0.02);
  const amberL = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.12, 0.03), toneMapped: false, name: 'AmberL' });
  const amberR = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.12, 0.03), toneMapped: false, name: 'AmberR' });
  // Front and rear lamps on each side are baked into one mesh per material: 2 draws instead of 4.
  const lampPart = (x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.BufferGeometry => {
    const g = lampGeo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz)));
    return g;
  };
  const amberSide = (dx: number): THREE.BufferGeometry => {
    const g = lampPart(dx * 0.76, 0.72, -2.315, 0.15, 0.065, 0.06);
    const r = lampPart(dx * 0.925, 0.86, 2.335, 0.13, 0.075, 0.06);
    const merged = new THREE.BufferGeometry();
    const countA = g.getAttribute('position').count;
    for (const key of ['position', 'normal', 'uv'] as const) {
      const at = g.getAttribute(key), bt = r.getAttribute(key);
      const arr = new Float32Array((countA + bt.count) * at.itemSize);
      arr.set(at.array as Float32Array, 0);
      arr.set(bt.array as Float32Array, countA * at.itemSize);
      merged.setAttribute(key, new THREE.BufferAttribute(arr, at.itemSize));
    }
    if (g.index && r.index) {
      const ia = g.index, ib = r.index;
      const idx = new Uint32Array(ia.count + ib.count);
      idx.set(ia.array as Uint32Array, 0);
      for (let i = 0; i < ib.count; i++) idx[ia.count + i] = (ib.array as Uint32Array)[i]! + countA;
      merged.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    return merged;
  };
  body.add(new THREE.Mesh(amberSide(-1), amberL));
  body.add(new THREE.Mesh(amberSide(1), amberR));

  let curBrake = false;
  function applyBrake(on: boolean) {
    const k = on ? 2.2 : 0.8;
    glowMat.color.setRGB(1.25 * k, 0.2 * k * (on ? 1.5 : 1), 0.1 * k);
    glowMat.opacity = on ? 0.95 : 0.42;
    for (const s of glows) s.scale.setScalar(on ? 1.75 : 1.3);
    const w = on ? 1.55 : 0.75;
    washMat.color.setRGB(w, w * 0.09, w * 0.05);
  }
  applyBrake(false);
  void glowMat2;

  // Follow the car's own cinematic switch so the low-poly view stays clean.
  const orig = car.setCinematic.bind(car);
  car.setCinematic = (on: boolean) => {
    orig(on);
    beam.visible = on;
    wash.visible = on;
    for (const s of glows) s.visible = on;
  };

  return {
    update(brake: boolean, dir: number, time: number) {
      if (brake !== curBrake) {
        curBrake = brake;
        applyBrake(brake);
      }
      const d = dir > 0.22 ? 1 : dir < -0.22 ? -1 : 0;
      const blink = d !== 0 && Math.floor(time * 3.4) % 2 === 0;
      amberL.color.setRGB(d > 0 && blink ? 3.0 : 0.3, d > 0 && blink ? 1.35 : 0.1, d > 0 && blink ? 0.16 : 0.03);
      amberR.color.setRGB(d < 0 && blink ? 3.0 : 0.3, d < 0 && blink ? 1.35 : 0.1, d < 0 && blink ? 0.16 : 0.03);
    },
  };
}
