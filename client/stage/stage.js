import * as THREE from 'three/webgpu';
import { ShiningLighting } from './shining-lights.js';
import { byId } from '../../shared/catalog/index.js';
import { setupLoader } from './subject.js';
import { WIND_DIRECTION, windSpeed, GUST, LIGHT_PRESETS, blendPresets, motionUniforms } from './effects.js';
import { createLighting } from './lighting.js';
import { createCameraControl } from './camera-control.js';
import { createFraming } from './framing.js';
import { createCast } from './cast.js';
import { restOf } from './groups.js';
import { createPost } from './post.js';
import { createMountedWork } from '../interaction/mounted-work.js';
import { createParticles } from '../world/particles.js';
import { createRain } from '../world/rain.js';
import { createClouds } from '../world/clouds.js';
import { createPlace } from '../world/place.js';
import { createIntro } from '../book/intro.js';
import { createPageTurn } from '../book/turn.js';

const { damp } = THREE.MathUtils;
// The backdrop behind a page with no place drawn (none decided yet, or Jev's `none`): blank paper.
const BLANK = new THREE.Color(0xf4ecdc);
const STYLE = 'pencil'; // the drawing style the picture is shown in (post.js)
const START_TIMEOUT = 15000; // ms the renderer may take to start
// Rain, snow and hail are sized for a camera this far (metres) from what it looks at, and grow with the
// distance, so a wide shot shows them too.
const WEATHER_NEAR = 10;
// Resolution follows the frame rate: down while frames take longer than SLOW_FRAME seconds (to one pixel per
// screen point), up once they are quicker than FAST_FRAME (to two). RAISE_WAIT: seconds between a step down
// and one up.
const SLOW_FRAME = 1 / 45,
  FAST_FRAME = 1 / 58,
  RESOLUTION_STEP = 0.25,
  RESOLUTION_WAIT = 1.5,
  RAISE_WAIT = 10;

/*
 * The live scene. `apply(plan)` takes a page's plan (interpret.js); every frame the light, weather,
 * place, cast and camera move toward it, and the finishing effects draw the picture.
 *
 *   lighting.js        sky, sun, moon, stars, fog, prop lights
 *   cast.js            the page's subjects
 *   framing.js         the automatic camera
 *   camera-control.js  the reader's hand on the camera
 *   mounted-work.js    the fitted interaction rig, and held props
 */
// Where something `made` by `maker` comes from: the hand the maker holds out, and the ground below it, moved out from
// the maker so the two don't overlap. Null without a hand.
function handOut(maker, made) {
  const hand = maker.outstretchedHand(),
    body = maker.instances[0]?.pivot.getWorldPosition(new THREE.Vector3());
  if (!hand || !body) return null;
  const out = new THREE.Vector3(hand.x - body.x, 0, hand.z - body.z),
    { width, depth } = made.footprint,
    clear = maker.bodyWidth * maker.plan.scale * 0.5 + Math.max(width, depth) / 2;
  if (out.lengthSq() < 1e-6) out.set(Math.sin(maker.heading), 0, Math.cos(maker.heading));
  const below = body.clone().addScaledVector(out.clone().normalize(), Math.max(out.length(), clear));
  return { hand, below: below.setY(hand.y) };
}

