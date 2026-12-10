import * as THREE from 'three/webgpu';
import {
  Fn,
  uniform,
  vec2,
  vec3,
  vec4,
  dot,
  sin,
  positionLocal,
  modelWorldMatrix,
  modelWorldMatrixInverse,
} from 'three/tsl';
import { DEFAULT_WIND } from 'threejs-water';

/*
 * What Jev's answers look like. A light preset, one per sky:
 *
 *   key, keyIntensity   the sun's colour and strength
 *   exposure            the picture's
 *   environment         the sky's light on the models
 *   skySun              how high the sky's sun stands, degrees (below 0: dusk and night)
 *   skyHaze             how hazy its air is
 *   rainLight           how bright rain shows, as a share of daylight's
 *   foam                the water's foam colour
 */
const light = (key, keyIntensity, exposure, environment, skySun, skyHaze, rainLight, foam) => ({
  key,
  keyIntensity,
  exposure,
  environment,
  skySun,
  skyHaze,
  rainLight,
  foam,
});
export const LIGHT_PRESETS = {
  light: light(0xfff1e0, 2.4, 1, 1, 50, 0.4, 1, 0xf2f5f5),
  sunset: light(0xffffff, 2.8, 1.05, 1, 5, 1.5, 0.8, 0xf2e2d4),
  dark: light(0x8aa4ff, 0.35, 0.75, 0.3, -20, 1, 0.5, 0x8592a6),
};
// Camera shots. Each frames the box of the whole cast, or of its main subject (`main`).
//   fill       share of the visible picture the box fills (its height or width, whichever is larger)
//   elevation  degrees above the point aimed at
//   aim        that point, as a share of the way up the box
//   least      a cast shot comes closer if the main subject would fill less than this
//   floor      lowest camera height above the ground, metres (default SHOT_FLOOR)
export const SHOT_FLOOR = 1;
export const SHOT_PRESETS = {
  wide: { fill: 0.24, least: 0.15, elevation: 12, aim: 0.7 },
  medium: { fill: 0.31, least: 0.27, elevation: 9, aim: 0.75 },
  close: { fill: 0.42, main: true, elevation: 6, aim: 0.7 },
  extreme_close: { fill: 0.85, main: true, elevation: 3, aim: 0.95 },
  low: { fill: 0.35, least: 0.27, elevation: -2, aim: 0.75, floor: 0.25 },
  high: { fill: 0.26, least: 0.13, elevation: 50, aim: 0.6 },
  ground: { fill: 0.38, least: 0.17, elevation: 1, aim: 0.15, floor: 0.1 },
};
// @pmndrs/sky's sunlight at a high sun and its default exposure, in three.js light units: keyIntensity is
// relative to it.
export const SUN_LUX = 35;
// Lens score 0–4 → vertical field of view in degrees.
export const LENS_FOV = [70, 52, 38, 24, 15];
// Subjects' light colours.
export const SUBJECT_LIGHT_COLORS = {
  fire: 0xff8a3a,
  warm: 0xffb36b,
  white: 0xfff4e0,
  cool: 0x8fb8ff,
  magic: 0xd36bff,
};
export const PALETTE = {
  white: 0xf2f2f2,
  black: 0x111111,
  red: 0xb3121b,
  orange: 0xe8701a,
  yellow: 0xf2c014,
  green: 0x1f8a3a,
  blue: 0x1d4fd6,
  purple: 0x6d2fb3,
  pink: 0xf07ab0,
  brown: 0x6b4226,
  gray: 0x8c9196,
  gold: 0xc9a227,
};

const COLOR_FIELDS = new Set(['key', 'foam']);
// Weighted average of numeric fields and hex colors across presets.
export function blendPresets(presets, weights) {
  const out = {};
  for (const [name, w] of Object.entries(weights)) {
    if (!w) continue;
    for (const [field, value] of Object.entries(presets[name])) {
      if (typeof value === 'boolean') {
        out[field] = (out[field] ?? 0) + (value ? w : 0);
        continue;
      }
      if (COLOR_FIELDS.has(field)) {
        const color = new THREE.Color(value).multiplyScalar(w);
        out[field] = out[field] ? out[field].add(color) : color;
      } else out[field] = (out[field] ?? 0) + value * w;
    }
  }
  return out;
}

