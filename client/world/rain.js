import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  instancedArray,
  instanceIndex,
  hash,
  time,
  deltaTime,
  texture,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
  float,
  smoothstep,
  positionGeometry,
  modelWorldMatrix,
  cameraPosition,
} from 'three/tsl';

/*
 * Rain as in three.js's webgpu_compute_particles_rain example: a compute shader drops thin streaks through a
 * box round what the camera looks at, each leaving a ripple where it lands. Where that is comes from a small
 * height map of the place, rather than a render from above.
 *
 * Sizes are metres for a camera WEATHER_NEAR (stage.js) away; `scale` grows everything together, so a wide
 * shot shows the same rain. Drops nearer the camera than NEAR × `scale` fade out.
 */
const DROPS = 12000; // streaks at a downpour
const AREA = 40,
  HEIGHT = 40; // the box: metres across and from the lowest ground to the top
const FALL = [7, 13]; // fall speed, m/s (spread, so drops that start together drift apart)
const STREAK = [0.025, 0.35]; // a streak's width and length, metres
const STREAK_BRIGHTNESS = 0.6; // a streak's colour in daylight
const OPACITY = 0.7; // a streak's opacity
const DRIFT = 0.4; // share of the wind's speed the drops drift at (all of it slants a storm's rain too far)
const RIPPLE = 0.25; // a ripple's width, metres
const GRID = 32; // the height map's cells across the box
const NEAR = 4; // metres from the camera within which drops and ripples fade out