export async function createStage(canvas) {
  const renderer = await startRenderer(canvas);
  setupLoader();
  const scene = new THREE.Scene();
  scene.background = BLANK;
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 3000);
  camera.position.set(0, 1.6, 7);

  const lighting = createLighting(renderer, scene);
  const { sky } = lighting;
  const post = createPost(renderer, scene, camera, { sky });
  const shadowCatcher = createShadowCatcher();
  scene.add(shadowCatcher);
  const intro = createIntro(scene);
  const pageTurn = createPageTurn(renderer);
  const particles = createParticles(scene);
  const rain = createRain(scene, renderer);
  const clouds = createClouds(scene, { camera, skyTexture: sky.texture });
  const place = createPlace(scene, {
    camera,
    sun: lighting.sun,
    environment: sky.environmentTexture,
    renderer,
    compile: post.compile,
    inTurn: post.inTurn,
  });
  const subjects = new Map(); // by id; null while a model loads
  const work = createMountedWork({ scene, subjects, compile: post.compile, onBegin: () => cast.begin() });
  const cast = createCast({ scene, place, subjects, work, compile: post.compile });
  const control = createCameraControl(camera, canvas, { place, intro });
  const framing = createFraming({ camera, control, place, intro, subjects, work, cast });
  const { view, goal } = framing;

  let plan = null,
    shown = null, // the page shown ({ story, index })
    pagesShown = 0; // counts each page shown in turn (its moments are one), so the place knows a new one
  let paused = false, // nothing moves
    hidden = false, // the scene is covered, so changes take effect at once
    turning = false; // the storybook is drawn in place of the picture
  const snapshots = []; // canvases waiting for the next picture (or, without one, just for it to be drawn)

  // The light, weather and effects as drawn now, easing toward the plan's.
  let targetLight = blendPresets(LIGHT_PRESETS, { light: 1 });
  const now = {
    ...blendPresets(LIGHT_PRESETS, { light: 1 }),
    spot: 0,
    glow: 0,
    flash: 0,
    wind: 0.1,
    rain: 0,
    snow: 0,
    hail: 0,
    fog: 0,
    mist: 0,
    stars: 0,
    clouds: 0,
  };

  // `page` identifies what is shown ({ story, index }); the reader's view holds while it stays the same.
  // preserveLayout: more of the scene shown, so everyone keeps their spot. intent: the fitted action to come; takes: the one the step is about,
  // playing or not (cast.js).
  function apply(next, page = null, { preserveLayout = false, intent = null, takes = intent } = {}) {
    // A saved page may name models the catalog no longer has; they are left out.
    plan = { ...next, subjects: next.subjects.filter(s => byId.has(s.id)) };
    const samePage = shown?.story === page?.story && shown?.index === page?.index;
    shown = page;
    if (!samePage && !preserveLayout) pagesShown++;
    control.showPage(page);
    // The likeliest sky (the answer's other options are doubt, not a mix: half sunset, half
    // light would be neither); a change of light still eases in.
    const skies = plan.lighting.sky,
      likeliest = Object.keys(skies).reduce((a, b) => (skies[b] > skies[a] ? b : a));
    targetLight = blendPresets(LIGHT_PRESETS, { [likeliest]: 1 });
    // With nobody staying, there is no layout to keep.
    const continues = preserveLayout && plan.subjects.some(s => subjects.has(s.id));
    framing.begin(clock.getElapsed(), { fresh: !continues });
    cast.show(plan, { samePage, preserveLayout: continues, intent, takes });
  }

  // Eases the light, weather and effects toward the plan's. Behind a cover they change at once (`ease`).
  function easeLook(dt, ease, time) {
    for (const field of ['keyIntensity', 'exposure', 'environment', 'skySun', 'skyHaze', 'rainLight'])
      now[field] = damp(now[field], targetLight[field], 2.5, ease);
    for (const field of ['key', 'foam']) now[field].lerp(targetLight[field], 1 - Math.exp(-2.5 * ease));
    now.glow = damp(now.glow, plan?.look.glow ?? 0, 2.5, ease);
    const weather = {
      wind: plan?.wind ?? 0.1,
      rain: plan?.precipitation.rain ?? 0,
      snow: plan?.precipitation.snow ?? 0,
      hail: plan?.precipitation.hail ?? 0,
      fog: plan?.fog.density ?? 0,
      mist: plan?.fog.ground ?? 0,
      stars: plan?.sky.stars ?? 0,
      clouds: plan?.sky.clouds ?? 0,
    };
    for (const [field, value] of Object.entries(weather)) now[field] = damp(now[field], value, 2, ease);
    now.spot = damp(now.spot, plan?.lighting.spotlight ?? 0, 3, dt);
    lightning(dt, time, plan?.precipitation.lightning ?? 0);
  }

  // Lightning: bright flashes at random intervals while the answer is yes.
  let nextFlash = 0;
  function lightning(dt, time, amount) {
    if (amount > 0.05 && time > nextFlash) {
      now.flash = 1;
      nextFlash = time + 0.15 + (Math.random() < 0.4 ? 0 : 2 + (Math.random() * 6) / amount);
    }
    now.flash = damp(now.flash, 0, 9, dt);
  }

  // The place (land, water, plants) and the sky over it, lit for the cast in `castBox`.
  function drawWorld(dt, castBox, { gust, blowing }) {
    const center = castBox.getCenter(new THREE.Vector3());
    const skyLight = lighting.aim({
      now,
      direction: plan?.lighting.direction ?? { front: 1 },
      azimuth: goal.side,
      center,
      size: Math.max(8, castBox.getSize(new THREE.Vector3()).length()),
      focus: goal.main && work.boundsOf(goal.main),
    });
    const inPlace = intro.weight < 0.5 && plan?.setting;
    const outdoors = place.update(dt, {
      setting: inPlace ? (byId.get(plan.setting) ?? null) : null,
      build: plan?.build ?? null,
      ground: {
        snow: plan?.ground.snow ?? 0,
        puddles: plan?.ground.puddles ?? 0,
        current: plan?.ground.current ?? 0,
      },
      wind: now.wind * gust,
      seaWind: plan?.wind ?? 0.1,
      key: lighting.brightest,
      skyLight,
      foam: now.foam,
      side: goal.side,
      extent: cast.ground.extent,
      top: castBox.max.y,
      lanes: cast.ground.lanes,
      view: goal.spot,
      sweep: goal.sweep,
      page: pagesShown,
    });
    lighting.drawSky({ now, outdoors, ground: place.heightAt(center.x, center.z), camera });
    clouds.update(dt, {
      amount: outdoors ? now.clouds : 0,
      wind: blowing,
      direction: WIND_DIRECTION,
      lights: lighting.directional,
      fill: lighting.nightFill,
      skyTexture: sky.texture,
    });
    scene.background = outdoors ? sky.texture : BLANK;
    return outdoors;
  }

  // Rain, snow, hail and particles: round the stage, and from the `sources` among the cast.
  function drawWeather(dt, sources, blowing) {
    const { target } = control.orbit;
    const position = new THREE.Vector3(target.x, 0, target.z),
      scale = Math.max(1, camera.position.distanceTo(target) / WEATHER_NEAR);
    const around = { ...plan?.particles, shootingStars: plan?.sky.shootingStars ?? 0 };
    const wanted = [
      ...Object.entries(around).map(([effect, amount]) => ({ key: effect, effect, amount, position })),
      ...['snow', 'hail'].map(effect => ({ key: effect, effect, amount: now[effect], position, scale })),
      ...sources.flatMap(source =>
        source.emit.map(({ effect, amount }) => ({
          key: source.key + ':' + effect,
          effect,
          amount,
          position: source.position,
        })),
      ),
    ];
    rain.update({
      amount: now.rain,
      light: now.rainLight,
      center: position,
      scale,
      wind: blowing,
      direction: WIND_DIRECTION,
      place,
    });
    particles.update(dt, wanted, blowing);
  }

  // Draws the picture, and copies it for those waiting: it can be copied only in the task that drew it.
  function drawPicture() {
    if (turning) pageTurn.render(view, STYLE);
    else {
      // An indoor room is drawn on its own, as the camera now sees it, behind the cast (place.js).
      scene.backgroundNode = place.drawRoom();
      post.render({ bloom: now.glow * 1.5, style: STYLE });
    }
    for (const { target, resolve } of snapshots.splice(0)) {
      if (!target) {
        resolve(true);
        continue;
      }
      try {
        target.width = canvas.width;
        target.height = canvas.height;
        target.getContext('2d').drawImage(canvas, 0, 0);
        resolve(true);
      } catch {
        resolve(false);
      }
    }
  }

  const clock = new THREE.Timer();
  clock.connect(document);
  const adaptResolution = createResolution(renderer);
  function drawFrame() {
    clock.update();
    // While a new place's land is built, the last picture stays on screen: nothing moves, and the light,
    // weather and lens change at once, as behind a cover.
    const holding = place.building && !turning;
    const dt = paused || holding ? 0 : Math.min(clock.getDelta(), 0.1),
      ease = hidden || holding ? 60 : dt,
      time = clock.getElapsed();
    if (!holding) adaptResolution(dt, time);
    easeLook(dt, ease, time);
    // Gusts: the wind rises and falls, more strongly the windier it is; everything it moves
    // (but the sea's waves) takes its speed, `blowing` m/s.
    const gust = 1 + GUST * now.wind * Math.max(0, Math.sin(time * 0.43) * Math.sin(time * 1.3 + 1)),
      blowing = windSpeed(now.wind) * gust;
    motionUniforms.uTime.value = time;
    motionUniforms.uWind.value = 0.08 + now.wind * 1.4 * gust;

    // Interactions move first, then the shot is framed, then the world is drawn for that shot.
    cast.interact(dt);
    work.tick(dt);
    work.sync();
    const castBox = framing.frame();
    const outdoors = drawWorld(dt, castBox, { gust, blowing });
    // The start screen's sky sits in front of the backdrop; the floating book casts no ground shadow.
    intro.update(dt, time, camera, view);
    shadowCatcher.visible = !outdoors && intro.weight < 0.5;

    const sources = cast.update(dt, time);
    work.syncHeld();
    cast.clearView(dt, { main: goal.main, camera });
    cast.retire(dt, time);
    lighting.lightProps(sources);
    drawWeather(dt, sources, blowing);
    framing.follow(dt, time);
    place.cullPlants(lighting.shadows);
    if (!place.building || turning) drawPicture();
  }
  runFrames(renderer, drawFrame);

  new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    Object.assign(view, { width, height });
    renderer.setSize(width, height, false);
    post.setSize(width, height);
    framing.offsetView();
  }).observe(canvas);

  // Behind the start screen, makes the land and compiles every shader the scene can draw, so the first page
  // doesn't stall.
  const ready = new Promise(resolve =>
    (globalThis.requestIdleCallback ?? setTimeout)(async () => {
      try {
        await lighting.prepareStars(async () => {
          await place.prepare();
          // As a place draws it: under the sky (the backdrop has no shader of its own).
          await post.compile(scene, { background: sky.texture });
          await pageTurn.prepare(STYLE);
        });
      } catch (error) {
        console.error('Could not prepare the scene', error);
      }
      resolve();
      place.prepareRooms();
    }),
  );

  return {
    apply,
    // Resolves once the land is made and the scene's shaders are compiled (or that failed).
    ready,
    standAside: cast.standAside,

    // The fitted interaction rig and held props (mounted-work.js).
    stanceOf: work.stanceOf,
    mountWork: work.mount,
    setWorkTick: work.setTick,
    bringToWork: work.bring,
    get workReady() {
      return work.ready;
    },
    get holding() {
      return work.holding;
    },
    setHolding: work.hold,
    releaseTool(id) {
      work.release(id);
      cast.pin(id);
    },

    // For a change made behind a cover: `paused` stops all motion; `hidden` makes the light, weather and lens
    // change at once.
    setPaused(on) {
      paused = on;
    },
    setHidden(on) {
      hidden = on;
    },
    // Copies the next frame drawn into a 2D canvas (sized to it); resolves true once copied, false
    // if the browser would not copy it.
    snapshot(target) {
      return new Promise(resolve => snapshots.push({ target, resolve }));
    },
    // Resolves once the next picture is drawn (none is while a new place's land is built).
    drawn() {
      return new Promise(resolve => snapshots.push({ target: null, resolve }));
    },

    // Turns pages in the storybook (turn.js play), drawn in place of the picture until closeBook. Resolves on
    // the arriving page. Null until the book is ready.
    turnBook(options) {
      if (!pageTurn.ready) return null;
      turning = true;
      return pageTurn.play({ ...options, view });
    },
    closeBook() {
      turning = false;
      pageTurn.clear();
    },
    get bookReady() {
      return pageTurn.ready;
    },
    // Shows or hides the start screen; with `instantly`, in full at once and with the camera cut to it.
    setIntro(on, instantly = false) {
      intro.setActive(on, instantly);
      if (on && instantly) framing.cutNow();
    },
    zoomIntro: framing.zoomIntro,

    cutToCast: framing.cutToCast,
    // Gives the camera back to the scene's own framing after the reader moved it; it eases back.
    followCamera: framing.reset,
    onCameraHeld: control.onHeld,
    // Pixels covered on the right (panel) and bottom (composer); the view centres on the rest
    // (framing.js CLEAR_OF_COMPOSER).
    setInsets(right, bottom) {
      Object.assign(view, { right, bottom });
      framing.offsetView();
    },
    cameraState() {
      return { position: camera.position.toArray(), target: control.orbit.target.toArray(), fov: camera.fov };
    },

    // Grows a subject in from nothing. One someone makes comes out of the hand they hold out and comes down
    // below where it was, clear of them, and stays there.
    reveal(id, maker) {
      const made = subjects.get(id),
        from = subjects.get(maker);
      if (!made) return;
      // Where it lands is set as it is made; it comes out of the hand wherever the hand goes meanwhile.
      const spot = from && handOut(from, made),
        source = spot && (() => ({ hand: from.outstretchedHand() ?? spot.hand, below: spot.below }));
      if (source) cast.pin(id);
      for (const instance of made.instances) {
        instance.grow = 0;
        instance.pivot.scale.setScalar(0);
        instance.source = source;
      }
    },
    // How long one of a subject's clips takes to play through, at its pace (seconds).
    clipSeconds(id, name) {
      const subject = subjects.get(id);
      return (subject?.clips.get(name)?.duration ?? 0) / (subject?.plan.pace || 1);
    },
    // What a subject is doing now, or null if it isn't on stage.
    participantState(id) {
      const subject = subjects.get(id);
      if (!subject) return null;
      const node = work.nodeOf(id) || subject.instances[0]?.pivot,
        direction = node?.getWorldDirection(new THREE.Vector3());
      return {
        onWater: subject.onWater,
        onSea: subject.onSea,
        avoiding: Boolean(subject.navigation?.active || subject.interaction?.route?.path?.length),
        carrier: subject.passenger?.id ?? null,
        mounted: Boolean(subject.mounted && subject.plan.on),
        alighting: Boolean(subject.alighting),
        count: subject.instances.length + (subjects.get(restOf(id))?.instances.length ?? 0),
        position: node?.getWorldPosition(new THREE.Vector3()).toArray(),
        yaw: direction ? Math.atan2(direction.x, direction.z) : null,
        interaction: subject.interaction,
      };
    },
  };
}

