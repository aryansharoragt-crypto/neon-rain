import * as THREE from 'three';
import type { PBRSet, SignAtlas } from './textures';
import { FOG_COLOR, FOG_DENSITY, REFLECT_LAYER } from './config';

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

export const MAX_VOL_LIGHTS = 12;

export function markCinematic(obj: THREE.Object3D) {
  obj.layers.enable(REFLECT_LAYER);
  return obj;
}

function noisyUniformColor() {
  return new THREE.Color(FOG_COLOR);
}

/* ------------------------------------------------------------------ */
/* 1. Instanced buildings                                              */
/* ------------------------------------------------------------------ */

export function createBuildingMaterial(tex: {
  brick: PBRSet;
  concrete: PBRSet;
  rust: PBRSet;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBrickMap: { value: tex.brick.map },
      uBrickNormal: { value: tex.brick.normal },
      uBrickRough: { value: tex.brick.rough },
      uConcMap: { value: tex.concrete.map },
      uConcNormal: { value: tex.concrete.normal },
      uConcRough: { value: tex.concrete.rough },
      uRustMap: { value: tex.rust.map },
      uRustNormal: { value: tex.rust.normal },
      uRustRough: { value: tex.rust.rough },
      uCamPos: { value: new THREE.Vector3() },
      uFogColor: { value: noisyUniformColor() },
      uFogDensity: { value: FOG_DENSITY },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aInfo;
      varying vec3 vWorldPos;
      varying vec3 vLocal;
      varying vec3 vNormalW;
      varying vec3 vSize;
      varying vec4 vInfo;
      void main() {
        mat4 im = instanceMatrix;
        vec4 wp = modelMatrix * im * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vLocal = position;
        vSize = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
        vNormalW = normalize(mat3(modelMatrix) * mat3(im) * normal);
        vInfo = aInfo;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uBrickMap, uBrickNormal, uBrickRough;
      uniform sampler2D uConcMap, uConcNormal, uConcRough;
      uniform sampler2D uRustMap, uRustNormal, uRustRough;
      uniform vec3 uCamPos;
      uniform vec3 uFogColor;
      uniform float uFogDensity, uTime;
      varying vec3 vWorldPos;
      varying vec3 vLocal;
      varying vec3 vNormalW;
      varying vec3 vSize;
      varying vec4 vInfo;

      // Quantise the inputs first. The hash is then exactly one value per cell
      // on every GPU; without this, tiny interpolation differences turn lit
      // windows into salt-and-pepper noise.
      float hash21(vec2 p) {
        p = floor(p * 64.0 + 0.5);
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float boxMask(vec2 q, vec2 halfSize, vec2 aa) {
        vec2 d = abs(q) - halfSize;
        vec2 m = 1.0 - smoothstep(-aa, aa, d);
        return m.x * m.y;
      }

      void main() {
        vec3 n = normalize(vNormalW);
        float seed = vInfo.x;
        float style = vInfo.y;
        float litRatio = vInfo.z;
        float tone = vInfo.w;
        vec3 col;

        if (abs(n.y) > 0.5) {
          // Flat tar roof, only visible on the shorter buildings.
          float h = hash21(floor(vWorldPos.xz * 0.62));
          col = vec3(0.008, 0.011, 0.02) * (0.6 + 0.8 * h);
          col *= 0.55 + 0.45 * clamp(n.y, 0.0, 1.0);
        } else {
          bool xface = abs(n.x) > 0.5;
          float horiz = xface ? vLocal.z * vSize.z : vLocal.x * vSize.x;
          float y = (vLocal.y + 0.5) * vSize.y;
          float face = xface ? (n.x > 0.0 ? 1.0 : 2.0) : (n.z > 0.0 ? 3.0 : 4.0);
          float scale = style < 0.5 ? 3.2 : (style < 1.5 ? 4.8 : 3.6);
          vec2 tuv = vec2(horiz, y) / scale;

          vec3 albedo;
          vec3 nTex;
          float roughTex;
          vec3 wallTint;
          if (style < 0.5) {
            albedo = texture2D(uBrickMap, tuv).rgb;
            nTex = texture2D(uBrickNormal, tuv).xyz * 2.0 - 1.0;
            roughTex = texture2D(uBrickRough, tuv).r;
            wallTint = vec3(0.52, 0.42, 0.37) * mix(0.46, 0.92, tone);
          } else if (style < 1.5) {
            albedo = texture2D(uConcMap, tuv).rgb;
            nTex = texture2D(uConcNormal, tuv).xyz * 2.0 - 1.0;
            roughTex = texture2D(uConcRough, tuv).r;
            wallTint = vec3(0.28, 0.36, 0.52) * mix(0.44, 0.94, tone);
          } else {
            albedo = texture2D(uRustMap, tuv).rgb;
            nTex = texture2D(uRustNormal, tuv).xyz * 2.0 - 1.0;
            roughTex = texture2D(uRustRough, tuv).r;
            wallTint = vec3(0.38, 0.34, 0.32) * mix(0.42, 0.88, tone);
          }
          albedo *= wallTint;

          // ---- Facade windows: fully procedural, no extra geometry ----
          float cellW = mix(2.15, 3.0, fract(seed * 7.13));
          float floorH = 3.15;
          float colF = (horiz + seed * 19.0) / cellW;
          float colId = floor(colF);
          float u = fract(colF);
          float rowF = y / floorH;
          float rowId = floor(rowF);
          float v = fract(rowF);
          vec2 aa = vec2(fwidth(horiz) / cellW, fwidth(y) / floorH) * 1.15 + vec2(0.002);

          float office = step(1.5, style + (seed > 0.82 ? 1.0 : 0.0)) * step(4.5, vSize.y);
          vec2 halfWin = mix(vec2(0.255, 0.255), vec2(0.405, 0.35), office);
          float win = boxMask(vec2(u, v) - 0.5, halfWin, aa);
          // Sills / frames: a thin ring around each window.
          float frame = boxMask(vec2(u, v) - 0.5, halfWin + vec2(0.028), aa) - win;
          float wallRegion = step(4.35, y) * step(y, vSize.y - 1.9);

          // Storefront glazing on the ground floor.
          float shopW = cellW * 1.45;
          float sF = (horiz + seed * 31.0 + face * 3.0) / shopW;
          float sId = floor(sF);
          float su = fract(sF);
          float sv = (y - 0.62) / 3.25;
          float shopWin = boxMask(vec2(su, sv) - 0.5, vec2(0.405, 0.405), aa) * step(0.0, sv) * step(sv, 1.0);
          float shopFrame = boxMask(vec2(su, sv) - 0.5, vec2(0.435, 0.435), aa) - shopWin;
          float awning = step(3.72, y) * step(y, 4.02);

          wallRegion *= 1.0 - shopWin;
          shopWin *= 1.0 - wallRegion;

          // ---- Window lighting ----
          float rnd = hash21(vec2(colId * 1.31 + face * 17.0, rowId * 2.17) + seed * 53.0);
          float rndColor = hash21(vec2(colId * 3.71 + face, rowId * 5.13) + seed * 11.0);
          float rndBlind = hash21(vec2(colId * 9.11, rowId * 1.77) + seed * 7.0 + face);
          float rowDark = step(0.16, hash21(vec2(rowId * 4.7 + face, seed * 23.0)));
          float lit = step(rnd, litRatio * 0.68) * rowDark;
          // Horizontal blinds cover the upper part of some windows.
          float blind = mix(1.0, 0.45 + 0.55 * smoothstep(rndBlind, rndBlind + 0.08, v), step(0.55, rndBlind));
          // Mostly warm amber and cream rooms; cyan is rare, red rarer still.
          vec3 warm = vec3(1.0, 0.62, 0.32);
          vec3 cream = vec3(1.0, 0.84, 0.62);
          vec3 cool = vec3(0.42, 0.68, 0.96);
          vec3 red = vec3(1.0, 0.3, 0.2);
          vec3 winColor = rndColor < 0.58 ? warm : (rndColor < 0.86 ? cream : (rndColor < 0.97 ? cool : red));
          float winGain = (0.42 + 0.62 * rndBlind) * blind;

          // Storefront light, always busier than the floors above.
          float sRnd = hash21(vec2(sId * 2.13 + face * 9.0, seed * 37.0));
          float sLit = step(sRnd, 0.5);
          vec3 sColor = sRnd < 0.5 ? vec3(1.0, 0.87, 0.66) : (sRnd < 0.82 ? vec3(1.0, 0.66, 0.34) : (sRnd < 0.96 ? vec3(0.55, 0.85, 1.0) : vec3(1.0, 0.32, 0.2)));
          float interior = 0.72 + 0.38 * smoothstep(0.0, 0.8, v);
          // A few dark display shapes inside each shop window.
          float shelf = step(0.55, fract(sv * 5.0 + sId * 0.31)) * 0.28;
          vec3 shopEmit = sColor * shopWin * sLit * (0.6 + 0.48 * (1.0 - rndBlind)) * interior * (1.0 - shelf);
          // Unlit shops read as dark glass with a faint cool reflection.
          shopEmit += vec3(0.025, 0.045, 0.075) * shopWin * (1.0 - sLit);

          vec3 winEmit = winColor * win * wallRegion * lit * winGain;
          winEmit += vec3(0.01, 0.018, 0.034) * win * wallRegion * (1.0 - lit);

          // ---- Surface lighting (PBR maps feed albedo, relief and roughness) ----
          float streetFace = xface ? max(0.0, -sign(vWorldPos.x) * n.x) : 0.5;
          vec3 neon = mix(vec3(1.0, 0.34, 0.16), vec3(0.14, 0.62, 0.88), smoothstep(-8.0, 8.0, vWorldPos.x));
          float wash = exp(-max(y, 0.0) * 0.12) * (0.3 + 0.7 * streetFace);
          float skyAmb = 0.32 + 0.22 * n.y + nTex.y * 0.16 * (1.0 - roughTex * 0.5);
          vec3 light = vec3(0.052, 0.072, 0.115) * max(skyAmb, 0.0);
          light += neon * wash * 0.42;
          light += vec3(1.0, 0.7, 0.42) * exp(-y * 0.085) * streetFace * 0.2;

          col = albedo * light;

          // Frame and plinth details.
          col = mix(col, vec3(0.055, 0.06, 0.075) * (0.5 + 0.5 * skyAmb), clamp(frame * wallRegion * 0.8 + shopFrame * 0.65 + awning * 0.75, 0.0, 1.0));
          col *= 1.0 - step(y, 0.55) * 0.6;

          // Dark glass base plus emissive panes. The roughness map adds shine
          // breaks on the non-emissive glass, so it reads as glazing, not paint.
          float glassMask = clamp(win * wallRegion + shopWin, 0.0, 1.0);
          col = mix(col, vec3(0.007, 0.011, 0.02) + neon * 0.028 * (1.0 - roughTex), glassMask);
          col += winEmit + shopEmit;
          // Subtle wet highlights on masonry ledges.
          col += vec3(0.035, 0.055, 0.09) * (nTex.y * 0.5 + 0.5) * (1.0 - roughTex) * streetFace * 0.3;

          // Colored sign wash on the lower storefront wall.
          col += neon * exp(-y * 0.32) * 0.028 * streetFace;
        }

        float dist = length(vWorldPos - uCamPos);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* 2. Neon sign planes (instanced atlas quads)                         */
/* ------------------------------------------------------------------ */

export function createSignGeometry(): THREE.BufferGeometry {
  const front = new THREE.PlaneGeometry(1, 1);
  const back = new THREE.PlaneGeometry(1, 1);
  back.rotateY(Math.PI);
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let base = 0;
  for (const g of [front, back]) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const ix = g.getIndex()!;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u.getX(i), u.getY(i));
    }
    for (let i = 0; i < ix.count; i++) idx.push(base + ix.getX(i));
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

export function createSignMaterial(atlas: SignAtlas, gain: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: atlas.texture },
      uTime: { value: 0 },
      uGain: { value: gain },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aUvRect;
      attribute vec2 aInfo;
      varying vec2 vUv;
      varying float vGain;
      varying float vSeed;
      void main() {
        vUv = mix(aUvRect.xy, aUvRect.zw, uv);
        vGain = aInfo.x;
        vSeed = aInfo.y;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uMap;
      uniform float uTime, uGain;
      varying vec2 vUv;
      varying float vGain;
      varying float vSeed;
      void main() {
        vec3 tex = texture2D(uMap, vUv).rgb;
        float flick = 0.93 + 0.07 * sin(uTime * (2.6 + vSeed * 8.0) + vSeed * 41.0);
        // A few tired tubes stutter now and then.
        float stutter = step(0.8, vSeed);
        float gate = step(0.2, fract(sin(floor(uTime * 13.0) + vSeed * 97.0) * 43758.5453));
        flick *= mix(0.62 + 0.38 * gate, 1.0, 1.0 - stutter * 0.65);
        gl_FragColor = vec4(tex * uGain * vGain * flick, 1.0);
      }
    `,
  });
}

export function createSignBasicMaterial(atlas: SignAtlas): THREE.ShaderMaterial {
  // Basic mode keeps the artwork but drops HDR gain, flicker and bloom.
  // ShaderMaterial rendered straight to the canvas must encode sRGB itself.
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: atlas.texture } },
    vertexShader: /* glsl */ `
      attribute vec4 aUvRect;
      varying vec2 vUv;
      void main() {
        vUv = mix(aUvRect.xy, aUvRect.zw, uv);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D uMap;
      varying vec2 vUv;
      vec3 lin2srgb(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
      }
      void main() {
        vec3 c = texture2D(uMap, vUv).rgb;
        gl_FragColor = vec4(lin2srgb(clamp(c, 0.0, 1.0)), 1.0);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* 3. Road: wet, PBR-mapped, planar-reflection sampled                 */
/* ------------------------------------------------------------------ */

const ROAD_PAINT = /* glsl */ `
  float band(float d, float halfW, float aa) {
    return 1.0 - smoothstep(halfW - aa, halfW + aa, abs(d));
  }
  void roadPaint(vec2 p, out float white, out float yellow, out float crosswalk) {
    float aaX = fwidth(p.x) * 1.2 + 0.0015;
    float aaZ = fwidth(p.y) * 1.2 + 0.0015;
    float edge = band(abs(p.x) - 8.2, 0.075, aaX);
    float center = band(abs(p.x) - 0.17, 0.062, aaX);
    float ph = fract(p.y / 9.0 + 0.18);
    float dash = smoothstep(0.04, 0.04 + aaZ, ph) * (1.0 - smoothstep(0.50 - aaZ, 0.50, ph));
    dash *= band(abs(p.x) - 4.48, 0.07, aaX);
    // Zebra crossings repeat every 180 m.
    float k = floor((-p.y - 70.0) / 180.0 + 0.5);
    float cz = -70.0 - k * 180.0;
    float inZ = band(p.y - cz, 2.15, aaZ);
    float sx = fract((p.x + 8.0) / 1.28);
    float stripe = smoothstep(0.46, 0.48, sx) * (1.0 - smoothstep(0.98, 1.0, sx));
    crosswalk = inZ * stripe * step(abs(p.x), 8.0);
    white = clamp(edge + dash + crosswalk, 0.0, 1.0);
    yellow = center * (1.0 - crosswalk);
  }
`;

export function createRoadCinematicMaterial(tex: {
  asphalt: PBRSet;
  noise: THREE.Texture;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      tAsphalt: { value: tex.asphalt.map },
      tNormal: { value: tex.asphalt.normal },
      tRough: { value: tex.asphalt.rough },
      tNoise: { value: tex.noise },
      tReflect: { value: null },
      uTexMatrix: { value: new THREE.Matrix4() },
      uCamPos: { value: new THREE.Vector3() },
      uFogColor: { value: noisyUniformColor() },
      uFogDensity: { value: FOG_DENSITY },
      uTime: { value: 0 },
      uWetness: { value: 1.0 },
      uReflectStrength: { value: 1.0 },
      uCarPos: { value: new THREE.Vector3() },
      uCarForward: { value: new THREE.Vector2(0, -1) },
    },
    vertexShader: /* glsl */ `
      uniform mat4 uTexMatrix;
      varying vec3 vWorldPos;
      varying vec4 vProj;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vProj = uTexMatrix * wp;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tAsphalt, tNormal, tRough, tNoise, tReflect;
      uniform vec3 uCamPos, uFogColor, uCarPos;
      uniform vec2 uCarForward;
      uniform float uFogDensity, uTime, uWetness, uReflectStrength;
      varying vec3 vWorldPos;
      varying vec4 vProj;

      ${ROAD_PAINT}

      void main() {
        vec3 world = vWorldPos;
        vec2 p = world.xz;
        vec2 uvA = p / 4.6;
        vec3 albedo = texture2D(tAsphalt, uvA).rgb;
        vec3 nrm = texture2D(tNormal, uvA * 1.7).xyz * 2.0 - 1.0;
        float roughTex = texture2D(tRough, uvA).r;
        vec3 n1 = texture2D(tNoise, p * 0.016 + vec2(0.0012, 0.0007) * uTime).rgb;
        vec3 n2 = texture2D(tNoise, p * 0.085 + vec2(-0.007, 0.004) * uTime).rgb;

        float white, yellow, crosswalk;
        roadPaint(p, white, yellow, crosswalk);
        white *= 0.7 + 0.3 * n2.g;
        yellow *= 0.72 + 0.28 * n2.b;

        // ---- Base asphalt, dark and cool for a rainy night ----
        vec3 base = albedo * vec3(0.5, 0.56, 0.68) * (0.6 + 0.36 * n1.r);
        base = mix(base, vec3(0.56, 0.58, 0.62), white * 0.62);
        base = mix(base, vec3(0.78, 0.54, 0.08), yellow * 0.72);

        // ---- Puddles: broad noise + wheel ruts + curb run-off ----
        float rut = exp(-pow((abs(p.x) - 2.15) / 0.95, 2.0)) + exp(-pow((abs(p.x) - 6.45) / 0.95, 2.0));
        float curb = smoothstep(6.6, 8.7, abs(p.x));
        float field = n1.r * 0.60 + n2.b * 0.22 + rut * 0.16 + curb * 0.18 - 0.20;
        float puddle = smoothstep(0.34, 0.5, field);
        puddle *= (1.0 - white * 0.74) * (1.0 - yellow * 0.6);
        float roughWet = mix(clamp(roughTex * 0.95, 0.0, 1.0), 0.04, puddle);

        // ---- Analytic street lighting baked into the road shader ----
        float zA = mod(p.y - 10.0 + 14.0, 28.0) - 14.0;
        float zB = mod(p.y + 4.0 + 14.0, 28.0) - 14.0;
        float lampA = exp(-(pow(p.x - 6.8, 2.0) + zA * zA) / 19.0);
        float lampB = exp(-(pow(p.x + 6.8, 2.0) + zB * zB) / 19.0);
        float lamps = lampA + lampB;
        float wave = 0.5 + 0.5 * sin(p.y * 0.055 + n1.b * 2.2);
        float curbSpill = smoothstep(4.6, 8.9, abs(p.x));
        vec3 light = vec3(0.02, 0.028, 0.045);
        light += vec3(1.0, 0.8, 0.55) * lampA * 1.0;
        light += vec3(0.82, 0.8, 0.72) * lampB * 0.68;
        // Warm shopfront spill along both kerbs.
        light += vec3(1.0, 0.64, 0.34) * (0.04 + curbSpill * 0.2) * (0.7 + 0.3 * n2.g);
        light += mix(vec3(0.10, 0.045, 0.03), vec3(0.025, 0.07, 0.095), smoothstep(0.35, 0.65, wave)) * (0.18 + 0.24 * exp(-abs(p.x) * 0.16));

        // Headlight pool, driven by the same forward vector as the car.
        vec2 rel = p - uCarPos.xz;
        float ahead = dot(rel, uCarForward);
        float sideD = dot(rel, vec2(-uCarForward.y, uCarForward.x));
        float beamW = 0.75 + max(ahead, 0.0) * 0.17;
        float beam = exp(-pow(sideD / beamW, 2.0) * 2.1) * smoothstep(-0.5, 2.8, ahead) * exp(-max(ahead, 0.0) * 0.05);
        light += vec3(1.0, 0.82, 0.57) * beam * 1.9;

        vec3 col = base * light;
        col *= 0.92 + 0.16 * max(nrm.y, 0.0);

        // ---- Planar reflection: mirror pass, smeared down wet asphalt ----
        vec2 ruv = vProj.xy / max(vProj.w, 0.0001);
        float ripple = (n2.r - 0.5) * 0.013 + sin(p.x * 1.8 + p.y * 0.95 + uTime * 2.2) * 0.0009;
        float vj = (n2.g - 0.5) * 0.007;
        ruv.x += ripple + (n1.g - 0.5) * 0.011;
        // Offsets are negative in V: the bright streak runs down the image,
        // toward the viewer, the way a wet street pulls light toward your feet.
        ruv.x += nrm.x * 0.008 * (0.3 + puddle);
        vec3 refl = texture2D(tReflect, ruv - vec2(ripple * 0.35, 0.006 + vj)).rgb * 0.34;
        refl += texture2D(tReflect, ruv - vec2(ripple * 1.3, 0.018 + vj * 1.5)).rgb * 0.28;
        refl += texture2D(tReflect, ruv - vec2(ripple * 2.3, 0.036 + vj * 2.1)).rgb * 0.22;
        refl += texture2D(tReflect, ruv - vec2(ripple * 3.4, 0.062 + vj * 2.8)).rgb * 0.16;

        vec3 V = normalize(uCamPos - world);
        float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
        float wet = clamp(puddle * (0.62 + 0.5 * fres) + (0.22 + 0.32 * fres) * (1.0 - white * 0.7) * (1.0 - puddle * 0.3), 0.0, 1.0);
        wet *= uWetness * uReflectStrength;
        col *= 1.0 - puddle * 0.2;
        col += refl * wet * 1.82 * vec3(0.92, 0.97, 1.04);
        // Damp sheen / specular edge from the lamps on the rough, non-puddle tarmac.
        col += vec3(1.0, 0.78, 0.52) * lamps * (1.0 - roughWet) * 0.16;
        // Cool water haze between puddles.
        col += vec3(0.1, 0.14, 0.19) * wet * 0.05;

        float dist = length(world - uCamPos);
        float fogF = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

export function createRoadBasicMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      ${ROAD_PAINT}
      void main() {
        vec2 p = vWorldPos.xz;
        float white, yellow, crosswalk;
        roadPaint(p, white, yellow, crosswalk);
        vec3 col = vec3(0.33, 0.35, 0.39);
        // A few broad flat tone patches so the low-poly road is not a dead plate.
        col *= 0.94 + 0.08 * smoothstep(0.2, 0.8, sin(p.y * 0.021) * 0.5 + 0.5);
        col = mix(col, vec3(0.80, 0.81, 0.78), white);
        col = mix(col, vec3(0.88, 0.66, 0.16), yellow);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/* ------------------------------------------------------------------ */
/* 4. Night sky dome                                                   */
/* ------------------------------------------------------------------ */

export function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(3.1, 1.7); a *= 0.5; }
        return s;
      }
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, -0.1, 1.0);
        // Deep navy night, no lavender: a narrow band of warm city glow low down.
        vec3 zen = vec3(0.002, 0.004, 0.012);
        vec3 mid = vec3(0.009, 0.018, 0.045);
        vec3 horL = vec3(0.03, 0.042, 0.07);
        vec3 horR = vec3(0.048, 0.048, 0.052);
        vec3 hor = mix(horL, horR, smoothstep(-0.8, 0.8, d.x));
        vec3 col = mix(hor, mid, smoothstep(0.0, 0.3, h));
        col = mix(col, zen, smoothstep(0.2, 0.8, h));
        vec2 cuv = d.xz / (max(d.y, 0.0) + 0.3) * 0.85 + vec2(uTime * 0.006, 0.0);
        float cl = fbm(cuv + vec2(fbm(cuv * 0.7) * 0.8));
        float cloudMask = smoothstep(0.42, 0.8, cl) * smoothstep(0.0, 0.18, h);
        col = mix(col, col * 0.4 + vec3(0.012, 0.016, 0.03), cloudMask * 0.76);
        // City glow lying low on the horizon.
        float glow = pow(1.0 - clamp(abs(d.y) + 0.09, 0.0, 1.0), 7.0);
        col += mix(vec3(0.075, 0.055, 0.065), vec3(0.15, 0.085, 0.045), smoothstep(0.12, 0.65, h)) * glow * 0.5;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  });
}

/* ------------------------------------------------------------------ */
/* 5. Light cones (volumetric-looking shafts under the lamps)          */
/* ------------------------------------------------------------------ */

export function createConeMaterial(color: THREE.ColorRepresentation, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uCamPos: { value: new THREE.Vector3() },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec2 vUv2;
      void main() {
        mat4 im = instanceMatrix;
        vec4 wp = modelMatrix * im * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * mat3(im) * normal);
        vUv2 = uv;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor, uCamPos;
      uniform float uOpacity, uTime;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec2 vUv2;
      void main() {
        vec3 V = normalize(uCamPos - vWorldPos);
        float facing = abs(dot(normalize(vNormalW), V));
        float soft = pow(facing, 1.6);
        // ConeGeometry UV: 1 at the apex, 0 at the wide base.
        float along = smoothstep(0.0, 0.35, vUv2.y) * (0.18 + 0.82 * vUv2.y);
        float dist = length(vWorldPos - uCamPos);
        float fade = smoothstep(2.0, 7.0, dist) * (1.0 - smoothstep(105.0, 150.0, dist));
        float strength = uOpacity * soft * along * fade * (0.94 + 0.06 * sin(uTime * 1.7 + vWorldPos.z * 0.3));
        gl_FragColor = vec4(uColor * strength, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/* ------------------------------------------------------------------ */
/* 6. Post: volumetric in-scatter + bloom + colour grade               */
/* ------------------------------------------------------------------ */

export const VolumetricShader = {
  name: 'VolumetricFogShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uProjInv: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uLightPos: { value: Array.from({ length: MAX_VOL_LIGHTS }, () => new THREE.Vector3()) },
    uLightColor: { value: Array.from({ length: MAX_VOL_LIGHTS }, () => new THREE.Vector3()) },
    uLightCount: { value: 0 },
    uDensity: { value: 0.016 },
    uFogDensity: { value: FOG_DENSITY },
    uFogColor: { value: noisyUniformColor() },
    uMaxDist: { value: 180 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    #define MAX_LIGHTS ${MAX_VOL_LIGHTS}
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform mat4 uProjInv;
    uniform mat4 uCamWorld;
    uniform vec3 uCamPos;
    uniform vec3 uLightPos[MAX_LIGHTS];
    uniform vec3 uLightColor[MAX_LIGHTS];
    uniform int uLightCount;
    uniform float uDensity, uFogDensity, uMaxDist;
    uniform vec3 uFogColor;
    varying vec2 vUv;

    void main() {
      vec3 base = texture2D(tDiffuse, vUv).rgb;
      float depth = texture2D(tDepth, vUv).x;

      // Reconstruct the world position behind this pixel.
      vec4 clip = vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      vec4 view = uProjInv * clip;
      view /= view.w;
      vec3 world = (uCamWorld * vec4(view.xyz, 1.0)).xyz;

      vec3 ray = world - uCamPos;
      float sceneDist = length(ray);
      vec3 rd = ray / max(sceneDist, 0.001);
      float tEnd = min(sceneDist, uMaxDist);

      // Single-scattering airlight from a point light in a uniform medium.
      // The closed form of integral(dt / (h^2 + (t-tc)^2)) gives a soft halo
      // around every lamp, sign and headlight that grows with fog density.
      vec3 scatter = vec3(0.0);
      for (int i = 0; i < MAX_LIGHTS; i++) {
        if (i >= uLightCount) break;
        vec3 L = uLightPos[i] - uCamPos;
        float tc = dot(L, rd);
        float h2 = max(dot(L, L) - tc * tc, 1.3);
        float h = sqrt(h2);
        float integral = (atan((tEnd - tc) / h) - atan(-tc / h)) / h;
        integral = max(integral, 0.0);
        float falloff = 1.0 / (1.0 + h2 * 0.0035);
        scatter += uLightColor[i] * integral * falloff;
      }
      scatter *= uDensity;

      // A low, cool haze layer on top of the scene fog. Sky pixels (depth 1)
      // receive the fog tint as well, so the horizon melts into the city glow.
      float haze = 1.0 - exp(-sceneDist * sceneDist * uFogDensity * uFogDensity * 0.16);
      vec3 col = mix(base, uFogColor, haze * 0.3) + scatter;
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export const ColorGradeShader = {
  name: 'TealOrangeGradeShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uExposure: { value: 1.12 },
    uVignette: { value: 0.55 },
    uSpeed: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime, uExposure, uVignette, uSpeed;
    uniform vec2 uResolution;
    varying vec2 vUv;

    vec3 aces(vec3 x) {
      const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }
    vec3 linearToSRGB(vec3 c) {
      return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
    }
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float r2 = dot(dir, dir);
      float ca = (0.0004 + r2 * 0.0022) * (1.0 + uSpeed * 1.4);
      vec2 uvR = vUv + dir * ca;
      vec2 uvB = vUv - dir * ca;

      vec3 col;
      if (uSpeed > 0.02 && r2 > 0.015) {
        // Strength-dependent radial speed blur, kept to five taps.
        vec3 sum = vec3(0.0);
        float wsum = 0.0;
        for (int i = 0; i < 5; i++) {
          float t = (float(i) / 4.0 - 0.5);
          float w = 1.0 - abs(t) * 0.75;
          vec2 suv = vUv + dir * t * uSpeed * 0.032 * (0.4 + r2 * 2.4);
          sum.r += texture2D(tDiffuse, suv + dir * ca).r * w;
          sum.g += texture2D(tDiffuse, suv).g * w;
          sum.b += texture2D(tDiffuse, suv - dir * ca).b * w;
          wsum += w;
        }
        col = sum / wsum;
      } else {
        col = vec3(texture2D(tDiffuse, uvR).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, uvB).b);
      }

      // Soft filmic lens: mix in a small four-tap blur.
      vec2 px = 1.0 / uResolution;
      vec3 soft = texture2D(tDiffuse, vUv + px * vec2(1.1, 0.9)).rgb
                + texture2D(tDiffuse, vUv + px * vec2(-1.1, 0.9)).rgb
                + texture2D(tDiffuse, vUv + px * vec2(1.1, -0.9)).rgb
                + texture2D(tDiffuse, vUv + px * vec2(-1.1, -0.9)).rgb;
      col = mix(col, soft * 0.25, 0.3);

      col *= uExposure;
      col = aces(col);

      // Teal and cyan shadows, warm amber highlights.
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = col * vec3(0.7, 1.0, 1.2) + vec3(0.0, 0.005, 0.018);
      vec3 highTint = col * vec3(1.14, 1.0, 0.82) + vec3(0.026, 0.008, 0.0);
      col = mix(shadowTint, highTint, smoothstep(0.1, 0.72, lum));
      col = clamp(col, 0.0, 1.0);

      // Stronger S-curve for deep night blacks, muted highlights.
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.7);
      float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l2), col, 1.02);

      // Vignette and film grain.
      float vig = smoothstep(1.0, 0.26, sqrt(r2) * 1.32);
      col *= mix(1.0, vig, uVignette);
      float g = hash(vUv * uResolution + fract(uTime) * vec2(37.0, 17.0));
      col += (g - 0.5) * 0.028;
      col = clamp(col, 0.0, 1.0);
      gl_FragColor = vec4(linearToSRGB(col), 1.0);
    }
  `,
};

/* ------------------------------------------------------------------ */
/* 7. GPU rain streaks                                                 */
/* ------------------------------------------------------------------ */

export function createRain(count: number, area: THREE.Vector2, height: number): THREE.LineSegments {
  const base = new Float32Array(count * 2 * 3);
  const end = new Float32Array(count * 2);
  const pos = new Float32Array(count * 2 * 3);
  for (let i = 0; i < count; i++) {
    const x = Math.random() * area.x * 2;
    const z = Math.random() * area.y * 2;
    const y = Math.random() * height;
    for (let k = 0; k < 2; k++) {
      base[(i * 2 + k) * 3] = x;
      base[(i * 2 + k) * 3 + 1] = y;
      base[(i * 2 + k) * 3 + 2] = z;
      end[i * 2 + k] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aBase', new THREE.BufferAttribute(base, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCamPos: { value: new THREE.Vector3() },
      uArea: { value: area.clone() },
      uHeight: { value: height },
      uSpeed: { value: 0 },
      uOpacity: { value: 0.2 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aBase;
      attribute float aEnd;
      uniform vec3 uCamPos;
      uniform vec2 uArea;
      uniform float uTime, uHeight, uSpeed;
      varying float vFade;
      void main() {
        float speed = 18.0 + fract(aBase.x * 3.17 + aBase.z * 1.31) * 11.0;
        vec2 ext = uArea;
        float wx = uCamPos.x - ext.x + mod(aBase.x - uCamPos.x + ext.x, ext.x * 2.0);
        float wz = uCamPos.z - ext.y + mod(aBase.z - uCamPos.z + ext.y, ext.y * 2.0);
        float wy = mod(aBase.y - uTime * speed, uHeight) - 1.0;
        float len = 0.36 + speed * 0.028 + uSpeed * 0.05;
        vec3 wp = vec3(wx, wy, wz);
        wp.y += aEnd * len;
        wp.x += aEnd * (0.16 + uSpeed * 0.05) * len;
        // Wrap drops around the camera, fading at the near and far edges.
        float d = distance(wp.xz, uCamPos.xz);
        vFade = smoothstep(0.8, 3.0, d) * (1.0 - smoothstep(ext.y * 0.7, ext.y, d)) * (1.0 - aEnd * 0.55);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uOpacity;
      varying float vFade;
      void main() {
        gl_FragColor = vec4(vec3(0.5, 0.64, 0.85) * vFade * uOpacity, 1.0);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  mat.uniforms.uArea!.value = area.clone();
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 20;
  return lines;
}