export function createRain(scene, renderer) {
  const u = { height: uniform(HEIGHT), wind: uniform(new THREE.Vector2()), near: uniform(NEAR), light: uniform(1) };
  const floors = new Float32Array(GRID * GRID);
  const floorMap = Object.assign(new THREE.DataTexture(floors, GRID, GRID, THREE.RedFormat, THREE.FloatType), {
    needsUpdate: true,
  });
  // In the box's frame: x and z from -AREA/2 to AREA/2, y metres above its bottom.
  const drops = instancedArray(DROPS, 'vec3'),
    speeds = instancedArray(DROPS, 'float');
  const ripples = instancedArray(DROPS, 'vec3'),
    ages = instancedArray(DROPS, 'float');
  const random = salt => hash(instanceIndex.add(time.mul(1e3).add(salt).toUint()));

  // Each drop starts somewhere between the ground under it and the top, so none start below it.
  const init = Fn(() => {
    const xz = vec2(random(1), random(3)).sub(0.5).mul(AREA).toVar();
    const floor = texture(floorMap, xz.div(AREA).add(0.5)).r;
    drops.element(instanceIndex).assign(vec3(xz.x, random(2).mul(u.height.sub(floor)).add(floor), xz.y));
    speeds.element(instanceIndex).assign(
      random(4)
        .mul(FALL[1] - FALL[0])
        .add(FALL[0]),
    );
    ages.element(instanceIndex).assign(1e3);
  })().compute(DROPS);

  const step = Fn(() => {
    const drop = drops.element(instanceIndex),
      ripple = ripples.element(instanceIndex),
      age = ages.element(instanceIndex);
    drop.y = drop.y.sub(speeds.element(instanceIndex).mul(deltaTime));
    drop.xz = drop.xz
      .add(u.wind.mul(deltaTime))
      .add(AREA / 2)
      .mod(AREA)
      .sub(AREA / 2);
    age.assign(age.add(deltaTime.mul(4)));
    const floor = texture(floorMap, drop.xz.div(AREA).add(0.5)).r.toVar();
    // A landed drop restarts at the top, lower by as far as it overshot, so a slow frame doesn't send all the
    // drops back together and make the rain come in waves.
    If(drop.y.lessThan(floor), () => {
      ripple.assign(vec3(drop.x, floor.add(0.05), drop.z));
      age.assign(0);
      drop.assign(
        vec3(
          random(5).sub(0.5).mul(AREA),
          u.height.sub(floor.sub(drop.y).mod(u.height.sub(floor))),
          random(6).sub(0.5).mul(AREA),
        ),
      );
    });
  })().compute(DROPS);

  // How far from the camera a drop (or ripple) is shown: fully from twice NEAR.
  const shown = at => smoothstep(u.near, u.near.mul(2), modelWorldMatrix.mul(vec4(at, 1)).xyz.distance(cameraPosition));
  // A streak along its drop's path, fading at its ends and sides, turned to face the camera. three.js's
  // billboards turn only round the vertical, so the slant is set here.
  const streak = Fn(() => {
    const at = drops.toAttribute();
    const along = vec3(u.wind.x.negate(), speeds.toAttribute(), u.wind.y.negate()).normalize();
    const toCamera = cameraPosition.sub(modelWorldMatrix.mul(vec4(at, 1)).xyz);
    const across = along.cross(toCamera).normalize();
    return at.add(along.mul(positionGeometry.y)).add(across.mul(positionGeometry.x));
  })();
  const rainMaterial = Object.assign(
    new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    {
      colorNode: vec3(STREAK_BRIGHTNESS).mul(u.light),
      opacityNode: shown(drops.toAttribute())
        .mul(OPACITY)
        .mul(uv().y.mul(Math.PI).sin())
        .mul(uv().x.sub(0.5).abs().mul(2).oneMinus()),
      positionNode: streak,
    },
  );
  const rain = new THREE.Mesh(new THREE.PlaneGeometry(...STREAK), rainMaterial);
  // A ring that spreads and fades from where a drop landed.
  const age = ages.element(instanceIndex);
  const ring = Fn(() => {
    const d = age.sub(uv().sub(0.5).length().mul(7));
    return d.min(1).sub(d.max(1).sub(1)).max(0);
  })();
  const rippleMaterial = Object.assign(
    new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    {
      colorNode: vec3(u.light),
      opacityNode: ring
        .mul(float(1).sub(age.mul(0.3)).max(0))
        .mul(shown(ripples.toAttribute()))
        .mul(0.25),
      positionNode: positionGeometry.add(ripples.toAttribute()),
    },
  );
  const ripple = new THREE.Mesh(new THREE.PlaneGeometry(RIPPLE, RIPPLE).rotateX(-Math.PI / 2), rippleMaterial);
  const box = new THREE.Group();
  box.add(rain, ripple);
  // Drawn after the see-through sea, which would otherwise cover the streaks and ripples.
  for (const mesh of [rain, ripple]) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.renderOrder = 1;
  }
  box.visible = false;
  scene.add(box);

  let started = false;
  const surveyed = { x: NaN, z: NaN, scale: NaN, version: NaN };
  return {
    /*
     * amount            0–1, how heavy
     * light             0–1, how bright the streaks show
     * center            the floor under what the camera looks at
     * scale             see above
     * wind, direction   m/s (drops drift at DRIFT of it), and a unit Vector2 (x, z)
     * place             heightAt and version (place.js)
     */
    update({ amount, light, center, scale, wind, direction, place }) {
      box.visible = amount > 0.01;
      if (!box.visible) return;
      const cell = (AREA * scale) / GRID;
      // The ground and still water under the box, surveyed again once it moves a cell or the place changes.
      if (
        Math.hypot(center.x - surveyed.x, center.z - surveyed.z) > cell ||
        Math.abs(scale / surveyed.scale - 1) > 0.05 ||
        place.version !== surveyed.version
      ) {
        Object.assign(surveyed, { x: center.x, z: center.z, scale, version: place.version });
        for (let row = 0; row < GRID; row++)
          for (let col = 0; col < GRID; col++)
            floors[row * GRID + col] = place.heightAt(
              center.x + (col + 0.5 - GRID / 2) * cell,
              center.z + (row + 0.5 - GRID / 2) * cell,
            );
        surveyed.bottom = Math.min(...floors);
        for (let i = 0; i < floors.length; i++) floors[i] = (floors[i] - surveyed.bottom) / scale;
        floorMap.needsUpdate = true;
      }
      const bottom = surveyed.bottom;
      if (!started) {
        renderer.compute(init);
        started = true;
      }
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
