import * as THREE from 'three/webgpu';
import { Fn, If, instancedArray, instanceIndex, hash, time, deltaTime, texture, uniform, uv, vec2, vec3, vec4, float, smoothstep, positionGeometry, modelWorldMatrix, cameraPosition } from 'three/tsl';

/*
 * Rain as three.js draws it in its WebGPU example (webgpu_compute_particles_rain): thin streaks
 * that a compute shader moves on the GPU, each falling (slanted by the wind) through a box round
 * what the camera looks at and leaving a ripple where it meets the ground or the sea, then starting
 * again at the top. Where it meets them comes from a small height map of the place (its ground and still
 * water, and the sea's waves each frame) rather than the example's render of the scene from above.
 *
 * Sizes are metres for a camera WEATHER_NEAR (stage.js) from what it looks at; `scale` grows the
 * box, the streaks, the ripples and the fall speed together, so a wide shot shows the rain as a
 * close one does. Drops nearer the camera than NEAR (times `scale`) fade out, as those grown ones
 * would fill the view.
 */
const DROPS = 12000;            // streaks at a downpour
const AREA = 40, HEIGHT = 40;   // the box: metres across and from the lowest ground to the top
const FALL = [7, 13];           // fall speed, m/s (spread, so drops that start together drift apart)
const STREAK = [.025, .35];     // a streak's width and length, metres
const STREAK_BRIGHTNESS = .6;   // a streak's colour in daylight
const OPACITY = .7;             // a streak's opacity
const DRIFT = .4;               // share of the wind's speed the drops drift at (all of it slants a storm's rain too far)
const RIPPLE = .25;             // a ripple's width, metres
const GRID = 32;                // the height map's cells across the box
const NEAR = 4;                 // metres from the camera within which drops and ripples fade out

