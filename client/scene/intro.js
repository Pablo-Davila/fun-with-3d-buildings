import * as THREE from 'three';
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

// Full-screen quad drawn before everything else: dusk gradient, drifting clouds,
// aurora ribbons, twinkling stars and a warm glow behind the book.
const skyShader = {
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = vec4(position.xy, .9999, 1.); }`,
  fragmentShader: /* glsl */`
    uniform float uTime, uMix;
    uniform vec3 uBase;
    uniform vec2 uResolution, uCenter;
    varying vec2 vUv;
    float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3. - 2. * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0., a = .5;
      for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; }
      return v;
    }
    float stars(vec2 p, float cells, float density, float seed) {
      vec2 g = p * cells, id = floor(g), f = fract(g) - .5;
      float h = hash(id + seed);
      if (h < 1. - density) return 0.;
      vec2 offset = vec2(hash(id + 3.1 + seed), hash(id + 7.7 + seed)) - .5;
      float twinkle = .5 + .5 * sin(uTime * (.8 + h * 2.5) + h * 40.);
      return (1. - smoothstep(0., .14, length(f - offset * .6))) * twinkle;
    }
    void main() {
      float aspect = uResolution.x / uResolution.y;
      vec2 uv = vUv, p = vec2(uv.x * aspect, uv.y);
      vec3 col = mix(vec3(.50, .27, .50), vec3(.19, .12, .36), smoothstep(0., .5, uv.y));
      col = mix(col, vec3(.04, .05, .15), smoothstep(.42, 1., uv.y));

      float t = uTime * .02;
      float clouds = fbm(p * 3.2 - vec2(t * 2., t * 1.3) + fbm(p * 2. + vec2(t * 3., -t)));
      col += vec3(.36, .18, .56) * smoothstep(.45, .9, clouds) * .5;

      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        float y = .64 + fi * .085 + .05 * sin(p.x * 1.3 + uTime * .13 + fi * 2.) + .06 * (fbm(vec2(p.x * 1.4 + uTime * .04 + fi * 7., fi)) - .5);
        float band = exp(-pow((uv.y - y) / (.03 + .018 * fi), 2.));
        float shimmer = .55 + .45 * sin(p.x * 8. - uTime * .7 + fi * 3. + clouds * 6.);
        col += mix(vec3(.25, .95, .78), vec3(.85, .45, .95), fi / 2.) * band * shimmer * .26;
      }

      float sky = smoothstep(.2, .65, uv.y);
      col += vec3(1., .95, .85) * (stars(p, 70., .035, 0.) + .7 * stars(p, 140., .03, 11.)) * sky;

      float r = length(p - vec2(uCenter.x * aspect, uCenter.y));
      col += vec3(1., .74, .42) * exp(-r * r * 6.) * (.32 + .05 * sin(uTime * 1.3));
      col *= mix(1., .62, smoothstep(.45, 1.15, length((uv - .5) * vec2(aspect, 1.))));
      gl_FragColor = vec4(mix(uBase, col, uMix), 1.);
    }`,
};

// Sparkles rise from the pages in loose spirals, twinkling and fading out above the book.
const sparkleShader = {
  vertexShader: /* glsl */`
    uniform float uTime, uOpacity, uPixelsPerMetre;
    attribute vec4 aSeed;
    varying float vAlpha;
    varying vec3 vColor;
    void main() {
      float life = fract(uTime * (.07 + .06 * aSeed.x) + aSeed.y);
      float angle = aSeed.z * 6.2831 + life * 4. * (aSeed.w - .5);
      float radius = .06 + .42 * aSeed.w * (.35 + life);
      vec3 position = vec3(cos(angle) * radius * 1.15, life * 1.35, sin(angle) * radius * .55);
      vec4 view = modelViewMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * view;
      float twinkle = .55 + .45 * sin(uTime * (3. + 5. * aSeed.x) + aSeed.z * 30.);
      vAlpha = smoothstep(0., .1, life) * (1. - smoothstep(.55, 1., life)) * twinkle * uOpacity;
      vColor = aSeed.x > .62 ? vec3(.6, .9, 1.) : vec3(1., .83, .45);
      gl_PointSize = uPixelsPerMetre * (.022 + .028 * aSeed.w) / -view.z;
    }`,
  fragmentShader: /* glsl */`
    varying float vAlpha;
    varying vec3 vColor;
    void main() {
      float r = length(gl_PointCoord - .5);
      float glow = exp(-r * r * 24.) + .8 * exp(-r * r * 160.);
      gl_FragColor = vec4(vColor, glow * vAlpha);
    }`,
};

export function createIntro(scene) {
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...skyShader, depthTest: false, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uMix: { value: 0 }, uBase: { value: new THREE.Color() }, uResolution: { value: new THREE.Vector2(1, 1) }, uCenter: { value: new THREE.Vector2(.5, .5) } },
  }));
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.visible = false;

  const root = new THREE.Group();
  root.visible = false;
  const book = new THREE.Group();
  root.add(book);

  const seeds = new Float32Array(SPARKLES * 4).map(Math.random);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKLES * 3), 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const sparkles = new THREE.Points(geometry, new THREE.ShaderMaterial({
    ...sparkleShader, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uOpacity: { value: 0 }, uPixelsPerMetre: { value: 800 } },
  }));
  sparkles.frustumCulled = false;
  sparkles.position.y = .02;
  root.add(sparkles);

  const glow = new THREE.PointLight(0xffcf86, 0, 3, 2);
  glow.position.set(0, .5, .2);
  root.add(glow);
  scene.add(sky, root);

  // The pages glow softly and the gold trim shines; the model's own materials stay untouched.
  const pages = [], materials = [];
  loadFile(UI_MODELS.storybook.file).then(gltf => {
    const model = gltf.scene.clone(true);
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const scale = BOOK_WIDTH / size.x;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    model.traverse(node => {
      if (!node.isMesh) return;
      node.material = node.material.clone();
      materials.push(node.material);
      if (/beige/i.test(node.material.name)) { node.material.emissive.set(0xffd9a0); pages.push(node.material); }
      if (/gold/i.test(node.material.name)) Object.assign(node.material, { metalness: .85, roughness: .3 });
    });
    book.add(model);
  }).catch(error => console.error('Could not load the storybook', error));

  const anchor = new THREE.Vector3(), base = new THREE.Color();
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
    // backdrop: the colour behind the stage when the sky is gone; pixelsPerMetre sizes the sparkles.
    update(dt, time, camera, view, backdrop, pixelsPerMetre) {
      // Fades in gently; leaves on a fixed clock, so the book is fully gone before the camera turns to the scene.
      intro.weight = intro.active ? damp(intro.weight, 1, 1.6, dt) : Math.max(0, intro.weight - dt / (intro.diving ? EXIT.dive : EXIT.fade));
      intro.zoom = damp(intro.zoom, (intro.active && intro.zooming) || intro.diving ? 1 : 0, 2.2, dt);
      const w = intro.weight, shown = w > 0;
      sky.visible = root.visible = shown;
      if (!shown) { intro.diving = false; return; }

      // Leaving, the book and its sparkles fade out (a dive also grows the book past the camera).
      const opacity = intro.active ? 1 : THREE.MathUtils.smoothstep(w, 0, intro.diving ? .7 : 1);
      for (const material of materials) {
        if (material.transparent !== opacity < 1) { material.transparent = opacity < 1; material.needsUpdate = true; }
        material.opacity = opacity;
      }

      // Zoomed in, the book settles to face the camera and its pages glow brighter.
      const z = THREE.MathUtils.smootherstep(intro.zoom, 0, 1), calm = 1 - .85 * z;
      root.position.set(0, BOOK_HEIGHT + .05 * calm * Math.sin(time * 1.1), 0);
      root.scale.setScalar(intro.diving ? 1 + 4 * (1 - w) ** 2 : .6 + .4 * THREE.MathUtils.smootherstep(w, 0, 1));
      book.rotation.set(.45 + .03 * calm * Math.sin(time * .9), .2 * calm * Math.sin(time * .37), .035 * calm * Math.sin(time * .7));
      for (const material of pages) material.emissiveIntensity = (.12 + .1 * z + .05 * Math.sin(time * 1.6)) * w;
      glow.intensity = (.9 + .5 * z + .2 * Math.sin(time * 1.6)) * opacity;

      sparkles.material.uniforms.uTime.value = time;
      sparkles.material.uniforms.uOpacity.value = opacity * (1 + .4 * z);
      sparkles.material.uniforms.uPixelsPerMetre.value = pixelsPerMetre;

      const u = sky.material.uniforms;
      u.uTime.value = time;
      u.uMix.value = w;
      u.uBase.value.copy(base.copy(backdrop).convertLinearToSRGB());
      u.uResolution.value.set(view.width, view.height);
      anchor.copy(root.position).setY(root.position.y + .25).project(camera);
      u.uCenter.value.set((anchor.x + 1) / 2, (anchor.y + 1) / 2);
    },
  };
  return intro;
}
