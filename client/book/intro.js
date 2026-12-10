import * as THREE from 'three/webgpu';
import {
  Fn,
  uniform,
  vec3,
  vec4,
  fract,
  smoothstep,
  sin,
  cos,
  exp,
  length,
  select,
  hash,
  uv,
  instanceIndex,
  positionGeometry,
  modelViewMatrix,
  cameraProjectionMatrix,
} from 'three/tsl';
import { UI_MODELS } from '../../shared/catalog/index.js';
import { loadFile } from '../stage/subject.js';
import { createNightSky } from './night.js';

/*
 * The start screen: an open storybook floating in front of the night sky (night.js), with sparkles rising
 * from its pages. The stage frames INTRO_VIEW while it is active.
 *
 *   setActive(true)        fades it in; setActive(true, true) shows it at once
 *   setActive(false)       ends it at once (blank paper covers it)
 *   setZoom(true)          moves the camera down onto its pages (closeView)
 */
const damp = THREE.MathUtils.damp;
const BOOK_WIDTH = 1.15; // metres across the open pages
const BOOK_HEIGHT = 1.05; // where the book floats
const SPARKLES = 240;
export const INTRO_VIEW = {
  position: new THREE.Vector3(0, 2.05, 3.9),
  target: new THREE.Vector3(0, BOOK_HEIGHT + 0.4, 0),
};
const FILL = 0.55; // share of the open pages the closest view shows

/*
 * Sparkles rise in loose spirals, twinkling and fading: one camera-facing square each, instances of one mesh,
 * with four random seeds.
 */
function sparkleMaterial(u) {
  const seed = vec4(
    hash(instanceIndex),
    hash(instanceIndex.add(101)),
    hash(instanceIndex.add(211)),
    hash(instanceIndex.add(307)),
  );
  const life = fract(u.time.mul(seed.x.mul(0.06).add(0.07)).add(seed.y));
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const size = seed.w.mul(0.028).add(0.022); // metres across
  material.vertexNode = Fn(() => {
    const angle = seed.z.mul(6.2831).add(life.mul(4).mul(seed.w.sub(0.5)));
    const radius = seed.w.mul(0.42).mul(life.add(0.35)).add(0.06);
    const centre = modelViewMatrix.mul(
      vec4(cos(angle).mul(radius).mul(1.15), life.mul(1.35), sin(angle).mul(radius).mul(0.55), 1),
    );
    return cameraProjectionMatrix.mul(centre.add(vec4(positionGeometry.xy.mul(size), 0, 0)));
  })();
  material.colorNode = select(seed.x.greaterThan(0.62), vec3(0.6, 0.9, 1), vec3(1, 0.83, 0.45));
  material.opacityNode = Fn(() => {
    const twinkle = sin(u.time.mul(seed.x.mul(5).add(3)).add(seed.z.mul(30)))
      .mul(0.45)
      .add(0.55);
    const alpha = smoothstep(0, 0.1, life)
      .mul(smoothstep(0.55, 1, life).oneMinus())
      .mul(twinkle)
      .mul(u.opacity);
    const r = length(uv().sub(0.5));
    return exp(r.mul(r).mul(-24))
      .add(exp(r.mul(r).mul(-160)).mul(0.8))
      .mul(alpha);
  })();
  return material;
}