// three.js's WebGPU renderer (WebGL 2 where the browser has no WebGPU).
async function startRenderer(canvas) {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
  const message =
    'The browser could not start the 3D renderer. Check hardware acceleration and WebGL support, then reload.';
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error(message)), START_TIMEOUT);
  });
  try {
    await Promise.race([renderer.init(), timeout]);
  } finally {
    clearTimeout(timer);
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.lighting = new ShiningLighting();
  return renderer;
}

// Draws every frame with the stage's own renderer settings, then puts back those it found: impostor bakes and
// compiles share the renderer (place.js, post.js).
function runFrames(renderer, drawFrame) {
  const own = { color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha() },
    found = { color: new THREE.Color() };
  renderer.setAnimationLoop(() => {
    Object.assign(found, {
      target: renderer.getRenderTarget(),
      mrt: renderer.getMRT(),
      autoClear: renderer.autoClear,
      alpha: renderer.getClearAlpha(),
    });
    renderer.getClearColor(found.color);
    renderer.setRenderTarget(null);
    renderer.setMRT(null);
    renderer.autoClear = true;
    renderer.setClearColor(own.color, own.alpha);
    try {
      drawFrame();
    } finally {
      renderer.setRenderTarget(found.target);
      renderer.setMRT(found.mrt);
      renderer.autoClear = found.autoClear;
      renderer.setClearColor(found.color, found.alpha);
    }
  });
}

// Lowers the resolution while frames are slow, and raises it again once they are quick.
function createResolution(renderer) {
  const sharpest = Math.min(devicePixelRatio, 2);
  let frame = 1 / 60, // seconds a frame takes, averaged
    changed = 0,
    lowered = -Infinity;
  return (dt, time) => {
    frame += (dt - frame) * 0.05;
    if (time - changed < RESOLUTION_WAIT) return;
    const ratio = renderer.getPixelRatio();
    let next = ratio;
    if (frame > SLOW_FRAME) next = Math.max(1, ratio - RESOLUTION_STEP);
    else if (frame < FAST_FRAME && time - lowered > RAISE_WAIT) next = Math.min(sharpest, ratio + RESOLUTION_STEP);
    if (next === ratio) return;
    if (next < ratio) lowered = time;
    changed = time;
    renderer.setPixelRatio(next);
  };
}

// The ground when no place is drawn: shows only shadows and writes no depth.
function createShadowCatcher() {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ opacity: 0.32, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.001;
  mesh.receiveShadow = true;
  return mesh;
}
