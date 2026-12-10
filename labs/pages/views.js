import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { setupLoader } from '../../client/stage/subject.js';
import { createPost } from '../../client/stage/post.js';

const PIXEL_RATIO = 2; // at most: the storybook's own
const MARGIN = 1.15; // space around what `frame` shows

/*
 * 3D views side by side on one canvas, drawn in the storybook's pencil style and sharing one camera, which
 * the reader orbits. The style redraws a whole picture, so each view is rendered by itself and copied into
 * its share of the canvas.
 *
 *   scenes            one per view, lit, on blank paper; add what it shows
 *   frame(direction)  fits everything shown into the views, seen from `direction`
 *   start(update)     draws every frame, after update(seconds since the last)
 */
export async function createViews(canvas, count = 1) {
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  setupLoader();
  const pmrem = new THREE.PMREMGenerator(renderer),
    environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const picture = canvas.getContext('2d');
  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200),
    orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  camera.position.set(3, 2, 8);
  orbit.target.set(0, 1, 0);
  const scenes = Array.from({ length: count }, () => createScene(environment)),
    posts = scenes.map(scene => createPost(renderer, scene, camera));
  const clock = new THREE.Timer();

  // Sizes the canvas and the renderer to the page; false while the canvas is hidden.
  function fit() {
    const width = canvas.clientWidth / count,
      height = canvas.clientHeight;
    if (!width || !height) return false;
    const ratio = Math.min(devicePixelRatio, PIXEL_RATIO),
      size = renderer.getSize(new THREE.Vector2());
    if (size.x !== width || size.y !== height || renderer.getPixelRatio() !== ratio) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      canvas.width = renderer.domElement.width * count;
      canvas.height = renderer.domElement.height;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    }
    return true;
  }

  return {
    scenes,
    frame(direction) {
      fit();
      const box = new THREE.Box3();
      for (const scene of scenes)
        for (const child of scene.children) if (!child.userData.fixed) box.expandByObject(child, true);
      if (box.isEmpty()) return;
      const size = box.getSize(new THREE.Vector3()),
        tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      // As wide as it can look from any side, so it stays in view when orbited.
      const across = Math.hypot(size.x, size.z),
        distance = (MARGIN * Math.max(size.y, across / camera.aspect)) / (2 * tan) + size.z / 2;
      box.getCenter(orbit.target);
      camera.position.copy(orbit.target).addScaledVector(direction.clone().normalize(), distance);
      orbit.update();
    },
    start(update) {
      renderer.setAnimationLoop(() => {
        clock.update();
        if (!fit()) return;
        update(Math.min(clock.getDelta(), 0.1));
        orbit.update();
        posts.forEach((post, i) => {
          post.render({ bloom: 0, style: 'pencil' });
          picture.drawImage(renderer.domElement, i * renderer.domElement.width, 0);
        });
      });
    },
    dispose() {
      renderer.setAnimationLoop(null);
      orbit.dispose();
      environment.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

// Blank paper, lit, with a ground that shows only shadows.
function createScene(environment) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(8, 8, 8); // past white, so the style leaves it as bare paper
  scene.environment = environment;
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(-2, 8, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12 });
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 60),
    new THREE.ShadowMaterial({ opacity: 0.88, depthWrite: false }), // strong enough to show on so bright a paper,
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x888888, 1), sun, ground);
  for (const child of scene.children) child.userData.fixed = true;
  return scene;
}

// A dot on a contact point, seen through everything and kept in colour.
export function createMarker(color, radius) {
  const marker = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 12, 8),
    new THREE.MeshBasicMaterial({ color, depthTest: false }),
  );
  marker.renderOrder = 5;
  Object.assign(marker.userData, { drawn: true, fixed: true });
  return marker;
}
