import * as THREE from 'three/webgpu';
import { Fn, min, max, vec4, smoothstep, emissive } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { Scatter, disposeLayers, fitLodBudget } from 'threejs-scatter';
import { createVegetationLayers, setTreeEnvironment, species as PLANTS } from 'threejs-trees';
import { createLand, afterFrame } from './land.js';

const damp = THREE.MathUtils.damp;
// Plants on the land (threejs-trees species and rocks, streamed by threejs-scatter), from
// the scatter tables of the biomes round the stage (threejs-biomes): each species takes
// the closest spacing any of them gives it, and its density at each point is the biomes'
// weights there times their probabilities, scaled to that spacing (points per area go as
// 1 / spacing²). Trees share one set of points, so trunks never meet. Plants grow right
// up to the cast and the camera, only not on the cast, in the lane between them, in
// water, on snow or in a city.
const VEGETATION = { seed: 3, variants: 3, impostor: { mode: 'octahedral', frames: 8, size: 512, hemisphere: true, alphaTest: .5 } };
const VEGETATION_REACH = 900;  // metres round the camera
const TRIANGLE_BUDGET = 3e6;  // triangles each set of plants may draw (threejs-trees' default), see fitDetail
const TREE_HEIGHT = 4;        // species at least this tall (preset height, metres) are trees: shared points, far impostors
const FOREST_CLEARING = 1;    // metres between the cast's reach and the nearest trunks and rocks
const COVER_CLEARING = 1.5;   // half-width of the lane low plants leave toward the camera
const PLANT_EDGE = 2;         // metres over which plants thicken to the full density
// A biome's clumping (0–1) as threejs-scatter stands: this many spacings across, about half the ground.
const STANDS = { spacings: 14, threshold: .5 };
// The sky as drawn is exposed darker than the sky that lights the scene, so it reads as
// blue rather than white over the horizon.
const SKY_GAIN = .2, SKY_LIGHT_GAIN = .5;
// An amount whose lowest option is "None" (snow): answers up to NONE_DOUBT are a "None"
// held with some doubt and show nothing.
const NONE_DOUBT = .1;
const amount = level => Math.max(0, (level ?? 0) - NONE_DOUBT) / (1 - NONE_DOUBT);
const SKY_PEAK = 1.2;  // the brightest the sky is drawn: only the sun reaches above 1
const likeliest = answer => Object.keys(answer).reduce((a, b) => answer[b] > answer[a] ? b : a);
const triangles = geometry => Math.floor((geometry.index ? geometry.index.count : geometry.getAttribute('position').count) / 3);

/*
 * createVegetationLayers fits the detail distances of all the layers it makes to one
 * triangle budget. Plants made one species at a time (so no frame waits for more than
 * one) are fitted together here instead, the same way: `made` lists each species' layers
 * with its density.
 */
function fitDetail(made) {
  const layers = made.flatMap(({ layers, density }) => layers.map(layer => ({ layer, share: density / layers.length })));
  const fit = fitLodBudget(layers.map(({ layer, share }) => ({
    distances: [...layer.lods.map(lod => lod.distance), ...layer.impostor ? [layer.impostor.distance] : []],
    triangles: layer.lods.map(lod => triangles(lod.geometry)),
    instancesPerM2: .6 / layer.spacing ** 2 * Math.min(1, share),
    impostor: Boolean(layer.impostor),
  })), TRIANGLE_BUDGET);
  layers.forEach(({ layer }, i) => layer.lods.forEach((lod, j) => { lod.distance = fit.distances[i][j]; }));
}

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
 * A place built from Jev's answers: outdoors, a physical sky with its own clouds
 * (three.js SkyMesh) over the land (land.js: a threejs-biomes world with its sea, rivers
 * and city), with its biomes' plants (threejs-trees). The sky also lights the scene
 * (environment map). Indoors nothing is drawn yet (the stage's
 * studio backdrop shows). camera: what the land and plants stream round; sun: the key
 * light (lights the water, shines through leaves); renderer: bakes the plants' far
 * impostors and computes the waves. compile(object): compiles an object's shaders before
 * it shows (post.js).
 */
