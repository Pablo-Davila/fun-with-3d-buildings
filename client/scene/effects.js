import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, vec4, dot, sin, normalize, positionLocal, modelWorldMatrix, modelWorldMatrixInverse } from 'three/tsl';
import { DEFAULT_WIND } from 'threejs-water';

/*
 * What Jev's answers look like. Each light preset (one per sky: light, sunset, dark) sets the key (sun) light, fill,
 * exposure, how much the scene is tinted and the sky (@pmndrs/sky): how high
 * its sun stands, in degrees (below 0 is dusk and night), and how hazy its air is; how bright
 * rain shows under it (`rainLight`, of the daylight rain's brightness); and the water's foam
 * colour (threejs-water's `foamColor`, its default by day); each shot preset
 * sets camera distance, elevation and the height it aims at. Shot distributions blend between them; the light is the likeliest preset.
 */
const light = (key, keyIntensity, elevation, fill, exposure, environment, tint, skySun, skyHaze, rainLight, foam) =>
  ({ key, keyIntensity, elevation, fill, exposure, environment, tint, skySun, skyHaze, rainLight, foam });
export const LIGHT_PRESETS = {
  light: light(0xfff1e0, 2.4, 55, .45, 1, 1, 0xffffff, 50, .4, 1, 0xf2f5f5),
  sunset: light(0xffffff, 2.8, 16, .45, 1.05, 1, 0xffe9d1, 5, 1.5, .8, 0xf2e2d4),
  dark: light(0x8aa4ff, .35, 40, .1, .75, .3, 0x4a5878, -20, 1, .5, 0x8592a6),
};
// `focus` frames the main subject instead of everyone; `aim` is the height aimed at (share of the box);
// `subject` is the least share of the frame's height the main subject fills when everyone is framed.
// elevation: degrees above the aim point (near eye level unless the shot is a high one); floor: lowest
// camera height above the ground beneath it, in metres (default SHOT_FLOOR).
export const SHOT_FLOOR = 1;
// Overall camera distance: every shot (and the least size of the main subject) is scaled by it.
export const SHOT_REACH = 1.3;
export const SHOT_PRESETS = {
  wide: { distance: 2.5, elevation: 12, aim: .7, subject: .19 },
  medium: { distance: 1.9, elevation: 9, aim: .75, subject: .35 },
  close: { distance: 1.4, elevation: 6, aim: .7, focus: true },
  extreme_close: { distance: .7, elevation: 3, aim: .95, focus: true },
  low: { distance: 1.7, elevation: -2, aim: .75, floor: .25, subject: .35 },
  high: { distance: 2.3, elevation: 50, aim: .6, subject: .17 },
  ground: { distance: 1.55, elevation: 1, aim: .15, floor: .1, subject: .22 },
};
// The sky's sunlight (@pmndrs/sky, physical) at a high sun and the package's default exposure
// (40), in three.js light units: a light preset's keyIntensity is relative to it, and the sky's
// exposure (stage.js) scales it from there.
export const SUN_LUX = 35;
// Lens score 0–4 → vertical field of view in degrees.
export const LENS_FOV = [70, 52, 38, 24, 15];
// Colour grades (multiplied over the picture) and subjects' light colours.
export const GRADE_TINTS = { neutral: 0xffffff, warm: 0xfff0dc, cool: 0xe6eeff, green: 0xe6ffe9, pink: 0xfff0f6, purple: 0xf2e8ff };
export const SUBJECT_LIGHT_COLORS = { fire: 0xff8a3a, warm: 0xffb36b, white: 0xfff4e0, cool: 0x8fb8ff, magic: 0xd36bff };
export const PALETTE = {
  white: 0xf2f2f2, black: 0x111111, red: 0xb3121b, orange: 0xe8701a, yellow: 0xf2c014, green: 0x1f8a3a,
  blue: 0x1d4fd6, purple: 0x6d2fb3, pink: 0xf07ab0, brown: 0x6b4226, gray: 0x8c9196, gold: 0xc9a227,
};

const COLOR_FIELDS = new Set(['key', 'tint', 'foam']);
// Weighted average of numeric fields and hex colors across presets.
// A colour table blended by an answer's probabilities.
export function blendColors(table, weights) {
  const out = new THREE.Color(0, 0, 0);
  for (const [name, w] of Object.entries(weights)) if (w && table[name] !== undefined) out.add(new THREE.Color(table[name]).multiplyScalar(w));
  return out;
}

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

