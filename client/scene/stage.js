import * as THREE from 'three/webgpu';
import { fog, uniform, exp, float, positionView, positionWorld } from 'three/tsl';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { WaterMesh } from 'three/addons/objects/WaterMesh.js';
import { byId } from '/shared/catalog/index.js';
import { sure } from '/shared/interpret.js';
import { Subject, setupLoader, prefetch } from './subject.js';
import {updateInteractions} from './interaction.js';
import {continuingParticipants, layoutSubjects} from './layout.js';
import { LIGHT_PRESETS, SHOT_PRESETS, SHOT_FLOOR, LENS_FOV, FOG_TINTS, GRADE_TINTS, blendPresets, blendColors, motionUniforms, createWeather } from './effects.js';
import { createPost } from './post.js';
import { createParticles } from './particles.js';
import { createHorizon } from './horizon.js';
import { createGround } from './ground.js';
import { createPlace, ROOM_MARGIN } from './place.js';
import { createIntro, INTRO_VIEW, CLOSE_VIEW } from './intro.js';

const damp = THREE.MathUtils.damp;
const STUDIO_BACKDROP = new THREE.Color(0x3b424b);
const SKYBOX = { height: 1.7, radius: 40 };
// Places are built from Jev's answers (place.js). Set to true to show the setting's
// photographed panorama instead, kept as a fallback.
const PHOTO_SETTINGS = false;
const PROP_LIGHTS = 4;
const SPOT_LUX = 3;
// Camera azimuth for each side (0 looks from +Z, the front); key-light azimuth relative to the camera.
const CAMERA_AZIMUTH = { front: .18, left: -Math.PI / 2, right: Math.PI / 2, behind: Math.PI, over_shoulder: Math.PI };
const LIGHT_AZIMUTH = { front: .45, side: Math.PI / 2, back: Math.PI, top: .64, unspecified: .64 };
// Camera steadiness: another subject becomes the main one only when it outranks the
// current one by MAIN_MARGIN; a framing change larger than CUT (share of the viewing
// distance, in one frame) is a cut, taken once the framing has held for SETTLE seconds;
// a new page's framing waits up to CAST_WAIT seconds for its cast to load.
const MAIN_MARGIN = .15, CUT = .12, SETTLE = .35, CAST_WAIT = 6;
// Background models stand in a ring around the sides and back of the stage, as seen from the camera's side.
const DRESSING_ROW = 16, DRESSING_ROW_GAP = 2.8;  // how many background models stand in each row; metres between rows
const DRESSING_ARC = [115, 245];  // degrees round from the camera's side
const GLINT = .2;  // water's sun glint per unit of key light
// An orbit turns this far round the scene (radians, about 70°), easing in and out like the push-in.
const ORBIT_ARC = 1.2;
const FAR_SIGHT = 3000, NEAR_SIGHT = 12;  // metres seen through clear air and through the densest fog
const MIST_HEIGHT = 1.2, MIST = .006;
// The reader can fly the camera: arrows or WASD move along the ground, Space or E rises,
// Shift or Q sinks (FLY_SPEED m/s, faster the higher it flies), never below FLY_CLEARANCE.
const FLY_KEYS = { forward: ['ArrowUp', 'KeyW'], back: ['ArrowDown', 'KeyS'], left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], up: ['Space', 'KeyE'], down: ['ShiftLeft', 'ShiftRight', 'KeyQ'] };
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const FLY_SPEED = 4, FLY_CLEARANCE = .3;
// Resolution follows the frame rate: while frames take longer than SLOW_FRAME seconds it
// steps down toward one pixel per screen point, and back up (to at most 2) once they are
// quicker than FAST_FRAME. A step up waits RAISE_WAIT seconds after a step down.
const SLOW_FRAME = 1 / 45, FAST_FRAME = 1 / 58, RESOLUTION_STEP = .25, RESOLUTION_WAIT = 1.5, RAISE_WAIT = 10;  // ground mist: how high it lies; its density at full mist (half-hides the ground 20 m off)
// The circular mean of the camera side answers (0 looks from +Z, the front).
function sideAzimuth(sides) {
  let x = 0, z = 0;
  for (const [side, w] of Object.entries(sides)) { x += w * Math.sin(CAMERA_AZIMUTH[side]); z += w * Math.cos(CAMERA_AZIMUTH[side]); }
  return Math.atan2(x, z);
}

/*
 * The live scene. apply(plan) sets targets from interpret(); every frame the
 * lights, fog, weather, sky, ground, particles, subjects and camera ease toward
 * those targets, and the finishing effects draw the frame.
 */
