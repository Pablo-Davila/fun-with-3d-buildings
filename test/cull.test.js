import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { createCuller } from '../client/world/cull.js';

// Plants as threejs-scatter keeps them: one mesh for the bark and one for the leaves, sharing their instances.
function plants(spots) {
  const matrices = new THREE.InstancedBufferAttribute(new Float32Array(16 * spots.length), 16),
    params = new THREE.InstancedBufferAttribute(new Float32Array(4 * spots.length), 4);
  const group = new THREE.Group();
  for (let part = 0; part < 2; part++) {
    const geometry = new THREE.CylinderGeometry(0.5, 0.5, 4).translate(0, 2, 0);
    geometry.setAttribute('scatterParams', params);
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshBasicNodeMaterial(), 0);
    mesh.instanceMatrix = matrices;
    group.add(mesh);
  }
  const place = () => {
    spots.forEach(([x, z], i) => {
      new THREE.Matrix4().makeTranslation(x, 0, z).toArray(matrices.array, i * 16);
      params.setX(i, i);
    });
    matrices.needsUpdate = true;
    for (const mesh of group.children) mesh.count = spots.length;
  };
  place();
  const drawn = n => Array.from({ length: n }, (_, i) => params.getX(i));
  return { group, place, drawn, mesh: group.children[0] };
}
const inShadowOf = (mesh, camera) => {
  mesh.onBeforeShadow(null, mesh, null, camera);
  const { count } = mesh;
  mesh.onAfterShadow();
  return count;
};
// At the origin, looking along -z.
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1000);
camera.position.set(0, 1.5, 0);
const sun = { position: new THREE.Vector3(0, 10, 10), target: { position: new THREE.Vector3() } };
const lamp = { position: new THREE.Vector3(0, 1, 40), distance: 3 };

test('each picture draws only the plants it needs, nearest first', () => {
  // 0 far ahead, 1 near ahead, 2 just behind (its shadow falls into view), 3 far behind, 4 far to the side.
  const { group, mesh, drawn } = plants([
    [0, -60],
    [0, -10],
    [0, 5],
    [0, 40],
    [90, 0],
  ]);
  const cull = createCuller();
  cull(group, { camera, suns: [sun], lamps: [] });
  assert.equal(mesh.count, 2);
  assert.deepEqual(drawn(3), [1, 0, 2]);
  assert.equal(inShadowOf(mesh, new THREE.OrthographicCamera()), 3, "the sun's shadow map");
  assert.equal(inShadowOf(mesh, new THREE.PerspectiveCamera()), 0, 'no lamp is lit');
  assert.equal(mesh.count, 2, 'a shadow map leaves the count as it was');
  assert.equal(group.children[1].count, 2, 'the leaves go with the bark');

  cull(group, { camera, suns: [sun], lamps: [lamp] });
  assert.equal(drawn(1)[0], 3);
  assert.equal(inShadowOf(mesh, new THREE.PerspectiveCamera()), 1, "the lamp's shadow map");
});

test('plants come back when the camera turns, and when they are placed again', () => {
  const { group, mesh, place, drawn } = plants([
    [0, -10],
    [0, 10],
  ]);
  const cull = createCuller(),
    back = camera.clone();
  back.rotation.y = Math.PI;
  cull(group, { camera, suns: [], lamps: [] });
  assert.deepEqual(drawn(mesh.count), [0]);
  cull(group, { camera: back, suns: [], lamps: [] });
  assert.deepEqual(drawn(mesh.count), [1]);
  place();
  cull(group, { camera, suns: [], lamps: [] });
  assert.deepEqual(drawn(mesh.count), [0]);
});
