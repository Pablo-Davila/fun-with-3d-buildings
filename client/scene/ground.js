import * as THREE from 'three/webgpu';
import { WaterMesh } from 'three/addons/objects/WaterMesh.js';

/*
 * Water on the land: a pond, a river, or the sea beyond the stage, all with
 * three.js's open-water shader.
 */
export function createGround(scene) {
  const root = new THREE.Group();
  scene.add(root);

  // Pond and river: the open-water shader on smaller shapes.
  const normals = new THREE.TextureLoader().load('/assets/textures/waternormals.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  const water = geometry => {
    const mesh = new WaterMesh(geometry, { resolutionScale: .25, waterNormals: normals, sunDirection: new THREE.Vector3(0, 1, 0), sunColor: 0xffffff, waterColor: 0x1f4f5f, distortionScale: 1.5 });
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  };
  const pond = water(new THREE.CircleGeometry(3, 48));
  pond.position.set(-5.5, .01, -4.5);
  const river = water(new THREE.PlaneGeometry(120, 4.5));
  river.position.set(0, .01, -9);
  // The sea: open water from just beyond the background models to the horizon,
  // on the far side of the stage as the camera sees it.
  const shore = new THREE.Group();
  const sea = water(new THREE.PlaneGeometry(3000, 1500));
  sea.removeFromParent();
  shore.add(sea);
  root.add(shore);

  return {
    /*
     * water: plan.ground.water; center: stage centre; sun: direction to the key light;
     * glint: the water's sun colour; wind 0–1; show: false on open water. side: the
     * camera side's azimuth; extent: how far the cast reaches.
     */
    update(dt, { water: kind, center, sun, glint, wind, show, side, extent }) {
      root.visible = show;
      pond.visible = (kind.pond ?? 0) > .5;
      river.visible = (kind.river ?? 0) > .5;
      sea.visible = (kind.sea ?? 0) > .5;
      shore.rotation.y = side;
      shore.position.set(center.x, 0, center.z);
      sea.position.set(0, .02, -(extent + 14 + 750));
      for (const mesh of [pond, river, sea]) {
        mesh.sunDirection.value.copy(sun);
        mesh.sunColor.value.copy(glint);
        mesh.distortionScale.value = .8 + wind * 3;
      }
    },
  };
}
