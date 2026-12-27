import * as THREE from 'three';
import {
  BUILDING_X,
  FOG_COLOR,
  FOG_DENSITY,
  GATE_COUNT,
  LANES,
  REFLECT_LAYER,
  ROAD_HALF,
  SIDEWALK_W,
  STREET_BACK,
  STREET_FRONT,
} from './config';
import type { GameTextures, SignAtlas } from './textures';
import {
  createBuildingMaterial,
  createConeMaterial,
  createSignBasicMaterial,
  createSignGeometry,
  createSignMaterial,
  createSkyMaterial,
} from './shaders';

export interface VolLight {
  pos: THREE.Vector3;
  color: THREE.Vector3;
  kind: 'lamp' | 'sign';
}

export interface Gate {
  group: THREE.Group;
  ring: THREE.Mesh;
  halo: THREE.Sprite;
  x: number;
  z: number;
  lane: number;
  color: number;
}

export interface City {
  group: THREE.Group;
  gates: Gate[];
  volLights: VolLight[];
  skyMaterial: THREE.ShaderMaterial;
  signMatV: THREE.ShaderMaterial;
  signMatH: THREE.ShaderMaterial;
  coneMats: THREE.ShaderMaterial[];
  buildingMat: THREE.ShaderMaterial;
  roadMat: THREE.ShaderMaterial;
  resetGates(rng: () => number): void;
  setCinematic(on: boolean): void;
  setGatesVisible(on: boolean): void;
  applyEnvMap(env: THREE.Texture): void;
  update(dt: number, time: number, camera: THREE.Camera, nextGate: number): void;
  dispose(): void;
}

// Warm white, red, amber and cyan dominate; only a few pink accents remain.
const SIGN_PALETTE = [
  '#ff3b30', '#35dcff', '#ffb43a', '#ff4a3a', '#ff7a2a', '#ff3b30', '#35dcff', '#ffe6c8',
  '#ff3b30', '#ff5546', '#ffbf4d', '#35dcff', '#ff4a3a', '#3fc8ff', '#ff8f2a', '#ffe6c8',
  '#ffc04a', '#35dcff', '#ff4a3a', '#ffb43a', '#ffb43a', '#ff3b30', '#35dcff', '#ffe6c8',
  '#ffb43a', '#ff4a3a', '#35dcff', '#ff5545', '#ff3b30', '#ffb43a', '#ff9b36', '#ff48a5',
];
const HORIZ_PALETTE = ['#ffb43a', '#ff3b30', '#ff5545', '#ffe0b0', '#ffb43a', '#ff3b30', '#35dcff', '#ffe6c8'];

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function linColor(hex: string, intensity: number) {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r * intensity, c.g * intensity, c.b * intensity);
}

function cellRect(atlas: SignAtlas, index: number): [number, number, number, number] {
  const col = index % atlas.cols;
  const row = Math.floor(index / atlas.cols);
  const u0 = col / atlas.cols;
  const u1 = (col + 1) / atlas.cols;
  // CanvasTexture is flipped in Y, so row 0 is the top of the image.
  const vTop = 1 - row / atlas.rows;
  const vBottom = 1 - (row + 1) / atlas.rows;
  return [u0, vBottom, u1, vTop];
}

interface Building {
  x: number;
  z: number;
  w: number; // along z
  d: number; // along x
  h: number;
  style: number;
  seed: number;
  lit: number;
  tone: number;
  side: number;
  front: boolean;
}

interface SignSpec {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  scale: THREE.Vector3;
  rect: [number, number, number, number];
  gain: number;
  seed: number;
}