export async function createStage(canvas) {
  // three.js's WebGPU renderer (WebGL 2 where the browser has no WebGPU).
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  await renderer.init();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  setupLoader(renderer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, .05, 3000);
  camera.position.set(0, 1.6, 7);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * .52;
  orbit.target.set(0, .9, 0);
  // A view the reader moves with the mouse (position, aim and lens) stays until a different page is shown.
  // Until the reader asks for the automatic camera back (`followCamera`).
  let shown = null, held = null, onHold = () => {};
  const hold = next => { if (!held !== !next) onHold(!!next); held = next; };
  orbit.addEventListener('start', () => hold(shown ?? {}));
  // Keys fly the camera while no text box has focus (click the scene to leave the page's text).
  const keys = new Set(), flying = Object.values(FLY_KEYS).flat();
  const typing = event => event.target.closest?.('input, textarea, select, [contenteditable]') || event.metaKey || event.ctrlKey || event.altKey;
  addEventListener('keydown', event => {
    if (!flying.includes(event.code) || typing(event)) return;
    keys.add(event.code);
    event.preventDefault();
  });
  addEventListener('keyup', event => keys.delete(event.code));
  addEventListener('blur', () => keys.clear());
  const ahead = new THREE.Vector3(), across = new THREE.Vector3(), step = new THREE.Vector3();
  function fly(dt) {
    const pressed = name => FLY_KEYS[name].some(code => keys.has(code)) ? 1 : 0;
    camera.getWorldDirection(ahead).setY(0).normalize();
    across.crossVectors(ahead, camera.up).normalize();
    step.copy(ahead).multiplyScalar(pressed('forward') - pressed('back')).addScaledVector(across, pressed('right') - pressed('left'));
    step.y = pressed('up') - pressed('down');
    if (!step.lengthSq()) return;
    hold(shown ?? {});
    const above = camera.position.y - place.heightAt(camera.position.x, camera.position.z);
    step.normalize().multiplyScalar(FLY_SPEED * Math.max(1, above / 5) * dt);
    camera.position.add(step);
    orbit.target.add(step);
    const floor = place.heightAt(camera.position.x, camera.position.z) + FLY_CLEARANCE;
    if (camera.position.y < floor) { orbit.target.y += floor - camera.position.y; camera.position.y = floor; }
  }
  const post = createPost(renderer, scene, camera);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environment = studio;
  scene.background = STUDIO_BACKDROP.clone();
  // One fog over everything: haze that thickens with distance (light haze lets far
  // mountains show faintly; dense fog hides the stage's edge), plus mist lying low
  // over the ground.
  const air = { color: uniform(new THREE.Color(0xc9d3dc)), haze: uniform(0), mist: uniform(0) };
  const haze = exp(positionView.z.mul(air.haze)).oneMinus();
  // The mist is at most MIST_HEIGHT deep over any ground, the land below the stage included
  // (three.js's exponentialHeightFogFactor, measured from the point rather than from y = 0).
  const misty = float(MIST_HEIGHT).sub(positionWorld.y).clamp(0, MIST_HEIGHT).mul(positionView.z.negate());
  scene.fogNode = fog(air.color, haze.max(exp(air.mist.mul(air.mist).mul(misty).mul(misty).negate()).oneMinus()));

  // Lights: the sun (key), sky fill, a rim light from behind, a spotlight for the
  // main subject, and a fixed pool of point lights for switched-on props (a fixed
  // count, because adding lights recompiles every material); the first, the
  // brightest prop's, casts shadows too.
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = .02;
  const fill = new THREE.HemisphereLight(0xdde8ff, 0x3a3328, .4);
  const rim = new THREE.DirectionalLight(0xffffff, 0);
  const spot = new THREE.SpotLight(0xfff4e0, 0, 14, .32, .6, 1.5);
  const propLights = Array.from({ length: PROP_LIGHTS }, () => new THREE.PointLight(0xffffff, 0, 7, 2));
  propLights[0].shadow.mapSize.set(1024, 1024);
  propLights[0].shadow.normalBias = .02;
  scene.add(key, key.target, fill, rim, rim.target, spot, spot.target, ...propLights);
  // Shadow catcher for when there is no built ground: draws only shadows and writes no depth.
  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: .32, depthWrite: false }));
  shadowCatcher.rotation.x = -Math.PI / 2;
  shadowCatcher.position.y = .001;
  shadowCatcher.receiveShadow = true;
  scene.add(shadowCatcher);
  const weather = createWeather();
  scene.add(...weather.objects);
  const intro = createIntro(scene);
  const particles = createParticles(scene);
  const horizon = createHorizon(scene);
  const ground = createGround(scene);
  const place = createPlace(scene, pmrem, { camera, sun: key, water: ground, renderer });

  // Settings shown as themselves: a photographed panorama projected onto the ground, or open water (under the built place's sky).
  const hdr = new HDRLoader();
  const settingCache = new Map();
  function loadSetting(id) {
    if (!settingCache.has(id)) settingCache.set(id, (async () => {
      const def = byId.get(id);
      if (def.water) return createOcean();
      const texture = await hdr.loadAsync('/assets/hdri/' + def.hdri + '.hdr');
      texture.mapping = THREE.EquirectangularReflectionMapping;
      const skybox = new GroundedSkybox(texture, SKYBOX.height, def.radius ?? SKYBOX.radius, 96);
      skybox.position.y = SKYBOX.height - .01;
      skybox.material.transparent = true;
      skybox.renderOrder = -1;
      return { id, texture, skybox, root: skybox, environment: texture, opacity: 0, radius: def.radius ?? SKYBOX.radius };
    })().catch(error => { settingCache.delete(id); throw error; }));
    return settingCache.get(id);
  }
  let ocean;
  async function createOcean() {
    const normals = await new THREE.TextureLoader().loadAsync('/assets/textures/waternormals.jpg');
    normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
    const water = new WaterMesh(new THREE.PlaneGeometry(2000, 2000), {
      waterNormals: normals, sunDirection: new THREE.Vector3(0, 1, 0),
      sunColor: 0xffffff, waterColor: 0x0b3a4a, distortionScale: 3,
    });
    water.rotation.x = -Math.PI / 2;
    ocean = { id: 'open_water', water, root: water, opacity: 0 };
    return ocean;
  }
  let setting = null, fadingOut = [], wantedSetting = null;
  async function showSetting(id) {
    wantedSetting = id;
    if ((setting?.id ?? null) === id) return;
    const next = id ? await loadSetting(id) : null;
    if (wantedSetting !== id) return;
    if (setting) fadingOut.push(setting);
    setting = next;
    if (next) { next.opacity = 0; scene.add(next.root); fadingOut = fadingOut.filter(s => s !== next); }
  }

  // Targets set by apply(); `now` eases toward them.
  const light = blendPresets(LIGHT_PRESETS, { daylight: 1 });
  const target = { light, fogColor: light.fogColor.clone(), grade: new THREE.Color(1, 1, 1), fov: 38 };
  const now = { ...blendPresets(LIGHT_PRESETS, { daylight: 1 }), grade: new THREE.Color(1, 1, 1), fov: 38, tilt: 0, spot: 0, rim: 0, glow: 0, vignette: 0, flash: 0, wind: .1, rain: 0, snow: 0, hail: 0, fog: 0, mist: 0 };
  const subjects = new Map();
  const stage = { pathLength: 6, circleRadius: 4, extent: 4 };
  let plan = null, order = [], anchors = new Set();
  // A fitted interaction rig replaces the catalog copies of its participants.
  let workRoot = null, workAnchor = null, workTick = () => {};
  const workHidden = new Set();
  function syncWork() {
    for (const [id, subject] of subjects) if (subject?.root) subject.root.visible = !workHidden.has(id);
    const anchor = workAnchor && subjects.get(workAnchor);
    // The rig stands in for its anchor (the seat sat on), so it goes and turns where that would.
    if (workRoot && anchor?.home) { workRoot.position.set(anchor.state.x, anchor.state.y, anchor.state.z); workRoot.rotation.y = anchor.state.yaw; }
  }

  // Loads a subject (or a new form of one on stage, which then replaces the old
  // form as it shrinks away). `loading` stops a second load of the same thing.
  // Who stands aside rather than doing an interaction that failed (see standAside), and beside what.
  let aside = null;
  function asideOf(subjectPlan) {
    if (!aside?.ids.includes(subjectPlan.id) || subjectPlan.id === aside.target || !plan?.subjects.some(s => s.id === aside.target)) return subjectPlan;
    const clips = Object.fromEntries(Object.keys(subjectPlan.clips ?? {}).map(name => [name, name === 'idle' ? 1 : 0]));
    const { on, ...rest } = subjectPlan;
    return { ...rest, clips, by: { target: aside.target, side: 'right', toward: false }, faces: undefined, travel: 0 };
  }
  const retiring = [], loading = new Set();
  async function addSubject(subjectPlan) {
    const def = byId.get(subjectPlan.id), key = def.id + ':' + (subjectPlan.form ?? '');
    if (loading.has(key)) return;
    loading.add(key);
    const previous = subjects.get(def.id);
    if (!previous) subjects.set(def.id, null);
    try {
      const subject = await Subject.create(def, subjectPlan.form);
      const current = plan?.subjects.find(s => s.id === def.id);
      if (!current || (current.form ?? null) !== (subjectPlan.form ?? null)) { subject.dispose(); if (!subjects.get(def.id)) subjects.delete(def.id); return; }
      const old = subjects.get(def.id);
      if (old) { old.leaving = true; retiring.push(old); subject.state.scale = old.state.scale; subject.home.copy(old.home); }
      subject.setPlan(asideOf(current));
      subjects.set(def.id, subject);
      subject.root.visible = !workHidden.has(def.id);
      scene.add(subject.root);
      layout();
    } catch (error) {
      if (!subjects.get(def.id)) subjects.delete(def.id);
      console.error('Could not load', def.id, error);
    } finally { loading.delete(key); }
  }

  // Background models Jev chose for the place, spread over the spots around the stage.
  // The ring turns with the camera side so the background stays behind the subjects.
  const dressing = [], backdrop = new THREE.Group();
  scene.add(backdrop);
  let dressingKey = null;
  // Outdoors, rows round the back; indoors, against the walls (a square room, so the
  // wall is furthest at the corners), each model clear of it by its own half-size.
  const dressingReach = subject => {
    const half = Math.max(subject.size.x, subject.size.z) / 2, { angle, layer, wall } = subject.ring;
    if (!wall) return stage.extent + 3 + layer * DRESSING_ROW_GAP + half;
    return (stage.extent + ROOM_MARGIN) / Math.max(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))) - half;
  };
  function dress(picks, side, indoor) {
    // Each pick's copies, spread round the ring in turn so the same model does not bunch up.
    const counts = picks.map(p => p.count);
    const key = picks.map((p, i) => p.id + ':' + p.form + '×' + counts[i]).join(',') + (indoor ? ' indoors' : '');
    if (key === dressingKey) return;
    dressingKey = key;
    backdrop.rotation.y = side;
    for (const old of dressing.splice(0)) { old.leaving = true; retiring.push(old); }
    const spots = [];
    while (counts.some(c => c > 0)) picks.forEach((pick, i) => { if (counts[i]-- > 0) spots.push(pick); });
    const rowSize = indoor ? spots.length : Math.min(DRESSING_ROW, spots.length);
    spots.forEach(({ id, form }, i) => {
      const def = byId.get(id);
      Subject.create(def, def.forms ? form ?? Object.keys(def.forms)[0] : undefined, i).then(subject => {
        if (dressingKey !== key) return subject.dispose();
        // Rows round the back from right to left, each row further out and shifted half a
        // step so the rows fill each other's gaps; each model stands clear of the cast by
        // its own half-width, so large ones sit further back.
        const row = Math.floor(i / rowSize), along = rowSize > 1 ? (i % rowSize + (row % 2) * .5) / (rowSize - 1) : .5;
        const ring = subject.ring = { angle: THREE.MathUtils.degToRad(THREE.MathUtils.lerp(DRESSING_ARC[0], DRESSING_ARC[1], along)), layer: row, wall: indoor };
        const reach = dressingReach(subject);
        subject.state.x = Math.sin(ring.angle) * reach;
        subject.state.z = Math.cos(ring.angle) * reach;
        // Against a wall it faces into the room; out in the open, any way.
        subject.heading = indoor ? ring.angle + Math.PI : i * 2.1;
        subject.setPlan({ count: 1, scale: 1, pace: 1, clips: {}, travel: 0, presence: 0, facing: { yaw: 0, weight: 0 }, side: { value: 0, weight: 0 }, depth: { value: 0, weight: 0 } });
        backdrop.add(subject.root);
        dressing.push(subject);
      }).catch(error => console.warn('Could not load background model', id, error.message));
    });
  }

  // `page` identifies what is shown ({ story, index }); the reader's view holds while it stays the same.
  function apply(next, page = null) {
    // A saved page may name models the catalog no longer has; they are left out.
    next = { ...next, subjects: next.subjects.filter(s => byId.has(s.id)), dressing: (next.dressing ?? []).filter(d => byId.has(d.id)) };
    const samePage = shown?.story === page?.story && shown?.index === page?.index;
    if (!samePage) for (const subject of subjects.values()) if (subject) subject.interaction = null;
    anchors = samePage ? continuingParticipants(subjects, next) : new Set();
    plan = next;
    shown = page;
    aside = null;
    if (held && (held.story !== page?.story || held.index !== page?.index)) hold(null);
    showSetting(PHOTO_SETTINGS || byId.get(next.setting)?.water ? next.setting : null);
    dress(next.dressing, sideAzimuth(next.camera.side), (next.build?.indoor ?? 0) > .5);
    target.light = blendPresets(LIGHT_PRESETS, next.lighting.mood);
    target.grade = blendColors(GRADE_TINTS, next.look.grade);
    const natural = next.fog.color.natural ?? 1;
    target.fogColor = target.light.fogColor.clone().multiplyScalar(natural);
    for (const [name, hex] of Object.entries(FOG_TINTS)) target.fogColor.add(new THREE.Color(hex).multiplyScalar(next.fog.color[name] ?? 0));
    // Lens: the score (0–1) steps through the field-of-view table.
    const lens = next.camera.lens * (LENS_FOV.length - 1), low = Math.floor(lens);
    target.fov = THREE.MathUtils.lerp(LENS_FOV[low], LENS_FOV[Math.min(low + 1, LENS_FOV.length - 1)], lens - low);
    const move = Object.entries(next.camera.move).sort((a, b) => b[1] - a[1])[0][0];
    if (move !== target.move) { target.move = move; moveStarted = clock.getElapsed(); }
    castFrom = clock.getElapsed();
    order = next.subjects.map(s => s.id);
    for (const subjectPlan of next.subjects) {
      const subject = subjects.get(subjectPlan.id);
      if (subject === undefined) addSubject(subjectPlan);
      else if (subject) {
        subject.leaving = false;
        subject.setPlan(subjectPlan);
        if (subject.def.forms && subjectPlan.form !== subject.form) addSubject(subjectPlan);
      }
    }
    for (const [id, subject] of subjects) if (subject && !order.includes(id)) subject.leaving = true;
    layout();
  }

  function layout() {
    layoutSubjects(subjects, order, stage, {room: setting?.skybox ? setting.radius * 1.1 : 16, anchors});
    stage.extent = Math.max(4, ...[...subjects.values()].filter(s => s && !s.leaving).map(s => s.home.length() + Math.max(s.footprint.width, s.footprint.depth) / 2 + (s.def.travel === 'line' && !s.interaction ? (s.layoutPathLength ?? stage.pathLength) / 2 : 0)));
  }

  // Camera: fit the subjects' layout box, blended across Jev's shot distribution,
  // seen from the chosen side, then moved (follow, push in, orbit…) over time.
  // right/bottom: pixels covered by the readings panel and the composer.
  const view = { width: 1, height: 1, right: 0, bottom: 0 };
  function offsetView() {
    camera.aspect = view.width / Math.max(1, view.height);
    camera.setViewOffset(view.width, view.height, view.right / 2, view.bottom / 2, view.width, view.height);
    camera.updateProjectionMatrix();
  }
  const goal = { position: new THREE.Vector3(0, 1.6, 7), target: new THREE.Vector3(0, .9, 0), azimuth: .18, side: .18, main: null, shoulder: null };
  let moveStarted = 0, easeUntil = 0, castFrom = 0;
  // The last frame's framing, and when a pending cut is taken (0 for none).
  const cut = { position: new THREE.Vector3(), target: new THREE.Vector3(), at: 0 };
  const boxOf = s => {
    const p = s.footprint;
    return s.def.travel === 'circle'
      ? new THREE.Box3(new THREE.Vector3(-stage.circleRadius * .5, 0, -stage.circleRadius * .5), new THREE.Vector3(stage.circleRadius * .5, s.elevation + p.height + .5, stage.circleRadius * .5))
      : new THREE.Box3(new THREE.Vector3(s.home.x - p.width / 2, s.elevation + s.home.y, s.home.z - p.depth / 2), new THREE.Vector3(s.home.x + p.width / 2, p.height + s.home.y, s.home.z + p.depth / 2));
  };
  // Where a subject is drawn: inside the fitted rig when the rig stands in for it,
  // otherwise its laid-out footprint. Null when the rig draws it as part of another
  // (a held tool).
  const drawnBox = s => {
    if (!workHidden.has(s.def.id)) return boxOf(s);
    let part = null;
    workRoot?.traverse(node => { if (!part && node.userData.subjectId === s.def.id) part = node; });
    const box = part && new THREE.Box3().setFromObject(part);
    return box && !box.isEmpty() && Number.isFinite(box.min.x) ? box : null;
  };
  function frame(time) {
    const cam = plan?.camera ?? { shot: { medium: 1 }, side: { front: 1 }, move: { still: 1 } };
    // Circling flyers pass through the shot, so they are framed only when nothing is grounded.
    const all = [...subjects.values()].filter(s => s && !s.leaving);
    const grounded = all.filter(s => s.def.travel !== 'circle');
    const live = grounded.length ? grounded : all;
    // The main subject: the one the story is about; presence only breaks ties. The
    // current one stays until another clearly outranks it.
    const rank = s => (s.plan.focus ?? 0) + .1 * s.plan.presence;
    const ranked = [...live].sort((a, b) => rank(b) - rank(a));
    if (goal.main && ranked.includes(goal.main) && rank(ranked[0]) < rank(goal.main) + MAIN_MARGIN) ranked.splice(0, 0, ...ranked.splice(ranked.indexOf(goal.main), 1));
    const main = ranked[0] ?? null;
    const box = new THREE.Box3(), focus = (main && drawnBox(main)) ?? new THREE.Box3();
    for (const s of live) {
      const b = drawnBox(s);
      if (!b) continue;
      // Keep part of a traveller's path in view so it runs through the frame, not out of it
      // (a rig plays its own motion in place).
      if (s.def.travel === 'line' && !workHidden.has(s.def.id)) b.expandByVector(new THREE.Vector3(Math.abs(Math.sin(s.heading)), 0, Math.abs(Math.cos(s.heading))).multiplyScalar(stage.pathLength * .45 * s.state.travel));
      box.union(b);
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-1.5, 0, -1), new THREE.Vector3(1.5, 1.8, 1));
    if (focus.isEmpty()) focus.copy(box);

    // A move plays only as far as Jev is sure of it; otherwise the camera holds still.
    const t = time - moveStarted, ease = THREE.MathUtils.smoothstep(t, 0, 12);
    const m = Object.fromEntries(Object.entries(cam.move).map(([name, w]) => [name, sure(w)]));
    // Side: the circular mean of the side answers, then orbit and pan turn it over time.
    goal.side = sideAzimuth(cam.side);
    const azimuth = goal.side + (m.orbit ?? 0) * ORBIT_ARC * ease + (m.pan ?? 0) * .4 * Math.sin(t * .2);
    const reach = 1 + (m.push_in ?? 0) * (THREE.MathUtils.lerp(1.2, .7, ease) - 1) + (m.pull_back ?? 0) * (THREE.MathUtils.lerp(.75, 1.35, ease) - 1);

    const aspect = (view.width - view.right) / Math.max(1, view.height - view.bottom), tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    goal.position.set(0, 0, 0); goal.target.set(0, 0, 0);
    let total = 0;
    for (const [name, w] of Object.entries(cam.shot)) {
      if (w < .01) continue;
      const preset = SHOT_PRESETS[name], b = preset.focus ? focus : box;
      const size = b.getSize(new THREE.Vector3()), center = b.getCenter(new THREE.Vector3());
      const visible = 1 - view.bottom / Math.max(1, view.height);
      const fit = Math.max(size.y / 2 / (tan * visible), size.x / 2 / (tan * aspect * visible), .3) * 1.3 + size.z / 2;
      let distance = fit * preset.distance * reach;
      const look = new THREE.Vector3(center.x, b.min.y + size.y * preset.aim, center.z);
      // Keep the main subject large enough: when the whole stage would leave it too
      // small, come closer and turn toward it.
      if (preset.subject && main) {
        const own = focus.getSize(new THREE.Vector3()), near = (own.y / (2 * tan * visible * preset.subject) + own.z / 2) * reach;
        if (near < distance) {
          look.lerp(focus.getCenter(new THREE.Vector3()).setY(focus.min.y + own.y * preset.aim), 1 - near / distance);
          distance = near;
        }
      }
      const elevation = THREE.MathUtils.degToRad(preset.elevation);
      const position = look.clone().add(new THREE.Vector3(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(distance));
      // A photographed setting is projected from roughly head height, so keep the
      // camera near that height or the ground projection smears.
      position.y = THREE.MathUtils.clamp(position.y, place.heightAt(position.x, position.z) + (preset.floor ?? SHOT_FLOOR), setting?.skybox ? Math.max(SKYBOX.height + 1.2, look.y + .5) : Infinity);
      // ...and inside the projected room or landscape.
      if (setting?.skybox) position.setLength(Math.min(position.length(), setting.radius * .8));
      goal.position.addScaledVector(position, w); goal.target.addScaledVector(look, w); total += w;
    }
    goal.position.divideScalar(total || 1); goal.target.divideScalar(total || 1);

    // Over the shoulder: from just behind a second character, looking at the main one.
    const shoulder = cam.side.over_shoulder ?? 0;
    const other = shoulder > .01 && ranked.length > 1 ? drawnBox(ranked[1]) : null;
    goal.shoulder = other ? ranked[1] : null;
    if (goal.shoulder) {
      const at = other.getCenter(new THREE.Vector3()), to = focus.getCenter(new THREE.Vector3());
      const away = at.clone().sub(to).setY(0).normalize(), across = new THREE.Vector3(-away.z, 0, away.x);
      const position = at.clone().addScaledVector(away, 1.8 + other.getSize(new THREE.Vector3()).z / 2).addScaledVector(across, .9).setY(other.max.y);
      goal.position.lerp(position, shoulder);
      goal.target.lerp(to.setY(focus.min.y + focus.getSize(new THREE.Vector3()).y * .6), shoulder);
    }
    // Follow: aim at where the main subject actually is as it travels (a rig plays in place).
    const follow = m.follow ?? 0;
    if (follow > .01 && main?.instances[0] && !workHidden.has(main.def.id)) {
      const shift = main.instances[0].pivot.position.clone().setY(0).sub(main.home.clone().setY(0)).multiplyScalar(follow);
      goal.position.add(shift); goal.target.add(shift);
    }
    // Handheld: a small wandering shake.
    const shake = (m.handheld ?? 0) * .06;
    goal.position.add(new THREE.Vector3(Math.sin(time * 1.7) + Math.sin(time * 3.1), Math.sin(time * 2.3), Math.cos(time * 1.9)).multiplyScalar(shake));
    // The start screen frames its floating book, stepping back on narrow screens so it keeps about 2 m of width in view.
    // While writing the first page it moves in close on the pages, and stays there while diving through them.
    const close = intro.close;
    if (intro.active || close > 0) {
      const visibleWidth = 2 * INTRO_VIEW.position.distanceTo(INTRO_VIEW.target) * tan * (view.width - view.right) / Math.max(1, view.height);
      goal.target.copy(INTRO_VIEW.target).lerp(CLOSE_VIEW.target, close);
      goal.position.copy(INTRO_VIEW.position).sub(INTRO_VIEW.target).multiplyScalar(Math.max(1, 2 / visibleWidth)).add(INTRO_VIEW.target)
        .lerp(CLOSE_VIEW.position, close);
    }
    goal.azimuth = azimuth;
    goal.main = main;
    return box;
  }

  new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    view.width = width; view.height = height;
    renderer.setSize(width, height, false);
    post.setSize(width, height);
    offsetView();
  }).observe(canvas);

  // Gives each of the brightest light-giving subjects a pool light; the rest only glow.
  // The brightest casts shadows, starting just outside its own glowing part (a light
  // inside a flame or bulb would otherwise be shadowed by it).
  function lightProps(sources) {
    const lit = sources.filter(s => s.light > .01).sort((a, b) => b.light - a.light);
    propLights.forEach((light, i) => {
      const source = lit[i];
      light.intensity = source ? 6 * source.light * source.flicker : 0;
      if (i === 0 && light.castShadow !== !!source) light.castShadow = !!source;
      if (!source) return;
      light.position.copy(source.position);
      light.color.copy(source.color);
      if (i === 0 && Math.abs(light.shadow.camera.near - Math.max(.05, source.radius)) > 1e-3) {
        light.shadow.camera.near = Math.max(.05, source.radius);
        light.shadow.camera.updateProjectionMatrix();
      }
    });
  }

  // Lightning: bright flashes at random intervals while the answer is yes.
  let nextFlash = 0;
  function lightning(dt, time, amount) {
    if (amount > .05 && time > nextFlash) {
      now.flash = 1;
      nextFlash = time + .15 + (Math.random() < .4 ? 0 : 2 + Math.random() * 6 / amount);
    }
    now.flash = damp(now.flash, 0, 9, dt);
  }

  const sharpest = Math.min(devicePixelRatio, 2), pace = { frame: 1 / 60, changed: 0, lowered: -Infinity };
  function adaptResolution(dt, time) {
    pace.frame += (dt - pace.frame) * .05;
    if (time - pace.changed < RESOLUTION_WAIT) return;
    const ratio = renderer.getPixelRatio();
    let next = ratio;
    if (pace.frame > SLOW_FRAME) next = Math.max(1, ratio - RESOLUTION_STEP);
    else if (pace.frame < FAST_FRAME && time - pace.lowered > RAISE_WAIT) next = Math.min(sharpest, ratio + RESOLUTION_STEP);
    if (next === ratio) return;
    if (next < ratio) pace.lowered = time;
    pace.changed = time;
    renderer.setPixelRatio(next);
  }

  const clock = new THREE.Timer();
  clock.connect(document);
  const white = new THREE.Color(1, 1, 1), tint = new THREE.Color(), glint = new THREE.Color();
  renderer.setAnimationLoop(() => {
    if (place.baking) return;
    clock.update();
    const dt = Math.min(clock.getDelta(), .1), time = clock.getElapsed();
    adaptResolution(dt, time);
    const p = plan;
    for (const field of ['keyIntensity', 'elevation', 'fill', 'exposure', 'environment', 'skyElevation', 'turbidity']) now[field] = damp(now[field], target.light[field], 2.5, dt);
    for (const field of ['key', 'tint']) now[field].lerp(target.light[field], 1 - Math.exp(-2.5 * dt));
    now.fogColor.lerp(target.fogColor, 1 - Math.exp(-2.5 * dt));
    now.grade.lerp(target.grade, 1 - Math.exp(-2.5 * dt));
    for (const [field, value] of Object.entries({ rim: p?.lighting.rim ?? 0, glow: p?.look.glow ?? 0, vignette: p?.look.vignette ?? 0 })) now[field] = damp(now[field], value, 2.5, dt);
    const weatherNow = { wind: p?.wind ?? .1, rain: p?.precipitation.rain ?? 0, snow: p?.precipitation.snow ?? 0, hail: p?.precipitation.hail ?? 0, fog: p?.fog.density ?? 0, mist: p?.fog.ground ?? 0 };
    for (const [field, value] of Object.entries(weatherNow)) now[field] = damp(now[field], value, 2, dt);
    now.fov = damp(now.fov, target.fov, 2, dt);
    now.tilt = damp(now.tilt, p?.camera.tilt ?? 0, 2, dt);
    now.spot = damp(now.spot, p?.lighting.spotlight ?? 0, 3, dt);
    lightning(dt, time, p?.precipitation.lightning ?? 0);
    // Gusts: the wind rises and falls, more strongly the windier it is.
    const gust = 1 + now.wind * Math.max(0, Math.sin(time * .43) * Math.sin(time * 1.3 + 1)) * 1.5;
    motionUniforms.uTime.value = time;
    motionUniforms.uWind.value = .08 + now.wind * 1.4 * gust;

    updateInteractions(subjects, dt, stage);
    workTick(dt);
    syncWork();
    const stageBox = frame(time);
    const center = stageBox.getCenter(new THREE.Vector3()), size = Math.max(8, stageBox.getSize(new THREE.Vector3()).length());

    // Key light: its height from the mood, its direction relative to the camera.
    let lx = 0, lz = 0;
    const direction = p?.lighting.direction ?? { front: 1 };
    for (const [name, w] of Object.entries(direction)) { lx += w * Math.sin(LIGHT_AZIMUTH[name]); lz += w * Math.cos(LIGHT_AZIMUTH[name]); }
    const lightAzimuth = goal.azimuth + Math.atan2(lx, lz);
    const elevation = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(now.elevation, 80, direction.top ?? 0));
    const sun = new THREE.Vector3(Math.sin(lightAzimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(lightAzimuth) * Math.cos(elevation));
    key.position.copy(center).addScaledVector(sun, size);
    key.target.position.copy(center);
    Object.assign(key.shadow.camera, { left: -size * .6, right: size * .6, top: size * .6, bottom: -size * .6, near: .1, far: size * 3 });
    key.shadow.camera.updateProjectionMatrix();
    const dim = 1 - .75 * now.spot;
    key.color.copy(now.key);
    key.intensity = now.keyIntensity * dim + now.flash * 8;
    fill.intensity = now.fill * dim + now.flash;
    rim.color.copy(now.key);
    rim.intensity = now.rim * 1.5 * now.keyIntensity * dim;
    rim.position.copy(center).add(new THREE.Vector3(-Math.sin(goal.azimuth), .45, -Math.cos(goal.azimuth)).multiplyScalar(size));
    rim.target.position.copy(center);
    const focusBox = goal.main && drawnBox(goal.main);
    if (focusBox) {
      const top = focusBox.getCenter(new THREE.Vector3());
      spot.target.position.copy(top);
      spot.position.copy(top).add(new THREE.Vector3(Math.sin(goal.azimuth) * 2, focusBox.max.y + 4, Math.cos(goal.azimuth) * 2));
    }
    // As bright at the subject as a daylight key light, however high the spot hangs.
    spot.intensity = now.spot * SPOT_LUX * spot.position.distanceTo(spot.target.position) ** spot.decay;
    renderer.toneMappingExposure = now.exposure + now.flash * .5;
    scene.environmentIntensity = now.environment * (1 - .6 * now.spot);
    air.color.value.copy(now.fogColor);
    // Seen to about 3 km in clear air, 12 m in the densest fog.
    air.haze.value = 3 / (FAR_SIGHT * (NEAR_SIGHT / FAR_SIGHT) ** (now.fog ** 2));
    air.mist.value = MIST * now.mist;

    // The place: built from the answers (sky, ground, walls), unless a photo panorama is shown.
    // The sky's sun sits at the light preset's sky height, in the key light's direction.
    tint.copy(white).lerp(now.tint, .7).multiplyScalar(1 + now.flash);
    const skyElevation = THREE.MathUtils.degToRad(now.skyElevation);
    const skySun = new THREE.Vector3(Math.sin(lightAzimuth) * Math.cos(skyElevation), Math.sin(skyElevation), Math.cos(lightAzimuth) * Math.cos(skyElevation));
    // Water glints in the key light's colour and strength.
    glint.copy(now.key).multiplyScalar(now.keyIntensity * GLINT);
    const shown = intro.weight < .5 && p?.setting && !setting?.skybox;
    const built = place.update(dt, {
      build: shown ? p.build ?? { indoor: 0, surface: { grass: 1 }, walls: { plaster: 1 }, hills: 0 } : null, ocean: shown && setting === ocean,
      ground: { snow: p?.ground.snow ?? 0, puddles: p?.ground.puddles ?? 0, mountains: p?.ground.mountains ?? 0 }, clouds: p?.sky.clouds ?? 0, wind: now.wind,
      sun: skySun, turbidity: now.turbidity, side: backdrop.rotation.y, extent: stage.extent,
    });
    if (setting) {
      setting.opacity = damp(setting.opacity, 1, 3, dt);
      if (setting.skybox) { setting.skybox.material.opacity = setting.opacity; setting.skybox.material.color.copy(tint); }
      if (setting === ocean) {
        ocean.water.sunDirection.value.copy(skySun);
        ocean.water.sunColor.value.copy(glint);
        ocean.water.distortionScale.value = .6 + now.wind * 7;
      }
    }
    scene.environment = built.environment ?? (setting?.skybox && setting.opacity > .5 ? setting.environment : studio);
    const outdoors = built.environment && !built.background;
    scene.background = outdoors || (setting?.skybox && setting.opacity > .99) ? null : (built.background ?? STUDIO_BACKDROP).clone().multiply(tint);
    // The start screen's sky sits in front of the backdrop; the floating book casts no ground shadow.
    intro.update(dt, time, camera, view, scene.background ?? STUDIO_BACKDROP);
    shadowCatcher.visible = !shown && intro.weight < .5;
    for (const old of fadingOut) {
      old.opacity = damp(old.opacity, 0, 4, dt);
      if (old.skybox) old.skybox.material.opacity = old.opacity;
      if (old.opacity < .01) old.root.removeFromParent();
    }
    fadingOut = fadingOut.filter(old => old.opacity >= .01);

    const sources = [];
    for (const [id, subject] of subjects) {
      if (!subject) continue;
      subject.update(dt, time, stage);
      sources.push(...subject.sources());
      if (subject.gone) { subject.dispose(); subjects.delete(id); layout(); }
    }
    // A later change of camera side turns the background round slowly, the shortest way.
    const turn = Math.atan2(Math.sin(goal.side - backdrop.rotation.y), Math.cos(goal.side - backdrop.rotation.y));
    backdrop.rotation.y += turn * (1 - Math.exp(-.8 * dt));
    for (const subject of dressing) {
      const reach = dressingReach(subject);
      subject.home.set(Math.sin(subject.ring.angle) * reach, 0, Math.cos(subject.ring.angle) * reach);
      // Past the level stage it stands on the land where it is (the backdrop turns with the camera side).
      const at = subject.home.clone().applyAxisAngle(AXIS_Y, backdrop.rotation.y);
      subject.root.position.y = place.heightAt(at.x, at.z);
      subject.update(dt, time, stage);
    }
    // Anything standing between the camera and the main subject turns see-through
    // (except the shoulder an over-the-shoulder shot looks past), and anything the
    // camera is inside disappears.
    if (goal.main?.instances.length) {
      // Rays to the middle and near the top of each of its first few copies.
      const points = goal.main.instances.slice(0, 3).flatMap(instance => {
        const own = goal.main.instanceBox(instance), middle = own.getCenter(new THREE.Vector3());
        return own.isEmpty() ? [] : [middle, middle.clone().setY(own.max.y * .9)];
      });
      const rays = points.map(point => [new THREE.Ray(camera.position, point.clone().sub(camera.position).normalize()), camera.position.distanceTo(point), point]);
      const hit = new THREE.Vector3(), bounds = new THREE.Box3();
      for (const subject of [...subjects.values(), ...dressing]) {
        if (!subject || subject === goal.main) continue;
        subject.updateFade(subject.instances.map(instance => {
          subject.instanceBox(instance, bounds);
          if (bounds.isEmpty()) return 0;
          if (bounds.containsPoint(camera.position)) return 1;
          return subject !== goal.shoulder && rays.some(([ray, far, point]) => !bounds.containsPoint(point) && ray.intersectBox(bounds, hit) && camera.position.distanceTo(hit) < far) ? .8 : 0;
        }), dt);
      }
    }
    for (const old of [...retiring]) {
      old.update(dt, time, stage);
      if (old.gone) { old.dispose(); retiring.splice(retiring.indexOf(old), 1); }
    }
    lightProps(sources);

    // Around the stage: weather, sky and distant land, ground cover, particles.
    const floor = new THREE.Vector3(orbit.target.x, 0, orbit.target.z);
    weather.update(orbit.target, now, dt);
    horizon.update(dt, {
      sky: p?.sky ?? { moon: {}, rainbow: 0 }, view: goal.azimuth, camera,
      distance: Math.min((setting?.radius ?? SKYBOX.radius) * .85, 34), skyline: p?.skyline ?? 3,
    });
    ground.update(dt, { water: p?.ground.water ?? {}, current: p?.ground.current ?? .5, center: floor, sun, glint, wind: now.wind, show: setting !== ocean, side: backdrop.rotation.y, extent: stage.extent });
    const wanted = Object.entries(p?.particles ?? {}).map(([effect, amount]) => ({ key: effect, effect, amount, position: floor }));
    for (const effect of ['stars', 'shootingStars']) wanted.push({ key: effect, effect, amount: p?.sky[effect] ?? 0, position: floor });
    for (const source of sources) for (const { effect, amount } of source.emit) wanted.push({ key: source.key + ':' + effect, effect, amount, position: source.position });
    particles.update(dt, wanted, now.wind);

    // Continuous changes (a follow, an orbit) ease; a jump in the framing (a new shot,
    // a walker wrapping round its path) is a cut once the new framing holds still. The
    // start screen's moves, and the turn from it to the first scene, always ease.
    if (intro.active || intro.close > 0 || intro.weight > .01) easeUntil = time + 2.5;
    const jump = goal.position.distanceTo(cut.position) + goal.target.distanceTo(cut.target) > CUT * goal.position.distanceTo(goal.target);
    cut.position.copy(goal.position); cut.target.copy(goal.target);
    if (jump && time > easeUntil) cut.at = time + SETTLE;
    // Cut once to a new page, rather than reframing as each of its models arrives.
    const castReady = order.every(id => subjects.get(id) !== null) || time - castFrom > CAST_WAIT;
    if (castReady && !held) {
      if (cut.at && time >= cut.at) {
        camera.position.copy(goal.position);
        orbit.target.copy(goal.target);
        cut.at = 0;
      } else if (!cut.at) {
        camera.position.lerp(goal.position, 1 - Math.exp(-2 * dt));
        orbit.target.lerp(goal.target, 1 - Math.exp(-2 * dt));
      }
    }
    if (!held) camera.fov = now.fov;
    fly(dt);
    offsetView();
    orbit.update();
    // Dutch angle: roll the camera after the controls have aimed it.
    camera.rotateZ(now.tilt * .2);
    post.render({
      bloom: now.glow * 1.5, miniature: p?.look.miniature ?? 0, tint: now.grade, darkEdges: now.vignette + .4 * now.spot,
    });
  });

  return {
    apply,
    // Shows a fitted rig (or removes it) and hides the catalog models it stands in for.
    // Those who could not do the interaction (a seat too narrow for them all) stand
    // beside its target instead: their idle clip, at its side rather than on it.
    standAside(ids, target) {
      aside = { ids, target };
      for (const subjectPlan of plan?.subjects ?? []) subjects.get(subjectPlan.id)?.setPlan(asideOf(subjectPlan));
      layout();
    },
    mountWork(rig, { hide = [], anchor = null } = {}) {
      if (workRoot) workRoot.removeFromParent();
      workRoot = rig?.root ?? null;
      workAnchor = anchor;
      workHidden.clear();
      for (const id of hide) workHidden.add(id);
      if (workRoot) { scene.add(workRoot); workRoot.visible = true; }
      syncWork();
    },
    setWorkTick(fn) { workTick = fn; },
    // Shows or hides the start screen (the floating book and its sky).
    setIntro: on => intro.setActive(on),
    // Moves the start screen's camera into the book's pages (the first page is being written) or back out.
    zoomIntro: on => intro.setZoom(on),
    // Pixels covered on the right (panel) and bottom (composer); the view centres on the rest.
    setInsets(right, bottom) {
      Object.assign(view, { right, bottom });
      offsetView();
    },
    // Gives the camera back to the scene's own framing after the reader moved it; it eases back.
    followCamera: () => hold(null),
    // Called with true when the reader takes the camera, false when the automatic camera returns.
    onCameraHeld(fn) { onHold = fn; },
    // Downloads every model in the background so later subjects appear instantly.
    async prefetch(defs) { for (const def of defs) await prefetch(def).catch(() => {}); },
  };
}

const angleBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
