import * as THREE from 'three';

/*
 * What Jev's answers look like. Each light preset sets the key (sun) light, fill,
 * exposure, how much the setting's photo is dimmed or tinted, fog colour and the
 * open-water sun; each shot preset sets camera distance, elevation and the height
 * it aims at. Distributions blend between them.
 */
const light = (key, keyIntensity, elevation, fill, exposure, environment, tint, fogColor, skyElevation, turbidity) =>
  ({ key, keyIntensity, elevation, fill, exposure, environment, tint, fogColor, skyElevation, turbidity });
export const LIGHT_PRESETS = {
  daylight: light(0xfff1e0, 2.4, 55, .45, 1, 1, 0xffffff, 0xc9d3dc, 45, 6),
  golden: light(0xffa45c, 2.0, 9, .3, 1, .8, 0xffd6ad, 0xe6b98f, 3, 10),
  blue_hour: light(0x7f9cff, .8, 6, .35, .85, .55, 0x7d8fc4, 0x4a5a85, -2, 4),
  overcast: light(0xdfe5ee, .55, 65, .6, .92, 1, 0xc9ced6, 0xb4bbc4, 25, 20),
  night: light(0x8aa4ff, .35, 40, .1, .75, .3, 0x4a5878, 0x1b2233, -6, 2),
  candlelit: light(0xff9a4a, .6, 20, .08, .8, .25, 0x6e4a33, 0x2a1d14, -8, 2),
  dramatic: light(0xc9d6ff, 2.8, 14, .12, .82, .45, 0x8794ad, 0x4c5566, 5, 18),
  spooky: light(0x9cffb0, .7, 25, .12, .75, .3, 0x4f6b5a, 0x2e4a3a, -4, 8),
  underwater: light(0x7fe0ff, 1.2, 80, .5, .85, .6, 0x5aa7b8, 0x1f6f86, 30, 20),
  neon: light(0xff4fd8, 1.6, 30, .3, .9, .4, 0x6b4a9a, 0x2a1a4a, -6, 2),
};
// `focus` frames the main subject instead of everyone; `aim` is the height aimed at (share of the box);
// `subject` is the least share of the frame's height the main subject fills when everyone is framed.
export const SHOT_PRESETS = {
  wide: { distance: 1.6, elevation: 14, aim: .4, subject: .3 },
  medium: { distance: 1.25, elevation: 10, aim: .5, subject: .55 },
  close: { distance: .9, elevation: 8, aim: .55, focus: true },
  extreme_close: { distance: .45, elevation: 4, aim: .85, focus: true },
  low: { distance: 1.1, elevation: -2, aim: .75, subject: .55 },
  high: { distance: 1.5, elevation: 50, aim: .3, subject: .25 },
  ground: { distance: 1, elevation: 1, aim: .15, floor: .1, subject: .35 },
};
// Lens score 0–4 → vertical field of view in degrees.
export const LENS_FOV = [70, 52, 38, 24, 15];
// Colour grades (multiplied over the picture) and subjects' light colours.
export const GRADE_TINTS = { neutral: 0xffffff, warm: 0xfff0dc, cool: 0xe6eeff, green: 0xe6ffe9, pink: 0xfff0f6, purple: 0xf2e8ff };
export const SUBJECT_LIGHT_COLORS = { fire: 0xff8a3a, warm: 0xffb36b, white: 0xfff4e0, cool: 0x8fb8ff, magic: 0xd36bff };
// Fog colours other than "natural"; natural keeps the light preset's.
export const FOG_TINTS = { green: 0x3f7a4a, purple: 0x5a3a7a, pink: 0xe6a5c8, yellow: 0xc9a86a, blue: 0x5a7ab0 };
export const PALETTE = {
  white: 0xf2f2f2, black: 0x111111, red: 0xb3121b, orange: 0xe8701a, yellow: 0xf2c014, green: 0x1f8a3a,
  blue: 0x1d4fd6, purple: 0x6d2fb3, pink: 0xf07ab0, brown: 0x6b4226, gray: 0x8c9196, gold: 0xc9a227,
};

const COLOR_FIELDS = new Set(['key', 'tint', 'fogColor']);
// Weighted average of numeric fields and hex colors across presets.
export function blendPresets(presets, weights) {
  const out = {};
  for (const [name, w] of Object.entries(weights)) {
    if (!w) continue;
    for (const [field, value] of Object.entries(presets[name])) {
      if (typeof value === 'boolean') { out[field] = (out[field] ?? 0) + (value ? w : 0); continue; }
      if (COLOR_FIELDS.has(field)) {
        const color = new THREE.Color(value).multiplyScalar(w);
        out[field] = out[field] ? out[field].add(color) : color;
      } else out[field] = (out[field] ?? 0) + value * w;
    }
  }
  return out;
}

// Uniforms shared by every swaying or swimming material.
export const motionUniforms = { uTime: { value: 0 }, uWind: { value: 0 } };

/*
 * Wind sway: bends vertices in world space by their height above the ground,
 * so the base stays put and the top moves, with a faster flutter on leaves.
 * Works for any node transform and instance; `height` is the plant's world height.
 */
