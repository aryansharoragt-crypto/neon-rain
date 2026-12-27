import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { REFLECT_LAYER } from './config';

export interface CarWheel {
  pivot: THREE.Group;
  spinner: THREE.Group;
}

export interface CarVisual {
  root: THREE.Group;
  body: THREE.Group;
  wheels: CarWheel[];
  setCinematic(on: boolean): void;
  applyEnvMap(env: THREE.Texture): void;
  setBrake(on: boolean): void;
  setBoost(on: boolean): void;
}

interface PartSpec {
  geo: THREE.BufferGeometry;
  cine: THREE.Material;
  basic: THREE.Material;
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

export function createCar(tex: { glow: THREE.Texture; shadow: THREE.Texture }): CarVisual {
  const root = new THREE.Group();
  root.name = 'yellow-coupe';
  const body = new THREE.Group();
  body.name = 'car-body';
  root.add(body);

  /* ---------------- Materials ---------------- */
  const M = {
    paintCine: new THREE.MeshPhysicalMaterial({
      color: 0xffb300,
      metalness: 0.3,
      roughness: 0.27,
      clearcoat: 1.0,
      clearcoatRoughness: 0.065,
      envMapIntensity: 1.25,
      name: 'YellowClearcoat',
    }),
    paintBasic: new THREE.MeshLambertMaterial({ color: 0xffc21a }),
    glassCine: new THREE.MeshPhysicalMaterial({
      color: 0x071018,
      metalness: 0.35,
      roughness: 0.07,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.9,
      transparent: true,
      opacity: 0.91,
    }),
    glassBasic: new THREE.MeshLambertMaterial({ color: 0x1b2834 }),
    trimCine: new THREE.MeshStandardMaterial({ color: 0x14161c, metalness: 0.55, roughness: 0.42, envMapIntensity: 0.8 }),
    trimBasic: new THREE.MeshLambertMaterial({ color: 0x24262b }),
    tireCine: new THREE.MeshStandardMaterial({ color: 0x090a0d, metalness: 0.0, roughness: 0.88 }),
    tireBasic: new THREE.MeshLambertMaterial({ color: 0x121317 }),
    rimCine: new THREE.MeshStandardMaterial({ color: 0xcaa05a, metalness: 0.95, roughness: 0.23, envMapIntensity: 1.5 }),
    rimBasic: new THREE.MeshLambertMaterial({ color: 0xb9bcc2 }),
    chromeCine: new THREE.MeshStandardMaterial({ color: 0xd4dbe6, metalness: 1.0, roughness: 0.13, envMapIntensity: 1.4 }),
    chromeBasic: new THREE.MeshLambertMaterial({ color: 0x9da3ad }),
    headCine: new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(5.2, 4.3, 2.8), toneMapped: false, fog: false }),
    headBasic: new THREE.MeshBasicMaterial({ color: 0xfff1bf, toneMapped: false }),
    tailCine: new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(5.2, 0.24, 0.18), toneMapped: false, fog: false }),
    tailBasic: new THREE.MeshBasicMaterial({ color: 0xff2b20, toneMapped: false }),
    plateCine: new THREE.MeshStandardMaterial({ color: 0xf2e8c8, roughness: 0.42, metalness: 0.1, emissive: 0x3b3320, emissiveIntensity: 0.35 }),
    plateBasic: new THREE.MeshLambertMaterial({ color: 0xe8dfc2 }),
  };
  const envMaterials: THREE.Material[] = [M.paintCine, M.glassCine, M.trimCine, M.rimCine, M.chromeCine, M.plateCine];

  const P = (w: number, h: number, d: number, seg = 3, r = 0.08) => new RoundedBoxGeometry(w, h, d, seg, r);

  const parts: PartSpec[] = [];
  const add = (s: PartSpec) => {
    parts.push(s);
    return s;
  };

  /* ---------------- Body shell ---------------- */
  // Main tub: wide, low and deliberately boxy, like a tuned 1980s coupe.
  add({ geo: P(1.86, 0.62, 4.2, 5, 0.16), cine: M.paintCine, basic: M.paintBasic, x: 0, y: 0.68, z: 0 });
  add({ geo: P(1.5, 0.07, 1.12, 2, 0.03), cine: M.paintCine, basic: M.paintBasic, x: 0, y: 1.015, z: -1.42 });
  add({ geo: P(1.48, 0.06, 0.72, 2, 0.03), cine: M.paintCine, basic: M.paintBasic, x: 0, y: 1.015, z: 1.56 });
  // Single offset matte stripe across hood and roof.
  add({ geo: new THREE.BoxGeometry(0.16, 0.018, 1.08), cine: M.trimCine, basic: M.trimBasic, x: -0.3, y: 1.057, z: -1.42 });
  add({ geo: new THREE.BoxGeometry(0.16, 0.018, 2.04), cine: M.trimCine, basic: M.trimBasic, x: -0.3, y: 1.643, z: 0.36 });

  // Glasshouse and roof.
  add({ geo: P(1.64, 0.6, 2.36, 4, 0.17), cine: M.glassCine, basic: M.glassBasic, x: 0, y: 1.27, z: 0.32 });
  add({ geo: P(1.58, 0.13, 2.12, 3, 0.06), cine: M.paintCine, basic: M.paintBasic, x: 0, y: 1.585, z: 0.36 });
  // Pillars.
  add({ geo: P(0.1, 0.7, 0.13, 2, 0.04), cine: M.paintCine, basic: M.paintBasic, x: 0.78, y: 1.27, z: -0.64, rx: 0.25 });
  add({ geo: P(0.1, 0.7, 0.13, 2, 0.04), cine: M.paintCine, basic: M.paintBasic, x: -0.78, y: 1.27, z: -0.64, rx: 0.25 });
  add({ geo: P(0.07, 0.6, 0.16, 2, 0.03), cine: M.trimCine, basic: M.trimBasic, x: 0.79, y: 1.25, z: 0.3 });
  add({ geo: P(0.07, 0.6, 0.16, 2, 0.03), cine: M.trimCine, basic: M.trimBasic, x: -0.79, y: 1.25, z: 0.3 });
  add({ geo: P(0.13, 0.68, 0.22, 2, 0.05), cine: M.paintCine, basic: M.paintBasic, x: 0.76, y: 1.27, z: 1.4, rx: -0.17 });
  add({ geo: P(0.13, 0.68, 0.22, 2, 0.05), cine: M.paintCine, basic: M.paintBasic, x: -0.76, y: 1.27, z: 1.4, rx: -0.17 });
  // Beltline trim.
  add({ geo: new THREE.BoxGeometry(0.035, 0.055, 2.38), cine: M.trimCine, basic: M.trimBasic, x: 0.9, y: 0.99, z: 0.32 });
  add({ geo: new THREE.BoxGeometry(0.035, 0.055, 2.38), cine: M.trimCine, basic: M.trimBasic, x: -0.9, y: 0.99, z: 0.32 });

  /* ---------------- Bumpers, grille, skirts, spoiler ---------------- */
  add({ geo: P(1.9, 0.26, 0.32, 3, 0.1), cine: M.trimCine, basic: M.trimBasic, x: 0, y: 0.45, z: -2.09 });
  add({ geo: P(1.9, 0.26, 0.32, 3, 0.1), cine: M.trimCine, basic: M.trimBasic, x: 0, y: 0.45, z: 2.09 });
  add({ geo: new THREE.BoxGeometry(0.98, 0.19, 0.07), cine: M.trimCine, basic: M.trimBasic, x: 0, y: 0.66, z: -2.13 });
  add({ geo: new THREE.BoxGeometry(1.22, 0.045, 0.075), cine: M.chromeCine, basic: M.chromeBasic, x: 0, y: 0.78, z: -2.14 });
  add({ geo: new THREE.BoxGeometry(0.12, 0.14, 2.75), cine: M.trimCine, basic: M.trimBasic, x: 0.925, y: 0.33, z: 0.04 });
  add({ geo: new THREE.BoxGeometry(0.12, 0.14, 2.75), cine: M.trimCine, basic: M.trimBasic, x: -0.925, y: 0.33, z: 0.04 });
  // Wheel-arch flares.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      add({ geo: P(0.13, 0.22, 1.28, 2, 0.05), cine: M.trimCine, basic: M.trimBasic, x: sx * 0.925, y: 0.8, z: sz * 1.34 });
    }
  }
  // Rear wing.
  add({ geo: new THREE.BoxGeometry(0.075, 0.25, 0.12), cine: M.trimCine, basic: M.trimBasic, x: 0.54, y: 1.13, z: 1.86 });
  add({ geo: new THREE.BoxGeometry(0.075, 0.25, 0.12), cine: M.trimCine, basic: M.trimBasic, x: -0.54, y: 1.13, z: 1.86 });
  add({ geo: P(1.58, 0.075, 0.38, 3, 0.035), cine: M.trimCine, basic: M.trimBasic, x: 0, y: 1.28, z: 1.92 });
  // Wing end plates.
  add({ geo: new THREE.BoxGeometry(0.04, 0.18, 0.42), cine: M.trimCine, basic: M.trimBasic, x: 0.8, y: 1.29, z: 1.92 });
  add({ geo: new THREE.BoxGeometry(0.04, 0.18, 0.42), cine: M.trimCine, basic: M.trimBasic, x: -0.8, y: 1.29, z: 1.92 });

  /* ---------------- Lights, plates, mirrors, exhaust ---------------- */
  add({ geo: new THREE.BoxGeometry(0.43, 0.17, 0.07), cine: M.headCine, basic: M.headBasic, x: 0.59, y: 0.86, z: -2.115 });
  add({ geo: new THREE.BoxGeometry(0.43, 0.17, 0.07), cine: M.headCine, basic: M.headBasic, x: -0.59, y: 0.86, z: -2.115 });
  add({ geo: new THREE.BoxGeometry(0.11, 0.06, 0.075), cine: M.tailCine, basic: M.tailBasic, x: 0.79, y: 0.73, z: -2.12 });
  add({ geo: new THREE.BoxGeometry(0.11, 0.06, 0.075), cine: M.tailCine, basic: M.tailBasic, x: -0.79, y: 0.73, z: -2.12 });
  add({ geo: new THREE.BoxGeometry(1.46, 0.115, 0.07), cine: M.tailCine, basic: M.tailBasic, x: 0, y: 0.88, z: 2.115 });
  add({ geo: new THREE.BoxGeometry(0.44, 0.115, 0.035), cine: M.plateCine, basic: M.plateBasic, x: 0, y: 0.52, z: -2.265 });
  add({ geo: new THREE.BoxGeometry(0.44, 0.115, 0.035), cine: M.plateCine, basic: M.plateBasic, x: 0, y: 0.6, z: 2.265 });
  for (const sx of [-1, 1]) {
    add({ geo: P(0.18, 0.11, 0.24, 2, 0.045), cine: M.paintCine, basic: M.paintBasic, x: sx * 1.01, y: 1.08, z: -0.42 });
    add({ geo: new THREE.BoxGeometry(0.1, 0.045, 0.12), cine: M.trimCine, basic: M.trimBasic, x: sx * 0.93, y: 1.04, z: -0.42 });
  }
  const exhaust = new THREE.CylinderGeometry(0.055, 0.06, 0.28, 10);
  add({ geo: exhaust, cine: M.chromeCine, basic: M.chromeBasic, x: 0.46, y: 0.3, z: 2.17, rx: Math.PI / 2 });
  // Door handles.
  add({ geo: new THREE.BoxGeometry(0.035, 0.035, 0.2), cine: M.trimCine, basic: M.trimBasic, x: 0.94, y: 0.88, z: 0.92 });
  add({ geo: new THREE.BoxGeometry(0.035, 0.035, 0.2), cine: M.trimCine, basic: M.trimBasic, x: -0.94, y: 0.88, z: 0.92 });

  const meshParts: THREE.Mesh[] = [];
  for (const s of parts) {
    const mesh = new THREE.Mesh(s.geo, s.cine);
    mesh.position.set(s.x, s.y, s.z);
    mesh.rotation.set(s.rx ?? 0, s.ry ?? 0, s.rz ?? 0);
    mesh.userData.cineMat = s.cine;
    mesh.userData.basicMat = s.basic;
    mesh.layers.enable(REFLECT_LAYER);
    body.add(mesh);
    meshParts.push(mesh);
  }

  /* ---------------- Wheels ---------------- */
  const tireGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.3, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.315, 20);
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.33, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.05, 0.34, 0.06);
  const wheels: CarWheel[] = [];
  const wheelDefs: [number, number][] = [
    [-0.9, -1.34],
    [0.9, -1.34],
    [-0.9, 1.34],
    [0.9, 1.34],
  ];
  for (const [wx, wz] of wheelDefs) {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.35, wz);
    const spinner = new THREE.Group();
    pivot.add(spinner);
    const tire = new THREE.Mesh(tireGeo, M.tireCine);
    tire.userData.cineMat = M.tireCine;
    tire.userData.basicMat = M.tireBasic;
    tire.userData.isWheel = true;
    tire.layers.enable(REFLECT_LAYER);
    spinner.add(tire);
    const rim = new THREE.Mesh(rimGeo, M.rimCine);
    rim.userData.cineMat = M.rimCine;
    rim.userData.basicMat = M.rimBasic;
    rim.userData.isWheel = true;
    rim.layers.enable(REFLECT_LAYER);
    spinner.add(rim);
    const hub = new THREE.Mesh(hubGeo, M.chromeCine);
    hub.userData.cineMat = M.chromeCine;
    hub.userData.basicMat = M.chromeBasic;
    hub.userData.isWheel = true;
    hub.layers.enable(REFLECT_LAYER);
    spinner.add(hub);
    const outer = Math.sign(wx) * 0.165;
    for (let k = 0; k < 5; k++) {
      const spoke = new THREE.Mesh(spokeGeo, M.rimCine);
      spoke.position.x = outer;
      spoke.rotation.x = (k / 5) * Math.PI * 2;
      spoke.translateY(0.0);
      spoke.userData.cineMat = M.rimCine;
      spoke.userData.basicMat = M.rimBasic;
      spoke.userData.isWheel = true;
      spoke.layers.enable(REFLECT_LAYER);
      spinner.add(spoke);
    }
    // A dark brake disc behind the spokes.
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.025, 16).rotateZ(Math.PI / 2), M.trimCine);
    disc.position.x = Math.sign(wx) * 0.105;
    disc.userData.cineMat = M.trimCine;
    disc.userData.basicMat = M.trimBasic;
    disc.userData.isWheel = true;
    disc.layers.enable(REFLECT_LAYER);
    spinner.add(disc);
    root.add(pivot);
    wheels.push({ pivot, spinner });
  }

  /* ---------------- Glow sprites and underglow ---------------- */
  const glowGroup = new THREE.Group();
  glowGroup.name = 'car-glow';
  root.add(glowGroup);
  const headGlowMat = new THREE.SpriteMaterial({
    map: tex.glow,
    color: new THREE.Color().setRGB(1.9, 1.45, 0.85),
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const tailGlowMat = new THREE.SpriteMaterial({
    map: tex.glow,
    color: new THREE.Color().setRGB(1.9, 0.18, 0.13),
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  for (const sx of [-1, 1]) {
    const hg = new THREE.Sprite(headGlowMat);
    hg.position.set(sx * 0.59, 0.86, -2.2);
    hg.scale.setScalar(1.25);
    hg.layers.enable(REFLECT_LAYER);
    glowGroup.add(hg);
    const tg = new THREE.Sprite(tailGlowMat);
    tg.position.set(sx * 0.56, 0.88, 2.2);
    tg.scale.setScalar(1.0);
    tg.layers.enable(REFLECT_LAYER);
    glowGroup.add(tg);
  }
  const underMat = new THREE.MeshBasicMaterial({
    map: tex.glow,
    color: new THREE.Color().setRGB(0.08, 0.72, 1.0),
    transparent: true,
    opacity: 0.62,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.2), underMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.035;
  underglow.renderOrder = 2;
  underglow.layers.set(0);
  glowGroup.add(underglow);

  // Soft contact shadow, visible in both modes.
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.85, 5.5),
    new THREE.MeshBasicMaterial({
      map: tex.shadow,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      color: 0x000000,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.047;
  shadow.renderOrder = 3;
  shadow.layers.set(0);
  root.add(shadow);

  for (const m of meshParts) m.layers.enable(REFLECT_LAYER);

  return {
    root,
    body,
    wheels,
    setCinematic(on: boolean) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.userData && mesh.userData.cineMat) {
          mesh.material = on ? mesh.userData.cineMat : mesh.userData.basicMat;
        }
      });
      glowGroup.visible = on;
    },
    applyEnvMap(env: THREE.Texture) {
      for (const m of envMaterials) {
        const mat = m as THREE.MeshStandardMaterial;
        mat.envMap = env;
        mat.needsUpdate = true;
      }
    },
    setBrake(on: boolean) {
      M.tailCine.color.setRGB(on ? 8.0 : 5.2, on ? 0.4 : 0.24, on ? 0.32 : 0.18);
      tailGlowMat.opacity = on ? 1.0 : 0.7;
      tailGlowMat.color.setRGB(on ? 2.6 : 1.9, on ? 0.25 : 0.18, on ? 0.18 : 0.13);
    },
    setBoost(on: boolean) {
      underMat.opacity = on ? 0.95 : 0.62;
      underMat.color.setRGB(on ? 0.3 : 0.08, on ? 0.95 : 0.72, on ? 1.3 : 1.0);
    },
  };
}
