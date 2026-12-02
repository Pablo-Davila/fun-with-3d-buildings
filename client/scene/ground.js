import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';

const damp = THREE.MathUtils.damp;
// Puddle spots around the stage centre: [x, z, length, rotation].
const PUDDLES = [[-3.2, 1.6, 1.6, .3], [2.6, 2.4, 1.2, -.5], [4.8, -1.4, 1.9, .9], [-5.4, -2.2, 1.4, -.2], [.8, 4.2, 1, 1.2], [-1.6, -4.6, 1.7, .6], [6.2, 3.6, 1.1, .1]];

/*
 * A layer over the setting's floor: lying snow, puddles, and a pond or a river.
 * Snow and puddles build up and dry off over several seconds rather than
 * switching. Their soft edges come from a radial particle sprite.
 */
export function createGround(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const soft = new THREE.TextureLoader().load('/assets/textures/particles/light_01.png');

  const snow = new THREE.Mesh(new THREE.CircleGeometry(16, 64), new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: .9, alphaMap: soft, transparent: true, opacity: 0, depthWrite: false }));
  snow.rotation.x = -Math.PI / 2;
  snow.position.y = .004;
  snow.receiveShadow = true;
  const wet = new THREE.MeshStandardMaterial({ color: 0x1d2630, roughness: .04, metalness: .1, envMapIntensity: 1.6, alphaMap: soft, transparent: true, opacity: 0, depthWrite: false });
  const puddles = PUDDLES.map(([x, z, length, turn]) => {
    const puddle = new THREE.Mesh(new THREE.CircleGeometry(1, 32), wet);
    puddle.rotation.set(-Math.PI / 2, 0, turn);
    puddle.scale.set(length, length * .6, 1);
    puddle.position.set(x, .006, z);
    return puddle;
  });
  root.add(snow, ...puddles);

  // Pond and river: the open-water shader on smaller shapes.
  const normals = new THREE.TextureLoader().load('/assets/textures/waternormals.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  const water = geometry => {
    const mesh = new Water(geometry, { textureWidth: 256, textureHeight: 256, waterNormals: normals, sunDirection: new THREE.Vector3(0, 1, 0), sunColor: 0xffffff, waterColor: 0x1f4f5f, distortionScale: 1.5, fog: true });
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  };
  const pond = water(new THREE.CircleGeometry(3, 48));
  pond.position.set(-5.5, .01, -4.5);
  const river = water(new THREE.PlaneGeometry(120, 4.5));
  river.position.set(0, .01, -9);

  const state = { snow: 0, wet: 0 };
  return {
    /*
     * snow / puddles: 0–1 from plan.ground; water: plan.ground.water; center: stage
     * centre; sun: direction to the key light; wind 0–1; show: false on open water,
     * where there is no floor.
     */
    update(dt, { snow: snowAmount, puddles, water: kind, center, sun, wind, show }) {
      root.visible = show;
      // Builds up over about 10 s.
      state.snow = damp(state.snow, snowAmount, .25, dt);
      state.wet = damp(state.wet, puddles, .25, dt);
      snow.material.opacity = state.snow * .92;
      wet.opacity = state.wet * .8 * (1 - state.snow);
      snow.position.x = center.x;
      snow.position.z = center.z;
      pond.visible = (kind.pond ?? 0) > .5;
      river.visible = (kind.river ?? 0) > .5;
      for (const mesh of [pond, river]) {
        mesh.material.uniforms.sunDirection.value.copy(sun);
        mesh.material.uniforms.time.value += dt * (.3 + wind * 1.2);
      }
    },
  };
}
