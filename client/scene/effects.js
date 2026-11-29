import * as THREE from 'three';

/*
 * Presets that Jev's distributions blend between. Each light preset sets the
 * key (sun) light, fill, exposure, how much the setting's photo is dimmed or
 * tinted, and the sun height of the open-water sky; each shot preset sets camera distance and elevation.
 */
export const LIGHT_PRESETS = {
  daylight: { key: 0xfff1e0, keyIntensity: 2.4, elevation: 55, fill: .45, exposure: 1, environment: 1, tint: 0xffffff, fogColor: 0xc9d3dc, skyElevation: 45, turbidity: 6 },
  golden: { key: 0xffa45c, keyIntensity: 2.0, elevation: 9, fill: .3, exposure: 1, environment: .8, tint: 0xffd6ad, fogColor: 0xe6b98f, skyElevation: 3, turbidity: 10 },
  overcast: { key: 0xdfe5ee, keyIntensity: .55, elevation: 65, fill: .6, exposure: .92, environment: 1, tint: 0xc9ced6, fogColor: 0xb4bbc4, skyElevation: 25, turbidity: 20 },
  night: { key: 0x8aa4ff, keyIntensity: .35, elevation: 40, fill: .1, exposure: .75, environment: .3, tint: 0x4a5878, fogColor: 0x1b2233, skyElevation: -6, turbidity: 2 },
  dramatic: { key: 0xc9d6ff, keyIntensity: 2.8, elevation: 14, fill: .12, exposure: .82, environment: .45, tint: 0x8794ad, fogColor: 0x4c5566, skyElevation: 5, turbidity: 18 },
};
export const SHOT_PRESETS = {
  wide: { distance: 1.6, elevation: 14, height: .4 },
  medium: { distance: 1.25, elevation: 10, height: .5 },
  close: { distance: .9, elevation: 8, height: .55, focus: true },
  low: { distance: 1.1, elevation: -2, height: .75 },
  high: { distance: 1.5, elevation: 50, height: .3 },
};
export const PALETTE = {
  white: 0xf2f2f2, black: 0x111111, red: 0xb3121b, orange: 0xe8701a, yellow: 0xf2c014, green: 0x1f8a3a,
  blue: 0x1d4fd6, purple: 0x6d2fb3, pink: 0xf07ab0, brown: 0x6b4226, gray: 0x8c9196, gold: 0xc9a227,
};

// Weighted average of numeric fields and hex colors across presets.
export function blendPresets(presets, weights) {
  const out = {};
  for (const [name, w] of Object.entries(weights)) {
    if (!w) continue;
    for (const [field, value] of Object.entries(presets[name])) {
      if (typeof value === 'boolean') { out[field] = (out[field] ?? 0) + (value ? w : 0); continue; }
      if (field === 'key' || field === 'tint' || field === 'fogColor') {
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
 * Rain (streaks) and snow (soft flakes) animated entirely in the vertex shader
 * inside a box that follows the camera target. `amount` (0–1) sets how many
 * particles draw; wind slants rain and drifts snow.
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

  const snowGeometry = new THREE.BufferGeometry();
  snowGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  snowGeometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 3));
  const snow = new THREE.Points(snowGeometry, new THREE.ShaderMaterial({
    uniforms: { ...common },
    transparent: true, depthWrite: false,
    vertexShader: wrap + `
      void main() {
        vec3 p = place(0.9 + seed.z * 0.5, uWind * 4.0 + 0.3);
        p.x += sin(uTime * 0.9 + seed.y * 40.0) * 0.35;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        gl_PointSize = (0.06 + seed.x * 0.05) * 900.0 / -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, 0.85 * smoothstep(0.5, 0.1, d)); }',
  }));
  for (const mesh of [rain, snow]) { mesh.frustumCulled = false; mesh.geometry.setDrawRange(0, 0); }

  return {
    objects: [rain, snow],
    update(center, rainAmount, snowAmount) {
      common.uCenter.value.copy(center);
      rain.geometry.setDrawRange(0, Math.round(rainAmount * COUNT) * 2);
      snow.geometry.setDrawRange(0, Math.round(snowAmount * COUNT));
    },
  };
}