function makeSignInstanced(
  geo: THREE.BufferGeometry,
  specs: SignSpec[],
  material: THREE.Material,
  bodies: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }[],
  bodyMaterial: THREE.Material,
): { planes: THREE.InstancedMesh; bodyMesh: THREE.InstancedMesh } {
  const planes = new THREE.InstancedMesh(geo, material, Math.max(1, specs.length));
  const uvRect = new Float32Array(Math.max(1, specs.length) * 4);
  const info = new Float32Array(Math.max(1, specs.length) * 2);
  const dummy = new THREE.Object3D();
  specs.forEach((s, i) => {
    dummy.position.copy(s.pos);
    dummy.quaternion.copy(s.quat);
    dummy.scale.copy(s.scale);
    dummy.updateMatrix();
    planes.setMatrixAt(i, dummy.matrix);
    uvRect.set(s.rect, i * 4);
    info[i * 2] = s.gain;
    info[i * 2 + 1] = s.seed;
  });
  if (specs.length === 0) planes.count = 0;
  geo.setAttribute('aUvRect', new THREE.InstancedBufferAttribute(uvRect, 4));
  geo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 2));
  planes.instanceMatrix.needsUpdate = true;
  planes.frustumCulled = false;
  planes.matrixAutoUpdate = false;
  planes.layers.enable(REFLECT_LAYER);
  planes.renderOrder = 3;

  const bodyMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), bodyMaterial, Math.max(1, bodies.length));
  bodies.forEach((b, i) => {
    dummy.position.copy(b.pos);
    dummy.quaternion.copy(b.quat);
    dummy.scale.copy(b.scale);
    dummy.updateMatrix();
    bodyMesh.setMatrixAt(i, dummy.matrix);
  });
  if (bodies.length === 0) bodyMesh.count = 0;
  bodyMesh.instanceMatrix.needsUpdate = true;
  bodyMesh.frustumCulled = false;
  bodyMesh.matrixAutoUpdate = false;
  bodyMesh.layers.enable(REFLECT_LAYER);
  return { planes, bodyMesh };
}

