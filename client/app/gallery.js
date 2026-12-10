import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { subjects } from '/shared/catalog/index.js';
import { Subject } from '../stage/subject.js';

/*
 * The model gallery: a card per catalog subject, grouped by category. Thumbnails are rendered one at a time
 * as they scroll into view; a card opens a viewer that plays the model's animations.
 */
const THUMB = 240; // thumbnail pixels (shown at half size)
const TOP_LEVEL = ['animals', 'people', 'plants', 'vehicles', 'objects'];
const capitalize = word => word[0].toUpperCase() + word.slice(1);
const groupName = category => capitalize(category.split('/').slice(-1)[0]);
const el = (tag, className, text) =>
  Object.assign(document.createElement(tag), className ? { className } : {}, text != null ? { textContent: text } : {});
// The stage's layout fields, only read by travelling subjects (the gallery keeps them still).
const STILL = { pathLength: 0, circleRadius: 0 };

// A still copy of the definition: one instance standing on the ground in the middle.
const still = def => ({ ...def, travel: undefined, place: 'ground', elevation: undefined, patch: undefined });
// The clip a subject shows at rest: an idle if it has one, else its first looping clip.
function restingClip(def) {
  const names = Object.entries(def.clips ?? {})
    .filter(([, spec]) => !spec.once)
    .map(([name]) => name);
  return names.find(name => /idle/i.test(name)) ?? names[0] ?? null;
}
function planFor(clip, extra = {}) {
  return { count: 1, scale: 1, pace: 1, travel: 0, spin: 1, clips: clip ? { [clip]: 1 } : {}, ...extra };
}

async function showSubject(def, form, clip) {
  const subject = await Subject.create(still(def), form);
  subject.setPlan(planFor(clip));
  subject.state.scale = 1;
  if (clip) subject.state.clips[clip] = 1;
  subject.update(1 / 60, 0, STILL);
  subject.instances[0].grow = 1;
  subject.update(1 / 60, 0, STILL);
  return subject;
}

async function makeRenderer(options) {
  const renderer = new THREE.WebGPURenderer({ antialias: true, alpha: true, ...options });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(3, 6, 4);
  scene.add(key);
  return { renderer, scene, camera: new THREE.PerspectiveCamera(30, 1, 0.01, 500) };
}

// Frames the subject from slightly above and to the side, by its measured size: a skinned model's own bounds
// are wrong until it has been drawn.
function frame(camera, subject, target, margin = 1) {
  const { x, y, z } = subject.size;
  const box = new THREE.Box3(new THREE.Vector3(-x / 2, 0, -z / 2), new THREE.Vector3(x / 2, y, z / 2));
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const distance = (sphere.radius * margin) / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
  target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(new THREE.Vector3(0.55, 0.35, 1).normalize(), distance);
  camera.near = distance / 100;
  camera.far = distance * 10;
  camera.updateProjectionMatrix();
  camera.lookAt(target);
}