export function createIntro(scene) {
  const night = createNightSky(),
    sky = night.mesh;
  sky.visible = false;

  const root = new THREE.Group();
  root.visible = false;
  const book = new THREE.Group();
  root.add(book);

  const sparkleUniforms = { time: night.time, opacity: uniform(0) };
  const sparkles = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sparkleMaterial(sparkleUniforms));
  sparkles.count = SPARKLES;
  sparkles.frustumCulled = false;
  sparkles.position.y = 0.02;
  root.add(sparkles);

  // The glow stays in the scene, dark, once the book is gone: removing a light would recompile every
  // material.
  const glow = new THREE.PointLight(0xffcf86, 0, 3, 2),
    GLOW_AT = new THREE.Vector3(0, 0.5, 0.2);
  scene.add(sky, root, glow);

  // The pages glow and the gold trim shines. spread: the open pages' top and size, in the book's units.
  const pages = [],
    spread = { top: 0, width: BOOK_WIDTH, depth: BOOK_WIDTH };
  loadFile(UI_MODELS.storybook.file)
    .then(gltf => {
      const model = gltf.scene.clone(true);
      const box = new THREE.Box3().setFromObject(model),
        size = box.getSize(new THREE.Vector3()),
        center = box.getCenter(new THREE.Vector3());
      const scale = BOOK_WIDTH / size.x;
      model.scale.setScalar(scale);
      model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
      Object.assign(spread, { top: size.y * scale, depth: size.z * scale });
      model.traverse(node => {
        if (!node.isMesh) return;
        node.material = node.material.clone();
        if (/beige/i.test(node.material.name)) {
          node.material.emissive.set(0xffd9a0);
          pages.push(node.material);
        }
        if (/gold/i.test(node.material.name)) Object.assign(node.material, { metalness: 0.85, roughness: 0.3 });
      });
      book.add(model);
    })
    .catch(error => console.error('Could not load the storybook', error));

  const anchor = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    turn = new THREE.Quaternion(),
    size = new THREE.Vector3();
  const intro = {
    active: false,
    weight: 0,
    zoom: 0, // 0 = the whole book in view, 1 = its pages filling the view
    zooming: false,
    setActive(on, instantly = false) {
      intro.active = on;
      intro.zooming = false;
      if (!on) Object.assign(intro, { weight: 0, zoom: 0 });
      else if (instantly) intro.weight = 1;
    },
    setZoom(on) {
      intro.zooming = on;
    },
    // How close the camera is on the pages: 0 … 1.
    get close() {
      return intro.active ? intro.zoom : 0;
    },
    // Looking straight down on the open pages from where only FILL of them shows, for this vertical fov
    // (degrees) and aspect.
    closeView(fov, aspect) {
      book.updateWorldMatrix(true, false);
      const target = new THREE.Vector3(0, spread.top, 0).applyMatrix4(book.matrixWorld);
      normal.set(0, 1, 0).applyQuaternion(book.getWorldQuaternion(turn));
      const tan = Math.tan(THREE.MathUtils.degToRad(fov) / 2),
        scale = book.getWorldScale(size).x;
      const distance = (FILL * scale * Math.min(spread.depth, spread.width / aspect)) / (2 * tan);
      return { position: target.clone().addScaledVector(normal, distance), target, distance };
    },
    // Whether `camera` is near enough to a close view (closeView) for the pages to fill the view.
    fills: (camera, view) => camera.position.distanceTo(view.target) <= view.distance / FILL,
    update(dt, time, camera, view) {
      intro.weight = intro.active ? damp(intro.weight, 1, 1.6, dt) : 0;
      intro.zoom = damp(intro.zoom, intro.active && intro.zooming ? 1 : 0, 2.2, dt);
      const w = intro.weight,
        shown = w > 0;
      sky.visible = root.visible = shown;
      if (!shown) {
        glow.intensity = 0;
        return;
      }

      // Zoomed in, the book holds still and its pages glow brighter.
      const z = THREE.MathUtils.smootherstep(intro.zoom, 0, 1),
        calm = 1 - z;
      root.position.set(0, BOOK_HEIGHT + 0.05 * calm * Math.sin(time * 1.1), 0);
      root.scale.setScalar(0.6 + 0.4 * THREE.MathUtils.smootherstep(w, 0, 1));
      book.rotation.set(
        0.45 + 0.03 * calm * Math.sin(time * 0.9),
        0.2 * calm * Math.sin(time * 0.37),
        0.035 * calm * Math.sin(time * 0.7),
      );
      for (const material of pages) material.emissiveIntensity = (0.12 + 0.1 * z + 0.05 * Math.sin(time * 1.6)) * w;
      glow.position.copy(GLOW_AT).multiplyScalar(root.scale.x).add(root.position);
      glow.intensity = 0.9 + 0.5 * z + 0.2 * Math.sin(time * 1.6);

      night.time.value = time;
      sparkleUniforms.opacity.value = 1 + 0.4 * z;

      night.opacity.value = w;
      night.resolution.value.set(view.width, view.height);
      anchor
        .copy(root.position)
        .setY(root.position.y + 0.25)
        .project(camera);
      night.center.value.set((anchor.x + 1) / 2, (anchor.y + 1) / 2);
    },
  };
  return intro;
}