export function addSway(material, height, stiffness) {
  const uniforms = { uSwayHeight: height, uStiffness: { value: stiffness } };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, motionUniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind, uSwayHeight, uStiffness;')
      .replace('#include <project_vertex>', `
        vec4 swayWorld = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          swayWorld = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        #endif
        float swayH = clamp(swayWorld.y / max(uSwayHeight, 0.01), 0.0, 1.0);
        float phase = dot(swayWorld.xz, vec2(0.7, 0.4));
        float gust = 0.55 + 0.45 * sin(uTime * 0.7 + phase * 0.3);
        float bend = uWind * gust * swayH * swayH / uStiffness;
        swayWorld.x += uSwayHeight * (0.16 * bend + 0.03 * bend * sin(uTime * 2.1 + phase));
        swayWorld.z += uSwayHeight * 0.05 * bend * sin(uTime * 1.6 + phase * 1.3);
        swayWorld.xyz += 0.012 * uSwayHeight * (0.15 + uWind) * swayH * sin(uTime * 9.0 + swayWorld.x * 13.0 + swayWorld.z * 11.0) / uStiffness;
        vec4 mvPosition = viewMatrix * swayWorld;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  material.customProgramCacheKey = () => 'sway';
  material.needsUpdate = true;
}

// Swim: a travelling wave along the body's long axis, stronger toward the tail.
export function addSwim(material, geometry, pace) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const size = new THREE.Vector3().subVectors(max, min);
  const axis = size.x >= size.z ? 0 : 2;
  const uniforms = { uSwimMin: { value: axis === 0 ? min.x : min.z }, uSwimLength: { value: Math.max(size.x, size.z) }, uSwimPace: pace };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, motionUniforms, uniforms);
    const along = axis === 0 ? 'x' : 'z', across = axis === 0 ? 'z' : 'x';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uSwimMin, uSwimLength, uSwimPace;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float swimS = clamp((transformed.${along} - uSwimMin) / uSwimLength, 0.0, 1.0);
        float tail = pow(1.0 - swimS, 1.6);
        transformed.${across} += 0.09 * uSwimLength * tail * sin(swimS * 6.2832 + uTime * 5.0 * uSwimPace);`);
  };
  material.customProgramCacheKey = () => 'swim';
  material.needsUpdate = true;
}

/*
 * Rain (streaks), snow (soft drifting flakes) and hail (small fast pellets),
 * animated entirely in the vertex shader inside a box that follows the camera
 * target. Each amount (0–1) sets how many particles draw; wind slants and drifts them.
 */
export function createWeather() {
  const COUNT = 9000, BOX = new THREE.Vector3(36, 18, 36);
  const seeds = new Float32Array(COUNT * 3).map(() => Math.random());
  const common = { uTime: motionUniforms.uTime, uWind: motionUniforms.uWind, uCenter: { value: new THREE.Vector3() }, uBox: { value: BOX } };
  const wrap = `
    uniform float uTime, uWind; uniform vec3 uCenter, uBox; attribute vec3 seed;
    vec3 place(float fall, float drift) {
      vec3 p = seed * uBox;
      p.y = mod(p.y - uTime * fall, uBox.y);
      p.x = mod(p.x + uTime * drift, uBox.x);
      return p - vec3(uBox.x, 0.0, uBox.z) * 0.5 + vec3(uCenter.x, 0.0, uCenter.z);
    }`;

  const rainGeometry = new THREE.BufferGeometry();
  const rainSeeds = new Float32Array(COUNT * 6), ends = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    rainSeeds.set(seeds.subarray(i * 3, i * 3 + 3), i * 6);
    rainSeeds.set(seeds.subarray(i * 3, i * 3 + 3), i * 6 + 3);
    ends[i * 2 + 1] = 1;
  }
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3));
  rainGeometry.setAttribute('seed', new THREE.BufferAttribute(rainSeeds, 3));
  rainGeometry.setAttribute('end', new THREE.BufferAttribute(ends, 1));
  const rain = new THREE.LineSegments(rainGeometry, new THREE.ShaderMaterial({
    uniforms: { ...common, uColor: { value: new THREE.Color(0xaebfd0) } },
    transparent: true, depthWrite: false,
    vertexShader: wrap + `attribute float end;
      void main() {
        float fall = 14.0, drift = uWind * 9.0;
        vec3 p = place(fall, drift) - end * normalize(vec3(drift, -fall, 0.0)) * 0.55;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: 'uniform vec3 uColor; void main() { gl_FragColor = vec4(uColor, 0.38); }',
  }));

  // Round points: `fall` and `drift` in GLSL (m/s), `flutter` sideways sway, `size` in metres.
  const points = (fall, drift, flutter, size, alpha) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
    return new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: { ...common },
      transparent: true, depthWrite: false,
      vertexShader: wrap + `
        void main() {
          vec3 p = place(${fall}, ${drift});
          p.x += sin(uTime * 0.9 + seed.y * 40.0) * ${flutter};
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_PointSize = (${size} + seed.x * ${size} * 0.8) * 900.0 / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, ${alpha} * smoothstep(0.5, 0.1, d)); }`,
    }));
  };
  const snow = points('0.9 + seed.z * 0.5', 'uWind * 4.0 + 0.3', '0.35', '0.06', '0.85');
  const hail = points('11.0 + seed.z * 3.0', 'uWind * 6.0', '0.0', '0.03', '0.95');
  const kinds = { rain, snow, hail };
  for (const mesh of Object.values(kinds)) { mesh.frustumCulled = false; mesh.geometry.setDrawRange(0, 0); }

  return {
    objects: Object.values(kinds),
    // amounts: { rain, snow, hail }, each 0–1.
    update(center, amounts) {
      common.uCenter.value.copy(center);
      for (const [kind, mesh] of Object.entries(kinds)) mesh.geometry.setDrawRange(0, Math.round((amounts[kind] ?? 0) * COUNT) * (kind === 'rain' ? 2 : 1));
    },
  };
}
