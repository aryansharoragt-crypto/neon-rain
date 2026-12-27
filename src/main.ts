import './style.css';
import * as THREE from 'three';
import {
  CAMERA_FAR,
  GATE_COUNT,
  LANES,
  PLAY_MAX_Z,
  PLAY_MIN_Z,
  REFLECT_LAYER,
  ROAD_HALF,
  TITLE_Z,
} from './config';
import { loadGameTextures } from './textures';
import { buildCity, type City } from './city';
import { createCar, type CarVisual } from './car';
import { createRenderPipeline, setRainSpeed, type RenderPipeline } from './render';
import { GameAudio } from './audio';
import { MAX_VOL_LIGHTS } from './shaders';

type Mode = 'title' | 'playing' | 'paused' | 'result' | 'free';
type TouchAct = 'left' | 'right' | 'gas' | 'brake' | 'hand' | 'nitro';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const damp = (current: number, target: number, rate: number, dt: number) => current + (target - current) * (1 - Math.exp(-rate * dt));
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const pad6 = (n: number) => String(Math.max(0, Math.round(n))).padStart(6, '0');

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

const els = {
  loading: $('loading'),
  loadBar: $('loadBar'),
  loadText: $('loadText'),
  hud: $('hud'),
  timer: $('timer'),
  timerLabel: $('timerLabel'),
  gateInfo: $('gateInfo'),
  gateHint: $('gateHint'),
  fxBtn: $('fxBtn'),
  viewBtn: $('viewBtn'),
  viewName: $('viewName'),
  muteBtn: $('muteBtn'),
  pauseBtn: $('pauseBtn'),
  fxPanel: $('fxPanel'),
  fxModeNote: $('fxModeNote'),
  fxStates: Array.from(document.querySelectorAll<HTMLElement>('.fx-state')),
  toast: $('toast'),
  speed: $('speed'),
  speedFill: $('speedFill'),
  nitroFill: $('nitroFill'),
  score: $('score'),
  bestMini: $('bestMini'),
  touch: $('touch'),
  title: $('title'),
  startBtn: $('startBtn'),
  titleViewBtn: $('titleViewBtn'),
  titleViewName: $('titleViewName'),
  paused: $('paused'),
  resumeBtn: $('resumeBtn'),
  restartBtn: $('restartBtn'),
  result: $('result'),
  resultEyebrow: $('resultEyebrow'),
  resultTitle: $('resultTitle'),
  resultNote: $('resultNote'),
  resultScore: $('resultScore'),
  resultGates: $('resultGates'),
  resultTop: $('resultTop'),
  resultBest: $('resultBest'),
  againBtn: $('againBtn'),
  freeBtn: $('freeBtn'),
  tiltBtn: $('tiltBtn'),
  titleTiltBtn: $('titleTiltBtn'),
  titleTiltState: $('titleTiltState'),
  titleHint: $('titleHint'),
  tiltPauseBtn: $('tiltPauseBtn'),
  tiltPanel: $('tiltPanel'),
  tiltToggle: $('tiltToggle'),
  tiltToggleText: $('tiltToggleText'),
  tiltModeNote: $('tiltModeNote'),
  tiltSens: $<HTMLInputElement>('tiltSens'),
  tiltSensVal: $('tiltSensVal'),
  tiltDot: $('tiltDot'),
  tiltStatus: $('tiltStatus'),
  tiltCentreBtn: $('tiltCentreBtn'),
  tiltCloseBtn: $('tiltCloseBtn'),
};

function setProgress(p: number, label: string) {
  els.loadBar.style.width = `${Math.round(clamp(p, 0, 1) * 100)}%`;
  els.loadText.textContent = label;
}

/** Arcade car state. World units are roughly metres; forward is -Z. */
interface CarState {
  x: number;
  z: number;
  heading: number;
  vx: number;
  vz: number;
  speedF: number;
  speedR: number;
  steer: number;
  steerVis: number;
  wheelSpin: number;
  nitro: number;
  boosting: boolean;
  accelPitch: number;
  yawRate: number;
  scrape: number;
}

interface RunState {
  timeLeft: number;
  score: number;
  gatesDone: number;
  nextGate: number;
  topSpeed: number;
}

