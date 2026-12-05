import * as THREE from 'three/webgpu';
import { Fn, float, floor, fract, vec2, vec3, vec4, dot, exp, max, mix, pow, smoothstep, sub, add, mul, clamp, luminance, normalize, positionWorld, cameraPosition, modelViewProjection, cubeTexture, uniform, If, Loop } from 'three/tsl';

/*
 * Clouds over the sky (@pmndrs/sky draws none): the cloud layer of three.js's SkyMesh
 * (examples/jsm/objects/SkyMesh.js: its noise, coverage, density, self-shadowing and silver
 * lining) on a see-through dome at the far plane, drawn over the sky's sun, moon and stars and
 * behind everything else. SkyMesh lights its clouds from its own sky model; here they are lit as
 * a white surface in the scene is, by the sun and the moon, the sky's own colour and the night's
 * fill, so they are never brighter than the scene's objects and the exposure stays as it is.
 */
const SCALE = .0002;      // SkyMesh's cloudScale
const ELEVATION = .5;     // SkyMesh's cloudElevation: how low the cloud plane looks
const HEIGHT = 400;             // metres up the clouds' base stands (sets how fast the wind carries them across the sky)
const DENSITY = [.4, 4];        // how solid the clouds are, a few clouds … overcast (SkyMesh's default .4)
const UNDERSIDE = .08;          // share of the light (the sky's, the sun's and moon's) on an overcast sky's underside
const THICK = .25;              // share of that light under the thickest parts (so an overcast sky shows its banks)
const COVER = 1.6;              // SkyMesh's coverage under an overcast sky (its own top, 1, still leaves gaps)
const PLANE = THREE.MathUtils.lerp(1, .1, ELEVATION);  // SkyMesh's cloud plane: its pattern moves 1 per HEIGHT × PLANE / SCALE metres

