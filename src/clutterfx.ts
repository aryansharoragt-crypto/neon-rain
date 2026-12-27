// Animated clutter effects: flickering vending fronts and broken screens, loose
// paper, weeds, hanging wires and two drones. All instanced or batched.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HW, hwHeading, hwX } from './layout';
import { REFLECT_LAYER } from './config';
import type { GameTextures } from './textures';
import type { ClutterPlan } from './clutterplan';

export interface ClutterFx {
  update(time: number): void;
  setCinematic(on: boolean): void;
}

export function buildClutterFx(root: THREE.Group, plan: ClutterPlan, tex: GameTextures, dummy: THREE.Object3D): ClutterFx {
  /* ---------------- Flickering lights: vending fronts, broken screens, dim tubes ---------------- */
  const flickerMat = new THREE.ShaderMaterial({
    name: 'ClutterFlicker',
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aLook;
      attribute vec3 aTint;
      varying vec2 vUv;
      varying vec3 vLook;
      varying vec3 vTint;
      void main() {
        vUv = uv;
        vLook = aLook;
        vTint = aTint;
        vec3 p = position;
        #ifdef USE_INSTANCING
          p = (instanceMatrix * vec4(p, 1.0)).xyz;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vLook;
      varying vec3 vTint;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      void main() {
        float t = uTime;
        float seed = vLook.x;
        float kind = vLook.y;
        float gain = vLook.z;
        vec3 col;
        if (kind < 0.5) {
          // Vending box: bright shelf rows of lit products, slow pulse.
          float pulse = 0.86 + 0.14 * sin(t * 2.4 + seed * 20.0);
          vec2 g = floor(vUv * vec2(4.0, 6.0));
          float h = hash(g + vec2(seed * 17.0, 3.1));
          col = mix(vTint, vec3(1.0, 0.93, 0.82), 0.3 + 0.4 * h);
          col *= 0.55 + 0.45 * step(0.22, fract(vUv.x * 4.0)) * step(0.18, fract(vUv.y * 6.0));
          float band = 0.5 + 0.5 * sin(vUv.y * 26.0 - t * 1.6 + seed * 9.0);
          col *= 0.82 + 0.18 * band;
          col *= pulse;
        } else if (kind < 1.5) {
          // Broken screen: heavy stutter, torn scanlines, dead band.
          float st = step(0.52, hash(vec2(floor(t * 11.0 + seed * 7.0), seed * 31.0)));
          float tear = step(0.8, hash(vec2(floor(vUv.y * 42.0 + t * 6.0), seed * 13.0)));
          col = vTint * (0.1 + 0.85 * st);
          col += vec3(0.75, 0.85, 1.0) * tear * 0.55 * st;
          col *= 0.5 + 0.5 * sin(vUv.y * 170.0);
          col *= step(0.12 + 0.08 * sin(vUv.x * 11.0 + seed * 5.0), vUv.y);
        } else {
          // Dim tube light: noisy flicker that dies for a moment now and then.
          float n = hash(vec2(floor(t * 22.0 + seed * 13.0), seed * 41.0));
          float alive = 0.25 + 0.75 * step(0.32, n) * step(0.06, fract(t * 0.23 + seed)) * step(fract(t * 0.23 + seed), 0.93);
          float core = smoothstep(0.0, 0.35, 0.5 - abs(vUv.y - 0.5));
          col = vTint * alive * (0.55 + 0.45 * core);
        }
        float fr = step(0.055, vUv.y) * step(vUv.y, 0.945) * step(0.04, vUv.x) * step(vUv.x, 0.96);
        col *= 0.1 + 0.9 * fr;
        gl_FragColor = vec4(col * gain, 1.0);
      }
    `,
  });
  {
    const list = plan.flickers;
    const geo = new THREE.PlaneGeometry(1, 1);
    const mesh = new THREE.InstancedMesh(geo, flickerMat, Math.max(1, list.length));
    const look = new Float32Array(Math.max(1, list.length) * 3);
    const tint = new Float32Array(Math.max(1, list.length) * 3);
    list.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.ry, 0);
      dummy.scale.set(f.sx, f.sy, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      look.set([f.seed, f.kind, f.gain], i * 3);
      tint.set(f.tint, i * 3);
    });
    mesh.count = list.length;
    geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(look, 3));
    geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(tint, 3));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 3;
    mesh.layers.enable(REFLECT_LAYER);
    mesh.name = 'clutter-flicker';
    root.add(mesh);
  }

  /* ---------------- Loose paper blowing along the kerbs ---------------- */
  const paperMat = new THREE.ShaderMaterial({
    name: 'ClutterPaper',
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 c = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float sp = 0.7 + fract(aSeed * 7.3) * 0.9;
        float ph = fract(uTime * 0.05 * sp + aSeed * 9.0);
        vec3 p = c + vec3(1.55, 0.0, 1.05) * (ph * 2.0 - 1.0);
        p.y = 0.055 + 0.3 * abs(sin(uTime * 1.6 * sp + aSeed * 31.0)) + 0.08 * fract(aSeed * 3.1);
        float rot = uTime * 1.2 * sp + aSeed * 20.0;
        float cy = cos(rot), sy = sin(rot);
        float fold = 1.0 + 0.35 * sin(uTime * 4.0 + aSeed * 13.0);
        vec3 q = vec3((position.x * cy + position.z * sy) * fold, position.y * (0.4 + 0.3 * abs(sin(rot))), (-position.x * sy + position.z * cy));
        gl_Position = projectionMatrix * viewMatrix * vec4(p + q, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        float lines = step(0.5, fract(vUv.y * 7.0 + 0.2)) * step(0.1, vUv.x) * step(vUv.x, 0.9);
        vec3 col = mix(vec3(0.62, 0.62, 0.58), vec3(0.2, 0.2, 0.22), lines * 0.45);
        col *= 0.7 + 0.3 * fract(vSeed * 5.7);
        float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x) * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
        gl_FragColor = vec4(col, edge);
      }
    `,
  });
  {
    const list = plan.papers;
    const geo = new THREE.PlaneGeometry(0.26, 0.34);
    const mesh = new THREE.InstancedMesh(geo, paperMat, Math.max(1, list.length));
    const seeds = new Float32Array(Math.max(1, list.length));
    list.forEach((s, i) => {
      dummy.position.set(s.x, 0, s.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.8 + (s.seed % 0.4), 0.8 + ((s.seed * 3.7) % 0.4), 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      seeds[i] = s.seed;
    });
    mesh.count = list.length;
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 4;
    mesh.name = 'clutter-paper';
    root.add(mesh);
  }

  /* ---------------- Weeds pushing through the kerb ---------------- */
  const weedMat = new THREE.ShaderMaterial({
    name: 'ClutterWeeds',
    uniforms: { uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime;
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        vUv = uv;
        vSeed = aSeed;
        vec3 p = position;
        float k = (p.y + 0.5) * (0.6 + 0.4 * fract(aSeed * 3.3));
        p.x += sin(uTime * 1.9 + aSeed * 17.0) * 0.07 * k;
        p.z += cos(uTime * 1.5 + aSeed * 11.0) * 0.04 * k;
        #ifdef USE_INSTANCING
          p = (instanceMatrix * vec4(p, 1.0)).xyz;
        #endif
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying float vSeed;
      void main() {
        float bx = fract(vUv.x * 7.0 + (0.5 - vUv.y) * 0.5 * sin(vSeed * 21.0));
        float blade = 1.0 - smoothstep(0.0, 0.3, abs(bx - 0.5));
        float tip = 0.4 + 0.55 * abs(sin(vUv.x * 41.0 + vSeed * 17.0));
        float a = blade * step(vUv.y, tip) * step(0.02, vUv.x) * step(vUv.x, 0.98);
        if (a < 0.5) discard;
        vec3 col = mix(vec3(0.05, 0.11, 0.04), vec3(0.16, 0.24, 0.08), vUv.y);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  {
    const list = plan.weeds;
    const geo = new THREE.PlaneGeometry(0.55, 0.5);
    geo.translate(0, 0.25, 0);
    const mesh = new THREE.InstancedMesh(geo, weedMat, Math.max(1, list.length));
    const seeds = new Float32Array(Math.max(1, list.length));
    list.forEach((w, i) => {
      dummy.position.set(w.x, 0, w.z);
      dummy.rotation.set(0, w.yaw, 0);
      dummy.scale.set(w.s, w.s, w.s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      seeds[i] = w.seed;
    });
    mesh.count = list.length;
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = 4;
    mesh.name = 'clutter-weeds';
    root.add(mesh);
  }

  /* ---------------- Wires hanging across streets: one line batch ---------------- */
  let wireLines: THREE.LineSegments | null = null;
  if (plan.wires.length > 0) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(plan.wires, 3));
    wireLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x04060b, transparent: true, opacity: 0.95, depthWrite: false }));
    wireLines.frustumCulled = false;
    wireLines.name = 'clutter-wires';
    root.add(wireLines);
  }

  /* ---------------- Two drones passing by overhead ---------------- */
  const drones = new THREE.InstancedMesh(
    new RoundedBoxGeometry(0.72, 0.16, 0.72, 1, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x11141b, roughness: 0.5, metalness: 0.6, envMapIntensity: 0.6 }),
    2,
  );
  drones.frustumCulled = false;
  drones.name = 'clutter-drones';
  root.add(drones);
  const droneLights = (() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const c = new Float32Array([1.8, 0.3, 0.2, 0.3, 1.4, 1.9]);
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const m = new THREE.PointsMaterial({
      size: 1.5, map: tex.glow, vertexColors: true, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false, fog: false,
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.name = 'clutter-drone-lights';
    root.add(pts);
    return pts;
  })();
  const dronePos = (i: number, time: number): [number, number, number, number] => {
    if (i === 0) {
      const z = HW.z1 - 20 - ((time * 26 + 700) % 2700);
      return [hwX(z) + Math.sin(time * 0.6) * 3.2, 11.5 + Math.sin(time * 1.3) * 0.6, z, hwHeading(z)];
    }
    const z = 30 - ((time * 15 + 60) % 440);
    return [Math.sin(time * 0.45) * 5.5, 13 + Math.sin(time * 1.1) * 0.7, z, 0];
  };
  const dronePt = droneLights.geometry.getAttribute('position') as THREE.BufferAttribute;

  const fx: ClutterFx = {
    update(time: number) {
      flickerMat.uniforms.uTime!.value = time;
      paperMat.uniforms.uTime!.value = time;
      weedMat.uniforms.uTime!.value = time;
      for (let i = 0; i < 2; i++) {
        const [x, y, z, yaw] = dronePos(i, time);
        dummy.position.set(x, y, z);
        dummy.rotation.set(Math.sin(time * 2.1 + i) * 0.08, yaw + time * 0.3, Math.cos(time * 1.7 + i) * 0.08);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        drones.setMatrixAt(i, dummy.matrix);
        dronePt.setXYZ(i, x + Math.sin(time * 2.0 + i) * 0.42, y - 0.1, z + Math.cos(time * 2.0 + i) * 0.42);
      }
      drones.instanceMatrix.needsUpdate = true;
      dronePt.needsUpdate = true;
    },
    setCinematic(on: boolean) {
      drones.visible = on;
      droneLights.visible = on;
      if (wireLines) wireLines.visible = on;
    },
  };
  return fx;
}
