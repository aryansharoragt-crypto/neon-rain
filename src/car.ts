import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface CarWheel {
  pivot: THREE.Group;
  spinner: THREE.Group;
}

export interface CarVisual {
  root: THREE.Group;
  body: THREE.Group;
  wheels: CarWheel[];
  /** Pixel scale for the glow point sprites: canvasHeight/2 * projection[1][1]. */
  setGlowScale(px: number): void;
  setCinematic(on: boolean): void;
  applyEnvMap(env: THREE.Texture): void;
  setBrake(on: boolean): void;
  setBoost(on: boolean): void;
}

interface Swappable {
  mesh: THREE.Mesh;
  cine: THREE.Material;
  basic: THREE.Material;
}

function rb(w: number, h: number, d: number, r = 0.06, seg = 3): RoundedBoxGeometry {
  return new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w * 0.45, h * 0.45, d * 0.45));
}

/**
 * Low, wide yellow wide-body coupe. Black hood and roof centre, swan-neck wing,
 * black arches and wheels, segmented red LED tail bar and blue-white underglow.
 * Forward is -Z; rear fascia sits at about z = +2.3.
 */
export function createCar(tex: { glow: THREE.Texture; shadow: THREE.Texture; tailLed: THREE.Texture; number07: THREE.Texture }): CarVisual {
  const root = new THREE.Group();
  root.name = 'yellow-coupe';
  const body = new THREE.Group();
  body.name = 'car-body';
  root.add(body);

  /* ---------------- Materials ---------------- */
  const paintCine = new THREE.MeshPhysicalMaterial({
    color: 0xff9c00,
    metalness: 0.25,
    roughness: 0.3,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
    envMapIntensity: 0.55,
    name: 'YellowClearcoat',
  });
  const paintBasic = new THREE.MeshStandardMaterial({ color: 0xe8ae24, metalness: 0.1, roughness: 0.62, name: 'YellowBasic' });

  const darkCine = new THREE.MeshPhysicalMaterial({
    color: 0x050608,
    metalness: 0.3,
    roughness: 0.36,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.55,
    name: 'BlackClearcoat',
  });
  const darkBasic = new THREE.MeshStandardMaterial({ color: 0x16171a, metalness: 0.1, roughness: 0.7 });

  const trimCine = new THREE.MeshStandardMaterial({ color: 0x0b0c10, metalness: 0.35, roughness: 0.58, envMapIntensity: 0.8 });
  const trimBasic = darkBasic;

  const glassCine = new THREE.MeshPhysicalMaterial({
    color: 0x050a12,
    metalness: 0.7,
    roughness: 0.07,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
  });

  const alloyCine = new THREE.MeshStandardMaterial({ color: 0x25272e, metalness: 0.95, roughness: 0.32, envMapIntensity: 1.0 });
  const alloyBasic = new THREE.MeshStandardMaterial({ color: 0x4a4c52, metalness: 0.2, roughness: 0.6 });

  const chromeCine = new THREE.MeshStandardMaterial({ color: 0x9da2ad, metalness: 1.0, roughness: 0.18, envMapIntensity: 1.2 });

  const tireCine = new THREE.MeshStandardMaterial({ color: 0x08080a, metalness: 0.0, roughness: 0.86 });
  const tireBasic = new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.9 });

  const tailCine = new THREE.MeshBasicMaterial({ map: tex.tailLed, color: new THREE.Color(2.5, 0.62, 0.46), toneMapped: false, name: 'TailLED' });
  const tailBasic = new THREE.MeshBasicMaterial({ map: tex.tailLed, color: new THREE.Color(0.85, 0.22, 0.16), toneMapped: false });

  const blueCine = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.15, 2.4), toneMapped: false, name: 'BlueGlow' });
  const blueBasic = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.24, 0.55, 0.72) });

  const headCine = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 1.9, 1.45), toneMapped: false });
  const headBasic = new THREE.MeshBasicMaterial({ color: 0xf2e2b8 });

  const plateCine = new THREE.MeshStandardMaterial({ color: 0xcfc7b2, roughness: 0.55, metalness: 0.1, emissive: 0x2a251a, emissiveIntensity: 0.4 });
  const plateBasic = new THREE.MeshStandardMaterial({ color: 0xc9c2b0, roughness: 0.7 });

  const envMats = [paintCine, darkCine, trimCine, glassCine, alloyCine, chromeCine, tireCine, plateCine];

  /* ---------------- Part builders ---------------- */
  const swappable: Swappable[] = [];
  const cineOnly: THREE.Object3D[] = [];

  type MatPair = [THREE.Material, THREE.Material];
  const pair = {
    paint: [paintCine, paintBasic] as MatPair,
    dark: [darkCine, darkBasic] as MatPair,
    trim: [darkCine, darkBasic] as MatPair,
    glass: [glassCine, darkBasic] as MatPair,
    alloy: [alloyCine, alloyBasic] as MatPair,
    chrome: [alloyCine, alloyBasic] as MatPair,
    tire: [tireCine, tireBasic] as MatPair,
    tail: [tailCine, tailBasic] as MatPair,
    blue: [blueCine, blueBasic] as MatPair,
    head: [headCine, headBasic] as MatPair,
    plate: [plateCine, plateBasic] as MatPair,
  };

  function add(
    parent: THREE.Object3D,
    geo: THREE.BufferGeometry,
    mats: MatPair,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geo, mats[0]);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    parent.add(mesh);
    swappable.push({ mesh, cine: mats[0], basic: mats[1] });
    return mesh;
  }

  // Glow halos: recorded here and built as two Points clouds (one on the body, one
  // on the root) so all car glow draws in 2 calls instead of 10 sprite calls.
  const glowRecs: { host: THREE.Object3D; color: THREE.Color; size: number; x: number; y: number; z: number }[] = [];
  function sprite(
    parent: THREE.Object3D,
    _map: THREE.Texture,
    color: THREE.Color,
    size: number,
    x: number,
    y: number,
    z: number,
  ): THREE.Object3D {
    glowRecs.push({ host: parent, color, size, x, y, z });
    return body;
  }

  /* ---------------- Lower body ---------------- */
  // Floor pan and dark underbody.
  add(body, rb(1.8, 0.24, 4.3, 0.08), pair.trim, 0, 0.36, 0);
  // Central tub.
  add(body, rb(1.64, 0.44, 3.9, 0.16, 4), pair.paint, 0, 0.65, -0.02);
  // Side skirts.
  add(body, rb(0.14, 0.13, 2.05, 0.04), pair.trim, -0.94, 0.42, -0.02);
  add(body, rb(0.14, 0.13, 2.05, 0.04), pair.trim, 0.94, 0.42, -0.02);

  /* ---------------- Front end ---------------- */
  add(body, rb(1.86, 0.34, 0.64, 0.14), pair.paint, 0, 0.64, -2.0);
  // Front splitter and grille.
  add(body, rb(2.04, 0.07, 0.4, 0.04), pair.trim, 0, 0.37, -2.12);
  add(body, rb(1.02, 0.2, 0.08, 0.03), pair.trim, 0, 0.6, -2.3);
  // Front canards.
  add(body, rb(0.26, 0.035, 0.22, 0.015), pair.dark, -0.86, 0.47, -2.2);
  add(body, rb(0.26, 0.035, 0.22, 0.015), pair.dark, 0.86, 0.47, -2.2);

  // Hood: yellow base, broad black centre panel, vents.
  add(body, rb(1.6, 0.14, 1.55, 0.09), pair.paint, 0, 0.865, -1.42, -0.035);
  add(body, rb(1.02, 0.05, 1.5, 0.03), pair.dark, 0, 0.94, -1.43, -0.035);
  add(body, rb(0.3, 0.025, 0.34, 0.012), pair.trim, -0.27, 0.963, -1.62, -0.035);
  add(body, rb(0.3, 0.025, 0.34, 0.012), pair.trim, 0.27, 0.963, -1.62, -0.035);
  add(body, rb(0.42, 0.02, 0.08, 0.01), pair.dark, 0, 0.968, -2.02, -0.035);

  // Front fenders and black arch lips.
  for (const sx of [-1, 1]) {
    add(body, rb(0.42, 0.3, 1.52, 0.14), pair.paint, sx * 0.87, 0.83, -1.4);
    add(body, new THREE.TorusGeometry(0.43, 0.055, 7, 22, Math.PI), pair.trim, sx * 1.07, 0.37, -1.4, 0, Math.PI / 2, 0);
    // Headlights, slim and warm white.
    add(body, rb(0.36, 0.07, 0.1, 0.025), pair.head, sx * 0.63, 0.82, -2.29, -0.2);
    add(body, rb(0.42, 0.11, 0.05, 0.02), pair.trim, sx * 0.63, 0.76, -2.285);
    // Small side vent behind the front wheel.
    add(body, rb(0.03, 0.1, 0.36, 0.012), pair.trim, sx * 1.075, 0.74, -0.72);
  }

  /* ---------------- Cabin ---------------- */
  add(body, rb(1.44, 0.44, 1.82, 0.2, 4), pair.glass, 0, 1.06, 0.12);
  // Black roof centre with yellow roof rails.
  add(body, rb(0.88, 0.07, 1.2, 0.05, 4), pair.dark, 0, 1.295, 0.3);
  add(body, rb(0.3, 0.075, 1.2, 0.03), pair.paint, -0.57, 1.285, 0.3);
  add(body, rb(0.3, 0.075, 1.2, 0.03), pair.paint, 0.57, 1.285, 0.3);
  // Dark windscreen frame.
  add(body, rb(1.34, 0.06, 0.08, 0.02), pair.dark, 0, 1.27, -0.3, 0.5);
  // Roof fin.
  add(body, rb(0.045, 0.07, 0.22, 0.02), pair.dark, 0, 1.355, 0.72);

  // Rear-window louvers sloping down to the deck.
  for (let i = 0; i < 5; i++) {
    add(body, rb(1.0, 0.045, 0.12, 0.02), pair.dark, 0, 1.215 - i * 0.05, 0.74 + i * 0.115, -0.42);
  }

  // Side mirrors.
  for (const sx of [-1, 1]) {
    add(body, rb(0.06, 0.04, 0.14, 0.015), pair.trim, sx * 0.95, 1.0, -0.44);
    add(body, rb(0.2, 0.095, 0.15, 0.045), pair.paint, sx * 1.06, 1.03, -0.42);
  }

  /* ---------------- Rear haunches and deck ---------------- */
  for (const sx of [-1, 1]) {
    // Wide rear fender.
    add(body, rb(0.52, 0.44, 1.62, 0.18, 4), pair.paint, sx * 0.85, 0.78, 1.38);
    // Black arch lip over the rear wheel.
    add(body, new THREE.TorusGeometry(0.45, 0.06, 7, 22, Math.PI), pair.trim, sx * 1.11, 0.37, 1.38, 0, Math.PI / 2, 0);
    // Side intake ahead of the rear wheel.
    add(body, rb(0.035, 0.16, 0.34, 0.015), pair.trim, sx * 1.115, 0.8, 0.56);
    // Door number "07" on the rear quarter.
    const num = add(body, new THREE.PlaneGeometry(0.42, 0.42), [new THREE.MeshBasicMaterial({ map: tex.number07, transparent: true, depthWrite: false }), darkBasic], sx * 1.121, 0.9, 0.78, 0, sx * (Math.PI / 2), 0);
    num.renderOrder = 2;
    // Rear fender vent slats.
    for (let k = 0; k < 3; k++) add(body, rb(0.03, 0.035, 0.22, 0.01), pair.trim, sx * 1.125, 0.98, 1.86 + k * 0.06);
  }
  // Rear deck / trunk lid with black centre stripe.
  add(body, rb(1.76, 0.24, 1.2, 0.12), pair.paint, 0, 0.85, 1.62);
  add(body, rb(0.88, 0.055, 1.28, 0.025), pair.dark, 0, 0.975, 1.6);
  add(body, rb(0.3, 0.025, 0.36, 0.012), pair.trim, -0.28, 0.995, 1.92);
  add(body, rb(0.3, 0.025, 0.36, 0.012), pair.trim, 0.28, 0.995, 1.92);

  /* ---------------- Big swan-neck wing ---------------- */
  // Wing plane, raised rear edge.
  add(body, rb(1.96, 0.06, 0.44, 0.025, 4), pair.dark, 0, 1.44, 2.04, -0.14);
  // Endplates.
  add(body, rb(0.05, 0.26, 0.5, 0.02), pair.dark, -0.98, 1.42, 2.05, -0.08);
  add(body, rb(0.05, 0.26, 0.5, 0.02), pair.dark, 0.98, 1.42, 2.05, -0.08);
  // Swan-neck uprights: come up from the deck and reach over the wing.
  for (const sx of [-1, 1]) {
    add(body, rb(0.07, 0.44, 0.14, 0.03), pair.dark, sx * 0.54, 1.2, 1.94, 0.16);
    add(body, rb(0.075, 0.1, 0.34, 0.03), pair.dark, sx * 0.54, 1.43, 2.02);
  }

  /* ---------------- Rear fascia ---------------- */
  // Yellow rear bumper mass.
  add(body, rb(1.98, 0.44, 0.32, 0.12), pair.paint, 0, 0.73, 2.15);
  // Gloss black panel behind the light bar.
  add(body, rb(1.88, 0.22, 0.08, 0.035), pair.dark, 0, 0.85, 2.3);
  // Segmented red LED bar: left and right clusters plus a thin centre section.
  add(body, new THREE.PlaneGeometry(0.72, 0.135), pair.tail, -0.6, 0.855, 2.347);
  add(body, new THREE.PlaneGeometry(0.72, 0.135), pair.tail, 0.6, 0.855, 2.347);
  add(body, new THREE.PlaneGeometry(0.5, 0.06), pair.tail, 0, 0.845, 2.347);
  // Tall corner light blocks.
  add(body, rb(0.1, 0.26, 0.06, 0.025), pair.tail, -0.955, 0.84, 2.315);
  add(body, rb(0.1, 0.26, 0.06, 0.025), pair.tail, 0.955, 0.84, 2.315);
  // Rear light sprites for bloom.
  sprite(body, tex.glow, new THREE.Color(1.25, 0.22, 0.12), 1.2, -0.6, 0.86, 2.44);
  sprite(body, tex.glow, new THREE.Color(1.25, 0.22, 0.12), 1.2, 0.6, 0.86, 2.44);
  sprite(body, tex.glow, new THREE.Color(1.0, 0.16, 0.08), 0.7, 0, 0.85, 2.44);

  // Diffuser and fins.
  add(body, rb(1.86, 0.3, 0.28, 0.07), pair.trim, 0, 0.42, 2.22);
  for (let i = -2; i <= 2; i++) {
    add(body, rb(0.055, 0.26, 0.34, 0.02), pair.trim, i * 0.3, 0.41, 2.3);
  }
  // License plate.
  add(body, new THREE.PlaneGeometry(0.36, 0.13), pair.plate, 0, 0.64, 2.318);
  // Quad exhaust tips.
  for (const sx of [-1, 1]) {
    for (const dx of [0.3, 0.44]) {
      add(body, new THREE.CylinderGeometry(0.052, 0.056, 0.22, 14, 1, true), pair.chrome, sx * dx, 0.45, 2.34, Math.PI / 2);
      add(body, new THREE.CylinderGeometry(0.04, 0.04, 0.01, 12), pair.trim, sx * dx, 0.45, 2.445, Math.PI / 2);
    }
  }

  // Blue-white exhaust rings and underglow strip.
  for (const sx of [-1, 1]) {
    add(body, new THREE.TorusGeometry(0.095, 0.026, 8, 22), pair.blue, sx * 0.56, 0.348, 2.4);
    sprite(body, tex.glow, new THREE.Color(0.22, 0.85, 1.7), 0.72, sx * 0.56, 0.35, 2.44);
  }
  add(body, rb(1.5, 0.04, 0.06, 0.015), pair.blue, 0, 0.3, 2.32);
  sprite(body, tex.glow, new THREE.Color(0.14, 0.55, 1.25), 1.25, 0, 0.2, 2.34);

  /* ---------------- Brake calipers: fixed to the uprights, merged into the body paint ---------------- */
  {
    const cals: [number, number, number][] = [[-0.88, -1.4, -1], [0.88, -1.4, 1], [-0.93, 1.38, -1], [0.93, 1.38, 1]];
    for (const [wx, wz, sideSign] of cals) {
      add(body, rb(0.06, 0.14, 0.08, 0.02, 2), pair.paint, wx + sideSign * 0.02, 0.365 + 0.02, wz + 0.18);
    }
  }

  /* ---------------- Merge body parts by material (same look, far fewer draw calls) ---------------- */
  {
    const pairOf = new Map<THREE.Material, MatPair>();
    for (const s of swappable) pairOf.set(s.cine, [s.cine, s.basic]);
    const groups = new Map<THREE.Material, THREE.Mesh[]>();
    for (const ch of [...body.children]) {
      const mesh = ch as THREE.Mesh;
      if (!mesh.isMesh) continue;
      const mat = mesh.material as THREE.Material;
      const list = groups.get(mat) ?? [];
      list.push(mesh);
      groups.set(mat, list);
    }
    for (const [mat, list] of groups) {
      if (list.length < 2) continue;
      const geos: THREE.BufferGeometry[] = [];
      for (const mesh of list) {
        mesh.updateMatrix();
        const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        g.applyMatrix4(mesh.matrix);
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
        geos.push(g);
      }
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) continue;
      for (const mesh of list) body.remove(mesh);
      const mm = new THREE.Mesh(merged, mat);
      body.add(mm);
      const pairMat = pairOf.get(mat);
      if (pairMat) swappable.push({ mesh: mm, cine: pairMat[0], basic: pairMat[1] });
    }
  }

  /* ---------------- Underglow and contact shadow ---------------- */
  // Soft radial pool under the car, drawn with the glow texture so it feathers
  // out on the wet road instead of showing a hard rectangle.
  const underMatCine = new THREE.MeshBasicMaterial({
    map: tex.glow,
    color: new THREE.Color(0.07, 0.28, 0.72),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const underMatBasic = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.16, 0.42, 0.72),
    transparent: true,
    opacity: 0.1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 8.2), underMatCine);
  under.rotation.x = -Math.PI / 2;
  under.position.set(0, 0.04, 0.3);
  under.renderOrder = 3;
  body.add(under);
  swappable.push({ mesh: under, cine: underMatCine, basic: underMatBasic });
  // Low blue pools under each sill.
  sprite(body, tex.glow, new THREE.Color(0.09, 0.36, 0.9), 1.35, -1.02, 0.16, 0.5);
  sprite(body, tex.glow, new THREE.Color(0.09, 0.36, 0.9), 1.35, 1.02, 0.16, 0.5);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.5, 6.0),
    new THREE.MeshBasicMaterial({ map: tex.shadow, transparent: true, opacity: 0.88, depthWrite: false, color: 0x000000 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.022, 0.05);
  shadow.renderOrder = 2;
  root.add(shadow);

  // Headlight glow sprites.
  for (const sx of [-1, 1]) {
    sprite(root, tex.glow, new THREE.Color(1.5, 1.35, 0.95), 0.9, sx * 0.63, 0.83, -2.34);
  }

  /* ---------------- Wheels ---------------- */
  const wheels: CarWheel[] = [];
  const wheelDefs: [number, number, boolean][] = [
    [-0.88, -1.4, false],
    [0.88, -1.4, false],
    [-0.93, 1.38, true],
    [0.93, 1.38, true],
  ];
  wheelDefs.forEach(([wx, wz, rear], idx) => {
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.365, wz);
    const spinner = new THREE.Group();
    pivot.add(spinner);
    root.add(pivot);
    const width = rear ? 0.37 : 0.32;
    const sideSign = idx % 2 === 0 ? -1 : 1;

    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.365, 0.365, width, 26, 1), tireCine);
    tire.rotation.z = Math.PI / 2;
    spinner.add(tire);
    swappable.push({ mesh: tire, cine: tireCine, basic: tireBasic });

    // Rim barrel, outer lip and centre cap on the outer face.
    const faceX = sideSign * (width / 2 + 0.004);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.255, width + 0.012, 22, 1, true), alloyCine);
    barrel.rotation.z = Math.PI / 2;
    spinner.add(barrel);
    swappable.push({ mesh: barrel, cine: alloyCine, basic: alloyBasic });

    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.022, 7, 24), alloyCine);
    lip.rotation.y = Math.PI / 2;
    lip.position.x = faceX;
    spinner.add(lip);
    swappable.push({ mesh: lip, cine: alloyCine, basic: alloyBasic });

    // The dark centre dish shares the tyre material so it merges into the tyre mesh.
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.235, 0.03, 22), tireCine);
    dish.rotation.z = Math.PI / 2;
    dish.position.x = faceX - sideSign * 0.045;
    spinner.add(dish);
    swappable.push({ mesh: dish, cine: tireCine, basic: tireBasic });

    // Five twin spokes.
    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2 + 0.25;
      for (const off of [-0.032, 0.032]) {
        const spoke = new THREE.Mesh(rb(0.03, 0.235, 0.034, 0.012, 2), alloyCine);
        const cy = Math.cos(a + off) * 0.12;
        const cz = Math.sin(a + off) * 0.12;
        spoke.position.set(faceX - sideSign * 0.02, cy, cz);
        spoke.rotation.x = a + off - Math.PI / 2;
        spinner.add(spoke);
        swappable.push({ mesh: spoke, cine: alloyCine, basic: alloyBasic });
      }
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 14), alloyCine);
    cap.rotation.z = Math.PI / 2;
    cap.position.x = faceX;
    spinner.add(cap);
    swappable.push({ mesh: cap, cine: alloyCine, basic: alloyBasic });

    // Merge the wheel parts by material so each wheel draws four pieces, not fourteen.
    {
      const pairOf = new Map<THREE.Material, MatPair>();
      for (const s of swappable) pairOf.set(s.cine, [s.cine, s.basic]);
      const byMat = new Map<THREE.Material, THREE.Mesh[]>();
      for (const ch of [...spinner.children]) {
        const mesh = ch as THREE.Mesh;
        if (!mesh.isMesh) continue;
        const mat = mesh.material as THREE.Material;
        const l = byMat.get(mat) ?? [];
        l.push(mesh);
        byMat.set(mat, l);
      }
      for (const [mat, l] of byMat) {
        if (l.length < 2) continue;
        const geos: THREE.BufferGeometry[] = [];
        for (const mesh of l) {
          mesh.updateMatrix();
          const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
          g.applyMatrix4(mesh.matrix);
          for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
          geos.push(g);
        }
        const merged = mergeGeometries(geos, false);
        for (const g of geos) g.dispose();
        if (!merged) continue;
        for (const mesh of l) spinner.remove(mesh);
        const mm = new THREE.Mesh(merged, mat);
        spinner.add(mm);
        const pairMat = pairOf.get(mat);
        if (pairMat) swappable.push({ mesh: mm, cine: pairMat[0], basic: pairMat[1] });
      }
    }
    wheels.push({ pivot, spinner });
  });

  /* ---------------- Glow point clouds (replace the per-light sprite draws) ---------------- */
  const glowMats: THREE.ShaderMaterial[] = [];
  for (const host of [body, root]) {
    const recs = glowRecs.filter((r) => r.host === host);
    if (!recs.length) continue;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(recs.length * 3);
    const col = new Float32Array(recs.length * 3);
    const sz = new Float32Array(recs.length);
    recs.forEach((r, i) => {
      pos.set([r.x, r.y, r.z], i * 3);
      col.set([r.color.r, r.color.g, r.color.b], i * 3);
      sz[i] = r.size;
    });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(sz, 1));
    const mat = new THREE.ShaderMaterial({
      name: 'CarGlow',
      uniforms: { uMap: { value: tex.glow }, uScale: { value: 600 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        uniform float uScale;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(0.01, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          gl_FragColor = vec4(vColor * t.rgb * t.a, t.a);
        }
      `,
    });
    const pts = new THREE.Points(g, mat);
    pts.frustumCulled = false;
    pts.renderOrder = 4;
    host.add(pts);
    cineOnly.push(pts);
    glowMats.push(mat);
  }

  /* ---------------- View / env / lights ---------------- */
  let brakeOn = false;
  let boostOn = false;

  function refreshLights() {
    tailCine.color.setRGB(brakeOn ? 3.3 : 2.25, brakeOn ? 0.9 : 0.52, brakeOn ? 0.62 : 0.38);
    blueCine.color.setRGB(boostOn ? 0.42 : 0.3, boostOn ? 1.5 : 1.15, boostOn ? 3.0 : 2.4);
    underMatCine.opacity = boostOn ? 0.62 : 0.42;
    underMatCine.color.setRGB(boostOn ? 0.12 : 0.07, boostOn ? 0.42 : 0.28, boostOn ? 1.05 : 0.72);
  }

  const api: CarVisual = {
    root,
    body,
    wheels,
    setGlowScale(px: number) {
      for (const m of glowMats) m.uniforms.uScale!.value = px;
    },
    setCinematic(on: boolean) {
      for (const s of swappable) s.mesh.material = on ? s.cine : s.basic;
      for (const o of cineOnly) o.visible = on;
    },
    applyEnvMap(env: THREE.Texture) {
      for (const m of envMats) {
        (m as THREE.MeshStandardMaterial).envMap = env;
        m.needsUpdate = true;
      }
    },
    setBrake(on: boolean) {
      if (on === brakeOn) return;
      brakeOn = on;
      refreshLights();
    },
    setBoost(on: boolean) {
      if (on === boostOn) return;
      boostOn = on;
      refreshLights();
    },
  };
  api.setCinematic(true);
  refreshLights();
  return api;
}