/*
 * The one wind that moves everything. It blows the way threejs-water's waves run. An answer of 0–1 is
 * Beaufort 0–10, at that scale's own speed (v = 0.836 B^1.5 m/s). Gusts raise all but the sea's waves by up
 * to GUST.
 */
export const WIND_DIRECTION = new THREE.Vector2(...DEFAULT_WIND.direction).normalize();
export const windSpeed = wind => 0.836 * (10 * wind) ** 1.5;
export const GUST = 0.5;

// Uniforms shared by every swaying or swimming material and the weather.
export const motionUniforms = { uTime: uniform(0), uWind: uniform(0), uWindDirection: uniform(WIND_DIRECTION) };

/*
 * Wind sway: bends vertices by their height above the plant's base, so the base stays put. `flutter` adds a
 * faster movement (leaves, not bark). height, base: uniforms, the plant's world height and the height it
 * stands at.
 */
export function addSway(material, height, base, stiffness, flutter = true) {
  const { uTime: time, uWind: wind, uWindDirection: direction } = motionUniforms;
  material.positionNode = Fn(() => {
    const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const h = world.y.sub(base).div(height.max(0.01)).clamp(0, 1);
    const phase = dot(world.xz, vec2(0.7, 0.4));
    const gust = sin(time.mul(0.7).add(phase.mul(0.3)))
      .mul(0.45)
      .add(0.55);
    const bend = wind.mul(gust).mul(h).mul(h).div(stiffness);
    const shake = flutter
      ? sin(time.mul(9).add(world.x.mul(13)).add(world.z.mul(11)))
          .mul(height)
          .mul(0.012)
          .mul(wind.add(0.15))
          .mul(h)
          .div(stiffness)
      : 0;
    // Bent downwind, with a smaller sway across it.
    const along = height.mul(bend.mul(0.16).add(bend.mul(0.03).mul(sin(time.mul(2.1).add(phase)))));
    const across = height
      .mul(0.05)
      .mul(bend)
      .mul(sin(time.mul(1.6).add(phase.mul(1.3))));
    const offset = vec3(
      direction.x.mul(along).sub(direction.y.mul(across)),
      0,
      direction.y.mul(along).add(direction.x.mul(across)),
    ).add(shake);
    return positionLocal.add(modelWorldMatrixInverse.mul(vec4(offset, 0)).xyz);
  })();
  material.needsUpdate = true;
}

/*
 * Flames: the tips lick sideways and stretch while the base stays put. up: the world's up in the mesh's own
 * space; amount: a uniform, 0–1, how strongly the fire burns.
 */
export function addFlames(material, geometry, up, amount) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox,
    heights = [];
  for (const x of [min.x, max.x])
    for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) heights.push(up.dot(new THREE.Vector3(x, y, z)));
  const low = Math.min(...heights),
    length = Math.max(...heights) - low;
  const across = Math.abs(up.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const a = vec3(across.cross(up).normalize()),
    b = vec3(up.clone().cross(across).normalize()),
    u = vec3(up);
  const time = motionUniforms.uTime;
  material.positionNode = Fn(() => {
    const h = dot(positionLocal, u).sub(low).div(length).clamp(0, 1);
    const tip = h.mul(h).mul(amount).mul(length);
    // Each flame (a different place across the fire) moves out of step with the others.
    const phase = dot(positionLocal, a).add(dot(positionLocal, b).mul(1.3)).div(length).mul(6);
    const lick = a
      .mul(sin(time.mul(5.3).add(h.mul(4)).add(phase)).mul(0.09))
      .add(b.mul(sin(time.mul(4.1).add(h.mul(3)).add(phase.mul(1.7))).mul(0.09)))
      .add(u.mul(sin(time.mul(7.7).add(phase.mul(2.3))).mul(0.12)));
    return positionLocal.add(lick.mul(tip));
  })();
  material.needsUpdate = true;
}