export function createGallery(root) {
  const grid = root.querySelector('#gallery-grid');
  const search = root.querySelector('#gallery-search');
  const filters = root.querySelector('#gallery-filters');
  const viewer = root.querySelector('#gallery-viewer');
  const toggle = document.querySelector('#gallery-toggle');
  let built = false,
    filter = 'all';

  // Thumbnails: one offscreen renderer; each frame is copied into the card's own canvas.
  let thumbs;
  const queue = new Set(),
    visible = new Set();
  let working = false;
  async function renderThumbs() {
    if (working) return;
    working = true;
    thumbs ??= await makeRenderer();
    thumbs.renderer.setSize(THUMB, THUMB, false);
    for (let card; (card = [...queue].find(c => visible.has(c)));) {
      queue.delete(card);
      const def = card.def;
      try {
        const subject = await showSubject(def, null, restingClip(def));
        thumbs.scene.add(subject.root);
        frame(thumbs.camera, subject, new THREE.Vector3());
        thumbs.renderer.render(thumbs.scene, thumbs.camera);
        card.querySelector('canvas').getContext('2d').drawImage(thumbs.renderer.domElement, 0, 0);
        card.classList.add('ready');
        subject.dispose();
      } catch (error) {
        console.warn('gallery thumbnail', def.id, error);
        card.classList.add('failed');
      }
    }
    working = false;
  }
  const observer = new IntersectionObserver(
    entries => {
      for (const { target, isIntersecting } of entries) isIntersecting ? visible.add(target) : visible.delete(target);
      renderThumbs();
    },
    { root: grid, rootMargin: '200px 0px' },
  );

  function build() {
    built = true;
    for (const name of ['all', ...TOP_LEVEL]) {
      const chip = el('button', 'chip', capitalize(name));
      chip.type = 'button';
      chip.dataset.filter = name;
      chip.addEventListener('click', () => {
        filter = name;
        applyFilter();
      });
      filters.append(chip);
    }
    // Catalog order, except that women come before men.
    const byCategory = [...Map.groupBy(subjects, def => def.category)];
    const women = byCategory.findIndex(([category]) => category === 'people/women');
    const men = byCategory.findIndex(([category]) => category === 'people/men');
    if (women > men && men >= 0) byCategory.splice(men, 0, ...byCategory.splice(women, 1));
    for (const [category, defs] of byCategory) {
      const section = el('section');
      section.dataset.category = category;
      section.append(el('h3', null, groupName(category)));
      const list = el('ul');
      for (const def of defs) {
        const item = el('li');
        const card = Object.assign(el('button', 'card'), { type: 'button', def, title: def.describe ?? def.label });
        const canvas = Object.assign(el('canvas'), { width: THUMB, height: THUMB });
        canvas.setAttribute('aria-hidden', 'true');
        card.append(canvas, el('span', 'name', def.label));
        card.dataset.search = [def.id, def.label, def.describe, category].join(' ').toLowerCase();
        card.addEventListener('click', () => open(def, card));
        item.append(card);
        list.append(item);
        queue.add(card);
        observer.observe(card);
      }
      section.append(list);
      grid.append(section);
    }
    root.querySelector('#gallery-count').textContent = `${subjects.length} models`;
    applyFilter();
  }

  function applyFilter() {
    const words = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const section of grid.querySelectorAll('section')) {
      const inFilter = filter === 'all' || section.dataset.category.split('/')[0] === filter;
      let any = false;
      for (const card of section.querySelectorAll('.card')) {
        const match = inFilter && words.every(word => card.dataset.search.includes(word));
        card.parentElement.hidden = !match;
        if (match) {
          any = true;
          shown++;
        }
      }
      section.hidden = !any;
    }
    for (const chip of filters.children) chip.classList.toggle('on', chip.dataset.filter === filter);
    root.querySelector('#gallery-empty').hidden = shown > 0;
  }
  search.addEventListener('input', applyFilter);

  // The viewer: a live, orbitable preview of one subject.
  let view,
    viewerReady,
    current = null,
    token = 0,
    frameId = 0,
    last = 0;
  async function setupViewer() {
    view = await makeRenderer({ canvas: viewer.querySelector('canvas') });
    view.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    view.orbit = new OrbitControls(view.camera, view.renderer.domElement);
    view.orbit.enableDamping = true;
    view.orbit.autoRotate = true;
    view.orbit.autoRotateSpeed = 1.2;
    view.orbit.addEventListener('start', () => {
      view.orbit.autoRotate = false;
    });
    new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = view.renderer.domElement;
      if (!w || !h) return;
      view.renderer.setSize(w, h, false);
      view.camera.aspect = w / h;
      view.camera.updateProjectionMatrix();
    }).observe(view.renderer.domElement);
  }
  function tick(now) {
    frameId = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000 || 0);
    last = now;
    current?.subject.update(dt, now / 1000, STILL);
    view.orbit.update(dt);
    view.renderer.render(view.scene, view.camera);
  }

  async function open(def, card, form = def.forms ? Object.keys(def.forms)[0] : null, clip = restingClip(def)) {
    viewerReady ??= setupViewer();
    await viewerReady;
    for (const c of grid.querySelectorAll('.card.selected')) c.classList.remove('selected');
    card?.classList.add('selected');
    root.classList.add('viewing');
    viewer.hidden = false;
    const mine = ++token;
    viewer.classList.add('loading');
    viewer.querySelector('h3').textContent = def.label;
    viewer.querySelector('.describe').textContent = def.forms
      ? (def.forms[form].describe ?? def.describe ?? '')
      : (def.describe ?? '');
    const facts = [groupName(def.category), def.look, def.size && `${def.size} m`].filter(Boolean);
    viewer.querySelector('.facts').textContent = facts.join(' · ');
    const source = def.forms ? def.forms[form].source : def.source;
    const credit = viewer.querySelector('.credit');
    credit.textContent = source?.credit ?? '';
    credit.href = source?.page ?? '';
    credit.hidden = !source?.credit;
    renderChoices(def, form, clip);
    cancelAnimationFrame(frameId);
    frameId = requestAnimationFrame(tick);
    let subject;
    try {
      subject = await showSubject(def, form, clip);
    } catch (error) {
      if (mine === token) {
        viewer.classList.remove('loading');
        viewer.querySelector('.describe').textContent = 'This model could not be loaded.';
      }
      return;
    }
    if (mine !== token) return subject.dispose();
    current?.subject.dispose();
    current = { def, form, clip, subject };
    view.scene.add(subject.root);
    frame(view.camera, subject, view.orbit.target, 1.05);
    view.orbit.autoRotate = true;
    viewer.classList.remove('loading');
  }

  // Animation and form chips; picking one blends to it (clips) or reloads (forms).
  function renderChoices(def, form, clip) {
    const clips = viewer.querySelector('.clips'),
      forms = viewer.querySelector('.forms');
    clips.replaceChildren();
    forms.replaceChildren();
    const entries = Object.entries(def.clips ?? {});
    clips.parentElement.hidden = !entries.length;
    for (const [name, spec] of entries) {
      const chip = Object.assign(el('button', 'chip', spec.describe ?? name), { type: 'button', title: name });
      chip.classList.toggle('on', name === clip);
      chip.addEventListener('click', () => {
        for (const c of clips.children) c.classList.toggle('on', c === chip);
        if (current?.def !== def) return;
        current.clip = name;
        const subject = current.subject;
        if (spec.once) subject.instances.forEach(i => i.actions[name]?.reset().play());
        subject.setPlan(planFor(name));
      });
      clips.append(chip);
    }
    forms.parentElement.hidden = !def.forms;
    for (const name of Object.keys(def.forms ?? {})) {
      const chip = Object.assign(el('button', 'chip', name), { type: 'button' });
      chip.classList.toggle('on', name === form);
      chip.addEventListener('click', () =>
        open(def, grid.querySelector('.card.selected'), name, current?.clip ?? clip),
      );
      forms.append(chip);
    }
  }

  function closeViewer() {
    token++;
    cancelAnimationFrame(frameId);
    current?.subject.dispose();
    current = null;
    viewer.hidden = true;
    root.classList.remove('viewing');
    for (const c of grid.querySelectorAll('.card.selected')) c.classList.remove('selected');
  }
  viewer.querySelector('#viewer-close').addEventListener('click', closeViewer);

  function setOpen(isOpen) {
    if (isOpen && !built) build();
    root.classList.toggle('hidden', !isOpen);
    toggle.setAttribute('aria-expanded', isOpen);
    if (isOpen) search.focus({ preventScroll: true });
    else closeViewer();
  }
  toggle.addEventListener('click', () => setOpen(root.classList.contains('hidden')));
  root.querySelector('#gallery-close').addEventListener('click', () => setOpen(false));
  // A press on the backdrop (outside the box) closes it.
  root.addEventListener('pointerdown', event => {
    if (event.target === root) setOpen(false);
  });
  addEventListener('keydown', event => {
    if (event.key !== 'Escape' || root.classList.contains('hidden')) return;
    if (!viewer.hidden) closeViewer();
    else setOpen(false);
  });

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    get isOpen() {
      return !root.classList.contains('hidden');
    },
  };
}