export function createPlace(scene, pmrem, { camera, sun: light, renderer, compile }) {
  const root = new THREE.Group();
  scene.add(root);

  // The sky is physically bright; it is drawn at the exposure three.js's sky example
  // uses, capped so it doesn't white out the frame. Only the sun's core, the part
  // above 1, gives off light, so only it glows.
  const makeSky = gain => {
    const mesh = new SkyMesh();
    mesh.scale.setScalar(2000);
    const physical = mesh.material.colorNode;
    mesh.material.colorNode = Fn(() => {
      const color = min(physical.rgb.mul(gain), SKY_PEAK);
      emissive.assign(color.mul(smoothstep(1, SKY_PEAK, max(color.r, max(color.g, color.b)))));
      return vec4(color, 1);
    })();
    return mesh;
  };
  const sky = makeSky(SKY_GAIN);
  // A second sky in its own scene renders the environment map the models reflect,
  // without the sun disc (which would glint on every model).
  const lightSky = makeSky(SKY_LIGHT_GAIN);
  lightSky.showSunDisc.value = 0;
  const lightScene = new THREE.Scene();
  lightScene.add(lightSky);
  let lit = null, litFor = null, litClouds = -1;

  // The land is created the first time a place is outdoors.
  let land = null;
  const groundOf = (x, z) => land ? land.groundAt(x, z) : 0;

  // Plants, on the land as it stands at its current spot.
  const status = { baking: 0 };  // plant sets being made (their impostors bake meanwhile)
  const vegetation = (() => {
    let bakes = Promise.resolve();  // one at a time: each renders through the shared renderer
    // layers: species name → { density, clearing, by: biome index → density at full weight }.
    const state = { layers: {}, side: 0, snow: 0 };
    const open = (x, z, clearing) => {
      const along = x * Math.sin(state.side) + z * Math.cos(state.side), across = Math.abs(x * Math.cos(state.side) - z * Math.sin(state.side));
      return THREE.MathUtils.smoothstep(along > 0 ? across : Math.hypot(x, z), clearing, clearing + PLANT_EDGE);
    };
    const density = (name, x, z) => {
      const layer = state.layers[name], s = layer && land?.plantsAt(x, z, state.snow);
      if (!s) return 0;
      let d = 0;
      for (let k = 0; k < s.count; k++) d += s.weights[k] * (layer.by[s.biomes[k]] ?? 0);
      return d / layer.density * open(x, z, layer.clearing);
    };
    const scatter = Scatter.create({ camera, terrain: groundOf, layers: [], seed: VEGETATION.seed, maxDistance: VEGETATION_REACH });
    let kinds = '', plantedFor = '', layers = [];
    // Compiles the plants' shaders before they show: a scatter that is never drawn makes
    // one of each mesh the real one can draw (every level of detail and impostor).
    const precompile = async built => {
      const probe = new Scatter({ camera, terrain: groundOf, layers: built, seed: VEGETATION.seed, maxDistance: VEGETATION_REACH });
      built.forEach((layer, i) => { for (let level = 0; level < layer.lods.length + (layer.impostor ? 1 : 0); level++) probe.ensurePool(i, level, 1); });
      try { await compile(probe.object); } finally { probe.dispose(); }
    };
    // Trees get impostors far off; low plants and rocks are too small for them and end
    // with their simplified mesh instead. The plants are made one species at a time
    // between frames, and the scene keeps drawing while their impostors bake, so it
    // stays smooth; they show all at once when they are ready, compiled.
    const grow = sets => bakes = bakes.then(async () => {
      const names = JSON.stringify(sets), current = () => names === kinds;
      if (!current()) return;  // the land moved on meanwhile
      status.baking++;
      const built = [], release = holdShaders(renderer);
      try {
        for (const { species, impostors } of sets) {
          const made = [];
          for (const one of species) {
            await afterFrame();
            if (!current()) break;
            const layers = await createVegetationLayers({ ...VEGETATION, renderer: impostors ? renderer : undefined, species: [one], density, triangleBudget: Infinity });
            made.push({ layers, density: one.density });
            built.push(...layers);
          }
          fitDetail(made);
        }
        if (current() && built.length) await precompile(built);
      } finally { status.baking--; release(); }
      if (!current()) return disposeLayers(built);
      const old = layers;
      scatter.set({ layers: layers = built });
      disposeLayers(old);
    });
    return {
      object: scatter.object,
      update: () => scatter.update(),
      // biomes: the biome definitions round the stage; side: the camera's azimuth;
      // snow: the snow answer 0–1; version: the land's (what plants grow on).
      plant(biomes, { side, snow, version, extent }) {
        const goal = { side: Math.round(side / .2) * .2, snow: Math.round(snow * 4) / 4 };
        const key = JSON.stringify([goal, biomes.map(b => b.id), version, Math.round(extent)]);
        if (key === plantedFor) return;
        plantedFor = key;
        // Each species' entries across the biomes, at the closest spacing any gives it.
        const found = new Map();
        for (const biome of biomes) for (const entry of biome.scatter) {
          const kind = found.get(entry.species) ?? { entries: [], spacing: Infinity, cluster: 0 };
          kind.entries.push({ index: land.biomeIndex(biome.id), ...entry });
          kind.spacing = Math.min(kind.spacing, entry.spacing);
          kind.cluster = Math.max(kind.cluster, entry.cluster);
          found.set(entry.species, kind);
        }
        const isTree = name => (PLANTS[name]?.height ?? 0) >= TREE_HEIGHT;
        const treeSpacing = Math.min(...[...found].filter(([name]) => isTree(name)).map(([, kind]) => kind.spacing));
        const trees = [], others = [], next = {};
        for (const [name, kind] of [...found].sort((a, b) => a[1].spacing - b[1].spacing)) {
          const tree = isTree(name), spacing = tree ? treeSpacing : kind.spacing, by = {};
          for (const e of kind.entries) by[e.index] = (by[e.index] ?? 0) + e.probability * (spacing / e.spacing) ** 2;
          const most = Math.round(Math.max(...Object.values(by)) * 100) / 100;
          if (!most) continue;
          next[name] = { density: most, by, clearing: PLANTS[name] && !tree ? COVER_CLEARING : extent + FOREST_CLEARING };
          (tree ? trees : others).push({
            name, density: most, spacing, ...(tree && { group: 'trees' }),
            cluster: kind.cluster ? { scale: STANDS.spacings * spacing, threshold: STANDS.threshold, strength: kind.cluster } : null,
          });
        }
        Object.assign(state, goal, { layers: next });
        const sets = [{ species: trees, impostors: true }, { species: others, impostors: false }];
        const names = JSON.stringify(sets);
        if (names !== kinds) { kinds = names; grow(sets); } else scatter.regenerate();
      },
    };
  })();
  root.add(sky, vegetation.object);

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
     * place. build: how its land lies (plan.build: water, lie, hills, mountains), or null
     * for its defaults. ground: { snow, puddles, current } from plan.ground; clouds 0–1;
     * wind 0–1 (eased); seaWind 0–1, the answer itself, which raises the sea's waves (the
     * stage's spot depends on how high they reach, so it must not drift while the wind
     * eases). sun: unit vector toward the sun; turbidity from the light preset. side:
     * the camera side's azimuth (plants leave a lane toward it; a new place puts its
     * water opposite it). extent: how far the cast reaches. Returns the environment map
     * that lights the scene, or null when nothing is drawn.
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
        water: likeliest(build?.water ?? { none: 1 }), lie: likeliest(build?.lie ?? { valley: 1 }),
        hills: Math.round((build?.hills ?? 0) * 4) / 4, mountains: Math.round((build?.mountains ?? 0) * 4) / 4,
      }, side, seaWind);
      // Snow builds up and plants dry off over several seconds.
      state.snow = damp(state.snow, amount(ground.snow), .25, dt);
      state.wet = damp(state.wet, ground.puddles ?? 0, .25, dt);
      vegetation.plant(land.biomes, { side, snow: amount(ground.snow), version: land.version, extent });
      vegetation.update();
      // Impostors bake still: the wind is left as the bake set it meanwhile.
      setTreeEnvironment({ ...!status.baking && { windStrength: .05 + .6 * wind }, sun: light, snow: state.snow, wetness: state.wet });

      // Sky: the sun from the light preset; cloud cover and drift from the answers.
      for (const s of [sky, lightSky]) {
        s.sunPosition.value.copy(sun);
        s.turbidity.value = turbidity;
        s.rayleigh.value = sun.y < 0 ? .3 : 2;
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
