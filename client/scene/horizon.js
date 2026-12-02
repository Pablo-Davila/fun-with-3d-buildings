import * as THREE from 'three';
import { scenery } from '/shared/catalog/index.js';
import { loadFile } from './subject.js';

const damp = THREE.MathUtils.damp;
const CLOUDS = 8;

/*
 * Things far beyond the stage, in the direction the camera looks: clouds that
 * drift with the wind, the moon, a rainbow and a mountain range. Each grows in
 * or shrinks away as its scene answer rises or falls.
 */
export function createHorizon(scene) {
  const root = new THREE.Group();
  scene.add(root);
  const items = [];

  // A scenery model at its catalog size, standing on (or centred at) its origin, all facing +Z.
  async function add(id, setup) {
    const gltf = await loadFile(scenery[id].file);
    const model = gltf.scene.clone();
    model.rotation.y = scenery[id].yaw ?? 0;
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
    const scale = scenery[id].size / Math.max(size.x, size.y, size.z);
    model.scale.setScalar(scale);
    model.position.set(-box.getCenter(new THREE.Vector3()).x * scale, -box.min.y * scale, -box.getCenter(new THREE.Vector3()).z * scale);
    const holder = new THREE.Group();
    holder.add(model);
    holder.scale.setScalar(1e-4);
    root.add(holder);
    const item = { id, holder, height: size.y * scale, grow: 0, ...setup };
    items.push(item);
    return item;
  }
  const glow = item => item.holder.traverse(node => {
    if (!node.isMesh) return;
    node.material = node.material.clone();
    node.material.emissive = node.material.color.clone();
    node.material.emissiveIntensity = .9;
  });
  Promise.all([
    ...Array.from({ length: CLOUDS }, (_, i) => add(i % 2 ? 'cloud_flat' : 'cloud_puffy', { kind: 'cloud', index: i, angle: (i / CLOUDS - .5) * 2.4, lift: (i * 2.3) % 4 })),
    add('moon_full', { kind: 'moon', form: 'full' }).then(glow),
    add('moon_crescent', { kind: 'moon', form: 'crescent' }).then(glow),
    add('rainbow', { kind: 'rainbow' }),
    add('mountains', { kind: 'mountain', angle: -.55 }),
    add('mountain_group', { kind: 'mountain', angle: .6 }),
  ]).catch(error => console.warn('horizon models unavailable:', error.message));

  let drift = 0;
  return {
    /*
     * sky: plan.sky; mountains: 0–1; view: azimuth the camera looks from (0 = the
     * front); distance: how far away to place things (inside the setting's photo);
     * skyline: height where the place's sky begins; wind 0–1 drifts the clouds;
     * camera: for facing.
     */
    update(dt, { sky, mountains, view, distance, skyline, wind, camera }) {
      const above = Math.max(6, skyline + 3);
      drift += dt * (.004 + wind * .03);
      for (const item of items) {
        const want = item.kind === 'cloud' ? (item.index < Math.round(sky.clouds * CLOUDS) ? 1 : 0)
          : item.kind === 'moon' ? sky.moon[item.form] ?? 0
          : item.kind === 'rainbow' ? sky.rainbow : mountains;
        item.grow = damp(item.grow, want, 2, dt);
        item.holder.visible = item.grow > .01;
        if (!item.holder.visible) continue;
        // Directions are around the stage, measured from the camera's side.
        const at = (angle, reach, height) => item.holder.position.set(-Math.sin(view + angle) * reach, height, -Math.cos(view + angle) * reach);
        if (item.kind === 'cloud') at(item.angle + drift, distance * (.85 + .1 * (item.index % 3)), above + item.lift);
        else if (item.kind === 'moon') at(.35, distance * .9, above);
        else if (item.kind === 'rainbow') at(-.1, distance * .95, above - 8);
        else at(item.angle, distance, -1.5 - (1 - item.grow) * item.height);
        item.holder.scale.setScalar(Math.max(1e-4, item.kind === 'mountain' ? 1 : item.grow));
        // Face the camera, upright.
        item.holder.rotation.y = Math.atan2(camera.position.x - item.holder.position.x, camera.position.z - item.holder.position.z);
      }
    },
  };
}
