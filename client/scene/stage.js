import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { Water } from 'three/addons/objects/Water.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { byId } from '/shared/catalog/index.js';
import { Subject, setupLoader, prefetch } from './subject.js';
import { LIGHT_PRESETS, SHOT_PRESETS, blendPresets, motionUniforms, createWeather } from './effects.js';
import { createIntro, INTRO_VIEW, CLOSE_VIEW } from './intro.js';

const damp = THREE.MathUtils.damp;
const STUDIO_BACKDROP = new THREE.Color(0x3b424b);
const SKYBOX = { height: 1.7, radius: 40 };

/*
 * The live scene. apply(plan) sets targets from interpret(); every frame the
 * lights, fog, weather, subjects and camera ease toward those targets.
 */
export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  setupLoader(renderer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, .05, 3000);
  camera.position.set(0, 1.6, 7);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.maxPolarAngle = Math.PI * .52;
  orbit.target.set(0, .9, 0);
  let userUntil = 0;
  orbit.addEventListener('start', () => { userUntil = Infinity; });
  orbit.addEventListener('end', () => { userUntil = performance.now() + 6000; });

  const pmrem = new THREE.PMREMGenerator(renderer);
  const studio = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environment = studio;
  scene.background = STUDIO_BACKDROP.clone();
  scene.fog = new THREE.FogExp2(0xc9d3dc, 0);

  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = .02;
  scene.add(key, key.target);
  const fill = new THREE.HemisphereLight(0xdde8ff, 0x3a3328, .4);
  scene.add(fill);
  // Shadow catcher: draws only shadows and writes no depth, so the setting's projected floor shows through.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShadowMaterial({ opacity: .32, depthWrite: false }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = .001;
  ground.receiveShadow = true;
  scene.add(ground);
  const weather = createWeather();
  scene.add(...weather.objects);
  const intro = createIntro(scene);

  // Settings: photographed HDR panoramas projected onto the ground, or open water under a physical sky.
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
    const water = new Water(new THREE.PlaneGeometry(2000, 2000), {
      textureWidth: 512, textureHeight: 512, waterNormals: normals, sunDirection: new THREE.Vector3(0, 1, 0),
      sunColor: 0xffffff, waterColor: 0x0b3a4a, distortionScale: 3, fog: true,
    });
    water.rotation.x = -Math.PI / 2;
    const sky = new Sky();
    sky.scale.setScalar(2000);
    sky.material.uniforms.mieCoefficient.value = .005;
    sky.material.uniforms.mieDirectionalG.value = .8;
    const root = new THREE.Group();
    root.add(water, sky);
    ocean = { id: 'open_water', water, sky, root, skyScene: new THREE.Scene(), elevation: null, environment: null, opacity: 0 };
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
  function updateOceanSky(elevation, turbidity) {
    if (!ocean) return;
    const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(200));
    ocean.sky.material.uniforms.sunPosition.value.copy(sun);
    ocean.sky.material.uniforms.turbidity.value = turbidity;
    ocean.sky.material.uniforms.rayleigh.value = elevation < 0 ? .3 : 2;
    ocean.water.material.uniforms.sunDirection.value.copy(sun).normalize();
    if (ocean.elevation === null || Math.abs(ocean.elevation - elevation) > .75) {
      ocean.elevation = elevation;
      ocean.skyScene.add(ocean.sky);
      ocean.environment?.dispose();
      ocean.environment = pmrem.fromScene(ocean.skyScene).texture;
      ocean.root.add(ocean.sky);
    }
  }

  // Targets set by apply(); `now` eases toward them.
  const target = { light: blendPresets(LIGHT_PRESETS, { daylight: 1 }), wind: .1, rain: 0, snow: 0, fog: 0, shot: { medium: 1 } };
  const now = { ...blendPresets(LIGHT_PRESETS, { daylight: 1 }), wind: .1, rain: 0, snow: 0, fog: 0 };
  const subjects = new Map();
  const stage = { pathLength: 6, circleRadius: 4 };
  let plan = null, order = [];

  // Loads a subject (or a new form of one on stage, which then replaces the old
  // form as it shrinks away). `loading` stops a second load of the same thing.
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
      subject.setPlan(current);
      subjects.set(def.id, subject);
      scene.add(subject.root);
      layout();
    } catch (error) {
      if (!subjects.get(def.id)) subjects.delete(def.id);
      console.error('Could not load', def.id, error);
    } finally { loading.delete(key); }
  }

  function apply(next) {
    plan = next;
    showSetting(next.setting);
    target.light = blendPresets(LIGHT_PRESETS, next.light);
    Object.assign(target, { wind: next.wind, rain: next.rain, snow: next.snow, fog: next.fog, shot: next.shot });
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

  // Lays grounded subjects out in a row ordered by their left/right answers,
  // then pulls each toward its stated side and depth by that answer's weight.
  function layout() {
    const row = order.map(id => subjects.get(id)).filter(s => s && !s.leaving && s.def.travel !== 'circle');
    row.sort((a, b) => (a.plan.side.value * a.plan.side.weight) - (b.plan.side.value * b.plan.side.weight) || order.indexOf(a.def.id) - order.indexOf(b.def.id));
    const prints = row.map(s => s.footprint);
    const gap = .6 + .3 * Math.max(0, ...prints.map(p => Math.min(p.width, 3)));
    // Rows no wider than the place allows (a room's projected floor, or open ground);
    // overflow wraps into further rows behind, so everything stays in view.
    const room = setting?.skybox ? setting.radius * 1.1 : 16;
    const rows = [[]];
    prints.forEach((p, i) => {
      const current = rows.at(-1), width = current.reduce((sum, j) => sum + prints[j].width + gap, 0);
      if (current.length && width + p.width > room) rows.push([i]); else current.push(i);
    });
    const widthOf = r => r.reduce((sum, j) => sum + prints[j].width, 0) + gap * Math.max(0, r.length - 1);
    const half = Math.max(...rows.map(widthOf), 3) / 2;
    let back = 0;
    rows.forEach((r, k) => {
      let x = -widthOf(r) / 2;
      const rowDepth = Math.max(...r.map(j => prints[j].depth));
      for (const i of r) {
        const subject = row[i], { side, depth, facing } = subject.plan;
        const auto = x + prints[i].width / 2;
        x += prints[i].width + gap;
        subject.home.set(THREE.MathUtils.lerp(auto, side.value * half * 1.15, side.weight), 0, -back + depth.value * Math.max(1.5, half * .6) * depth.weight);
        const rest = .35 * Math.sign(-subject.home.x || 1);
        subject.heading = subject.def.travel === 'line' && subject.plan.travel > .5
          ? (facing.weight > .3 ? facing.yaw : Math.PI / 2)
          : rest + angleBetween(rest, facing.yaw) * facing.weight;
      }
      back += rowDepth + gap;
    });
    // Travellers crossing sideways use a lane in front of everything else, so they don't drive through it.
    const front = Math.max(0, ...row.filter(s => s.def.travel !== 'line').map(s => s.home.z + s.footprint.depth / 2));
    for (const subject of row) {
      if (subject.def.travel === 'line' && subject.plan.travel > .5 && Math.abs(Math.sin(subject.heading)) > .7)
        subject.home.z = Math.max(subject.home.z, front + subject.footprint.depth / 2 + .5);
    }
    stage.pathLength = Math.max(half + 4, 7);
    stage.circleRadius = Math.max(half + 1, 3.5);
  }

  // Camera: fit the subjects' layout box, blended across Jev's shot distribution.
  // right/bottom: pixels covered by the readings panel and the composer.
  const view = { width: 1, height: 1, right: 0, bottom: 0 };
  function offsetView() {
    camera.aspect = view.width / Math.max(1, view.height);
    camera.setViewOffset(view.width, view.height, view.right / 2, view.bottom / 2, view.width, view.height);
    camera.updateProjectionMatrix();
  }
  const goal = { position: new THREE.Vector3(0, 1.6, 7), target: new THREE.Vector3(0, .9, 0) };
  function frame() {
    // Circling flyers pass through the shot, so they are framed only when nothing is grounded.
    const all = [...subjects.values()].filter(s => s && !s.leaving);
    const grounded = all.filter(s => s.def.travel !== 'circle');
    const live = grounded.length ? grounded : all;
    const box = new THREE.Box3(), focus = new THREE.Box3();
    let main = null;
    for (const s of live) {
      const p = s.footprint, b = s.def.travel === 'circle'
        ? new THREE.Box3(new THREE.Vector3(-stage.circleRadius * .5, 0, -stage.circleRadius * .5), new THREE.Vector3(stage.circleRadius * .5, s.elevation + p.height + .5, stage.circleRadius * .5))
        : new THREE.Box3(new THREE.Vector3(s.home.x - p.width / 2, s.elevation, s.home.z - p.depth / 2), new THREE.Vector3(s.home.x + p.width / 2, p.height, s.home.z + p.depth / 2));
      // Keep part of a traveller's path in view so it runs through the frame, not out of it.
      if (s.def.travel === 'line') b.expandByVector(new THREE.Vector3(Math.abs(Math.sin(s.heading)), 0, Math.abs(Math.cos(s.heading))).multiplyScalar(stage.pathLength * .45 * s.state.travel));
      box.union(b);
      if (!main || s.plan.presence > main.plan.presence) { main = s; focus.copy(b); }
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-1.5, 0, -1), new THREE.Vector3(1.5, 1.8, 1));
    if (focus.isEmpty()) focus.copy(box);
    const aspect = (view.width - view.right) / Math.max(1, view.height - view.bottom), tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    goal.position.set(0, 0, 0); goal.target.set(0, 0, 0);
    let total = 0;
    for (const [name, w] of Object.entries(target.shot)) {
      if (w < .01) continue;
      const preset = SHOT_PRESETS[name], b = preset.focus ? focus : box;
      const size = b.getSize(new THREE.Vector3()), center = b.getCenter(new THREE.Vector3());
      const visible = 1 - view.bottom / Math.max(1, view.height);
      const fit = Math.max(size.y / 2 / (tan * visible), size.x / 2 / (tan * aspect * visible), .3) * 1.3 + size.z / 2;
      const distance = fit * preset.distance;
      const look = new THREE.Vector3(center.x, b.min.y + size.y * preset.height, center.z);
      const elevation = THREE.MathUtils.degToRad(preset.elevation);
      const position = look.clone().add(new THREE.Vector3(Math.sin(.18) * Math.cos(elevation), Math.sin(elevation), Math.cos(.18) * Math.cos(elevation)).multiplyScalar(distance));
      // A photographed setting is projected from roughly head height, so keep the
      // camera near that height or the ground projection smears.
      position.y = THREE.MathUtils.clamp(position.y, .25, setting?.skybox ? Math.max(SKYBOX.height + 1.2, look.y + .5) : Infinity);
      // ...and inside the projected room or landscape.
      if (setting?.skybox) position.setLength(Math.min(position.length(), setting.radius * .8));
      goal.position.addScaledVector(position, w); goal.target.addScaledVector(look, w); total += w;
    }
    goal.position.divideScalar(total || 1); goal.target.divideScalar(total || 1);
    // The start screen frames its floating book.
    // The start screen frames its floating book, stepping back on narrow screens so it keeps about 2 m of width in view.
    // While writing the first page it moves in close on the pages, and stays there while diving through them.
    const close = intro.close;
    if (intro.active || close > 0) {
      const visibleWidth = 2 * INTRO_VIEW.position.distanceTo(INTRO_VIEW.target) * tan * (view.width - view.right) / Math.max(1, view.height);
      goal.target.copy(INTRO_VIEW.target).lerp(CLOSE_VIEW.target, close);
      goal.position.copy(INTRO_VIEW.position).sub(INTRO_VIEW.target).multiplyScalar(Math.max(1, 2 / visibleWidth)).add(INTRO_VIEW.target)
        .lerp(CLOSE_VIEW.position, close);
    }
    return box;
  }

  new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    view.width = width; view.height = height;
    renderer.setSize(width, height, false);
    offsetView();
  }).observe(canvas);

  const clock = new THREE.Clock();
  const white = new THREE.Color(1, 1, 1), tint = new THREE.Color();
  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), .1), time = clock.elapsedTime;
    for (const field of ['keyIntensity', 'elevation', 'fill', 'exposure', 'environment', 'skyElevation', 'turbidity']) now[field] = damp(now[field], target.light[field], 2.5, dt);
    for (const field of ['key', 'tint', 'fogColor']) now[field].lerp(target.light[field], 1 - Math.exp(-2.5 * dt));
    for (const field of ['wind', 'rain', 'snow', 'fog']) now[field + 'Amount'] = damp(now[field + 'Amount'] ?? 0, target[field], 2, dt);
    motionUniforms.uTime.value = time;
    motionUniforms.uWind.value = .08 + now.windAmount * 1.4;

    const stageBox = frame();
    const elevation = THREE.MathUtils.degToRad(now.elevation), reach = Math.max(8, stageBox.getSize(new THREE.Vector3()).length());
    const center = stageBox.getCenter(new THREE.Vector3());
    key.position.set(center.x + Math.cos(elevation) * reach * .6, Math.sin(elevation) * reach + 1, center.z + Math.cos(elevation) * reach * .8);
    key.target.position.copy(center);
    Object.assign(key.shadow.camera, { left: -reach * .6, right: reach * .6, top: reach * .6, bottom: -reach * .6, near: .1, far: reach * 3 });
    key.shadow.camera.updateProjectionMatrix();
    key.color.copy(now.key);
    key.intensity = now.keyIntensity;
    fill.intensity = now.fill;
    renderer.toneMappingExposure = now.exposure;
    scene.environmentIntensity = now.environment;
    scene.fog.color.copy(now.fogColor);
    scene.fog.density = .09 * now.fogAmount ** 2;

    // Setting crossfade and tint (the photo dims and warms with the light preset).
    tint.copy(white).lerp(now.tint, .7);
    if (setting) {
      setting.opacity = damp(setting.opacity, 1, 3, dt);
      if (setting.skybox) { setting.skybox.material.opacity = setting.opacity; setting.skybox.material.color.copy(tint); }
      if (setting === ocean) {
        updateOceanSky(now.skyElevation, now.turbidity);
        ocean.water.material.uniforms.time.value += dt * (.3 + now.windAmount * 1.6);
        ocean.water.material.uniforms.distortionScale.value = .6 + now.windAmount * 7;
      }
      if (setting.opacity > .5) scene.environment = setting.environment ?? studio;
    } else scene.environment = studio;
    scene.background = setting && setting.opacity > .99 && !setting.skybox ? null : STUDIO_BACKDROP.clone().multiply(tint);
    // The start screen's sky sits in front of the backdrop; the floating book casts no ground shadow.
    intro.update(dt, time, camera, view, scene.background ?? STUDIO_BACKDROP, view.height * renderer.getPixelRatio() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
    ground.visible = setting !== ocean && intro.weight < .5;
    for (const old of fadingOut) {
      old.opacity = damp(old.opacity, 0, 4, dt);
      if (old.skybox) old.skybox.material.opacity = old.opacity;
      if (old.opacity < .01) old.root.removeFromParent();
    }
    fadingOut = fadingOut.filter(old => old.opacity >= .01);

    for (const [id, subject] of subjects) {
      if (!subject) continue;
      subject.update(dt, time, stage);
      if (subject.gone) { subject.dispose(); subjects.delete(id); layout(); }
    }
    for (const old of [...retiring]) {
      old.update(dt, time, stage);
      if (old.gone) { old.dispose(); retiring.splice(retiring.indexOf(old), 1); }
    }
    weather.update(orbit.target, now.rainAmount, now.snowAmount);

    if (performance.now() > userUntil) {
      userUntil = 0;
      camera.position.lerp(goal.position, 1 - Math.exp(-2 * dt));
      orbit.target.lerp(goal.target, 1 - Math.exp(-2 * dt));
    }
    orbit.update();
    renderer.render(scene, camera);
  });

  return {
    apply,
    // Shows or hides the start screen (the floating book and its sky).
    setIntro: on => intro.setActive(on),
    // Moves the start screen's camera into the book's pages (the first page is being written) or back out.
    zoomIntro: on => intro.setZoom(on),
    // Pixels covered on the right (panel) and bottom (composer); the view centres on the rest.
    setInsets(right, bottom) {
      Object.assign(view, { right, bottom });
      offsetView();
    },
    // Downloads every model in the background so later subjects appear instantly.
    async prefetch(defs) { for (const def of defs) await prefetch(def).catch(() => {}); },
  };
}

const angleBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
