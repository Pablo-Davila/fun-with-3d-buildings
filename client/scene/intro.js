import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec2, vec3, vec4, fract, floor, dot, mix, smoothstep, sin, cos, exp, length, select, hash, uv, instanceIndex, positionGeometry } from 'three/tsl';
import { UI_MODELS } from '/shared/catalog/index.js';
import { loadFile } from './subject.js';

/*
 * The start screen, shown before a story has any pages: an open storybook
 * floating in front of an animated night sky, with sparkles rising from its
 * pages. setActive() fades it in or out; the stage frames INTRO_VIEW while it
 * is active. setZoom(true) (the first page is being written) moves the camera
 * down into the pages (CLOSE_VIEW); if the intro then closes, the book grows past
 * the camera as it fades, so the first scene appears as if from inside the book.
 */
const damp = THREE.MathUtils.damp;
const BOOK_WIDTH = 1.15;         // metres across the open pages
const BOOK_HEIGHT = 1.05;        // where the book floats
const SPARKLES = 240;
// Seconds to leave: a plain fade, or a dive through the pages after zooming in.
const EXIT = { fade: .6, dive: 1.1 };
export const INTRO_VIEW = { position: new THREE.Vector3(0, 2.05, 3.9), target: new THREE.Vector3(0, BOOK_HEIGHT + .4, 0) };
export const CLOSE_VIEW = { position: new THREE.Vector3(0, BOOK_HEIGHT + 1.1, 1.5), target: new THREE.Vector3(0, BOOK_HEIGHT + .15, -.05) };

// Value noise and fractal noise over 2D, for the sky's clouds and aurora.
const hash2 = Fn(([q]) => {
  const p = fract(q.mul(vec2(123.34, 456.21))).toVar();
  p.addAssign(dot(p, p.add(45.32)));
  return fract(p.x.mul(p.y));
});
const noise = Fn(([p]) => {
  const i = floor(p), f = fract(p);
  const u = f.mul(f).mul(f.mul(-2).add(3));
  return mix(mix(hash2(i), hash2(i.add(vec2(1, 0))), u.x), mix(hash2(i.add(vec2(0, 1))), hash2(i.add(vec2(1, 1))), u.x), u.y);
});
const fbm = p => {
  let v = float(0), a = .5, q = p;
  for (let i = 0; i < 5; i++) { v = v.add(noise(q).mul(a)); q = q.mul(2.03).add(vec2(1.7, 9.2)); a *= .5; }
  return v;
};

/*
 * Full-screen quad drawn before everything else: dusk gradient, drifting clouds,
 * aurora ribbons, twinkling stars and a warm glow behind the book. `uniforms`
 * holds time, its opacity (0 shows the stage's own background through it),
 * resolution and the book's screen position (0–1).
 */
