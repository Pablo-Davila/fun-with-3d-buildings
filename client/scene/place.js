import * as THREE from 'three/webgpu';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { Scatter, disposeLayers } from 'threejs-scatter';
import { createVegetationLayers, setTreeEnvironment } from 'threejs-trees';
import { DEFAULT_WIND } from 'threejs-water';
import { createLand, afterFrame, VIEW } from './land.js';

const damp = THREE.MathUtils.damp;
// Plants: the biome's own scatter table (threejs-biomes) grown by threejs-trees and spread
// by threejs-scatter round the camera. threejs-trees draws each plant full, then simplified,
// then as an impostor (a baked picture) with distance; its triangle budget would pull those
// distances in until nearby plants look coarse, so it is off.
const DETAIL = { triangleBudget: Infinity };
const CAST_CLEARING = 1;  // metres between the cast's reach and the nearest plant
// An amount whose lowest option is "None" (snow): answers up to NONE_DOUBT are a "None"
// held with some doubt and show nothing.
const NONE_DOUBT = .1;
const amount = level => Math.max(0, (level ?? 0) - NONE_DOUBT) / (1 - NONE_DOUBT);
// SkyMesh's own settings, tuned down from its defaults so the sky and the light it gives
// don't wash the scene out: blueness (default 1), the sun's glow (.005) and how tight it is
// (.8), and the sun disc's brightness (1).
const SKY = { rayleigh: .5, mieCoefficient: .0002, mieDirectionalG: .95, sunDisc: .001 };
const likeliest = answer => Object.keys(answer).reduce((a, b) => answer[b] > answer[a] ? b : a);
// Keeps the shader programs three.js frees until the returned function is called. Each
// impostor bake builds its bake materials afresh and disposes them afterwards, so without
// this every tree variant would recompile the same shaders. The function frees whatever
// is still unused by then.
function holdShaders(renderer) {
  const pipelines = renderer._pipelines;
  if (!pipelines) return () => {};
  const held = new Map();  // pipeline or program → the method that frees it
  for (const method of ['_releasePipeline', '_releaseProgram']) {
    const release = pipelines[method];
    pipelines[method] = item => held.set(item, release);
  }
  return () => {
    delete pipelines._releasePipeline;
    delete pipelines._releaseProgram;
    for (const [item, release] of held) if (item.usedTimes === 0) release.call(pipelines, item);
  };
}

/*
 * A place built from Jev's answers: outdoors, three.js's SkyMesh over the land (land.js:
 * a threejs-biomes world of the place's biome, with its sea, rivers and city) and the
 * biome's plants. A second SkyMesh, without its sun disc (which would glint on every
 * model), lights the scene as its environment map. Indoors nothing is drawn yet (the
 * stage's studio backdrop shows). camera: what the land and plants stream round; sun:
 * the key light (lights the water, shines through leaves); renderer: computes the waves
 * and bakes the plants' impostors. compile(object): compiles an object's shaders before
 * it shows (post.js).
 */
