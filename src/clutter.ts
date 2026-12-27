// Street clutter and ruin: draws the plan from clutterplan.ts with a handful of
// instanced meshes and exposes the solid boxes the car collides with.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { REFLECT_LAYER } from './config';
import { makeCarGeometry, type CarShape } from './traffic';
import type { GameTextures } from './textures';
import { CLUTTER_BOXES, planClutter, type ClutterPlan, type Inst, type SplatSpec } from './clutterplan';
import { makeDecalAtlas, makeSplatTexture } from './cluttertex';
import { buildClutterFx } from './clutterfx';

export { CLUTTER_BOXES };

export interface ClutterLayer {
  root: THREE.Group;
  update(time: number, dt: number, camera: THREE.Camera): void;
  setCinematic(on: boolean): void;
}

export function buildClutter(tex: GameTextures, rng: () => number, dummy: THREE.Object3D): ClutterLayer {
  const root = new THREE.Group();
  root.name = 'clutter-layer';
  const plan: ClutterPlan = planClutter(rng);
  CLUTTER_BOXES.length = 0;
  for (const b of plan.colliders) CLUTTER_BOXES.push(b);

  const tmpC = new THREE.Color();

  const stdMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.58, metalness: 0.3, envMapIntensity: 0.6 });

  const makeInst = <T extends Inst>(geo: THREE.BufferGeometry, items: T[], name: string, mat: THREE.Material, reflect = false) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
    items.forEach((it, i) => {
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(it.rx, it.ry, it.rz);
      dummy.scale.set(it.sx, it.sy, it.sz);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      tmpC.setRGB(it.c[0], it.c[1], it.c[2]);
      m.setColorAt(i, tmpC);
    });
    m.count = items.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.name = name;
    if (reflect) m.layers.enable(REFLECT_LAYER);
    root.add(m);
    return m;
  };

  /* ---------------- Solid street items: one shared material, four shapes ---------------- */
  makeInst(new RoundedBoxGeometry(1, 1, 1, 1, 0.07), plan.boxes, 'clutter-boxes', stdMat);
  makeInst(new THREE.CylinderGeometry(0.5, 0.5, 1, 12), plan.cyls, 'clutter-barrels', stdMat);
  makeInst(new THREE.ConeGeometry(0.5, 1, 10), plan.cones, 'clutter-cones', stdMat);
  makeInst(new THREE.SphereGeometry(0.5, 8, 6), plan.balls, 'clutter-bags', stdMat);

  /* ---------------- Crashed cars: real car meshes, tilted, one shared pair of materials ---------------- */
  {
    const detailMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.6, envMapIntensity: 1.0 });
    const geos: Partial<Record<CarShape, THREE.BufferGeometry>> = {};
    plan.crashed.forEach((c, i) => {
      const geo = (geos[c.shape] ??= makeCarGeometry(c.shape));
      // One paint material per wreck so each car gets its own dull colour.
      const paintMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55, envMapIntensity: 0.9 });
      tmpC.setRGB(c.colour[0] * 1.6, c.colour[1] * 1.6, c.colour[2] * 1.6);
      paintMat.color.copy(tmpC);
      const mesh = new THREE.Mesh(geo, [paintMat, detailMat]);
      mesh.position.set(c.x, 0.07, c.z);
      mesh.rotation.set(0.02, c.yaw + (i % 2 === 0 ? 0.14 : -0.1), i % 2 === 0 ? 0.05 : -0.04);
      mesh.name = 'clutter-crashed-car';
      mesh.layers.enable(REFLECT_LAYER);
      root.add(mesh);
    });
  }

  /* ---------------- Puddles and oil stains on the road edge ---------------- */
  const splatTex = makeSplatTexture();
  const splatGeo = new THREE.PlaneGeometry(1, 1);
  splatGeo.rotateX(-Math.PI / 2);
  const putSplats = (list: SplatSpec[], name: string, colour: number, opacity: number) => {
    const mat = new THREE.MeshBasicMaterial({ map: splatTex, color: colour, transparent: true, opacity, depthWrite: false });
    const m = new THREE.InstancedMesh(splatGeo, mat, Math.max(1, list.length));
    list.forEach((s, i) => {
      dummy.position.set(s.x, 0.032, s.z);
      dummy.rotation.set(0, s.yaw, 0);
      dummy.scale.set(s.sx, 1, s.sz);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.count = list.length;
    m.instanceMatrix.needsUpdate = true;
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.renderOrder = 1;
    m.name = name;
    root.add(m);
  };
  putSplats(plan.puddles, 'clutter-puddles', 0x7f9cc4, 0.3);
  putSplats(plan.oils, 'clutter-oil', 0x05060a, 0.72);

  /* ---------------- Decals: graffiti, posters, stickers, broken glass ---------------- */
  const decalTex = makeDecalAtlas();
  const decalMat = new THREE.ShaderMaterial({
    name: 'ClutterDecal',
    uniforms: { uMap: { value: decalTex } },
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aUvRect;
      attribute float aShade;
      varying vec2 vUv;
      varying float vShade;
      void main() {
        vUv = uv;
        vShade = aShade;
        vec3 p = position;
        #ifdef USE_INSTANCING
          p = (instanceMatrix * vec4(p, 1.0)).xyz;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        vec2 atlas = vec2(mix(aUvRect.x, aUvRect.z, uv.x), mix(aUvRect.y, aUvRect.w, 1.0 - uv.y));
        vUv = atlas;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vShade;
      void main() {
        vec4 c = texture2D(uMap, vUv);
        if (c.a < 0.04) discard;
        gl_FragColor = vec4(c.rgb * vShade, c.a);
      }
    `,
  });
  {
    const list = plan.decals;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.InstancedMesh(geo, decalMat, Math.max(1, list.length));
    const rects = new Float32Array(Math.max(1, list.length) * 4);
    const shades = new Float32Array(Math.max(1, list.length));
    const cols = 4, rows = 3;
    list.forEach((d, i) => {
      dummy.position.set(d.x, d.y, d.z);
      dummy.rotation.set(0, d.ry, 0);
      dummy.scale.set(d.sx, d.sy, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const cell = d.cell >= 0 ? d.cell : 0;
      const cx = cell % cols;
      const cy = Math.floor(cell / cols) % rows;
      rects.set([cx / cols, cy / rows, (cx + 1) / cols, (cy + 1) / rows], i * 4);
      shades[i] = d.shade;
    });
    mesh.count = list.length;
    geo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(rects, 4));
    geo.setAttribute('aShade', new THREE.InstancedBufferAttribute(shades, 1));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 2;
    mesh.name = 'clutter-decals';
    root.add(mesh);
  }

  const fx = buildClutterFx(root, plan, tex, dummy);

  const layer: ClutterLayer = {
    root,
    update(time: number, _dt: number, _camera: THREE.Camera) {
      fx.update(time);
    },
    setCinematic(on: boolean) {
      fx.setCinematic(on);
    },
  };
  return layer;
}
