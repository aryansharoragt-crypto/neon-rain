import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CAMERA_FAR, REFLECT_LAYER } from './config';
import type { GameTextures } from './textures';
import type { QualityPreset } from './quality';
import { ColorGradeShader, createRain, MAX_VOL_LIGHTS, VolumetricShader } from './shaders';

class MirrorPass {
  readonly rt: THREE.WebGLRenderTarget;
  readonly virtualCam: THREE.PerspectiveCamera;
  readonly texMatrix = new THREE.Matrix4();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  private view = new THREE.Vector3();
  private lookAt = new THREE.Vector3();
  private target = new THREE.Vector3();
  private rot = new THREE.Matrix4();

  constructor() {
    this.rt = new THREE.WebGLRenderTarget(512, 288, {
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.rt.texture.generateMipmaps = false;
    this.rt.texture.name = 'PlanarMirror';
    this.virtualCam = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, CAMERA_FAR);
    this.virtualCam.layers.set(REFLECT_LAYER);
  }

  resize(width: number, height: number, scale = 1) {
    const baseW = Math.max(256, Math.min(640, Math.floor(width * 0.48)));
    const w = Math.max(128, Math.floor(baseW * scale));
    const h = Math.max(90, Math.floor(w * (height / Math.max(1, width))));
    this.rt.setSize(w, h);
  }

  /** Mirror the main camera across the road plane y = 0. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const camPos = camera.position;
    const planeY = 0;
    this.view.set(camPos.x, planeY * 2 - camPos.y, camPos.z);
    this.rot.extractRotation(camera.matrixWorld);
    this.lookAt.set(0, 0, -1).applyMatrix4(this.rot).add(camPos);
    this.target.set(this.lookAt.x, planeY * 2 - this.lookAt.y, this.lookAt.z);

    const vc = this.virtualCam;
    vc.position.copy(this.view);
    vc.up.set(0, 1, 0).applyMatrix4(this.rot);
    vc.up.y *= -1;
    vc.lookAt(this.target);
    vc.near = camera.near;
    vc.far = camera.far;
    vc.fov = camera.fov;
    vc.aspect = camera.aspect;
    vc.updateProjectionMatrix();
    vc.updateMatrixWorld(true);
    vc.layers.set(REFLECT_LAYER);

    this.texMatrix.copy(this.bias).multiply(vc.projectionMatrix).multiply(vc.matrixWorldInverse);

    const prevTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(scene, vc);
    renderer.setRenderTarget(prevTarget);
  }
}

export interface RenderPipeline {
  renderer: THREE.WebGLRenderer;
  composer: EffectComposer;
  mirror: MirrorPass;
  rain: THREE.LineSegments;
  bloom: UnrealBloomPass;
  grade: ShaderPass;
  vol: ShaderPass;
  cinematic: boolean;
  setCinematic(on: boolean): void;
  /** Swap the post look between the night city and the daylight Alpine Pass (no-op as a state change; cheap to call every frame). */
  setAlpineDay(on: boolean): void;
  setSize(w: number, h: number, dpr: number): void;
  /** Applies a quality preset (volumetric pass, bloom scale, mirror scale, rain share). */
  setQuality(q: QualityPreset): void;
  /** Called just before / after the planar mirror render, for near-tile mirror culling. */
  beforeMirror?: () => void;
  afterMirror?: () => void;
  setRoadMaterial(mat: THREE.ShaderMaterial): void;
  captureEnvironment(scene: THREE.Scene, carRoot: THREE.Object3D): THREE.WebGLCubeRenderTarget;
  /** Mirrors the camera, renders the reflection target, and updates road uniforms. */
  startFrame(cam: THREE.PerspectiveCamera, carPos: THREE.Vector3, carForward: THREE.Vector2, time: number, speed01: number): void;
  setVolLights(pos: THREE.Vector3[], color: THREE.Vector3[], count: number): void;
  render(cam: THREE.PerspectiveCamera, time: number, dt: number): void;
  dispose(): void;
}

export function createRenderPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  tex: GameTextures,
  opts: { mobile: boolean },
): RenderPipeline {
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = true;
  camera.layers.enable(REFLECT_LAYER);
  camera.far = CAMERA_FAR;
  camera.updateProjectionMatrix();

  const size = new THREE.Vector2(window.innerWidth, window.innerHeight);
  const dpr0 = Math.min(window.devicePixelRatio || 1, opts.mobile ? 1.0 : 1.5);
  const rt = new THREE.WebGLRenderTarget(Math.floor(size.x * dpr0), Math.floor(size.y * dpr0), {
    type: THREE.HalfFloatType,
    depthBuffer: true,
    stencilBuffer: false,
  });
  rt.texture.name = 'SceneColorHDR';
  rt.depthTexture = new THREE.DepthTexture(Math.floor(size.x * dpr0), Math.floor(size.y * dpr0));
  rt.depthTexture.format = THREE.DepthFormat;
  rt.depthTexture.type = THREE.UnsignedIntType;
  rt.depthTexture.minFilter = THREE.NearestFilter;
  rt.depthTexture.magFilter = THREE.NearestFilter;

  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(dpr0);
  composer.setSize(size.x, size.y);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const vol = new ShaderPass(VolumetricShader);
  vol.uniforms.tDepth!.value = composer.renderTarget2.depthTexture;
  composer.addPass(vol);

  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * dpr0, size.y * dpr0), 0.62, 0.72, 0.82);
  composer.addPass(bloom);

  const grade = new ShaderPass(ColorGradeShader);
  grade.uniforms.uExposure!.value = 0.83;
  grade.uniforms.uVignette!.value = 0.78;
  composer.addPass(grade);

  const mirror = new MirrorPass();
  mirror.resize(size.x * dpr0, size.y * dpr0);

  const mobileRain = opts.mobile ? 1100 : 2000;
  const rain = createRain(mobileRain, new THREE.Vector2(24, 32), 22);
  rain.layers.set(0);
  scene.add(rain);
  const rainTotal = mobileRain;
  // Current quality preset. HIGH is the default look of the pass.
  let qState: QualityPreset = { renderScale: 1, maxDpr: 1.5, vol: true, bloomRes: 1, mirror: 1, mirrorDist: 220, rain: 1, maxDprTouch: 1.25 };
  let lastW = size.x;
  let lastH = size.y;
  let lastDpr = dpr0;
  const applyQualitySizes = () => {
    vol.enabled = qState.vol;
    bloom.setSize(Math.max(2, Math.round(lastW * lastDpr * qState.bloomRes)), Math.max(2, Math.round(lastH * lastDpr * qState.bloomRes)));
    mirror.resize(lastW * lastDpr, lastH * lastDpr, qState.mirror);
    rain.geometry.setDrawRange(0, Math.max(2, Math.round(rainTotal * qState.rain)) * 2);
  };

  let roadMat: THREE.ShaderMaterial | null = null;
  let speed01 = 0;
  // Night city post values, restored exactly when the player leaves the Alpine Pass.
  const NIGHT_EXPOSURE = 0.83;
  const NIGHT_VIGNETTE = 0.78;
  const NIGHT_BLOOM = { strength: 0.62, radius: 0.72, threshold: 0.82 };
  // Daylight rally stage: almost no bloom (snow is white), light haze, clean film grade.
  const DAY_EXPOSURE = 0.95;
  const DAY_VIGNETTE = 0.3;
  const DAY_BLOOM = { strength: 0.05, radius: 0.35, threshold: 1.35 };
  let alpineDay = false;

  const pipeline: RenderPipeline = {
    renderer,
    composer,
    mirror,
    rain,
    bloom,
    grade,
    vol,
    cinematic: true,
    setCinematic(on: boolean) {
      pipeline.cinematic = on;
      rain.visible = on && !alpineDay;
    },
    setAlpineDay(on: boolean) {
      alpineDay = on;
      const b = on ? DAY_BLOOM : NIGHT_BLOOM;
      bloom.strength = b.strength;
      bloom.radius = b.radius;
      bloom.threshold = b.threshold;
      vol.uniforms.uDay!.value = on ? 1 : 0;
      grade.uniforms.uDay!.value = on ? 1 : 0;
      grade.uniforms.uExposure!.value = on ? DAY_EXPOSURE : NIGHT_EXPOSURE;
      grade.uniforms.uVignette!.value = on ? DAY_VIGNETTE : NIGHT_VIGNETTE;
      // No night rain over the snow; the district has its own light snowfall.
      rain.visible = on ? false : pipeline.cinematic;
    },
    setSize(w: number, h: number, dpr: number) {
      lastW = w;
      lastH = h;
      lastDpr = dpr;
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      (grade.uniforms.uResolution!.value as THREE.Vector2).set(w * dpr, h * dpr);
      // The depth texture stays attached to renderTarget2 and is resized with it.
      vol.uniforms.tDepth!.value = composer.renderTarget2.depthTexture;
      applyQualitySizes();
    },
    setQuality(q: QualityPreset) {
      qState = q;
      applyQualitySizes();
    },
    setRoadMaterial(mat: THREE.ShaderMaterial) {
      roadMat = mat;
    },
    captureEnvironment(targetScene: THREE.Scene, carRoot: THREE.Object3D) {
      const cubeRT = new THREE.WebGLCubeRenderTarget(128, {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      });
      const cubeCam = new THREE.CubeCamera(0.4, 420, cubeRT);
      cubeCam.position.set(0, 2.2, 8);
      for (const c of cubeCam.children) (c as THREE.PerspectiveCamera).layers.set(REFLECT_LAYER);
      const wasVisible = carRoot.visible;
      carRoot.visible = false;
      const prevTarget = renderer.getRenderTarget();
      const prevAuto = renderer.autoClear;
      renderer.autoClear = true;
      cubeCam.update(renderer, targetScene);
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAuto;
      carRoot.visible = wasVisible;
      return cubeRT;
    },
    startFrame(cam, carPos, carForward, time, speed) {
      speed01 = speed;
      cam.updateMatrixWorld();
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      // Alpine Pass has no planar road, so the mirror pass is skipped there.
      if (pipeline.cinematic && !alpineDay) {
        // Mirror pass sees only near tiles (the city swaps tile visibility around it).
        pipeline.beforeMirror?.();
        mirror.render(renderer, scene, cam);
        pipeline.afterMirror?.();
        if (roadMat) {
          roadMat.uniforms.tReflect!.value = mirror.rt.texture;
          (roadMat.uniforms.uTexMatrix!.value as THREE.Matrix4).copy(mirror.texMatrix);
          (roadMat.uniforms.uCamPos!.value as THREE.Vector3).copy(cam.position);
          (roadMat.uniforms.uCarPos!.value as THREE.Vector3).copy(carPos);
          (roadMat.uniforms.uCarForward!.value as THREE.Vector2).copy(carForward);
          roadMat.uniforms.uTime!.value = time;
        }
      }
    },
    setVolLights(pos, color, count) {
      const up = vol.uniforms.uLightPos!.value as THREE.Vector3[];
      const uc = vol.uniforms.uLightColor!.value as THREE.Vector3[];
      const n = Math.min(count, MAX_VOL_LIGHTS);
      for (let i = 0; i < n; i++) {
        up[i]!.copy(pos[i]!);
        uc[i]!.copy(color[i]!);
      }
      for (let i = n; i < MAX_VOL_LIGHTS; i++) uc[i]!.set(0, 0, 0);
      vol.uniforms.uLightCount!.value = n;
    },
    render(cam, time, dt) {
      grade.uniforms.uTime!.value = time;
      if (pipeline.cinematic) {
        (vol.uniforms.uProjInv!.value as THREE.Matrix4).copy(cam.projectionMatrixInverse);
        (vol.uniforms.uCamWorld!.value as THREE.Matrix4).copy(cam.matrixWorld);
        (vol.uniforms.uCamPos!.value as THREE.Vector3).copy(cam.position);
        grade.uniforms.uSpeed!.value = speed01;
        composer.render(dt);
      } else {
        renderer.setRenderTarget(null);
        renderer.render(scene, cam);
      }
    },
    dispose() {
      composer.dispose();
      mirror.rt.dispose();
      rain.geometry.dispose();
      (rain.material as THREE.Material).dispose();
    },
  };

  pipeline.setSize(size.x, size.y, dpr0);
  return pipeline;
}

export function setRainSpeed(pipeline: RenderPipeline, speed01: number, camera: THREE.PerspectiveCamera, time: number) {
  const m = pipeline.rain.material as THREE.ShaderMaterial;
  m.uniforms.uTime!.value = time;
  (m.uniforms.uCamPos!.value as THREE.Vector3).copy(camera.position);
  m.uniforms.uSpeed!.value = speed01;
}