export function createRain(scene, renderer) {
  const u = { height: uniform(HEIGHT), wind: uniform(new THREE.Vector2()), near: uniform(NEAR), light: uniform(1) };
  const floors = new Float32Array(GRID * GRID);
  const floorMap = Object.assign(new THREE.DataTexture(floors, GRID, GRID, THREE.RedFormat, THREE.FloatType), { needsUpdate: true });
  // Drops and ripples in the box's frame: x and z from -AREA/2 to AREA/2, y metres above its bottom.
  const drops = instancedArray(DROPS, 'vec3'), speeds = instancedArray(DROPS, 'float');
  const ripples = instancedArray(DROPS, 'vec3'), ages = instancedArray(DROPS, 'float');
  const random = salt => hash(instanceIndex.add(time.mul(1e3).add(salt).toUint()));

  // Each drop starts somewhere between the ground under it and the top, so none start below it.
  const init = Fn(() => {
    const xz = vec2(random(1), random(3)).sub(.5).mul(AREA).toVar();
    const floor = texture(floorMap, xz.div(AREA).add(.5)).r;
    drops.element(instanceIndex).assign(vec3(xz.x, random(2).mul(u.height.sub(floor)).add(floor), xz.y));
    speeds.element(instanceIndex).assign(random(4).mul(FALL[1] - FALL[0]).add(FALL[0]));
    ages.element(instanceIndex).assign(1e3);
  })().compute(DROPS);

  const step = Fn(() => {
    const drop = drops.element(instanceIndex), ripple = ripples.element(instanceIndex), age = ages.element(instanceIndex);
    drop.y = drop.y.sub(speeds.element(instanceIndex).mul(deltaTime));
    drop.xz = drop.xz.add(u.wind.mul(deltaTime)).add(AREA / 2).mod(AREA).sub(AREA / 2);
    age.assign(age.add(deltaTime.mul(4)));
    const floor = texture(floorMap, drop.xz.div(AREA).add(.5)).r.toVar();
    // A drop that has landed starts again at the top, lower by as far as it fell past the
    // ground, so drops stay spread out over the column even after a long frame (a stall would
    // otherwise send them all back to the top together, and the rain would come in waves).
    If(drop.y.lessThan(floor), () => {
      ripple.assign(vec3(drop.x, floor.add(.05), drop.z));
      age.assign(0);
      drop.assign(vec3(random(5).sub(.5).mul(AREA), u.height.sub(floor.sub(drop.y).mod(u.height.sub(floor))), random(6).sub(.5).mul(AREA)));
    });
  })().compute(DROPS);

  // How far from the camera a drop (or ripple) is shown: fully from twice NEAR.
  const shown = at => smoothstep(u.near, u.near.mul(2), modelWorldMatrix.mul(vec4(at, 1)).xyz.distance(cameraPosition));
  // A streak, even along its length and fading at both ends and its sides, laid along the way its drop moves (its
  // fall and the wind's drift) and turned round that line to face the camera. three.js's
  // billboarding only turns streaks round the vertical, so the slant is set here.
  const streak = Fn(() => {
    const at = drops.toAttribute();
    const along = vec3(u.wind.x.negate(), speeds.toAttribute(), u.wind.y.negate()).normalize();
    const toCamera = cameraPosition.sub(modelWorldMatrix.mul(vec4(at, 1)).xyz);
    const across = along.cross(toCamera).normalize();
    return at.add(along.mul(positionGeometry.y)).add(across.mul(positionGeometry.x));
  })();
  const rainMaterial = Object.assign(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), {
    colorNode: vec3(STREAK_BRIGHTNESS).mul(u.light),
    opacityNode: shown(drops.toAttribute()).mul(OPACITY).mul(uv().y.mul(Math.PI).sin()).mul(uv().x.sub(.5).abs().mul(2).oneMinus()),
    positionNode: streak,
  });
  const rain = new THREE.Mesh(new THREE.PlaneGeometry(...STREAK), rainMaterial);
  // A ring spreading from where a drop landed (the example's), fading as it goes; clear inside and outside it.
  const age = ages.element(instanceIndex);
  const ring = Fn(() => { const d = age.sub(uv().sub(.5).length().mul(7)); return d.min(1).sub(d.max(1).sub(1)).max(0); })();
  const rippleMaterial = Object.assign(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }), {
    colorNode: vec3(u.light),
    opacityNode: ring.mul(float(1).sub(age.mul(.3)).max(0)).mul(shown(ripples.toAttribute())).mul(.25),
    positionNode: positionGeometry.add(ripples.toAttribute()),
  });
  const ripple = new THREE.Mesh(new THREE.PlaneGeometry(RIPPLE, RIPPLE).rotateX(-Math.PI / 2), rippleMaterial);
  const box = new THREE.Group();
  box.add(rain, ripple);
  // Drawn after the water: threejs-water's sea is see-through and follows the camera, so
  // sorted by distance it would come last and cover the streaks and ripples.
  for (const mesh of [rain, ripple]) { mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 1; }
  box.visible = false;
  scene.add(box);

  let started = false;
  const ground = new Float32Array(GRID * GRID), sea = new Uint8Array(GRID * GRID);
  const surveyed = { x: NaN, z: NaN, scale: NaN, version: NaN };
  return {
    /*
     * amount 0–1 (how heavy); light: how bright the streaks show under the sky (0–1); center: the floor under what the camera looks at; scale (see above);
     * wind: its speed, m/s (the drops drift with DRIFT of it), and direction (a unit Vector2, x and z); place: heightAt, seaAt and waveAt (place.js) and its version.
     */
    update({ amount, light, center, scale, wind, direction, place }) {
      box.visible = amount > .01;
      if (!box.visible) return;
      const cell = AREA * scale / GRID;
      // The ground and still water under the box, surveyed again once it moves a cell or the place changes.
      if (Math.hypot(center.x - surveyed.x, center.z - surveyed.z) > cell || Math.abs(scale / surveyed.scale - 1) > .05 || place.version !== surveyed.version) {
        Object.assign(surveyed, { x: center.x, z: center.z, scale, version: place.version });
        for (let row = 0; row < GRID; row++) for (let col = 0; col < GRID; col++) {
          const x = center.x + (col + .5 - GRID / 2) * cell, z = center.z + (row + .5 - GRID / 2) * cell, i = row * GRID + col;
          ground[i] = place.heightAt(x, z);
          sea[i] = place.seaAt(x, z) ? 1 : 0;
        }
      }
      // Heights in the box's frame: its bottom is the lowest ground under it (the waves' troughs included).
      let bottom = Infinity;
      for (let i = 0; i < floors.length; i++) {
        floors[i] = ground[i] + (sea[i] ? place.waveAt(center.x + ((i % GRID) + .5 - GRID / 2) * cell, center.z + (Math.floor(i / GRID) + .5 - GRID / 2) * cell) : 0);
        bottom = Math.min(bottom, floors[i]);
      }
      for (let i = 0; i < floors.length; i++) floors[i] = (floors[i] - bottom) / scale;
      floorMap.needsUpdate = true;
      if (!started) { renderer.compute(init); started = true; }
      box.position.set(center.x, bottom, center.z);
      box.scale.setScalar(scale);
      u.near.value = NEAR * scale;
      u.light.value = light;
      u.wind.value.copy(direction).multiplyScalar(DRIFT * wind);
      rain.count = ripple.count = Math.round(DROPS * amount);
      renderer.compute(step);
    },
  };
}