function skyMaterial(u) {
  const stars = (p, cells, density, seed) => {
    const g = p.mul(cells), id = floor(g), f = fract(g).sub(.5);
    const h = hash2(id.add(seed));
    const offset = vec2(hash2(id.add(3.1 + seed)), hash2(id.add(7.7 + seed))).sub(.5);
    const twinkle = sin(u.time.mul(h.mul(2.5).add(.8)).add(h.mul(40))).mul(.5).add(.5);
    const star = smoothstep(0, .14, length(f.sub(offset.mul(.6)))).oneMinus().mul(twinkle);
    return select(h.lessThan(1 - density), float(0), star);
  };
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  material.opacityNode = u.opacity;
  material.vertexNode = vec4(positionGeometry.xy, .9999, 1);
  material.colorNode = Fn(() => {
    const aspect = u.resolution.x.div(u.resolution.y);
    const st = uv(), p = vec2(st.x.mul(aspect), st.y);
    const col = mix(vec3(.50, .27, .50), vec3(.19, .12, .36), smoothstep(0, .5, st.y)).toVar();
    col.assign(mix(col, vec3(.04, .05, .15), smoothstep(.42, 1, st.y)));

    const t = u.time.mul(.02);
    const clouds = fbm(p.mul(3.2).sub(vec2(t.mul(2), t.mul(1.3))).add(fbm(p.mul(2).add(vec2(t.mul(3), t.negate())))));
    col.addAssign(vec3(.36, .18, .56).mul(smoothstep(.45, .9, clouds)).mul(.5));

    for (let i = 0; i < 3; i++) {
      const y = sin(p.x.mul(1.3).add(u.time.mul(.13)).add(i * 2)).mul(.05).add(.64 + i * .085)
        .add(fbm(vec2(p.x.mul(1.4).add(u.time.mul(.04)).add(i * 7), i)).sub(.5).mul(.06));
      const band = exp(st.y.sub(y).div(.03 + .018 * i).pow(2).negate());
      const shimmer = sin(p.x.mul(8).sub(u.time.mul(.7)).add(i * 3).add(clouds.mul(6))).mul(.45).add(.55);
      col.addAssign(mix(vec3(.25, .95, .78), vec3(.85, .45, .95), i / 2).mul(band).mul(shimmer).mul(.26));
    }

    const sky = smoothstep(.2, .65, st.y);
    col.addAssign(vec3(1, .95, .85).mul(stars(p, 70, .035, 0).add(stars(p, 140, .03, 11).mul(.7))).mul(sky));

    const r = length(p.sub(vec2(u.center.x.mul(aspect), u.center.y)));
    col.addAssign(vec3(1, .74, .42).mul(exp(r.mul(r).mul(-6))).mul(sin(u.time.mul(1.3)).mul(.05).add(.32)));
    col.mulAssign(mix(1, .62, smoothstep(.45, 1.15, length(st.sub(.5).mul(vec2(aspect, 1))))));
    return col;
  })();
  return material;
}

/*
 * Sparkles rise from the pages in loose spirals, twinkling and fading out above
 * the book: one sprite per sparkle, each with four random seeds.
 */
function sparkleMaterial(u) {
  const seed = vec4(hash(instanceIndex), hash(instanceIndex.add(101)), hash(instanceIndex.add(211)), hash(instanceIndex.add(307)));
  const life = fract(u.time.mul(seed.x.mul(.06).add(.07)).add(seed.y));
  const material = new THREE.PointsNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  material.positionNode = Fn(() => {
    const angle = seed.z.mul(6.2831).add(life.mul(4).mul(seed.w.sub(.5)));
    const radius = seed.w.mul(.42).mul(life.add(.35)).add(.06);
    return vec3(cos(angle).mul(radius).mul(1.15), life.mul(1.35), sin(angle).mul(radius).mul(.55));
  })();
  material.sizeNode = seed.w.mul(.028).add(.022).mul(u.sizeScale);
  material.colorNode = select(seed.x.greaterThan(.62), vec3(.6, .9, 1), vec3(1, .83, .45));
  material.opacityNode = Fn(() => {
    const twinkle = sin(u.time.mul(seed.x.mul(5).add(3)).add(seed.z.mul(30))).mul(.45).add(.55);
    const alpha = smoothstep(0, .1, life).mul(smoothstep(.55, 1, life).oneMinus()).mul(twinkle).mul(u.opacity);
    const r = length(uv().sub(.5));
    return exp(r.mul(r).mul(-24)).add(exp(r.mul(r).mul(-160)).mul(.8)).mul(alpha);
  })();
  return material;
}