async function boot() {
  const canvas = $<HTMLCanvasElement>('game');
  const params = new URLSearchParams(location.search);
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const isTouchUi =
    params.get('touch') === '1' ||
    coarse ||
    ((navigator.maxTouchPoints ?? 0) > 0 && Math.min(window.innerWidth, window.innerHeight) <= 900);
  const perfMobile = isTouchUi || Math.min(screen.width || 1920, screen.height || 1080) < 720;
  const fixedQuality = params.get('fixed') === '1';
  let initialCinematic = params.get('view') !== 'basic';

  document.body.classList.toggle('touch-ui', isTouchUi);
  els.touch.classList.toggle('hidden', !isTouchUi);

  let best = 0;
  try {
    best = Number(localStorage.getItem('neonRainBest') || 0) || 0;
  } catch {
    best = 0;
  }

  setProgress(0.03, 'Starting the renderer');
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !perfMobile,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
  } catch {
    els.loadText.textContent = 'This game needs WebGL 2. Open it in a current version of Edge, Chrome, Firefox, or Safari.';
    return;
  }
  // Keep shader diagnostics readable from the debug hook if a driver rejects one.
  const shaderErrors: { program: string; vs: string; fs: string; vsSrc: string; fsSrc: string }[] = [];
  (window as unknown as { __shaderErrors: unknown }).__shaderErrors = shaderErrors;
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const src = (s: WebGLShader) => (gl.getShaderSource(s) || '').split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');
    shaderErrors.push({
      program: gl.getProgramInfoLog(program) || '',
      vs: gl.getShaderInfoLog(vs) || '',
      fs: gl.getShaderInfoLog(fs) || '',
      vsSrc: src(vs),
      fsSrc: src(fs),
    });
  };
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const tex = await loadGameTextures(renderer, (p, label) => setProgress(p, label));

  setProgress(0.86, 'Wiring lights and gates');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05060d);
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.12, CAMERA_FAR);
  camera.layers.enable(REFLECT_LAYER);

  // Built-in lights serve the low-poly materials and the car; the road and
  // facades use their own shaders because they bake many more light sources.
  // Cinematic night: soft cool sky fill, with warm shopfront and lamp spill
  // carried by three moving point lights.
  const hemi = new THREE.HemisphereLight(0x9fb6e8, 0x1e1c26, 0.5);
  hemi.layers.enable(REFLECT_LAYER);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xa8c0ff, 0.3);
  moon.position.set(-9, 18, 8);
  moon.layers.enable(REFLECT_LAYER);
  scene.add(moon);

  const pointDefs: { color: number; intensity: number; x: number; y: number; zOff: number }[] = [
    { color: 0xff8a4a, intensity: 46, x: -10.5, y: 5.6, zOff: -3 },
    { color: 0x9fc8ff, intensity: 34, x: 10.5, y: 5.6, zOff: -7 },
    { color: 0xffcf99, intensity: 22, x: 0, y: 6.8, zOff: -2 },
  ];
  const pointLights = pointDefs.map((d) => {
    const l = new THREE.PointLight(d.color, d.intensity, 36, 2);
    l.userData.cineIntensity = d.intensity;
    l.layers.enable(REFLECT_LAYER);
    scene.add(l);
    return l;
  });

  const city: City = buildCity(scene, tex);
  const car: CarVisual = createCar(tex);
  scene.add(car.root);
  const pipeline: RenderPipeline = createRenderPipeline(renderer, scene, camera, tex, { mobile: perfMobile });
  pipeline.setRoadMaterial(city.roadMat);

  // Capture the cinematic street once for car paint and sidewalk reflections.
  city.setCinematic(true);
  car.setCinematic(true);
  pipeline.setCinematic(true);
  applySceneLights(true);
  const envRT = pipeline.captureEnvironment(scene, car.root);
  car.applyEnvMap(envRT.texture);
  city.applyEnvMap(envRT.texture);

  /* ---------------- Local state ---------------- */
  const C: CarState = {
    x: -2.15,
    z: TITLE_Z,
    heading: 0,
    vx: 0,
    vz: 0,
    speedF: 0,
    speedR: 0,
    steer: 0,
    steerVis: 0,
    wheelSpin: 0,
    nitro: 1,
    boosting: false,
    accelPitch: 0,
    yawRate: 0,
    scrape: 0,
  };
  let run: RunState = { timeLeft: 40, score: 0, gatesDone: 0, nextGate: 0, topSpeed: 0 };
  let mode: Mode = 'title';
  let pausedFrom: Mode = 'playing';
  let cinematic = initialCinematic;
  let time = 0;
  let lastFrame = performance.now();
  let toastTimer = 0;
  let hudAcc = 0;
  let shake = 0;
  let gateSeed = 1;

  const lastForward = new THREE.Vector2(0, -1);
  const camPos = new THREE.Vector3(-5.4, 2.3, 13.4);
  const camLook = new THREE.Vector3(-0.6, 1.25, -24);
  const fwd2 = new THREE.Vector2(0, -1);

  /* ---------------- Rendering quality ---------------- */
  let dpr = Math.min(window.devicePixelRatio || 1, perfMobile ? 1.0 : 1.5);
  const minDpr = perfMobile ? 0.65 : 0.8;
  let perfWarm = 0;
  let perfAccum = 0;
  let perfFrames = 0;

  /* ---------------- Input ---------------- */
  const audio = new GameAudio();
  const keys = new Set<string>();
  const touchState: Record<TouchAct, boolean> = { left: false, right: false, gas: false, brake: false, hand: false, nitro: false };

  function clearInputs() {
    keys.clear();
    (Object.keys(touchState) as TouchAct[]).forEach((k) => (touchState[k] = false));
    document.querySelectorAll<HTMLElement>('.tbtn.is-down').forEach((b) => b.classList.remove('is-down'));
  }

  /* ---------------- Tilt steering (phones only) ---------------- */
  // The phone's left/right tilt is read from deviceorientation. On iPhone the
  // permission prompt must run inside the Start tap. Steering input from tilt
  // uses the same -1..1 range as the keys: positive = left, negative = right.
  // Sensitivity, centre and the on/off switch are saved in localStorage.
  const TILT_DEADZONE = 0.05; // about 4.5 degrees around the zero point
  const TILT_FULL = 0.24; // about 22 degrees for full lock at 1.0x
  const TILT_SENS_MIN = 0.5;
  const TILT_SENS_MAX = 1.5;
  type TiltStatus = 'off' | 'idle' | 'active' | 'denied' | 'unsupported';
  type TiltPermission = 'unknown' | 'granted' | 'denied';
  type TiltGestureResult = 'granted' | 'denied' | 'off' | 'unsupported' | 'waiting';
  interface DeviceOrientationEventStatic {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  }
  const DOE = (window as unknown as { DeviceOrientationEvent?: DeviceOrientationEventStatic }).DeviceOrientationEvent;
  const tiltApiSupported = typeof DOE !== 'undefined';
  let tiltSupported = tiltApiSupported;
  let tiltEnabled = true;
  let tiltSensitivity = 1;
  let tiltListening = false;
  let tiltPermission: TiltPermission = 'unknown';
  let tiltStatusKey: TiltStatus = 'idle';
  let tiltPromptInFlight = false;
  let tiltRaw: number | null = null;
  let tiltZero: number | null = null;
  let tiltTarget = 0; // right positive, -1..1
  let tiltSteer = 0; // smoothed, right positive
  let tiltLast: { beta: number; gamma: number; angle: number } | null = null;
  let tiltPanelOpen = false;
  let tiltResumeAfter = false;

  if (!isTouchUi) {
    tiltEnabled = false;
    tiltStatusKey = 'off';
  } else {
    try {
      tiltEnabled = localStorage.getItem('neonRainTiltOn') !== '0';
      const savedSens = Number(localStorage.getItem('neonRainTiltSens') || '1');
      if (Number.isFinite(savedSens)) tiltSensitivity = clamp(savedSens, TILT_SENS_MIN, TILT_SENS_MAX);
    } catch {
      // Private mode / disabled storage: defaults are fine.
    }
    if (!tiltApiSupported) {
      tiltEnabled = false;
      tiltStatusKey = 'unsupported';
    }
  }

  function saveTiltPrefs() {
    try {
      localStorage.setItem('neonRainTiltOn', tiltEnabled ? '1' : '0');
      localStorage.setItem('neonRainTiltSens', String(tiltSensitivity));
    } catch {
      // Ignore storage failures.
    }
  }

  function screenAngle(): number {
    const so = screen.orientation;
    if (so && typeof so.angle === 'number') return so.angle;
    return (window as unknown as { orientation?: number }).orientation ?? 0;
  }

  // Left/right tilt in units of "per 90 degrees": gamma in portrait, mixing in
  // beta when the screen is rotated to landscape.
  function tiltAngle(beta: number, gamma: number, angle: number): number {
    const r = THREE.MathUtils.degToRad(angle || 0);
    return (gamma * Math.cos(r) + beta * Math.sin(r)) / 90;
  }

  // Dead zone near the centre, then a linear ramp to full lock, scaled by
  // sensitivity and clamped to 1. This is the whole steering curve.
  function tiltShape(raw: number, zero: number, sens: number): number {
    const delta = raw - zero;
    const mag = Math.abs(delta);
    if (mag <= TILT_DEADZONE) return 0;
    const out = clamp(((mag - TILT_DEADZONE) / (TILT_FULL - TILT_DEADZONE)) * sens, 0, 1);
    return Math.sign(delta) * out;
  }

  function feedTilt(beta: number, gamma: number, angle: number) {
    if (!tiltListening) return;
    const raw = tiltAngle(beta, gamma, angle);
    tiltLast = { beta, gamma, angle };
    tiltRaw = raw;
    if (tiltZero === null) tiltZero = raw;
    tiltTarget = tiltShape(raw, tiltZero, clamp(tiltSensitivity, TILT_SENS_MIN, TILT_SENS_MAX));
    if (tiltStatusKey !== 'active') {
      tiltStatusKey = 'active';
      updateTiltUi();
    }
  }

  function onDeviceOrientation(e: DeviceOrientationEvent) {
    if (!tiltListening) return;
    if (typeof e.beta !== 'number' || typeof e.gamma !== 'number') return;
    feedTilt(e.beta, e.gamma, screenAngle());
  }

  function attachTiltListener(): boolean {
    if (!isTouchUi || !tiltSupported) return false;
    if (!tiltListening) {
      window.addEventListener('deviceorientation', onDeviceOrientation);
      tiltListening = true;
    }
    return true;
  }

  function detachTiltListener() {
    if (tiltListening) window.removeEventListener('deviceorientation', onDeviceOrientation);
    tiltListening = false;
    tiltRaw = null;
    tiltZero = null;
    tiltLast = null;
    tiltTarget = 0;
    tiltSteer = 0;
  }

  function calibrateTilt(): boolean {
    if (!tiltListening || tiltRaw === null || !tiltLast) {
      updateTiltUi();
      return false;
    }
    tiltZero = tiltRaw;
    tiltTarget = 0;
    tiltSteer = 0;
    tiltStatusKey = 'active';
    updateTiltUi();
    showToast('<b>TILT CENTRED</b> · this grip now points straight', 1600);
    return true;
  }

  function setTiltEnabled(on: boolean) {
    if (!isTouchUi) return;
    if (!on) {
      tiltEnabled = false;
      detachTiltListener();
      tiltStatusKey = 'off';
      saveTiltPrefs();
      updateTiltUi();
      if (mode === 'playing' || mode === 'free') showToast('<b>TILT OFF</b> · use the on-screen arrows', 1500);
      return;
    }
    if (!tiltSupported) {
      tiltEnabled = false;
      tiltStatusKey = 'unsupported';
      updateTiltUi();
      return;
    }
    tiltEnabled = true;
    tiltStatusKey = tiltListening ? 'idle' : 'idle';
    saveTiltPrefs();
    updateTiltUi();
  }

  // Call this straight from a tap/click handler: iOS only shows the motion
  // prompt while the tap is still "live". Keep everything before the first
  // await synchronous.
  async function requestTiltOnGesture(): Promise<TiltGestureResult> {
    if (!isTouchUi || !tiltEnabled) return 'off';
    if (!tiltSupported) {
      tiltStatusKey = 'unsupported';
      updateTiltUi();
      return 'unsupported';
    }
    if (tiltListening) return 'granted';
    if (tiltPromptInFlight) return 'waiting';
    if (DOE && typeof DOE.requestPermission === 'function') {
      tiltPromptInFlight = true;
      try {
        const res = await DOE.requestPermission();
        tiltPromptInFlight = false;
        if (res === 'granted') {
          tiltPermission = 'granted';
          attachTiltListener();
          tiltZero = null;
          tiltRaw = null;
          tiltLast = null;
          tiltTarget = 0;
          tiltSteer = 0;
          tiltStatusKey = 'idle';
          updateTiltUi();
          return 'granted';
        }
      } catch {
        tiltPromptInFlight = false;
      }
      // The player tapped Don't Allow (or iOS refused the request).
      tiltPermission = 'denied';
      tiltEnabled = false;
      detachTiltListener();
      tiltStatusKey = 'denied';
      saveTiltPrefs();
      updateTiltUi();
      showToast('<b>TILT OFF</b> · Motion access was not allowed. Use the arrow buttons, or open TILT to try again.', 4200);
      return 'denied';
    }
    // Android and other browsers: no prompt needed.
    tiltPermission = 'granted';
    attachTiltListener();
    tiltStatusKey = tiltRaw === null ? 'idle' : 'active';
    updateTiltUi();
    return 'granted';
  }

  function toggleTiltFromUi() {
    if (!isTouchUi) return;
    if (tiltEnabled && tiltSupported) {
      setTiltEnabled(false);
      return;
    }
    tiltEnabled = tiltSupported;
    tiltStatusKey = tiltSupported ? 'idle' : 'unsupported';
    saveTiltPrefs();
    updateTiltUi();
    if (tiltSupported) void requestTiltOnGesture();
  }

  function updateTiltDot() {
    if (!els.tiltDot) return;
    els.tiltDot.style.left = `${50 + clamp(tiltSteer, -1, 1) * 42}%`;
  }

  function updateTitleHint() {
    if (!isTouchUi) return;
    if (!tiltSupported) {
      els.titleHint.textContent = 'Motion sensors are not available here. Use the on-screen arrows to steer.';
    } else if (!tiltEnabled) {
      els.titleHint.textContent =
        tiltStatusKey === 'denied'
          ? 'Motion access was not allowed, so tilt is off. Use the arrows, or tap TILT to try again.'
          : 'Tilt steering is off. Tap TILT to turn it on. The on-screen arrows always work.';
    } else if (tiltListening) {
      els.titleHint.textContent = 'Tilt the phone left or right to steer. Tap TILT to tune sensitivity or centre. The arrows always work.';
    } else {
      els.titleHint.textContent = 'Tap START ENGINE to steer by tilting the phone. Tap TILT to tune it. The arrows always work.';
    }
  }

  function updateTiltUi() {
    if (!els.tiltPanel) return;
    const on = isTouchUi && tiltEnabled && tiltSupported;
    els.tiltBtn.classList.toggle('off', !on);
    els.titleTiltBtn.classList.toggle('off', !on);
    els.titleTiltState.textContent = on ? 'ON' : 'OFF';
    els.tiltToggle.setAttribute('aria-checked', on ? 'true' : 'false');
    els.tiltToggleText.textContent = on ? 'ON' : 'OFF';
    if (document.activeElement !== els.tiltSens) els.tiltSens.value = tiltSensitivity.toFixed(2);
    els.tiltSensVal.textContent = `${tiltSensitivity.toFixed(1)}×`;
    els.tiltModeNote.textContent = on ? (tiltListening ? 'Motion sensors are live' : 'Motion sensors start on Start') : 'Off — arrows only';

    let text: string;
    let tone = '';
    if (!tiltSupported) {
      text = 'This browser does not share motion data. Use the on-screen arrows to steer.';
      tone = 'warn';
    } else if (!tiltEnabled) {
      if (tiltStatusKey === 'denied') {
        text =
          "Motion access was not allowed, so tilt is off. On iPhone, allow Motion & Orientation Access in Settings → Safari, then tap the switch above to try again. The on-screen arrows still work.";
        tone = 'warn';
      } else {
        text = 'Tilt is off. Tap the switch to turn it on. The on-screen arrows still work.';
      }
    } else if (!tiltListening) {
      text = 'Tilt is ready. Tap START ENGINE, then tap Allow if iPhone asks for motion access. You can also hold the phone in your grip here and wait for the first reading.';
    } else if (tiltRaw === null || tiltStatusKey !== 'active') {
      text = 'Tilt is on. Hold the phone in your normal grip for a moment. The first reading sets straight ahead.';
    } else {
      text = 'Tilt is active. Hold steady: the marker stays in the dead zone near the middle. Tilt 20° for nearly full lock. Tap CENTRE to set a new straight-ahead grip.';
      tone = 'ok';
    }
    els.tiltStatus.textContent = text;
    els.tiltStatus.className = tone ? `tilt-status ${tone}` : 'tilt-status';
    updateTiltDot();
    updateTitleHint();
  }

  function openTiltPanel() {
    if (!isTouchUi || tiltPanelOpen) return;
    tiltResumeAfter = mode === 'playing' || mode === 'free';
    if (tiltResumeAfter) {
      pauseGame();
      els.paused.classList.add('hidden');
    } else if (mode === 'paused') {
      els.paused.classList.add('hidden');
    }
    els.fxPanel.classList.add('hidden');
    els.tiltPanel.classList.remove('hidden');
    tiltPanelOpen = true;
    updateTiltUi();
  }

  function closeTiltPanel() {
    if (!tiltPanelOpen) return;
    tiltPanelOpen = false;
    els.tiltPanel.classList.add('hidden');
    if (tiltResumeAfter && mode === 'paused') {
      tiltResumeAfter = false;
      resumeGame();
    } else {
      tiltResumeAfter = false;
      syncUiForMode();
    }
  }

  // Android and other browsers without a permission prompt can start listening
  // at once. iOS waits for the Start tap so the prompt has a user gesture.
  if (isTouchUi && tiltEnabled && tiltSupported && !(DOE && typeof DOE.requestPermission === 'function')) {
    attachTiltListener();
  }

  const onScreenOrientationChange = () => {
    if (!tiltListening) return;
    tiltZero = null;
    tiltRaw = null;
    tiltLast = null;
    tiltTarget = 0;
    tiltSteer = 0;
    tiltStatusKey = 'idle';
    updateTiltUi();
  };
  window.addEventListener('orientationchange', onScreenOrientationChange);
  try {
    screen.orientation?.addEventListener?.('change', onScreenOrientationChange);
  } catch {
    // Older Safari without ScreenOrientation events.
  }

  /* ---------------- Scene lighting per view ---------------- */
  function applySceneLights(cine: boolean) {
    // Cinematic keeps cool blue ambient light. Basic uses neutral warm light so
    // the blocks keep the plain beige look of the comparison build.
    hemi.color.setHex(cine ? 0x9fb6e8 : 0xffffff);
    hemi.groundColor.setHex(cine ? 0x1e1c26 : 0x8c7456);
    hemi.intensity = cine ? 0.5 : 2.25;
    moon.color.setHex(cine ? 0xa8c0ff : 0xfff1dc);
    moon.intensity = cine ? 0.3 : 1.3;
    pointLights.forEach((l) => {
      l.intensity = cine ? (l.userData.cineIntensity as number) : 0;
    });
  }

  /* ---------------- View toggle + effects panel ---------------- */
  function updateViewUi() {
    els.viewName.textContent = cinematic ? 'CINEMATIC' : 'BASIC';
    els.titleViewName.textContent = cinematic ? 'CINEMATIC' : 'BASIC';
    els.viewBtn.classList.toggle('basic', !cinematic);
    els.titleViewBtn.classList.toggle('basic', !cinematic);
    els.fxPanel.classList.toggle('cine', cinematic);
    els.fxPanel.classList.toggle('basic', !cinematic);
    els.fxModeNote.classList.toggle('basic', !cinematic);
    els.fxModeNote.textContent = cinematic ? 'CINEMATIC · ALL ON' : 'BASIC · PLAIN BUILD';
    els.fxStates.forEach((s) => (s.textContent = cinematic ? 'ON' : 'OFF'));
  }

  function setView(on: boolean, silent = false) {
    cinematic = on;
    city.setCinematic(on);
    car.setCinematic(on);
    pipeline.setCinematic(on);
    applySceneLights(on);
    updateViewUi();
    if (!silent && (mode === 'playing' || mode === 'free')) {
      showToast(
        on
          ? '<b>CINEMATIC VIEW</b> · instancing, PBR, reflection, bloom, volume, grade — all on'
          : '<b>BASIC VIEW</b> · plain low-poly build, same street and same car',
        2200,
      );
    }
  }

  function toggleView() {
    setView(!cinematic);
  }

  function toggleFxPanel() {
    els.fxPanel.classList.toggle('hidden');
    updateViewUi();
  }

  /* ---------------- HUD ---------------- */
  function showToast(html: string, ms = 1900) {
    els.toast.innerHTML = html;
    els.toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => els.toast.classList.remove('show'), ms);
  }

  function syncUiForMode() {
    const inGame = mode === 'playing' || mode === 'free';
    els.hud.classList.toggle('hidden', !inGame);
    if (inGame) els.touch.classList.toggle('hidden', !isTouchUi);
    els.title.classList.toggle('hidden', mode !== 'title');
    els.paused.classList.toggle('hidden', mode !== 'paused');
    els.result.classList.toggle('hidden', mode !== 'result');
  }

  function updateHud(dt: number, force = false) {
    if (!force) {
      hudAcc += dt;
      if (hudAcc < 0.06) return;
      hudAcc = 0;
    }
    const kmh = Math.round(Math.abs(C.speedF) * 3.6);
    els.speed.textContent = String(kmh);
    els.speedFill.style.width = `${clamp((kmh / 230) * 100, 0, 100)}%`;
    els.nitroFill.style.width = `${Math.round(C.nitro * 100)}%`;
    els.score.textContent = pad6(run.score);
    els.bestMini.textContent = `BEST ${fmt(best)}`;

    if (mode === 'playing') {
      els.timerLabel.textContent = 'TIME';
      els.timer.textContent = Math.max(0, run.timeLeft).toFixed(1);
      els.timer.classList.toggle('low', run.timeLeft < 8);
      const g = city.gates[run.nextGate];
      if (g) {
        els.gateInfo.textContent = `GATE ${run.nextGate + 1} / ${GATE_COUNT}`;
        const dz = C.z - g.z; // positive when the gate is still ahead
        const dist = Math.round(Math.abs(dz));
        const dx = g.x - C.x;
        let hint = 'HOLD LANE';
        if (dz < -2) hint = 'TURN BACK';
        else if (dx > 0.9) hint = 'MOVE RIGHT →';
        else if (dx < -0.9) hint = '← MOVE LEFT';
        els.gateHint.textContent = `${dist} M · ${hint}`;
      }
    } else if (mode === 'free') {
      els.timerLabel.textContent = 'MODE';
      els.timer.textContent = 'FREE';
      els.timer.classList.remove('low');
      els.gateInfo.textContent = 'FREE ROAM';
      els.gateHint.textContent = 'NO TIMER';
    } else if (mode === 'title') {
      els.timerLabel.textContent = 'TIME';
      els.timer.textContent = '40.0';
      els.timer.classList.remove('low');
      els.gateInfo.textContent = `GATE 1 / ${GATE_COUNT}`;
      els.gateHint.textContent = 'READY';
    }
  }

  /* ---------------- Car setup + run flow ---------------- */
  function setCarTransform(dt = 1 / 60) {
    car.root.position.set(C.x, 0, C.z);
    car.root.rotation.y = C.heading;
    // Front wheels steer with the same smooth value the physics uses.
    C.steerVis = damp(C.steerVis, C.steer * 0.46, 12, dt);
    for (let i = 0; i < car.wheels.length; i++) {
      const w = car.wheels[i]!;
      if (i < 2) w.pivot.rotation.y = C.steerVis;
      w.spinner.rotation.x = C.wheelSpin;
    }
    if (mode !== 'title') {
      const pitchTarget = clamp(C.accelPitch * 0.0025, -0.055, 0.055);
      const rollTarget = clamp(-C.yawRate * C.speedF * 0.0045, -0.1, 0.1);
      car.body.rotation.x = damp(car.body.rotation.x, pitchTarget, 7, dt);
      car.body.rotation.z = damp(car.body.rotation.z, rollTarget, 6, dt);
      car.body.position.y = damp(car.body.position.y, 0, 8, dt);
    } else {
      car.body.rotation.x = damp(car.body.rotation.x, 0, 5, dt);
      car.body.rotation.z = damp(car.body.rotation.z, 0, 5, dt);
      car.body.position.y = Math.sin(time * 22) * 0.0018;
    }
  }

  function resetCar(x: number, z: number) {
    C.x = x;
    C.z = z;
    C.heading = 0;
    C.vx = 0;
    C.vz = 0;
    C.speedF = 0;
    C.speedR = 0;
    C.steer = 0;
    C.steerVis = 0;
    C.wheelSpin = 0;
    C.nitro = 1;
    C.boosting = false;
    C.accelPitch = 0;
    C.yawRate = 0;
    C.scrape = 0;
    car.body.rotation.set(0, 0, 0);
    car.body.position.y = 0;
    car.setBoost(false);
    car.setBrake(false);
    lastForward.set(0, -1);
    setCarTransform(1);
  }

  function chaseTargets() {
    const speedAbs = Math.abs(C.speedF);
    const s01 = clamp(speedAbs / 58, 0, 1);
    const fx = -Math.sin(C.heading);
    const fz = -Math.cos(C.heading);
    const rx = -fz;
    const rz = fx;
    // Low, close chase camera: the coupe fills the lower centre of the frame
    // with the wing and tail bar in view, the street rising behind it.
    const back = 7.0 + s01 * 2.2;
    const height = 2.5 + s01 * 0.42;
    const lat = clamp(-C.speedR * 0.085, -0.95, 0.95);
    camPos.set(C.x - fx * back + rx * lat, height, C.z - fz * back + rz * lat);
    const lookAhead = 10 + s01 * 12;
    camLook.set(C.x + fx * lookAhead, 0.95, C.z + fz * lookAhead);
  }

  function snapChase() {
    chaseTargets();
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.fov = isTouchUi && window.innerHeight > window.innerWidth ? 56 : 49;
    camera.updateProjectionMatrix();
  }

  function startRun() {
    audio.ensure();
    gateSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    city.resetGates(mulberry32(gateSeed));
    city.setGatesVisible(true);
    run = { timeLeft: 40, score: 0, gatesDone: 0, nextGate: 0, topSpeed: 0 };
    resetCar(-2.15, 6);
    mode = 'playing';
    clearInputs();
    els.fxPanel.classList.add('hidden');
    syncUiForMode();
    snapChase();
    perfWarm = 0;
    perfAccum = 0;
    perfFrames = 0;
    hudAcc = 1;
    updateHud(0, true);
    audio.chime('start');
    showToast('<b>GO.</b> Hit the glowing rings. Each gate adds +7 seconds and refills nitro.', 2800);
  }

  function finishRun(cleared: boolean) {
    if (mode !== 'playing') return;
    mode = 'result';
    let bonus = 0;
    if (cleared) {
      bonus = Math.round(run.timeLeft * 20 + C.nitro * 100);
      run.score += bonus;
    }
    const isBest = run.score > best;
    if (isBest) {
      best = run.score;
      try {
        localStorage.setItem('neonRainBest', String(best));
      } catch {
        // Private mode / disabled storage: best simply lasts for this session.
      }
    }
    els.resultEyebrow.textContent = cleared ? 'RUN COMPLETE' : 'TIME UP';
    els.resultTitle.textContent = cleared ? 'STREET CLEARED.' : 'TIME UP.';
    els.resultNote.textContent = cleared
      ? isBest
        ? `New best. Time bonus + nitro bonus added ${fmt(bonus)} points.`
        : `Time bonus + nitro bonus added ${fmt(bonus)} points. Run it again for a cleaner line.`
      : isBest
        ? 'New best, even without all twelve gates. The clock takes this round.'
        : `You cleared ${run.gatesDone} of ${GATE_COUNT} gates. Each gate adds 7 seconds; nitro helps you beat the clock.`;
    els.resultScore.textContent = fmt(run.score);
    els.resultGates.textContent = `${run.gatesDone} / ${GATE_COUNT}`;
    els.resultTop.innerHTML = `${Math.round(run.topSpeed)} <small>KM/H</small>`;
    els.resultBest.textContent = fmt(best);
    clearInputs();
    syncUiForMode();
    audio.quietEngine();
    audio.chime(cleared ? 'finish' : 'fail');
  }

  function enterFreeRoam() {
    audio.ensure();
    city.setGatesVisible(false);
    resetCar(-2.15, TITLE_Z);
    mode = 'free';
    clearInputs();
    syncUiForMode();
    snapChase();
    hudAcc = 1;
    updateHud(0, true);
    audio.chime('start');
    showToast('<b>FREE ROAM</b> · no timer, no gates. Hold the gas and enjoy the street.', 2600);
  }

  function pauseGame() {
    if (mode !== 'playing' && mode !== 'free') return;
    pausedFrom = mode;
    mode = 'paused';
    clearInputs();
    audio.quietEngine();
    els.fxPanel.classList.add('hidden');
    syncUiForMode();
  }

  function resumeGame() {
    if (mode !== 'paused') return;
    mode = pausedFrom;
    audio.ensure();
    clearInputs();
    syncUiForMode();
    perfWarm = 0;
    perfAccum = 0;
    perfFrames = 0;
  }

  function togglePause() {
    if (tiltPanelOpen) {
      closeTiltPanel();
      return;
    }
    if (mode === 'paused') resumeGame();
    else if (mode === 'playing' || mode === 'free') pauseGame();
    else if (mode === 'result') enterFreeRoam();
  }

  function recoverCar() {
    if (mode !== 'playing' && mode !== 'free') return;
    let lane = LANES[0]!;
    let bestDist = Infinity;
    for (const l of LANES) {
      const d = Math.abs(l - C.x);
      if (d < bestDist) {
        bestDist = d;
        lane = l;
      }
    }
    C.x = lane;
    C.z = clamp(C.z, PLAY_MIN_Z + 6, PLAY_MAX_Z - 6);
    C.heading = 0;
    C.vx = 0;
    C.vz = 0;
    C.speedF = 0;
    C.speedR = 0;
    C.steer = 0;
    C.scrape = 0;
    C.nitro = Math.max(C.nitro, 0.3);
    lastForward.set(0, -1);
    snapChase();
    showToast('<b>BACK ON THE ROAD</b> · next gate is still live', 1500);
  }

  function collectGate() {
    if (mode !== 'playing') return;
    const g = city.gates[run.nextGate];
    if (!g) return;
    g.group.visible = false;
    const bonus = 100 + run.nextGate * 15 + Math.floor(run.timeLeft * 3);
    run.score += bonus;
    run.gatesDone += 1;
    run.timeLeft = Math.min(99, run.timeLeft + 7);
    C.nitro = Math.min(1, C.nitro + 0.35);
    const idx = run.nextGate;
    run.nextGate += 1;
    shake = Math.max(shake, 0.16);
    if (run.nextGate >= GATE_COUNT) {
      finishRun(true);
    } else {
      audio.chime('gate');
      showToast(`<b>GATE ${idx + 1}/${GATE_COUNT}</b> · +7s · +${bonus}`, 1500);
    }
    updateHud(0, true);
  }

  function toggleMute() {
    audio.ensure();
    audio.setMuted(!audio.muted);
    els.muteBtn.classList.toggle('muted', audio.muted);
    els.muteBtn.textContent = audio.muted ? '×' : '♪';
    els.muteBtn.setAttribute('aria-label', audio.muted ? 'Unmute sound' : 'Mute sound');
    if (mode === 'playing' || mode === 'free') showToast(audio.muted ? '<b>SOUND OFF</b>' : '<b>SOUND ON</b>', 1000);
  }

  /* ---------------- Physics ---------------- */
  function simulate(dt: number) {
    if (mode === 'title') {
      C.speedF = 0;
      C.speedR = 0;
      C.boosting = false;
      lastForward.set(0, -1);
      return;
    }
    const canDrive = mode === 'playing' || mode === 'free';
    const gas = canDrive && (keys.has('KeyW') || keys.has('ArrowUp') || touchState.gas);
    const brake = canDrive && (keys.has('KeyS') || keys.has('ArrowDown') || touchState.brake);
    const hand = canDrive && (keys.has('Space') || touchState.hand);
    const nitroBtn = keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyN') || touchState.nitro;
    const keySteer = canDrive
      ? (keys.has('KeyA') || keys.has('ArrowLeft') || touchState.left ? 1 : 0) -
        (keys.has('KeyD') || keys.has('ArrowRight') || touchState.right ? 1 : 0)
      : 0;
    // Phone tilt is smoothed here, every frame. Keys and arrow buttons take
    // priority; when neither is pressed the tilt value drives the steering.
    tiltSteer = damp(tiltSteer, canDrive && tiltListening && tiltEnabled ? tiltTarget : 0, 9, dt);
    const steerInput = canDrive ? (keySteer !== 0 ? keySteer : -tiltSteer) : 0;

    const beforeX = C.x;
    const beforeZ = C.z;

    // ---- steering input, smoothed ----
    C.steer = damp(C.steer, steerInput, steerInput === 0 ? 9 : 6.2, dt);

    // ---- engine / brakes ----
    let fwdX = -Math.sin(C.heading);
    let fwdZ = -Math.cos(C.heading);
    let rightX = -fwdZ;
    let rightZ = fwdX;
    let vx = C.vx;
    let vz = C.vz;
    let speedF = vx * fwdX + vz * fwdZ;
    let speedR = vx * rightX + vz * rightZ;

    const boosting = canDrive && nitroBtn && gas && C.nitro > 0.02 && speedF > 1;
    const maxF = boosting ? 62 : 48;
    let accel = 0;
    if (gas) {
      if (speedF < -0.4) accel += 26;
      else accel += (boosting ? 29 : 22) * Math.pow(Math.max(0.04, 1 - speedF / maxF), 0.7);
    }
    if (brake) {
      if (speedF > 0.6) accel -= 31;
      else if (speedF > -13.5) accel -= 11;
    }
    // Aero + rolling resistance keeps cruising natural and caps the top end.
    accel -= speedF * 0.035 + speedF * Math.abs(speedF) * 0.0009;
    if (!gas && !brake) accel -= Math.sign(speedF) * 0.55;
    if (hand) accel -= Math.sign(speedF) * 7.5;

    speedF += accel * dt;
    if (speedF > maxF) speedF = Math.max(maxF, speedF - 13 * dt);
    if (speedF < -14) speedF = -14;
    if (!gas && !brake && Math.abs(speedF) < 0.12) speedF = 0;

    // ---- lateral grip: low when the handbrake is pulled, so the tail steps out ----
    const grip = hand ? 1.65 : 6.4;
    speedR *= Math.exp(-grip * dt);
    if (!gas && !brake) speedR *= Math.exp(-2.5 * dt);

    // ---- yaw ----
    const lowSpeed = clamp(Math.abs(speedF) / 4.5, 0, 1);
    const steerLock = 1 - 0.55 * clamp(Math.abs(speedF) / 58, 0, 1);
    let yawRate = C.steer * 1.6 * lowSpeed * steerLock * Math.sign(speedF || 1);
    if (hand) yawRate *= 1.45;
    if (Math.abs(speedF) < 0.25) yawRate = 0;
    C.heading += yawRate * dt;

    // ---- rebuild velocity in the new heading frame ----
    fwdX = -Math.sin(C.heading);
    fwdZ = -Math.cos(C.heading);
    rightX = -fwdZ;
    rightZ = fwdX;
    vx = fwdX * speedF + rightX * speedR;
    vz = fwdZ * speedF + rightZ * speedR;
    C.x += vx * dt;
    C.z += vz * dt;

    // ---- road edges and street ends: soft bounce and scrape ----
    const xLim = ROAD_HALF - 1.05;
    if (C.x > xLim) {
      C.x = xLim;
      if (vx > 0) {
        vx *= -0.22;
        vz *= 0.93;
        C.scrape = Math.max(C.scrape, 0.6);
      }
    } else if (C.x < -xLim) {
      C.x = -xLim;
      if (vx < 0) {
        vx *= -0.22;
        vz *= 0.93;
        C.scrape = Math.max(C.scrape, 0.6);
      }
    }
    if (C.z < PLAY_MIN_Z) {
      C.z = PLAY_MIN_Z;
      if (vz < 0) {
        vz *= -0.2;
        C.scrape = Math.max(C.scrape, 0.5);
      }
    } else if (C.z > PLAY_MAX_Z) {
      C.z = PLAY_MAX_Z;
      if (vz > 0) {
        vz *= -0.2;
        C.scrape = Math.max(C.scrape, 0.5);
      }
    }
    C.vx = vx;
    C.vz = vz;
    speedF = vx * fwdX + vz * fwdZ;
    speedR = vx * rightX + vz * rightZ;
    C.speedF = speedF;
    C.speedR = speedR;
    C.boosting = boosting;
    C.accelPitch = accel;
    C.yawRate = yawRate;
    C.wheelSpin += (speedF * dt) / 0.35;

    // Nitro drains under boost, trickles back otherwise.
    C.nitro = clamp(C.nitro + (boosting ? -0.26 : 0.045) * dt, 0, 1);

    if (canDrive) run.topSpeed = Math.max(run.topSpeed, Math.abs(speedF) * 3.6);

    // ---- gate crossings (working in both directions) ----
    if (mode === 'playing') {
      const g = city.gates[run.nextGate];
      if (g && g.group.visible) {
        const dz = beforeZ - g.z;
        const dz2 = C.z - g.z;
        if (dz * dz2 <= 0 && Math.abs(C.z - beforeZ) > 1e-5) {
          const t = (beforeZ - g.z) / (beforeZ - C.z);
          const crossX = beforeX + (C.x - beforeX) * t;
          if (Math.abs(crossX - g.x) <= 1.95) collectGate();
        }
      }
    }

    // ---- timer ----
    if (mode === 'playing') {
      run.timeLeft -= dt;
      if (run.timeLeft <= 0) {
        run.timeLeft = 0;
        finishRun(false);
      }
    }

    lastForward.set(fwdX, fwdZ);
  }

  /* ---------------- Camera ---------------- */
  function updateCamera(dt: number) {
    if (mode === 'title') {
      camera.position.set(
        -4.6 + Math.sin(time * 0.11) * 0.5,
        2.15 + Math.sin(time * 0.17) * 0.12,
        13.5 + Math.cos(time * 0.09) * 0.4,
      );
      camera.lookAt(-1.4, 1.0, -20);
      camera.fov = 49;
      camera.updateProjectionMatrix();
      return;
    }
    chaseTargets();
    const rate = mode === 'result' ? 2.2 : 4.8;
    camera.position.x = damp(camera.position.x, camPos.x, rate, dt);
    camera.position.z = damp(camera.position.z, camPos.z, rate, dt);
    camera.position.y = damp(camera.position.y, camPos.y, 3.4, dt);
    const fx = lastForward.x;
    const fz = lastForward.y;
    const speedAbs = Math.abs(C.speedF);
    const s01 = clamp(speedAbs / 58, 0, 1);
    camLook.x = damp(camLook.x, C.x + fx * (10 + s01 * 12), 7, dt);
    camLook.y = damp(camLook.y, 0.95, 4, dt);
    camLook.z = damp(camLook.z, C.z + fz * (10 + s01 * 12), 7, dt);

    camera.position.x += Math.sin(time * 43) * 0.012 * s01 * s01 + Math.sin(time * 57) * shake * 0.09;
    camera.position.y += Math.cos(time * 51) * 0.01 * s01 * s01 + Math.sin(time * 63) * shake * 0.055;
    camera.lookAt(camLook);

    const baseFov = isTouchUi && window.innerHeight > window.innerWidth ? 56 : 49;
    camera.fov = damp(camera.fov, baseFov + s01 * 8 + (C.boosting ? 3 : 0), 4, dt);
    camera.updateProjectionMatrix();
    shake = Math.max(0, shake - dt * 2.4);
  }

  /* ---------------- Volumetric lights ---------------- */
  const lampPool = city.volLights.filter((l) => l.kind === 'lamp');
  const signPool = city.volLights.filter((l) => l.kind === 'sign');
  const volPos = Array.from({ length: MAX_VOL_LIGHTS }, () => new THREE.Vector3());
  const volCol = Array.from({ length: MAX_VOL_LIGHTS }, () => new THREE.Vector3());
  let volTimer = 0;

  function updateVolumetricLights(dt: number) {
    if (!cinematic) return;
    volTimer -= dt;
    if (volTimer > 0) return;
    volTimer = 0.1;
    const cx = camera.position.x;
    const cz = camera.position.z;
    const score = (p: THREE.Vector3) => {
      const dx = p.x - cx;
      const dz = p.z - cz;
      let d2 = dx * dx + dz * dz;
      if (p.z > cz + 10 || p.z < cz - 150) d2 += 50000;
      return d2;
    };
    const nearest = (pool: typeof lampPool, n: number) =>
      pool
        .slice()
        .sort((a, b) => score(a.pos) - score(b.pos))
        .slice(0, n);

    const chosen = [...nearest(lampPool, 5), ...nearest(signPool, 4)];
    let n = 0;
    for (const l of chosen) {
      volPos[n]!.copy(l.pos);
      volCol[n]!.copy(l.color);
      n++;
    }
    // Headlights, at the leading edge of the pool the road shader draws.
    volPos[n]!.set(C.x + lastForward.x * 9.5, 0.95, C.z + lastForward.y * 9.5);
    volCol[n]!.set(1.0, 0.78, 0.5).multiplyScalar(2.4);
    n++;
    // The next gate throws its colour into the fog.
    if (mode === 'playing') {
      const g = city.gates[run.nextGate];
      if (g) {
        volPos[n]!.set(g.x, 2.4, g.z);
        if (g.color === 0) volCol[n]!.set(0.2, 0.8, 1.0).multiplyScalar(2.3);
        else volCol[n]!.set(1.0, 0.25, 0.7).multiplyScalar(2.3);
        n++;
      }
    }
    pipeline.setVolLights(volPos, volCol, Math.min(n, MAX_VOL_LIGHTS));
  }

  /* ---------------- Main loop ---------------- */
  function updatePointLights() {
    pointLights[0]!.position.set(-10.5, 5.6, C.z - 3);
    pointLights[1]!.position.set(10.5, 5.6, C.z - 7);
    pointLights[2]!.position.set(0, 6.8, C.z - 2);
  }

  function governor(dt: number) {
    if (fixedQuality || (mode !== 'playing' && mode !== 'free')) {
      perfAccum = 0;
      perfFrames = 0;
      return;
    }
    perfWarm += dt;
    if (perfWarm < 2.5) return;
    perfAccum += dt;
    perfFrames++;
    if (perfAccum >= 2.2) {
      const fps = perfFrames / perfAccum;
      perfAccum = 0;
      perfFrames = 0;
      if (cinematic && fps < 40 && dpr > minDpr + 0.01) {
        dpr = Math.max(minDpr, Math.round((dpr - 0.15) * 100) / 100);
        pipeline.setSize(window.innerWidth, window.innerHeight, dpr);
        showToast(`<b>AUTO QUALITY</b> · resolution at ${Math.round(dpr * 100)}% to hold frame rate`, 2200);
      }
    }
  }

  function frame(now: number) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrame) / 1000));
    lastFrame = now;
    if (mode === 'paused') return;

    time += dt;

    if (mode === 'title') {
      C.boosting = false;
      lastForward.set(0, -1);
    } else {
      simulate(dt);
    }

    // Visual car pose, wheels, lights.
    setCarTransform(dt);
    const canDrive = mode === 'playing' || mode === 'free';
    const braking = canDrive && (keys.has('KeyS') || keys.has('ArrowDown') || touchState.brake || keys.has('Space') || touchState.hand);
    car.setBrake(braking && Math.abs(C.speedF) > 0.4);
    car.setBoost(C.boosting);
    updatePointLights();
    updateCamera(dt);

    city.update(dt, time, camera, mode === 'playing' ? run.nextGate : -1);
    updateVolumetricLights(dt);

    const speed01 = clamp(Math.abs(C.speedF) / 58, 0, 1);
    if (cinematic) setRainSpeed(pipeline, speed01, camera, time);
    fwd2.copy(lastForward);
    pipeline.startFrame(camera, car.root.position, fwd2, time, speed01);
    pipeline.render(camera, time, dt);

    updateHud(dt);
    if (tiltPanelOpen) updateTiltDot();
    governor(dt);
  }

  /* ---------------- Events ---------------- */
  function bindButton(id: string, fn: () => void, before?: () => void) {
    const node = $(id);
    node.addEventListener('click', (e) => {
      e.preventDefault();
      audio.ensure();
      // Runs synchronously in the tap/click so iOS accepts a motion prompt.
      before?.();
      fn();
      node.blur();
    });
  }

  const askTiltOnTap = () => {
    if (isTouchUi) void requestTiltOnGesture();
  };

  bindButton('startBtn', startRun, askTiltOnTap);
  bindButton('titleViewBtn', toggleView);
  bindButton('viewBtn', toggleView);
  bindButton('fxBtn', toggleFxPanel);
  bindButton('muteBtn', toggleMute);
  bindButton('pauseBtn', pauseGame);
  bindButton('resumeBtn', resumeGame);
  bindButton('restartBtn', startRun, askTiltOnTap);
  bindButton('againBtn', startRun, askTiltOnTap);
  bindButton('freeBtn', enterFreeRoam);
  bindButton('tiltBtn', openTiltPanel);
  bindButton('titleTiltBtn', openTiltPanel);
  bindButton('tiltPauseBtn', openTiltPanel);
  bindButton('tiltCloseBtn', closeTiltPanel);
  bindButton('tiltToggle', toggleTiltFromUi);
  bindButton('tiltCentreBtn', () => {
    calibrateTilt();
  });

  els.tiltSens.addEventListener('input', () => {
    tiltSensitivity = clamp(parseFloat(els.tiltSens.value) || 1, TILT_SENS_MIN, TILT_SENS_MAX);
    if (tiltListening && tiltLast && tiltRaw !== null && tiltZero !== null) {
      tiltTarget = tiltShape(tiltRaw, tiltZero, tiltSensitivity);
    }
    saveTiltPrefs();
    updateTiltUi();
  });

  document.querySelectorAll<HTMLButtonElement>('.tbtn').forEach((btn) => {
    const act = btn.dataset.act as TouchAct;
    const down = (e: PointerEvent) => {
      e.preventDefault();
      audio.ensure();
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Some older browsers do not allow capture here; pointerup still fires.
      }
      touchState[act] = true;
      btn.classList.add('is-down');
    };
    const up = () => {
      touchState[act] = false;
      btn.classList.remove('is-down');
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });

  window.addEventListener('keydown', (e) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
    if (e.repeat) {
      keys.add(code);
      return;
    }
    keys.add(code);
    audio.ensure();
    if (tiltPanelOpen && (code === 'Escape' || code === 'KeyP')) {
      closeTiltPanel();
      return;
    }
    if (mode === 'title') {
      if (code === 'Enter' || code === 'KeyW' || code === 'ArrowUp' || code === 'Space') {
        if (code === 'Space') keys.delete('Space');
        startRun();
        return;
      }
    }
    switch (code) {
      case 'KeyV':
        toggleView();
        break;
      case 'KeyE':
        toggleFxPanel();
        break;
      case 'KeyP':
        togglePause();
        break;
      case 'Escape':
        if (!els.fxPanel.classList.contains('hidden')) {
          els.fxPanel.classList.add('hidden');
          e.preventDefault();
        } else {
          togglePause();
        }
        break;
      case 'KeyM':
        toggleMute();
        break;
      case 'KeyR':
        recoverCar();
        break;
      case 'Enter':
        if (mode === 'result') startRun();
        else if (mode === 'paused') resumeGame();
        break;
      default:
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    clearInputs();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (mode === 'playing' || mode === 'free') pauseGame();
      else clearInputs();
    } else {
      lastFrame = performance.now();
    }
  });

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (mode === 'playing' || mode === 'free') pauseGame();
    els.loadText.textContent = 'The graphics context was lost. Reload the page to restart the engine.';
    els.loading.classList.remove('hidden', 'done');
  });

  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    pipeline.setSize(w, h, dpr);
    updateViewUi();
  });

  /* ---------------- Debug / test hooks ---------------- */
  (window as unknown as { __neon: unknown }).__neon = {
    state: () => ({
      mode,
      cinematic,
      x: +C.x.toFixed(2),
      z: +C.z.toFixed(2),
      speedKmh: +(Math.abs(C.speedF) * 3.6).toFixed(1),
      nitro: +C.nitro.toFixed(2),
      score: run.score,
      timeLeft: +run.timeLeft.toFixed(2),
      gatesDone: run.gatesDone,
      nextGate: run.nextGate,
      topSpeed: +run.topSpeed.toFixed(1),
      best,
      dpr,
      touchUi: isTouchUi,
      gate: city.gates[run.nextGate] ? { x: city.gates[run.nextGate]!.x, z: city.gates[run.nextGate]!.z } : null,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      tilt: {
        enabled: tiltEnabled,
        listening: tiltListening,
        status: tiltStatusKey,
        sens: tiltSensitivity,
        target: +tiltTarget.toFixed(4),
        steer: +tiltSteer.toFixed(4),
      },
    }),
    tilt: {
      state: () => ({
        supported: tiltSupported,
        enabled: tiltEnabled,
        listening: tiltListening,
        status: tiltStatusKey,
        permission: tiltPermission,
        raw: tiltRaw,
        zero: tiltZero,
        target: +tiltTarget.toFixed(4),
        steer: +tiltSteer.toFixed(4),
        sens: tiltSensitivity,
        deadzone: TILT_DEADZONE,
        full: TILT_FULL,
        panelOpen: tiltPanelOpen,
        heading: +C.heading.toFixed(4),
      }),
      // Pure curve check: same maths as the live input, using the current zero.
      map: (beta: number, gamma: number, angle = 0) => {
        const raw = tiltAngle(beta, gamma, angle);
        return +tiltShape(raw, tiltZero ?? 0, clamp(tiltSensitivity, TILT_SENS_MIN, TILT_SENS_MAX)).toFixed(4);
      },
      // Simulate a sensor reading without a real phone.
      feed: (beta: number, gamma: number, angle = 0) => {
        if (!tiltListening) return null;
        feedTilt(beta, gamma, angle);
        return { target: +tiltTarget.toFixed(4), raw: tiltRaw };
      },
      enable: () => requestTiltOnGesture(),
      disable: () => setTiltEnabled(false),
      calibrate: () => calibrateTilt(),
      setSensitivity: (v: number) => {
        tiltSensitivity = clamp(v, TILT_SENS_MIN, TILT_SENS_MAX);
        els.tiltSens.value = tiltSensitivity.toFixed(2);
        if (tiltListening && tiltLast && tiltRaw !== null && tiltZero !== null) {
          tiltTarget = tiltShape(tiltRaw, tiltZero, tiltSensitivity);
        }
        saveTiltPrefs();
        updateTiltUi();
        return tiltSensitivity;
      },
      open: openTiltPanel,
      close: closeTiltPanel,
    },
    startRun,
    setView,
    enterFreeRoam,
    pause: pauseGame,
    resume: resumeGame,
    toggleFxPanel,
    teleport: (x: number, z: number, speed = 0) => {
      resetCar(x, z);
      C.vz = -speed;
      C.speedF = speed;
      snapChase();
      updateHud(0, true);
    },
    skipToNextGate: () => {
      const g = city.gates[run.nextGate];
      if (!g) return;
      resetCar(g.x, g.z + 9);
      C.vz = -24;
      C.speedF = 24;
      snapChase();
      updateHud(0, true);
    },
    setTime: (t: number) => {
      run.timeLeft = t;
    },
    finish: (cleared: boolean) => finishRun(cleared),
    collectGate,
    pose: (x: number, z: number, heading = 0) => {
      resetCar(x, z);
      C.heading = heading;
      lastForward.set(-Math.sin(heading), -Math.cos(heading));
      snapChase();
    },
    three: { scene, camera, renderer, pipeline, city, car },
  };

  /* ---------------- Go ---------------- */
  resetCar(-2.15, TITLE_Z);
  city.resetGates(mulberry32(1));
  city.setGatesVisible(false);
  setView(initialCinematic, true);
  syncUiForMode();
  updateTiltUi();
  updateHud(0, true);
  updateCamera(0);

  setProgress(0.97, 'Ready');
  requestAnimationFrame((now) => {
    lastFrame = now;
    requestAnimationFrame(frame);
    window.setTimeout(() => {
      els.loading.classList.add('done');
      window.setTimeout(() => els.loading.classList.add('hidden'), 650);
    }, 180);
  });
}

boot().catch((err) => {
  console.error(err);
  els.loadText.textContent = 'Could not start the game: ' + (err instanceof Error ? err.message : String(err));
  els.loadBar.style.width = '100%';
  els.loadBar.style.background = '#ff5347';
});
