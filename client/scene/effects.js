import * as THREE from 'three/webgpu';
import { Fn, uniform, attribute, float, vec2, vec3, vec4, dot, sin, normalize, smoothstep, hash, uv, instanceIndex, positionLocal, modelWorldMatrix, modelWorldMatrixInverse } from 'three/tsl';

/*
 * What Jev's answers look like. Each light preset sets the key (sun) light, fill,
 * exposure, how much the setting's photo is dimmed or tinted, fog colour and the
 * open-water sun; each shot preset sets camera distance, elevation and the height
 * it aims at. Shot distributions blend between them; the light is the likeliest preset.
 */
const light = (key, keyIntensity, elevation, fill, exposure, environment, tint, fogColor, skyElevation, turbidity) =>
  ({ key, keyIntensity, elevation, fill, exposure, environment, tint, fogColor, skyElevation, turbidity });
export const LIGHT_PRESETS = {
  daylight: light(0xfff1e0, 2.4, 55, .45, 1, 1, 0xffffff, 0xc9d3dc, 45, 6),
  golden: light(0xffb370, 2.8, 16, .45, 1.05, 1, 0xffe9d1, 0xe6b98f, 6, 10),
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
// elevation: degrees above the aim point (near eye level unless the shot is a high one); floor: lowest
// camera height above the ground beneath it, in metres (default SHOT_FLOOR).
export const SHOT_FLOOR = 1;
export const SHOT_PRESETS = {
  wide: { distance: 2.1, elevation: 12, aim: .4, subject: .23 },
  medium: { distance: 1.6, elevation: 9, aim: .5, subject: .42 },
  close: { distance: 1.15, elevation: 6, aim: .55, focus: true },
  extreme_close: { distance: .6, elevation: 3, aim: .85, focus: true },
  low: { distance: 1.4, elevation: -2, aim: .75, floor: .25, subject: .42 },
  high: { distance: 1.9, elevation: 50, aim: .3, subject: .2 },
  ground: { distance: 1.3, elevation: 1, aim: .15, floor: .1, subject: .27 },
};
// Lens score 0–4 → vertical field of view in degrees.
export const LENS_FOV = [70, 52, 38, 24, 15];
// Colour grades (multiplied over the picture) and subjects' light colours.
export const GRADE_TINTS = { neutral: 0xffffff, warm: 0xfff0dc, cool: 0xe6eeff, green: 0xe6ffe9, pink: 0xfff0f6, purple: 0xf2e8ff };
export const SUBJECT_LIGHT_COLORS = { fire: 0xff8a3a, warm: 0xffb36b, white: 0xfff4e0, cool: 0x8fb8ff, magic: 0xd36bff };
// Fog colours other than "natural"; natural keeps the light preset's.
// What built places are made of: ground and floor surfaces, and room walls.
export const SURFACE_COLORS = { grass: 0x3f5427, dirt: 0x8a6a48, sand: 0xe0cb94, snow: 0xeef2f6, rock: 0x878b90, pavement: 0x6b6e73, wood: 0x9c6b3e, tiles: 0xd6d0c2, carpet: 0x96585a };
export const WALL_COLORS = { plaster: 0xece6da, beige: 0xd7c19c, wood: 0x8f6340, stone: 0x97958c, brick: 0x9c513d, blue: 0xa7c1d8, pink: 0xe3b6c0, green: 0xa9c79f, dark: 0x3b3a44 };
export const FOG_TINTS = { green: 0x3f7a4a, purple: 0x5a3a7a, pink: 0xe6a5c8, yellow: 0xc9a86a, blue: 0x5a7ab0 };
export const PALETTE = {
  white: 0xf2f2f2, black: 0x111111, red: 0xb3121b, orange: 0xe8701a, yellow: 0xf2c014, green: 0x1f8a3a,
  blue: 0x1d4fd6, purple: 0x6d2fb3, pink: 0xf07ab0, brown: 0x6b4226, gray: 0x8c9196, gold: 0xc9a227,
};

const COLOR_FIELDS = new Set(['key', 'tint', 'fogColor']);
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

// Uniforms shared by every swaying or swimming material and the weather.
export const motionUniforms = { uTime: uniform(0), uWind: uniform(0) };

/*
 * Wind sway: bends vertices in world space by their height above the ground,
 * so the base stays put and the top moves, with a faster flutter on leaves.
 * Works for any node transform and instance; `height` is a uniform holding the
 * plant's world height.
 */
export function addSway(material, height, stiffness) {
  const { uTime: time, uWind: wind } = motionUniforms;
  material.positionNode = Fn(() => {
    const world = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz;
    const h = world.y.div(height.max(.01)).clamp(0, 1);
    const phase = dot(world.xz, vec2(.7, .4));
    const gust = sin(time.mul(.7).add(phase.mul(.3))).mul(.45).add(.55);
    const bend = wind.mul(gust).mul(h).mul(h).div(stiffness);
    const flutter = sin(time.mul(9).add(world.x.mul(13)).add(world.z.mul(11))).mul(height).mul(.012).mul(wind.add(.15)).mul(h).div(stiffness);
    const offset = vec3(
      height.mul(bend.mul(.16).add(bend.mul(.03).mul(sin(time.mul(2.1).add(phase))))),
      0,
      height.mul(.05).mul(bend).mul(sin(time.mul(1.6).add(phase.mul(1.3)))),
    ).add(flutter);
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

/*
 * Rain (streaks), snow (soft drifting flakes) and hail (small fast pellets),
 * animated entirely on the GPU inside a box that follows the camera target. Each
 * amount (0–1) sets how many particles draw; wind slants and drifts them.
 */
export function createWeather() {
  const COUNT = 9000, BOX = new THREE.Vector3(36, 18, 36);
  const { uTime: time, uWind: wind } = motionUniforms;
  const center = uniform(new THREE.Vector3()), box = uniform(BOX);
  // How far the wind has carried things so far (its strength added up each frame), so
  // gusts speed the drift up and down smoothly instead of moving every particle at once.
  const carried = uniform(0);
  // Where a particle with this seed (0–1 per axis) is now: fallen `fall` m/s and drifted
  // `drift` metres, wrapped into the box round the camera's aim. Particles stay put in the
  // world as the box follows the camera; only those leaving it wrap to the other side.
  const place = (seed, fall, drift) => {
    const corner = vec3(center.x, 0, center.z).sub(vec3(box.x, 0, box.z).mul(.5));
    const p = seed.mul(box).toVar();
    p.y.assign(p.y.sub(time.mul(fall)).mod(box.y));
    p.x.assign(p.x.add(drift).sub(corner.x).mod(box.x));
    p.z.assign(p.z.sub(corner.z).mod(box.z));
    return p.add(corner);
  };

  // Rain: line segments, each a seed and an end (0 top, 1 bottom) per vertex.
  const rainGeometry = new THREE.BufferGeometry();
  const seeds = new Float32Array(COUNT * 3).map(() => Math.random());
  const rainSeeds = new Float32Array(COUNT * 6), ends = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    rainSeeds.set(seeds.subarray(i * 3, i * 3 + 3), i * 6);
    rainSeeds.set(seeds.subarray(i * 3, i * 3 + 3), i * 6 + 3);
    ends[i * 2 + 1] = 1;
  }
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 6), 3));
  rainGeometry.setAttribute('seed', new THREE.BufferAttribute(rainSeeds, 3));
  rainGeometry.setAttribute('end', new THREE.BufferAttribute(ends, 1));
  const rainMaterial = new THREE.LineBasicNodeMaterial({ color: 0xaebfd0, transparent: true, opacity: .38, depthWrite: false });
  rainMaterial.positionNode = Fn(() => {
    const fall = float(14);
    // Each streak slants along its motion: falling, and blown at the wind's current speed.
    return place(attribute('seed', 'vec3'), fall, carried.mul(9)).sub(attribute('end', 'float').mul(normalize(vec3(wind.mul(9), fall.negate(), 0))).mul(.55));
  })();
  const rain = new THREE.LineSegments(rainGeometry, rainMaterial);

  // Snow and hail: round soft sprites, one instance per particle. `size` in metres.
  const flakes = ({ fall, drift, flutter, size, alpha }) => {
    const material = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false });
    const seed = vec3(hash(instanceIndex), hash(instanceIndex.add(9001)), hash(instanceIndex.add(27011)));
    material.positionNode = Fn(() => {
      const p = place(seed, fall(seed), drift).toVar();
      p.x.addAssign(sin(time.mul(.9).add(seed.y.mul(40))).mul(flutter));
      return p;
    })();
    material.sizeNode = seed.x.mul(.8).add(1).mul(size * 2.2);
    material.colorNode = vec3(1);
    material.opacityNode = smoothstep(.5, .1, uv().sub(.5).length()).mul(alpha);
    const sprite = new THREE.Sprite(material);
    sprite.count = 0;
    return sprite;
  };
  const snow = flakes({ fall: seed => seed.z.mul(.5).add(.9), drift: carried.mul(4).add(time.mul(.3)), flutter: .35, size: .06, alpha: .85 });
  const hail = flakes({ fall: seed => seed.z.mul(3).add(11), drift: carried.mul(6), flutter: 0, size: .03, alpha: .95 });
  const kinds = { rain, snow, hail };
  for (const mesh of Object.values(kinds)) mesh.frustumCulled = false;
  rain.geometry.setDrawRange(0, 0);

  return {
    objects: Object.values(kinds),
    // amounts: { rain, snow, hail }, each 0–1; dt: seconds since the last frame.
    update(at, amounts, dt) {
      center.value.copy(at);
      carried.value += wind.value * dt;
      rain.geometry.setDrawRange(0, Math.round((amounts.rain ?? 0) * COUNT) * 2);
      for (const kind of ['snow', 'hail']) {
        kinds[kind].count = Math.round((amounts[kind] ?? 0) * COUNT);
        kinds[kind].visible = kinds[kind].count > 0;
      }
    },
  };
}