/*
 * The one wind that moves everything (sea, clouds, rain, snow, plants): it blows the way the
 * sea's waves run (threejs-water's default wind, world x and z), and a wind answer 0–1 (still
 * air … storm or gale, Beaufort 0–10) blows at the Beaufort scale's own speed, v = 0.836 B^1.5 m/s.
 * Gusts raise everything but the sea's waves by up to GUST.
 */
export const WIND_DIRECTION = new THREE.Vector2(...DEFAULT_WIND.direction).normalize();
export const windSpeed = wind => .836 * (10 * wind) ** 1.5;
export const GUST = .5;

// Uniforms shared by every swaying or swimming material and the weather.
export const motionUniforms = { uTime: uniform(0), uWind: uniform(0), uWindDirection: uniform(WIND_DIRECTION) };

/*
 * Wind sway: bends vertices in world space by their height above the plant's
 * base, so the base stays put and the top moves; `flutter` adds a faster flutter
 * (leaves, not bark). Works for any node transform and instance; `height` and
 * `base` are uniforms holding the plant's world height and the height it stands at.
 */
export function addSway(material, height, base, stiffness, flutter = true) {
  const { uTime: time, uWind: wind, uWindDirection: direction } = motionUniforms;
  material.positionNode = Fn(() => {
    const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const h = world.y.sub(base).div(height.max(.01)).clamp(0, 1);
    const phase = dot(world.xz, vec2(.7, .4));
    const gust = sin(time.mul(.7).add(phase.mul(.3))).mul(.45).add(.55);
    const bend = wind.mul(gust).mul(h).mul(h).div(stiffness);
    const shake = flutter ? sin(time.mul(9).add(world.x.mul(13)).add(world.z.mul(11))).mul(height).mul(.012).mul(wind.add(.15)).mul(h).div(stiffness) : 0;
    // Bent downwind, with a smaller sway across it.
    const along = height.mul(bend.mul(.16).add(bend.mul(.03).mul(sin(time.mul(2.1).add(phase)))));
    const across = height.mul(.05).mul(bend).mul(sin(time.mul(1.6).add(phase.mul(1.3))));
    const offset = vec3(direction.x.mul(along).sub(direction.y.mul(across)), 0, direction.y.mul(along).add(direction.x.mul(across))).add(shake);
    return positionLocal.add(modelWorldMatrixInverse.mul(vec4(offset, 0)).xyz);
  })();
  material.needsUpdate = true;
}

/*
 * Flames: their tips lick sideways and stretch up and down while the base stays
 * put. `up` is the world's up direction in the mesh's own space (meshes can be
 * rotated in their file); `amount` (a uniform, 0–1) is how strongly the fire burns.
 */
export function addFlames(material, geometry, up, amount) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox, heights = [];
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) heights.push(up.dot(new THREE.Vector3(x, y, z)));
  const low = Math.min(...heights), length = Math.max(...heights) - low;
  const across = Math.abs(up.x) < .9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
  const a = vec3(across.cross(up).normalize()), b = vec3(up.clone().cross(across).normalize()), u = vec3(up);
  const time = motionUniforms.uTime;
  material.positionNode = Fn(() => {
    const h = dot(positionLocal, u).sub(low).div(length).clamp(0, 1);
    const tip = h.mul(h).mul(amount).mul(length);
    // Each flame (a different place across the fire) moves out of step with the others.
    const phase = dot(positionLocal, a).add(dot(positionLocal, b).mul(1.3)).div(length).mul(6);
    const lick = a.mul(sin(time.mul(5.3).add(h.mul(4)).add(phase)).mul(.09))
      .add(b.mul(sin(time.mul(4.1).add(h.mul(3)).add(phase.mul(1.7))).mul(.09)))
      .add(u.mul(sin(time.mul(7.7).add(phase.mul(2.3))).mul(.12)));
    return positionLocal.add(lick.mul(tip));
  })();
  material.needsUpdate = true;
}

// Swim: a travelling wave along the body's long axis, stronger toward the tail.
export function addSwim(material, geometry, pace) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const size = new THREE.Vector3().subVectors(max, min);
  const alongX = size.x >= size.z, start = alongX ? min.x : min.z, length = Math.max(size.x, size.z);
  material.positionNode = Fn(() => {
    const s = (alongX ? positionLocal.x : positionLocal.z).sub(start).div(length).clamp(0, 1);
    const sideways = s.oneMinus().pow(1.6).mul(.09 * length).mul(sin(s.mul(6.2832).add(motionUniforms.uTime.mul(5).mul(pace))));
    return positionLocal.add(alongX ? vec3(0, 0, sideways) : vec3(sideways, 0, 0));
  })();
  material.needsUpdate = true;
}