export function createIntro(scene) {
  const skyUniforms = { time: uniform(0), opacity: uniform(0), resolution: uniform(new THREE.Vector2(1, 1)), center: uniform(new THREE.Vector2(.5, .5)) };
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), skyMaterial(skyUniforms));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.visible = false;

  const root = new THREE.Group();
  root.visible = false;
  const book = new THREE.Group();
  root.add(book);

  const sparkleUniforms = { time: skyUniforms.time, opacity: uniform(0), sizeScale: uniform(1) };
  const sparkles = new THREE.Sprite(sparkleMaterial(sparkleUniforms));
  sparkles.count = SPARKLES;
  sparkles.frustumCulled = false;
  sparkles.position.y = .02;
  root.add(sparkles);

  // The glow stays in the scene, dark once the book is gone: a light leaving the scene
  // changes every material's shader, which would recompile them all.
  const glow = new THREE.PointLight(0xffcf86, 0, 3, 2), GLOW_AT = new THREE.Vector3(0, .5, .2);
  scene.add(sky, root, glow);

  // The pages glow softly and the gold trim shines; the model's own materials stay untouched.
  // They are always transparent (alike at full opacity), so fading the book out doesn't
  // switch them and recompile their shaders.
  const pages = [], materials = [];
  loadFile(UI_MODELS.storybook.file).then(gltf => {
    const model = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const scale = BOOK_WIDTH / size.x;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    model.traverse(node => {
      if (!node.isMesh) return;
      node.material = Object.assign(node.material.clone(), { transparent: true });
      materials.push(node.material);
      if (/beige/i.test(node.material.name)) { node.material.emissive.set(0xffd9a0); pages.push(node.material); }
      if (/gold/i.test(node.material.name)) Object.assign(node.material, { metalness: .85, roughness: .3 });
    });
    book.add(model);
  }).catch(error => console.error('Could not load the storybook', error));

  const anchor = new THREE.Vector3();
  const intro = {
    active: false,
    weight: 0,
    zoom: 0,          // 0 = the whole book in view, 1 = close on its pages
    zooming: false,
    diving: false,    // closing while zoomed in: the book grows past the camera
    setActive(on) {
      if (!on && intro.active) intro.diving = intro.zoom > .5;
      if (on) intro.diving = false;
      intro.active = on;
    },
    setZoom(on) { intro.zooming = on; },
    // Whether the camera should stay close on the pages (zoomed in, or diving through them).
    get close() { return intro.active ? intro.zoom : intro.diving && intro.weight > 0 ? 1 : 0; },
    update(dt, time, camera, view) {
      // Fades in gently; leaves on a fixed clock, so the book is fully gone before the camera turns to the scene.
      intro.weight = intro.active ? damp(intro.weight, 1, 1.6, dt) : Math.max(0, intro.weight - dt / (intro.diving ? EXIT.dive : EXIT.fade));
      intro.zoom = damp(intro.zoom, (intro.active && intro.zooming) || intro.diving ? 1 : 0, 2.2, dt);
      const w = intro.weight, shown = w > 0;
      sky.visible = root.visible = shown;
      if (!shown) { intro.diving = false; glow.intensity = 0; return; }

      // Leaving, the book and its sparkles fade out (a dive also grows the book past the camera).
      const opacity = intro.active ? 1 : THREE.MathUtils.smoothstep(w, 0, intro.diving ? .7 : 1);
      for (const material of materials) material.opacity = opacity;

      // Zoomed in, the book settles to face the camera and its pages glow brighter.
      const z = THREE.MathUtils.smootherstep(intro.zoom, 0, 1), calm = 1 - .85 * z;
      root.position.set(0, BOOK_HEIGHT + .05 * calm * Math.sin(time * 1.1), 0);
      root.scale.setScalar(intro.diving ? 1 + 4 * (1 - w) ** 2 : .6 + .4 * THREE.MathUtils.smootherstep(w, 0, 1));
      book.rotation.set(.45 + .03 * calm * Math.sin(time * .9), .2 * calm * Math.sin(time * .37), .035 * calm * Math.sin(time * .7));
      for (const material of pages) material.emissiveIntensity = (.12 + .1 * z + .05 * Math.sin(time * 1.6)) * w;
      glow.position.copy(GLOW_AT).multiplyScalar(root.scale.x).add(root.position);
      glow.intensity = (.9 + .5 * z + .2 * Math.sin(time * 1.6)) * opacity;

      skyUniforms.time.value = time;
      sparkleUniforms.opacity.value = opacity * (1 + .4 * z);
      sparkleUniforms.sizeScale.value = 1 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));

      skyUniforms.opacity.value = w;
      skyUniforms.resolution.value.set(view.width, view.height);
      anchor.copy(root.position).setY(root.position.y + .25).project(camera);
      skyUniforms.center.value.set((anchor.x + 1) / 2, (anchor.y + 1) / 2);
    },
  };
  return intro;
}
