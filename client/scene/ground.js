import * as THREE from 'three/webgpu';
import { WaterMesh } from 'three/addons/objects/WaterMesh.js';
import { WaterMesh as FlowingWaterMesh } from 'three/addons/objects/Water2Mesh.js';

/*
 * Water on the land: a pond, a river, or the sea beyond the stage. The pond and the
 * sea use three.js's open-water shader; the river its flowing-water one (Water2Mesh),
 * running as fast as the current answer.
 */
export function createGround(scene) {
  const root = new THREE.Group();
  scene.add(root);

  // Pond and river: the open-water shader on smaller shapes.
  const normals = new THREE.TextureLoader().load('/assets/textures/waternormals.jpg', t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; });
  const water = (geometry, Kind = WaterMesh, options = {}) => {
    const mesh = new Kind(geometry, Kind === WaterMesh ? { resolutionScale: .25, waterNormals: normals, sunDirection: new THREE.Vector3(0, 1, 0), sunColor: 0xffffff, waterColor: 0x1f4f5f, distortionScale: 1.5 } : options);
    mesh.rotation.x = -Math.PI / 2;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  };
  const pond = water(new THREE.CircleGeometry(3, 48));
  pond.position.set(-5.5, .01, -4.5);
  // The river's ripples tile every RIPPLE metres along and across it, and flow along it.
  const RIPPLE = 6, riverShape = new THREE.PlaneGeometry(120, 4.5), uvs = riverShape.attributes.uv;
  for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * 120 / RIPPLE, uvs.getY(i) * 4.5 / RIPPLE);
  const river = water(riverShape, FlowingWaterMesh, { normalMap0: normals, normalMap1: normals, color: 0xa9c6c9, reflectivity: .08, flowDirection: new THREE.Vector2(1, 0) });
  const flow = river.material.colorNode;
  river.position.set(0, .01, -9);
  // The sea: open water from just beyond the background models to the horizon,
  // on the far side of the stage as the camera sees it.
  const shore = new THREE.Group();
  const sea = water(new THREE.PlaneGeometry(3000, 1500));
  sea.removeFromParent();
  shore.add(sea);
  root.add(shore);

  // Where the water lies, for what must not grow in it; `version` changes when it moves.
  const lies = { pond: false, river: false, sea: false, x: 0, z: 0, side: 0, edge: 0 };
  let layout = '', lastSide = 0;
  return {
    version: 0,
    covers(x, z) {
      if (!root.visible) return false;
      if (lies.pond && Math.hypot(x - pond.position.x, z - pond.position.z) < 3.3) return true;
      if (lies.river && Math.abs(z - river.position.z) < 2.6 && Math.abs(x - river.position.x) < 60) return true;
      // The sea fills everything beyond its shore line, on the far side of the stage.
      const dx = x - lies.x, dz = z - lies.z;
      return lies.sea && dx * Math.sin(lies.side) + dz * Math.cos(lies.side) < -lies.edge + 1;
    },
    /*
     * water: plan.ground.water; center: stage centre; sun: direction to the key light;
     * glint: the water's sun colour; current: how fast the river flows, 0–1; wind 0–1; show: false on open water. side: the
     * camera side's azimuth; extent: how far the cast reaches.
     */
    update(dt, { water: kind, current, center, sun, glint, wind, show, side, extent }) {
      root.visible = show;
      pond.visible = (kind.pond ?? 0) > .5;
      river.visible = (kind.river ?? 0) > .5;
      sea.visible = (kind.sea ?? 0) > .5;
      shore.rotation.y = side;
      shore.position.set(center.x, 0, center.z);
      sea.position.set(0, .02, -(extent + 14 + 750));
      // Moved water counts once it holds still (the shore turns slowly with the camera side).
      const now = JSON.stringify([pond.visible, river.visible, sea.visible, sea.visible && [Math.round(center.x), Math.round(center.z), side.toFixed(2), Math.round(extent)]]);
      if (now !== layout && Math.abs(side - lastSide) < 1e-3) {
        layout = now;
        Object.assign(lies, { pond: pond.visible, river: river.visible, sea: sea.visible, x: center.x, z: center.z, side, edge: extent + 14 });
        this.version++;
      }
      lastSide = side;
      // Ripple-map tiles per second: from barely moving to rapids.
      flow.flowSpeed.value = .01 + .25 * current;
      for (const mesh of [pond, sea]) {
        mesh.sunDirection.value.copy(sun);
        mesh.sunColor.value.copy(glint);
        mesh.distortionScale.value = .8 + wind * 3;
      }
    },
  };
}