export function createPlace(scene, pmrem, { camera, sun: light, renderer, compile }) {
  const root = new THREE.Group();
  scene.add(root);

  const sky = new SkyMesh();
  sky.scale.setScalar(2000);
  const lightSky = new SkyMesh();
  lightSky.scale.setScalar(2000);
  lightSky.showSunDisc.value = 0;
  for (const s of [sky, lightSky]) {
    s.mieCoefficient.value = SKY.mieCoefficient;
    s.mieDirectionalG.value = SKY.mieDirectionalG;
  }
  sky.showSunDisc.value = SKY.sunDisc;  // SkyMesh multiplies the disc's brightness by it
  const lightScene = new THREE.Scene();
  lightScene.add(lightSky);
  let lit = null, litFor = null, litClouds = -1;

  // The land is created the first time a place is outdoors.
  let land = null;
  const groundOf = (x, z) => land ? land.groundAt(x, z) : 0;
  const plantState = { extent: 0 };
  const scatter = Scatter.create({ camera, terrain: groundOf, layers: [], maxDistance: VIEW });  // no further than the land is drawn
  // Where the biome holds the ground, off the cast's ground.
  const density = (name, x, z) => Math.hypot(x, z) < plantState.extent + CAST_CLEARING ? 0 : land.plantsAt(x, z);
  const status = { baking: 0 };  // plant sets being made (their impostors bake meanwhile)
  let layers = [], grownFor = null, plantedFor = '', bakes = Promise.resolve();
  // Compiles the plants' shaders before they show: a scatter that is never drawn makes
  // one of each mesh the real one can draw (every level of detail and impostor).
  const precompile = async built => {
    const probe = new Scatter({ camera, terrain: groundOf, layers: built, maxDistance: VIEW });
    built.forEach((layer, i) => { for (let level = 0; level < layer.lods.length + (layer.impostor ? 1 : 0); level++) probe.ensurePool(i, level, 1); });
    try { await compile(probe.object); } finally { probe.dispose(); }
  };
  // The plants are made one species at a time between frames, one set at a time (each
  // bakes its impostors through the shared renderer), and the scene keeps drawing
  // meanwhile, so it stays smooth; they show all at once when they are ready, compiled.
  function grow(biome) {
    grownFor = biome;
    const current = () => grownFor === biome;  // false once the place has changed
    bakes = bakes.then(async () => {
      if (!current()) return;
      status.baking++;
      const built = [], release = holdShaders(renderer);
      try {
        for (const entry of biome.scatter) {
          await afterFrame();
          if (!current()) break;
          built.push(...await createVegetationLayers({ ...DETAIL, species: [{ name: entry.species, spacing: entry.spacing, density: entry.probability }], density, renderer }));
        }
        if (current() && built.length) await precompile(built);
      } finally { status.baking--; release(); }
      if (!current()) return disposeLayers(built);
      const old = layers;
      scatter.set({ layers: layers = built });
      disposeLayers(old);
    });
  }
  root.add(sky, scatter.object);

  const state = { indoor: 0, snow: 0, wet: 0 };
  const makeLand = () => land ??= createLand(scene, { camera, renderer, sun: light });
  return {
    // Makes the land ahead (call it while the start screen shows), so the first page
    // outdoors doesn't wait for it. It stays hidden until a page is outdoors.
    prepare: () => makeLand().ready,
    // Height of the ground or water at local (x, z), in metres above the stage (0 indoors and with no place).
    heightAt: (x, z) => root.visible && land ? land.heightAt(x, z) : 0,
    // Where a model fits nearest local (x, z) (see land.js `settle`); null where nothing fits or there is no land.
    settle: (x, z, options) => root.visible && land ? land.settle(x, z, options) : null,
    // Changes whenever the land moves or changes shape, so placements are redone.
    get version() { return root.visible && land ? land.version : -1; },
    /*
     * setting: the place's catalog entry (shared/catalog/settings.js), or null for no
     * place. build: how its land lies (plan.build: water, hills, mountains), or null for
     * its defaults. ground: { snow, puddles, current } from plan.ground; clouds 0–1; wind
     * 0–1 (eased); seaWind 0–1, the answer itself, which raises the sea's waves (the
     * stage's spot depends on how high they reach, so it must not drift while the wind
     * eases). sun: unit vector toward the sun; turbidity from the light preset. side: the
     * camera side's azimuth (a new place puts its water opposite it). extent: how far the
     * cast reaches. Returns the environment map that lights the scene, or null when
     * nothing is drawn.
     */
    update(dt, { setting, build, ground, clouds, wind, seaWind, sun, turbidity, side, extent }) {
      state.indoor = damp(state.indoor, setting && !setting.biome ? 1 : 0, 3, dt);
      const outdoors = Boolean(setting?.biome) && state.indoor < .5;
      root.visible = outdoors;
      land?.update(dt, { visible: outdoors, snow: state.snow, current: ground.current, wind: seaWind });
      if (!outdoors) return null;

      // The land: the place's biome, shaped by the likeliest options of its answers (so a
      // small drift in doubt doesn't move the stage).
      makeLand();
      land.shape({
        biome: setting.biome, city: Boolean(setting.city), open: setting.land === false,
        water: likeliest(build?.water ?? { none: 1 }),
        hills: Math.round((build?.hills ?? 0) * 4) / 4, mountains: Math.round((build?.mountains ?? 0) * 4) / 4,
      }, side, seaWind);
      // The biome's plants: grown again for a new biome, placed again when the land or the cast's reach changes.
      if (land.biome && land.biome !== grownFor) grow(land.biome);
      const planted = JSON.stringify([land.version, Math.round(extent)]);
      if (planted !== plantedFor) { plantedFor = planted; plantState.extent = extent; scatter.regenerate(); }
      scatter.update();
      // Snow builds up and plants dry off over several seconds.
      state.snow = damp(state.snow, amount(ground.snow), .25, dt);
      state.wet = damp(state.wet, ground.puddles ?? 0, .25, dt);
      // Impostors bake still: the wind is left as the bake set it meanwhile.
      setTreeEnvironment({ ...!status.baking && { windStrength: .05 + .6 * wind, windDirection: DEFAULT_WIND.direction }, sun: light, snow: state.snow, wetness: state.wet });

      // Sky: the sun from the light preset; cloud cover and drift from the answers.
      for (const s of [sky, lightSky]) {
        s.sunPosition.value.copy(sun);
        s.turbidity.value = turbidity;
        s.rayleigh.value = sun.y < 0 ? .3 : SKY.rayleigh;
        s.cloudCoverage.value = damp(s.cloudCoverage.value, clouds * .85, 1, dt);
        s.cloudDensity.value = .3 + .5 * clouds;
        s.cloudSpeed.value = .00002 * (1 + 8 * wind);
      }
      // Re-light the models only when the sun or the cloud cover has changed noticeably.
      // The map is redrawn into the same render target: a new texture would make every
      // material in the scene rebuild and recompile its shaders.
      if (!litFor || litFor.angleTo(sun) > .05 || Math.abs(sky.cloudCoverage.value - litClouds) > .1) {
        litFor = sun.clone();
        litClouds = sky.cloudCoverage.value;
        lit = pmrem.fromScene(lightScene, 0, .1, 100, { renderTarget: lit });
      }
      return lit.texture;
    },
  };
}
