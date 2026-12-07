import * as THREE from 'three/webgpu';
import { createBook, LEAVES, LAYER } from './book.js';
import { createNightSky } from './night.js';
import { createPost } from './post.js';

/*
 * Turning a page: the storybook (book.js) lying open in front of the start screen's night sky
 * (night.js), drawn in place of the stage's picture (stage.js turnBook) through effects of its own
 * (post.js) in the stage's drawing style, which leaves the pages' pictures as they are (drawn in it
 * already); without tone mapping, so pictures and paper keep their colours. A page's picture is the
 * screen's picture as it was (stage.js snapshot), and the page has the screen's proportions:
 * looking straight down on a page from as near as it fills the view (pageView), the view shows
 * exactly the screen's picture, and the turn starts and ends there without a seam. The camera
 * eases back to see the whole book, the page turns and the camera moves down into the next one.
 */
const FOV = 50;
const EXPOSURE = .87;   // the night sky's, as the start screen shows it (tone-mapped by the stage there)
const BOOK_VIEW = { elevation: 60, fill: .62 };   // degrees above the book; share of the view it fills
// Milliseconds: easing back to see the book, a leaf turning, each later leaf's delay, moving down into the page.
export const TIMES = { pull: 650, turn: 1500, stagger: 220, dive: 650 };

const easeInOut = t => t * t * (3 - 2 * t);

export function createPageTurn(renderer) {
  const scene = new THREE.Scene();
  const night = createNightSky({ exposure: EXPOSURE });
  const camera = new THREE.PerspectiveCamera(FOV, 1, .01, 50);
  camera.up.set(0, 0, -1);   // the book's far edge at the top of the view
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(.6, 3, 2);
  const book = createBook();
  scene.add(night.mesh, new THREE.HemisphereLight(0xfff6e8, 0x6b5a48, 2.2), sun, book.group);
  const post = createPost(renderer, scene, camera, { toneMapping: THREE.NoToneMapping });

  const tan = Math.tan(THREE.MathUtils.degToRad(FOV) / 2);
  // Straight down on the right-hand page (lying flat, `height` above its block), from as near as it
  // fills the view: it is 1 deep and has the view's proportions.
  const pageView = height => {
    const target = book.pageCentre(height);
    return { position: target.clone().add(new THREE.Vector3(0, 1 / (2 * tan), 0)), target, page: true };
  };
  const pageAspect = view => view.width / view.height;
  // The whole book, centred in the part of the view the panel and composer leave uncovered (the view offset, below).
  const bookView = view => {
    const width = Math.max(1, view.width - view.right), height = Math.max(1, view.height - view.bottom);
    const elevation = THREE.MathUtils.degToRad(BOOK_VIEW.elevation), { width: across, depth } = book.spread;
    // At `distance` the view is 2·tan·distance high over view.height pixels; the book fills `fill` of the uncovered part across and down.
    const perPixel = 2 * tan / view.height;
    const distance = Math.max(across / (BOOK_VIEW.fill * perPixel * width), depth * Math.sin(elevation) / (BOOK_VIEW.fill * perPixel * height));
    const target = new THREE.Vector3(0, book.top, 0);
    return { position: target.clone().add(new THREE.Vector3(0, Math.sin(elevation), Math.cos(elevation)).multiplyScalar(distance)), target, page: false };
  };
  // The camera eased from `from` to `to` by `along` (0–1).
  const views = { from: pageView(0), to: pageView(0), along: 0 };

  let tweens = [], shownFrame = null;
  const tween = (ms, fn, delay = 0) => new Promise(resolve => tweens.push({ start: performance.now() + delay, ms, fn, resolve }));
  const position = new THREE.Vector3(), target = new THREE.Vector3(), centre = new THREE.Vector3();

  // Moves the book and camera on to now, for `view`.
  function update(view) {
    const now = performance.now();
    tweens = tweens.filter(({ start, ms, fn, resolve }) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      if (now >= start) fn(t);
      if (t < 1) return true;
      resolve();
      return false;
    });
    if (!views.to.page) views.to = bookView(view);
    position.lerpVectors(views.from.position, views.to.position, views.along);
    target.lerpVectors(views.from.target, views.to.target, views.along);
    camera.position.copy(position);
    camera.lookAt(target);
    camera.aspect = view.width / view.height;
    const k = views.along;
    if (k > 0) camera.setViewOffset(view.width, view.height, view.right / 2 * k, view.bottom / 2 * k, view.width, view.height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    night.time.value = now / 1000;
    night.resolution.value.set(view.width, view.height);
    centre.set(0, book.top, 0).project(camera);
    night.center.value.set((centre.x + 1) / 2, (centre.y + 1) / 2);
    if (shownFrame) { const resolve = shownFrame; shownFrame = null; setTimeout(resolve); }
  }

  const turn = {
    ready: false,
    // Compiles the book's shaders and its effects' in drawing style `style`, so the first turn
    // doesn't wait on them (drawing it once, unseen: the stage draws over it).
    async prepare(style) {
      book.setAspect(pageAspect({ width: 16, height: 9 }));
      update({ width: 16, height: 9, right: 0, bottom: 0 });
      await post.compile(scene);
      post.render({ bloom: 0, style });
      turn.ready = true;
    },
    /*
     * Turns from the page showing `shown` (a page's picture: a canvas, or null for a blank page) to
     * the one showing `arriving` (likewise), over `leaves` of them (at most LEAVES; those between are
     * blank), forward or `back`. The camera starts on the first page; `onShown` is called once that
     * has been drawn (whatever covered the stage can go). Resolves on the arriving page, filling the view.
     */
    async play({ shown, arriving, back, leaves: count, view, onShown }) {
      count = Math.min(LEAVES, Math.max(1, count));
      book.setAspect(pageAspect(view));
      book.rest.value = 0;
      const turning = book.leaves.slice(0, count);
      for (const leaf of book.leaves) leaf.group.visible = turning.includes(leaf);
      book.pages.right.print(back ? shown : arriving);
      // The first leaf to turn lies on top and lands lowest on the other side. Forward, it shows the
      // page shown and the page under the last is the arriving one; back, the last shows the arriving page.
      turning.forEach((leaf, i) => {
        leaf.lay({ back, layer: LAYER * (count - i) });
        leaf.print(back ? (i === count - 1 ? arriving : null) : (i === 0 ? shown : null));
      });
      const first = back ? book.pages.right : turning[0];
      Object.assign(views, { from: pageView(first.height()), to: bookView(view), along: 0 });
      await new Promise(resolve => { shownFrame = resolve; });
      onShown?.();
      await tween(TIMES.pull, t => { views.along = book.rest.value = easeInOut(t); });
      await Promise.all(turning.map((leaf, i) => tween(TIMES.turn, t => { leaf.progress.value = t; }, i * TIMES.stagger)));
      const last = back ? turning.at(-1) : book.pages.right;
      Object.assign(views, { from: pageView(last.height()), along: 1 });
      await tween(TIMES.dive, t => { views.along = book.rest.value = 1 - easeInOut(t); });
    },
    // Lets go of the pictures once the book is put away.
    clear() {
      book.clear();
      tweens = [];
    },
    // Draws the book (each frame, in place of the stage's picture): `view` is the stage's (its size
    // and covered insets), `style` its drawing style.
    render(view, style) {
      update(view);
      post.render({ bloom: 0, style });
    },
  };
  return turn;
}