export function createClouds(scene, { camera, skyTexture }) {
  const u = {
    coverage: uniform(0), density: uniform(DENSITY[0]), drift: uniform(new THREE.Vector2()),
    sunDirection: uniform(new THREE.Vector3(0, 1, 0)), sun: uniform(new THREE.Color(0, 0, 0)), fill: uniform(new THREE.Color(0, 0, 0)),
  };
  const sky = cubeTexture(skyTexture);

  // SkyMesh's noise: a gradient at a lattice corner, 2D gradient noise and fbm with per-octave drift.
  const gradient = Fn(([i]) => {
    const p = fract(i.xyx.mul(vec3(.1031, .1030, .0973))).toVar();
    p.addAssign(dot(p, p.yzx.add(33.33)));
    return fract(p.xx.add(p.yz).mul(p.zy)).mul(2).sub(1);
  }, { i: 'vec2', return: 'vec2' });
  const noise = Fn(([p]) => {
    const i = floor(p), f = fract(p);
    const w = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));
    const a = dot(gradient(i), f), b = dot(gradient(i.add(vec2(1, 0))), f.sub(vec2(1, 0)));
    const c = dot(gradient(i.add(vec2(0, 1))), f.sub(vec2(0, 1))), d = dot(gradient(i.add(vec2(1, 1))), f.sub(vec2(1, 1)));
    return mix(mix(a, b, w.x), mix(c, d, w.x), w.y).mul(1.6);
  }, { p: 'vec2', return: 'float' });
  const fbm = Fn(([position, drift]) => {
    const p = vec2(position).toVar(), result = float(0).toVar(), amplitude = float(1).toVar();
    Loop(4, () => {
      result.addAssign(amplitude.mul(noise(p)));
      amplitude.mulAssign(.5);
      p.mulAssign(2).addAssign(drift);
    });
    return result;
  }, { position: 'vec2', drift: 'vec2', return: 'float' });

  const color = Fn(() => {
    const direction = normalize(positionWorld.sub(cameraPosition));
    const result = vec4(0).toVar();
    If(direction.y.greaterThan(0).and(u.coverage.greaterThan(0)), () => {
      const cloudUV = direction.xz.div(direction.y.mul(PLANE)).mul(SCALE).add(u.drift).toVar();
      const cloudNoise = fbm(cloudUV.mul(1000), u.drift.mul(300)).mul(.7).add(.5).clamp(0, 1).toVar();
      // Large-scale coverage variation: clear gaps next to dense banks.
      const region = noise(cloudUV.mul(300)).mul(.37).add(.5);
      const threshold = sub(1, clamp(u.coverage.add(region.sub(.5).mul(.6)), 0, 1)).toVar();
      const mask = smoothstep(threshold, threshold.add(.3), cloudNoise).toVar();
      const horizonFade = smoothstep(0, add(.03, mul(.06, ELEVATION)), direction.y);
      mask.mulAssign(horizonFade);
      // Self-shadowing (Beer–powder) and a silver lining on rims toward the sun.
      const depth = max(0, cloudNoise.sub(threshold)).toVar();
      const beer = exp(depth.mul(-4)).toVar();
      const shade = mix(.45, 1, beer.mul(sub(1, beer.mul(beer))).mul(2.6).clamp(0, 1));
      const silver = float(.51).div(pow(sub(1.49, dot(direction, u.sunDirection).mul(1.4)), 1.5)).clamp(0, 3);
      const edge = mask.mul(sub(1, mask)).mul(4);
      // Lit like a white surface: the sun's and moon's light on it, plus the sky's light (its
      // colour overhead, greyed, and the night's fill) less under its thicker parts; all of it
      // less on the underside of a covered sky.
      const overhead = sky.sample(vec3(0, 1, 0)).rgb;
      const underside = mix(1, UNDERSIDE, u.coverage.div(COVER).clamp(0, 1));
      const ambient = mix(overhead, vec3(luminance(overhead)), .6).add(u.fill).mul(mix(THICK, 1, beer));
      const cloud = ambient.add(u.sun.mul(shade)).add(u.sun.mul(silver).mul(edge).mul(.6)).mul(underside);
      // Toward the horizon the clouds fade into the sky behind them, as through haze.
      const behind = sky.sample(direction).rgb;
      // Past SkyMesh's own full coverage (1) the layer closes over its last gaps.
      const alpha = sub(1, exp(depth.mul(u.density).mul(-12))).max(u.coverage.sub(1).div(COVER - 1).clamp(0, 1)).mul(horizonFade);
      result.assign(vec4(mix(behind, cloud, smoothstep(0, .25, direction.y)), alpha));
    });
    return result;
  })();

  const material = Object.assign(new THREE.NodeMaterial(), {
    side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    vertexNode: Fn(() => { const position = modelViewProjection; position.z.assign(position.w); return position; })(),
    colorNode: color,
  });
  // Round the camera (it moves with it), so every direction from the camera crosses the dome.
  const dome = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  dome.name = 'Clouds';
  dome.frustumCulled = false;
  dome.renderOrder = -.25;  // after the sky's sun, moon and stars (−0.5, −1), before the scene's own
  dome.visible = false;
  scene.add(dome);

  const lit = new THREE.Color();
  return {
    /*
     * amount 0–1 (clear … overcast); wind: its speed, m/s, and direction (a unit Vector2, x and
     * z); lights: the sun's and moon's DirectionalLights
     * (with their targets); fill: the night's HemisphereLight; skyTexture: the sky's background
     * cube now.
     */
    update(dt, { amount, wind, direction, lights, fill, skyTexture }) {
      dome.visible = amount > .01;
      if (!dome.visible) return;
      dome.position.copy(camera.position);
      u.coverage.value = amount * COVER;
      u.density.value = THREE.MathUtils.lerp(...DENSITY, amount);
      // Carried downwind at the wind's speed (the pattern is sampled the other way).
      u.drift.value.addScaledVector(direction, -dt * wind * SCALE / (HEIGHT * PLANE));
      // A white surface facing a light reflects its light over π (three.js's Lambert); the
      // silver lining faces the brighter light.
      u.sun.value.setRGB(0, 0, 0);
      const brightest = lights.reduce((a, b) => (b.visible ? b.intensity : 0) > (a.visible ? a.intensity : 0) ? b : a);
      for (const light of lights) if (light.visible) u.sun.value.add(lit.copy(light.color).multiplyScalar(light.intensity / Math.PI));
      u.sunDirection.value.subVectors(brightest.position, brightest.target.position).normalize();
      u.fill.value.copy(lit.copy(fill.color).multiplyScalar(fill.visible ? fill.intensity / Math.PI : 0));
      sky.value = skyTexture;
    },
  };
}