export function buildCity(scene: THREE.Scene, tex: GameTextures): City {
  const group = new THREE.Group();
  group.name = 'neon-street';
  scene.add(group);
  const rng = mulberry32(20261227);

  /* ---------------- Buildings: three rows per side, instanced ---------------- */
  const buildings: Building[] = [];
  const frontBuildings: Building[] = [];

  for (const side of [-1, 1]) {
    // Front row, directly on the sidewalk.
    let z = STREET_FRONT;
    while (z > STREET_BACK + 8) {
      // Narrow, tall blocks make the street a deep canyon with only a slim
      // strip of sky between the two walls.
      const w = 6.8 + rng() * 5.2;
      const alley = rng() < 0.08 ? 1.8 + rng() * 1.2 : 0.14 + rng() * 0.3;
      const cz = z - w / 2;
      const d = 8.5 + rng() * 4.8;
      const hr = rng();
      const h = hr < 0.12 ? 18 + rng() * 6 : hr < 0.42 ? 24 + rng() * 8 : hr < 0.78 ? 32 + rng() * 11 : 43 + rng() * 16;
      const style = rng() < 0.6 ? 0 : rng() < 0.88 ? 1 : 2;
      const b: Building = {
        x: side * (BUILDING_X + d / 2),
        z: cz,
        w,
        d,
        h,
        style,
        seed: rng(),
        lit: 0.12 + rng() * 0.22,
        tone: rng(),
        side,
        front: true,
      };
      buildings.push(b);
      frontBuildings.push(b);
      z -= w + alley;
    }

    // Second row: taller blocks rising behind the shopfronts.
    z = STREET_FRONT + 6;
    while (z > STREET_BACK + 10) {
      const w = 14 + rng() * 11;
      const gap = 0.7 + rng() * 2.6;
      const d = 12 + rng() * 6;
      const style = rng() < 0.3 ? 0 : rng() < 0.9 ? 1 : 2;
      const hr = rng();
      const h = hr < 0.3 ? 34 + rng() * 10 : hr < 0.75 ? 44 + rng() * 12 : 56 + rng() * 16;
      buildings.push({
        x: side * (33 + rng() * 2 + d / 2),
        z: z - w / 2,
        w,
        d,
        h,
        style,
        seed: rng(),
        lit: 0.2 + rng() * 0.3,
        tone: rng(),
        side,
        front: false,
      });
      z -= w + gap;
    }

    // Third row: distant skyline silhouettes in the fog.
    z = STREET_FRONT + 10;
    while (z > STREET_BACK + 12) {
      const w = 18 + rng() * 14;
      const gap = 1.2 + rng() * 4.2;
      const d = 17 + rng() * 9;
      buildings.push({
        x: side * (58 + rng() * 5 + d / 2),
        z: z - w / 2,
        w,
        d,
        h: 48 + rng() * 46,
        style: rng() < 0.2 ? 0 : 1,
        seed: rng(),
        lit: 0.18 + rng() * 0.25,
        tone: rng(),
        side,
        front: false,
      });
      z -= w + gap;
    }
  }

  const buildingMat = createBuildingMaterial({ brick: tex.brick, concrete: tex.concrete, rust: tex.rust });
  const basicBuildingMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  buildingMat.name = 'FacadePBR';

  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  const info = new Float32Array(buildings.length * 4);
  const bMesh: THREE.InstancedMesh = new THREE.InstancedMesh(bGeo, buildingMat, buildings.length);
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();
  buildings.forEach((b, i) => {
    dummy.position.set(b.x, b.h / 2, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(b.d, b.h, b.w);
    dummy.updateMatrix();
    bMesh.setMatrixAt(i, dummy.matrix);
    info.set([b.seed, b.style, b.lit, b.tone], i * 4);
    // Low-poly version: warm beige blocks, slightly varied building to building.
    tmpColor.setHSL(0.085 + b.seed * 0.03, 0.2 + b.tone * 0.08, 0.6 + b.tone * 0.16 - (b.front ? 0 : 0.05));
    bMesh.setColorAt(i, tmpColor);
  });
  bGeo.setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 4));
  bMesh.instanceMatrix.needsUpdate = true;
  if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true;
  bMesh.frustumCulled = false;
  bMesh.matrixAutoUpdate = false;
  bMesh.layers.enable(REFLECT_LAYER);
  bMesh.name = 'instanced-buildings';
  group.add(bMesh);

  /* ---------------- Signs: atlas quads, instanced, vertical + horizontal ---------------- */
  // Vertical boards are physically two single-sided faces, one on each side of
  // a thin backing box. The horizontal shop signs reuse one double-sided quad.
  const signGeoV = new THREE.PlaneGeometry(1, 1);
  const signGeoH = createSignGeometry();
  const signMatV = createSignMaterial(tex.signsV, 1.28);
  const signMatH = createSignMaterial(tex.signsH, 1.1);
  const signBasicV = createSignBasicMaterial(tex.signsV);
  const signBasicH = createSignBasicMaterial(tex.signsH);
  const signBodyMat = new THREE.MeshStandardMaterial({ color: 0x10121a, roughness: 0.48, metalness: 0.55, envMapIntensity: 0.4 });
  const signBodyBasic = new THREE.MeshLambertMaterial({ color: 0x15171f });

  const vSpecs: SignSpec[] = [];
  const vBodies: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }[] = [];
  const hSpecs: SignSpec[] = [];
  const hBodies: { pos: THREE.Vector3; quat: THREE.Quaternion; scale: THREE.Vector3 }[] = [];
  const volLights: VolLight[] = [];
  const qId = new THREE.Quaternion();
  const qBack = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
  const qLeft = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
  const qRight = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0));

  const addVerticalSign = (b: Building, frac: number, atlasIdx: number) => {
    const side = b.side;
    const facadeX = side * BUILDING_X;
    const sw = 1.08 + rng() * 0.46;
    const sh = 3.9 + rng() * 2.9;
    const sx = facadeX - side * (0.26 + sw / 2);
    const sy = 5.6 + sh / 2 + rng() * 5.6;
    const sz = b.z + frac * b.w;
    const pos = new THREE.Vector3(sx, sy, sz);
    const rect = cellRect(tex.signsV, atlasIdx);
    const gain = 0.8 + rng() * 0.28;
    const seed = rng();
    // Front face toward oncoming traffic (+Z) and a second face for the view
    // back up the street, clear of the 0.1 m backing box between them.
    vSpecs.push({ pos: new THREE.Vector3(sx, sy, sz + 0.062), quat: qId, scale: new THREE.Vector3(sw, sh, 1), rect, gain, seed });
    vSpecs.push({ pos: new THREE.Vector3(sx, sy, sz - 0.062), quat: qBack, scale: new THREE.Vector3(sw, sh, 1), rect, gain, seed });
    vBodies.push({ pos, quat: qId, scale: new THREE.Vector3(sw + 0.08, sh + 0.08, 0.1) });
    volLights.push({
      pos: new THREE.Vector3(sx - side * 0.35, sy, sz + 0.4),
      color: linColor(SIGN_PALETTE[atlasIdx]!, 1.15 + rng() * 0.45),
      kind: 'sign',
    });
  };

  const addHorizontalSign = (b: Building, atlasIdx: number) => {
    const side = b.side;
    const facadeX = side * BUILDING_X;
    const sw = Math.min(b.w - 1.6, 5.6 + rng() * 2.8);
    if (sw < 3.8) return;
    const sh = 0.92;
    const sx = facadeX - side * 0.11;
    const sy = 4.42 + rng() * 0.22;
    const quat = side < 0 ? qLeft : qRight;
    const pos = new THREE.Vector3(sx, sy, b.z);
    hSpecs.push({
      pos,
      quat,
      scale: new THREE.Vector3(sw, sh, 1),
      rect: cellRect(tex.signsH, atlasIdx),
      gain: 0.82 + rng() * 0.2,
      seed: rng(),
    });
    hBodies.push({ pos: new THREE.Vector3(sx + side * 0.075, sy, b.z), quat, scale: new THREE.Vector3(sw + 0.08, sh + 0.08, 0.1) });
    volLights.push({
      pos: new THREE.Vector3(sx - side * 0.4, sy, b.z),
      color: linColor(HORIZ_PALETTE[atlasIdx] ?? '#ffb43a', 0.6),
      kind: 'sign',
    });
  };

  for (const b of frontBuildings) {
    // Dense stacked boards: one to three vertical signs per facade plus a
    // shopfront strip at street level.
    addVerticalSign(b, 0.1 + (rng() - 0.5) * 0.42, Math.floor(rng() * tex.signsV.count));
    if (rng() < 0.82) addVerticalSign(b, -0.38 + rng() * 0.18, Math.floor(rng() * tex.signsV.count));
    if (rng() < 0.4) addVerticalSign(b, 0.36 + rng() * 0.1, Math.floor(rng() * tex.signsV.count));
    if (rng() < 0.84) addHorizontalSign(b, Math.floor(rng() * tex.signsH.count));
  }

  const vSigns = makeSignInstanced(signGeoV, vSpecs, signMatV, vBodies, signBodyMat);
  const hSigns = makeSignInstanced(signGeoH, hSpecs, signMatH, hBodies, signBodyMat);
  vSigns.planes.name = 'vertical-neon-signs';
  hSigns.planes.name = 'shopfront-signs';
  group.add(vSigns.planes, vSigns.bodyMesh, hSigns.planes, hSigns.bodyMesh);

  /* ---------------- Ground, road, sidewalks ---------------- */
  const zFront = STREET_FRONT + 26;
  const zBack = STREET_BACK - 26;
  const streetLen = zFront - zBack;
  const zMid = (zFront + zBack) / 2;

  // Dark base plane under everything so gaps never show clear colour.
  const basePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(260, streetLen),
    new THREE.MeshLambertMaterial({ color: 0x0e1119 }),
  );
  basePlane.rotation.x = -Math.PI / 2;
  basePlane.position.set(0, -0.04, zMid);
  basePlane.layers.set(0);
  group.add(basePlane);

  // Road: two materials share one plane; only one is visible at a time.
  const roadGeo = new THREE.PlaneGeometry(ROAD_HALF * 2, streetLen, 1, 1);
  roadGeo.rotateX(-Math.PI / 2);
  const roadCineMat = createCinematicRoad(tex);
  const roadBasicMat = createBasicRoad();
  const roadCine = new THREE.Mesh(roadGeo, roadCineMat);
  const roadBasic = new THREE.Mesh(roadGeo, roadBasicMat);
  for (const m of [roadCine, roadBasic]) {
    m.position.set(0, 0.015, zMid);
    m.layers.set(0);
    m.frustumCulled = false;
  }
  roadCine.name = 'wet-road';
  roadCine.renderOrder = 1;
  group.add(roadCine, roadBasic);

  // Sidewalk texture tiling (top face is what the player sees).
  const swMap = tex.concrete.map.clone();
  swMap.repeat.set(1.4, streetLen / 4.8);
  swMap.needsUpdate = true;
  const swNormal = tex.concrete.normal.clone();
  swNormal.repeat.set(1.4, streetLen / 4.8);
  swNormal.needsUpdate = true;
  const swRough = tex.concrete.rough.clone();
  swRough.repeat.set(1.4, streetLen / 4.8);
  swRough.needsUpdate = true;
  const sidewalkCineMat = new THREE.MeshStandardMaterial({
    map: swMap,
    normalMap: swNormal,
    roughnessMap: swRough,
    color: 0x6f7788,
    roughness: 0.55,
    metalness: 0.05,
    normalScale: new THREE.Vector2(0.8, 0.8),
    envMapIntensity: 0.45,
  });
  const sidewalkBasicMat = new THREE.MeshLambertMaterial({ color: 0x8e9099 });
  const curbCineMat = new THREE.MeshStandardMaterial({ color: 0x5d6472, roughness: 0.38, metalness: 0.08, envMapIntensity: 0.5 });
  const curbBasicMat = new THREE.MeshLambertMaterial({ color: 0xa2a3a8 });
  const envMaterials: THREE.MeshStandardMaterial[] = [sidewalkCineMat, curbCineMat, signBodyMat];

  const swGeo = new THREE.BoxGeometry(1, 1, 1);
  for (const side of [-1, 1]) {
    const sw = new THREE.Mesh(swGeo, sidewalkCineMat);
    sw.scale.set(SIDEWALK_W, 0.2, streetLen);
    sw.position.set(side * (ROAD_HALF + SIDEWALK_W / 2), 0.1, zMid);
    sw.userData.cine = sidewalkCineMat;
    sw.userData.basic = sidewalkBasicMat;
    sw.layers.set(0);
    group.add(sw);

    const curb = new THREE.Mesh(swGeo, curbCineMat);
    curb.scale.set(0.24, 0.3, streetLen);
    curb.position.set(side * (ROAD_HALF + 0.08), 0.15, zMid);
    curb.userData.cine = curbCineMat;
    curb.userData.basic = curbBasicMat;
    curb.layers.set(0);
    group.add(curb);
  }

  /* ---------------- Street lamps + light cones ---------------- */
  const lampPositions: { x: number; z: number; side: number }[] = [];
  for (let z = 10; z > STREET_BACK + 10; z -= 28) lampPositions.push({ x: 6.7, z, side: 1 });
  for (let z = -4; z > STREET_BACK + 10; z -= 28) lampPositions.push({ x: -6.7, z, side: -1 });

  const poleCineMat = new THREE.MeshStandardMaterial({ color: 0x1c2029, roughness: 0.4, metalness: 0.75, envMapIntensity: 0.7 });
  const poleBasicMat = new THREE.MeshLambertMaterial({ color: 0x2b2f38 });
  envMaterials.push(poleCineMat);
  // Both kerbs read warm white-gold; the far kerb is only a little cooler.
  const lampStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.1, 2.3, 1.45), toneMapped: false, fog: false });
  const lampStripCoolMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.1, 2.2, 2.25), toneMapped: false, fog: false });

  const poleGeo = new THREE.CylinderGeometry(0.07, 0.1, 7.15, 7);
  const armGeo = new THREE.BoxGeometry(3.3, 0.075, 0.075);
  const headGeo = new THREE.BoxGeometry(0.86, 0.14, 0.32);
  const stripGeo = new THREE.BoxGeometry(0.7, 0.045, 0.24);
  const nL = lampPositions.length;
  const poles = new THREE.InstancedMesh(poleGeo, poleCineMat, nL);
  const arms = new THREE.InstancedMesh(armGeo, poleCineMat, nL);
  const headsWarm = new THREE.InstancedMesh(headGeo, lampStripMat, nL);
  const headsCool = new THREE.InstancedMesh(headGeo, lampStripCoolMat, nL);
  let warmCount = 0, coolCount = 0;
  lampPositions.forEach((l, i) => {
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(l.side * 10.0, 7.15 / 2 + 0.2, l.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poles.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.side * 8.35, 7.18, l.z);
    dummy.updateMatrix();
    arms.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x, 7.08, l.z);
    if (l.side > 0) headsWarm.setMatrixAt(warmCount++, dummy.matrix);
    else headsCool.setMatrixAt(coolCount++, dummy.matrix);
  });
  for (const m of [poles, arms, headsWarm, headsCool]) {
    m.instanceMatrix.needsUpdate = true;
    m.frustumCulled = false;
    m.layers.enable(REFLECT_LAYER);
    m.matrixAutoUpdate = false;
    group.add(m);
  }
  headsWarm.count = warmCount;
  headsCool.count = coolCount;
  poles.userData.cine = poleCineMat;
  poles.userData.basic = poleBasicMat;
  arms.userData.cine = poleCineMat;
  arms.userData.basic = poleBasicMat;

  // Soft glow sprites at every lamp head, one Points draw call.
  {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(nL * 3);
    const c = new Float32Array(nL * 3);
    lampPositions.forEach((l, i) => {
      p.set([l.x, 7.0, l.z], i * 3);
      if (l.side > 0) c.set([1.0, 0.8, 0.5], i * 3);
      else c.set([0.76, 0.82, 0.95], i * 3);
    });
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const pm = new THREE.PointsMaterial({
      size: 3.4,
      map: tex.glow,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
      fog: false,
    });
    const pts = new THREE.Points(g, pm);
    pts.layers.enable(REFLECT_LAYER);
    pts.renderOrder = 4;
    group.add(pts);
  }

  // Additive cones under the lamps: the visible shafts in the rain/fog.
  const coneGeo = new THREE.ConeGeometry(4.1, 6.86, 22, 1, true);
  const coneMatWarm = createConeMaterial(0xffc182, 0.16);
  const coneMatCool = createConeMaterial(0xc4dcff, 0.11);
  const conesWarm = new THREE.InstancedMesh(coneGeo, coneMatWarm, warmCount);
  const conesCool = new THREE.InstancedMesh(coneGeo, coneMatCool, coolCount);
  let wi = 0, ci = 0;
  lampPositions.forEach((l) => {
    dummy.rotation.set(0, 0, 0);
    dummy.position.set(l.x, 7.06 - 3.43, l.z);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    if (l.side > 0) conesWarm.setMatrixAt(wi++, dummy.matrix);
    else conesCool.setMatrixAt(ci++, dummy.matrix);
    volLights.push({
      pos: new THREE.Vector3(l.x, 6.6, l.z),
      color: l.side > 0 ? new THREE.Vector3(1.0, 0.78, 0.5).multiplyScalar(2.5) : new THREE.Vector3(0.72, 0.8, 0.95).multiplyScalar(1.6),
      kind: 'lamp',
    });
  });
  for (const m of [conesWarm, conesCool]) {
    m.instanceMatrix.needsUpdate = true;
    m.frustumCulled = false;
    m.layers.set(0);
    m.matrixAutoUpdate = false;
    m.renderOrder = 6;
    group.add(m);
  }
  conesWarm.name = 'lamp-cones-warm';
  conesCool.name = 'lamp-cones-cool';

  /* ---------------- Overhead traffic signals ---------------- */
  // Red signal lamps hang over the lanes on thin arms; small green pedestrian
  // boxes sit lower on the poles. Together with the wires overhead this gives
  // the street its Tokyo-crossing silhouette.
  {
    const sigHousingMat = new THREE.MeshStandardMaterial({ color: 0x0a0b0e, roughness: 0.5, metalness: 0.5, envMapIntensity: 0.5 });
    const sigRedMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(3.4, 0.3, 0.16), toneMapped: false, fog: false });
    const sigOffMat = new THREE.MeshBasicMaterial({ color: 0x1a0d0a });
    const pedGreenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.35, 2.2, 0.75), toneMapped: false, fog: false });
    const housingGeo = new THREE.BoxGeometry(0.58, 1.36, 0.34);
    const armGeo2 = new THREE.BoxGeometry(1, 0.09, 0.09);
    const sigPoleGeo = new THREE.CylinderGeometry(0.08, 0.11, 7.0, 7);
    const sigPoleMat = new THREE.MeshStandardMaterial({ color: 0x14171d, roughness: 0.45, metalness: 0.7, envMapIntensity: 0.5 });
    const glowPts: number[] = [];
    const glowCols: number[] = [];
    for (let i = 0; i < 11; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const z = -14 - i * 50 - (i % 3) * 4;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(sigPoleGeo, sigPoleMat);
      pole.position.set(side * 10.3, 3.6, z);
      g.add(pole);
      const arm = new THREE.Mesh(armGeo2, sigPoleMat);
      arm.scale.x = 7.5;
      arm.position.set(side * 6.55, 6.92, z);
      g.add(arm);
      // Two heads per arm: one over the near lane, one at the kerb.
      for (const hx of [side * 2.9, side * 6.2]) {
        const house = new THREE.Mesh(housingGeo, sigHousingMat);
        house.position.set(hx, 6.3, z + 0.05);
        g.add(house);
        const red = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 10), sigRedMat);
        red.position.set(hx, 6.72, z + 0.24);
        g.add(red);
        for (const dy of [-0.36, -0.74]) {
          const off = new THREE.Mesh(new THREE.CircleGeometry(0.145, 14), sigOffMat);
          off.position.set(hx, 6.72 + dy, z + 0.225);
          g.add(off);
        }
        glowPts.push(hx, 6.72, z + 0.32);
        glowCols.push(1.7, 0.22, 0.1);
        volLights.push({
          pos: new THREE.Vector3(hx, 6.6, z + 0.3),
          color: new THREE.Vector3(1.0, 0.16, 0.08).multiplyScalar(1.9),
          kind: 'lamp',
        });
      }
      // Green pedestrian box on the pole.
      const pedBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.14), sigHousingMat);
      pedBox.position.set(side * 10.05, 3.45, z + 0.12);
      g.add(pedBox);
      const ped = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.26), pedGreenMat);
      ped.position.set(side * 10.05, 3.45, z + 0.2);
      g.add(ped);
      glowPts.push(side * 10.05, 3.45, z + 0.28);
      glowCols.push(0.12, 0.8, 0.3);
      g.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.layers.enable(REFLECT_LAYER);
      });
      group.add(g);
    }
    // One additive Points cloud carries every signal halo.
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(glowCols, 3));
    const sm = new THREE.PointsMaterial({
      size: 2.5,
      map: tex.glow,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
      fog: false,
    });
    const spts = new THREE.Points(sg, sm);
    spts.layers.enable(REFLECT_LAYER);
    spts.renderOrder = 4;
    group.add(spts);
  }

  /* ---------------- Overhead cables ---------------- */
  let cableLines: THREE.LineSegments | null = null;
  {
    const pts: number[] = [];
    for (let i = 0; i < 24; i++) {
      const z = 18 - i * 27 - (i % 4) * 3.5;
      for (let k = 0; k < 3; k++) {
        const y0 = 8.2 + k * 1.15 + (i % 3) * 0.35;
        const z0 = z + (k - 1) * 1.6 + (i % 2 ? 0.8 : -0.8);
        const sag = 0.7 + k * 0.25 + (i % 2) * 0.25;
        const segs = 8;
        for (let j = 0; j < segs; j++) {
          const t0 = j / segs;
          const t1 = (j + 1) / segs;
          pts.push(-15, y0 - sag * 4 * t0 * (1 - t0), z0);
          pts.push(15, y0 - sag * 4 * t1 * (1 - t1), z0);
        }
      }
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x04060b, transparent: true, opacity: 0.92, depthWrite: false }));
    wires.layers.enable(REFLECT_LAYER);
    wires.frustumCulled = false;
    wires.name = 'overhead-cables';
    cableLines = wires;
    group.add(wires);
  }

  /* ---------------- Sky ---------------- */
  const skyMaterial = createSkyMaterial();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(340, 32, 16), skyMaterial);
  sky.layers.enable(REFLECT_LAYER);
  sky.renderOrder = -100;
  sky.frustumCulled = false;
  sky.name = 'sky-dome';
  group.add(sky);

  /* ---------------- Gates ---------------- */
  // Thin neon rings: cyan for one gate, warm gold for the next. Same target
  // size and position, so the gameplay is unchanged.
  const gateRingGeo = new THREE.TorusGeometry(2.0, 0.062, 10, 48);
  const gateMats = [
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.22, 1.25, 1.75), toneMapped: false, fog: false }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(2.2, 1.2, 0.32), toneMapped: false, fog: false }),
  ];
  const gateHaloMats = [
    new THREE.SpriteMaterial({ map: tex.glow, color: new THREE.Color().setRGB(0.2, 0.85, 1.2), transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
    new THREE.SpriteMaterial({ map: tex.glow, color: new THREE.Color().setRGB(1.5, 0.85, 0.28), transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }),
  ];
  const gates: Gate[] = [];
  const gateRoot = new THREE.Group();
  gateRoot.name = 'neon-gates';
  group.add(gateRoot);
  for (let i = 0; i < GATE_COUNT; i++) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(gateRingGeo, gateMats[i % 2]!);
    ring.layers.enable(REFLECT_LAYER);
    g.add(ring);
    const halo = new THREE.Sprite(gateHaloMats[i % 2]!);
    halo.scale.set(5.2, 5.2, 1);
    halo.layers.enable(REFLECT_LAYER);
    g.add(halo);
    gateRoot.add(g);
    gates.push({ group: g, ring, halo, x: 0, z: -120, lane: 0, color: i % 2 });
  }

  /* ---------------- Ground fog ---------------- */
  const fog = new THREE.FogExp2(FOG_COLOR, FOG_DENSITY);

  const city: City = {
    group,
    gates,
    volLights,
    skyMaterial,
    signMatV,
    signMatH,
    coneMats: [coneMatWarm, coneMatCool],
    buildingMat,
    roadMat: roadCineMat,
    resetGates(nextRng: () => number) {
      gateRoot.visible = true;
      let lastLane = -1;
      gates.forEach((g, i) => {
        let lane = Math.floor(nextRng() * LANES.length);
        if (lane === lastLane) lane = (lane + 1 + Math.floor(nextRng() * 2)) % LANES.length;
        lastLane = lane;
        g.lane = lane;
        g.x = LANES[lane]!;
        g.z = -112 - i * 128 - (nextRng() - 0.5) * 18;
        g.group.position.set(g.x, 2.42, g.z);
        g.group.rotation.set(0, 0, 0);
        g.group.scale.setScalar(1);
        g.group.visible = true;
        g.ring.rotation.set(0, 0, nextRng() * Math.PI);
      });
    },
    setGatesVisible(on: boolean) {
      gateRoot.visible = on;
    },
    setCinematic(on: boolean) {
      bMesh.material = on ? buildingMat : basicBuildingMat;
      vSigns.planes.material = on ? signMatV : signBasicV;
      hSigns.planes.material = on ? signMatH : signBasicH;
      vSigns.bodyMesh.material = on ? signBodyMat : signBodyBasic;
      hSigns.bodyMesh.material = on ? signBodyMat : signBodyBasic;
      roadCine.visible = on;
      roadBasic.visible = !on;
      group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.userData && mesh.userData.cine) {
          mesh.material = on ? mesh.userData.cine : mesh.userData.basic;
        }
      });
      conesWarm.visible = on;
      conesCool.visible = on;
      if (cableLines) cableLines.visible = on;
      sky.visible = on;
      scene.fog = on ? fog : null;
      scene.background = new THREE.Color(on ? 0x03050b : 0x24324a);
    },
    applyEnvMap(env: THREE.Texture) {
      for (const m of envMaterials) {
        m.envMap = env;
        m.needsUpdate = true;
      }
    },
    update(dt: number, time: number, camera: THREE.Camera, nextGate: number) {
      sky.position.copy(camera.position);
      buildingMat.uniforms.uTime!.value = time;
      (buildingMat.uniforms.uCamPos!.value as THREE.Vector3).copy(camera.position);
      signMatV.uniforms.uTime!.value = time;
      signMatH.uniforms.uTime!.value = time;
      for (const cm of [coneMatWarm, coneMatCool]) {
        cm.uniforms.uTime!.value = time;
        (cm.uniforms.uCamPos!.value as THREE.Vector3).copy(camera.position);
      }
      skyMaterial.uniforms.uTime!.value = time;
      gates.forEach((g, i) => {
        if (!g.group.visible) return;
        const isNext = i === nextGate;
        const pulse = isNext ? 1 + 0.045 * Math.sin(time * 5.0) : 1;
        g.ring.scale.setScalar(pulse);
        if (isNext) {
          g.ring.rotation.z += dt * 0.55;
          g.ring.material = gateMats[g.color]!;
        }
        (g.halo.material as THREE.SpriteMaterial).opacity = 0.24 + 0.1 * Math.sin(time * 4.0 + i) + (isNext ? 0.14 : 0);
      });
    },
    dispose() {
      scene.remove(group);
    },
  };

  return city;
}

/* The road materials live in shaders.ts; these wrappers keep the imports
   explicit and let the city own the two-mesh swap. */
import { createRoadBasicMaterial, createRoadCinematicMaterial } from './shaders';
function createCinematicRoad(tex: GameTextures) {
  return createRoadCinematicMaterial({ asphalt: tex.asphalt, noise: tex.noise });
}
function createBasicRoad() {
  return createRoadBasicMaterial();
}
