import * as THREE from 'three/webgpu';

/*
 * Draws only the plants each picture needs. threejs-scatter draws every plant round the camera, behind it too,
 * in the picture and again in every shadow map. Here each mesh's instances are put in this order, so each
 * picture draws the first so many:
 *
 *   1. those a lamp reaches       drawn in its shadow map
 *   2. those in view              the picture draws 1 and 2
 *   3. those shading what is seen the sun's and moon's shadow maps draw them all
 *
 * The rest are left out.
 */
const SWAY = 1.1; // how far the wind bends a plant past its still bounds, as a share of them
const FAR = 1e6; // metres: past everything drawn
const MATRIX = 16,
  PARAMS = 4;

const planeGap = (plane, x, y, z) => plane.normal.x * x + plane.normal.y * y + plane.normal.z * z + plane.constant;
// Whether a ball (x, y, z, r), or its sweep along `by`, may touch the frustum.
export function meets(frustum, x, y, z, r, by = null) {
  return frustum.planes.every(plane => {
    const gap = planeGap(plane, x, y, z);
    return gap > -r || (by !== null && gap + plane.normal.dot(by) > -r);
  });
}

// The instances as threejs-scatter placed them, copied whenever it places them again: each one's matrix, look
// (`scatterParams`) and bounding ball.
function placed(mesh) {
  const { geometry, instanceMatrix, count } = mesh;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const matrices = instanceMatrix.array.slice(0, count * MATRIX),
    balls = new Float32Array(count * 4),
    matrix = new THREE.Matrix4(),
    ball = new THREE.Sphere();
  let lowest = Infinity;
  for (let i = 0; i < count; i++) {
    ball.copy(geometry.boundingSphere).applyMatrix4(matrix.fromArray(matrices, i * MATRIX));
    balls.set([ball.center.x, ball.center.y, ball.center.z, ball.radius * SWAY], i * 4);
    lowest = Math.min(lowest, matrices[i * MATRIX + 13]);
  }
  return {
    count,
    matrices,
    params: geometry.getAttribute('scatterParams').array.slice(0, count * PARAMS),
    balls,
    lowest,
    order: Array.from({ length: count }, (_, i) => i),
    lit: count,
    shading: count,
  };
}

function upload(attribute, source, size, order) {
  order.forEach((from, to) => attribute.array.set(source.subarray(from * size, (from + 1) * size), to * size));
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, Math.max(1, order.length) * size);
  attribute.needsUpdate = true;
}

export function createCuller() {
  const pools = new WeakMap(), // instance matrices (shared by a plant's bark and leaves) → what `placed` gives
    frustum = new THREE.Frustum(),
    projection = new THREE.Matrix4(),
    reach = new THREE.Vector3(),
    direction = new THREE.Vector3();

  function hook(mesh, pool) {
    mesh.onBeforeShadow = (renderer, object, camera, shadowCamera) => {
      pool.seen = mesh.count;
      mesh.count = shadowCamera.isOrthographicCamera ? pool.shading : pool.lit;
    };
    mesh.onAfterShadow = () => {
      mesh.count = pool.seen;
    };
  }

  /*
   * group    the scatter's meshes
   * camera   as the picture is drawn
   * suns     the directional lights casting shadows now
   * lamps    the point lights casting shadows now
   */
  return function cull(group, { camera, suns, lamps }) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
      camera.reversedDepth,
    );
    const meshes = new Map();
    for (const mesh of group.children)
      if (mesh.isInstancedMesh) meshes.set(mesh.instanceMatrix, [...(meshes.get(mesh.instanceMatrix) ?? []), mesh]);
    for (const [matrices, parts] of meshes) {
      let pool = pools.get(matrices);
      if (pool?.version !== matrices.version) {
        pool = Object.assign(pool ?? {}, placed(parts[0]));
        pools.set(matrices, pool);
        for (const mesh of parts) hook(mesh, pool);
      }
    }
    const all = [...meshes.keys()].map(matrices => pools.get(matrices));
    const ground = all.reduce((low, pool) => Math.min(low, pool.lowest), Infinity);
    const rays = suns.map(sun => direction.subVectors(sun.target.position, sun.position).normalize().clone());
    const shade = (x, y, z, r) =>
      rays.some(ray =>
        // Its shadow runs from it to the lowest ground round here.
        meets(frustum, x, y, z, r, reach.copy(ray).multiplyScalar((y + r - ground) / Math.max(-ray.y, 0.01))),
      );
    const { x: cx, y: cy, z: cz } = camera.position;
    const away = (balls, i) => Math.hypot(balls[i * 4] - cx, balls[i * 4 + 1] - cy, balls[i * 4 + 2] - cz);
    const isLit = (x, y, z, r) =>
      lamps.some(({ position: p, distance }) => Math.hypot(p.x - x, p.y - y, p.z - z) < distance + r);
    for (const [matrices, parts] of meshes) {
      const pool = pools.get(matrices),
        { balls } = pool,
        groups = [[], [], []]; // lit, in view, shading
      for (let i = 0; i < pool.count; i++) {
        const ball = [balls[i * 4], balls[i * 4 + 1], balls[i * 4 + 2], balls[i * 4 + 3]];
        if (isLit(...ball)) groups[0].push(i);
        else if (meets(frustum, ...ball)) groups[1].push(i);
        else if (shade(...ball)) groups[2].push(i);
      }
      // Nearest first, so what hides the rest is drawn before it.
      for (const group of groups) group.sort((a, b) => away(balls, a) - away(balls, b));
      const order = groups.flat();
      pool.lit = groups[0].length;
      pool.shading = order.length;
      if (order.length !== pool.order.length || order.some((from, to) => from !== pool.order[to])) {
        pool.order = order;
        upload(matrices, pool.matrices, MATRIX, order);
        upload(parts[0].geometry.getAttribute('scatterParams'), pool.params, PARAMS, order);
      }
      pool.version = matrices.version;
      for (const mesh of parts) {
        mesh.count = groups[0].length + groups[1].length;
        mesh.renderOrder = Math.min(
          ...groups.slice(0, 2).map(([first]) => (first === undefined ? FAR : away(balls, first))),
        );
        // Out of view, it may still be drawn in a shadow map.
        mesh.visible = order.length > 0;
      }
    }
  };
}
