import * as THREE from 'three/webgpu';
import { texture, uv } from 'three/tsl';
import { Scatter, disposeLayers, fitLodBudget } from 'threejs-scatter';
import { createVegetationLayers, setTreeEnvironment, species, rocks, triangleCount } from 'threejs-trees';
import { WIND_DIRECTION } from './effects.js';
import { createLand, afterFrame, VIEW } from './land.js';
import { fromView, fromSweep } from './keep-clear.js';
import { loadLeafLibrary } from './leaf-atlases.js';

const damp = THREE.MathUtils.damp;
// Plants: the biome's own scatter table (threejs-biomes) grown by threejs-trees and spread
// by threejs-scatter round the camera. threejs-trees draws each plant full, then simplified,
// then as an impostor (a baked picture) with distance; the distances are pulled in until the
// triangles expected fit TRIANGLE_BUDGET (threejs-trees' default). The small plants (below)
// are fitted each to an even share of it, as their own calls would; the trees share what
// those leave, fitted together as each species arrives (see `fit`), so a woodland's few tree
// species aren't held to the share of the ferns and rocks that need little of theirs.
const TRIANGLE_BUDGET = 3e6;
// No dithered band between a plant's levels (threejs-trees' default .12): its dots show as
// see-through speckles; plants switch level outright instead.
const CROSSFADE = 0;
// Where each level ends for a 15 m tree, before the budget scales them (threejs-trees'
// default [35, 110, 600]); each species scales them by its size. Only the full level casts
// shadows, so its longer range carries the trees' shadows farther. The simplified level
// costs about a quarter of a full tree, so it reaches over three times as far: the trees
// behind the cast stay meshes rather than flat impostors. Plants under the budget (ferns,
// rocks) keep these ranges, so they stay meshes far beyond the default; the trees are over
// it, so the budget alone sets theirs.
const LOD_DISTANCES = [100, 320, 1200];
// Small plants (shrubs, ferns, rocks: under SMALL_PLANT metres) reach their simplified level and
// their picture soon, which in a sparse place leaves the few plants near the cast patchy. Their levels
// reach farther by how sparse the biome's plants are next to a woodland's (DENSE plants per m², counted
// as threejs-trees counts them), as the cost of drawing them grows with their number: up to WIDEST times.
const SMALL_PLANT = 3, DENSE = .0475, WIDEST = 4;
const sizeOf = name => species[name]?.height ?? rocks[name]?.size ?? Infinity;
const plantsPerM2 = biome => biome.scatter.reduce((sum, entry) => sum + .6 * entry.probability / entry.spacing ** 2, 0);
const TILE = 24;          // metres per scatter tile (see the scatter below)
const CAST_CLEARING = 1;  // metres between the cast's reach and the nearest plant
// Floor plants (a threejs-trees species under this `height`, metres: ferns, flowers, grass
// tufts) grow right up to the cast's reach, without the clearing.
const FLOOR_PLANT = 1;
// The view is kept clear too: taller plants stay off the ground between the cast and
// where the shot stands, as far either side as the cast reaches and their crowns spread at
// the height the camera looks through (keep-clear.js), so the camera never stands inside a
// tree or looks at the cast through one. The shot's spot shifts as the
// framing follows moving subjects (a swinging axe, a galloping horse), so plants are
// placed again only once it is this share of the clearing's half-width away from the
// spot they were placed for (a new shot); until then it stays well inside the cleared ground.
const VIEW_SLACK = .5;
// An amount whose lowest option is "None" (snow): answers up to NONE_DOUBT are a "None"
// held with some doubt and show nothing.
const NONE_DOUBT = .1;
const amount = level => Math.max(0, (level ?? 0) - NONE_DOUBT) / (1 - NONE_DOUBT);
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

// Turns the plants' impostor pictures the right way up. threejs-scatter 0.1.0 reads its
// baked atlas bottom row first, but three.js (r187, WebGPU and WebGL alike) keeps a render
// target's picture top row first, so every far tree stood on its crown. The atlases are
// found among the textures the impostor materials sample, and each is flipped in place.
// Remove this once threejs-scatter samples its atlas the way three.js stores it.
function uprightImpostors(renderer, layers) {
  const atlases = new Set(), seen = new Set();
  // The material's node graphs share nodes widely, so each is visited once.
  const visit = node => {
    if (!node?.isNode || seen.has(node)) return;
    seen.add(node);
    if (node.isTextureNode && node.value?.isRenderTargetTexture) atlases.add(node.value);
    for (const child of node.getChildren()) visit(child);
  };
  for (const { impostor } of layers) if (impostor) Object.values(impostor.material).forEach(visit);
  if (!atlases.size) return;
  const previous = { target: renderer.getRenderTarget(), mrt: renderer.getMRT(), autoClear: renderer.autoClear };
  const copy = new THREE.MeshBasicNodeMaterial(), quad = new THREE.QuadMesh(copy);
  renderer.setMRT(null);
  renderer.autoClear = true;
  try {
    for (const atlas of atlases) {
      const target = atlas.renderTarget;
      const flipped = new THREE.RenderTarget(target.width, target.height, { depthBuffer: false, type: atlas.type });
      for (const [from, to, uvNode] of [[atlas, flipped, uv().flipY()], [flipped.texture, target, uv()]]) {
        copy.outputNode = texture(from, uvNode);
        copy.needsUpdate = true;
        renderer.setRenderTarget(to);
        quad.render(renderer);
      }
      flipped.dispose();
    }
  } finally {
    copy.dispose();
    renderer.setRenderTarget(previous.target);
    renderer.setMRT(previous.mrt);
    renderer.autoClear = previous.autoClear;
  }
}

/*
 * A place built from Jev's answers: outdoors, the land (land.js: a threejs-biomes world of
 * the place's biome, with its sea, rivers and city) and the biome's plants (the stage draws
 * the sky). Indoors nothing is drawn yet (the stage's studio backdrop shows). camera: what
 * the land and plants stream round; sun: the key light (lights the water, shines through
 * leaves); environment: the sky's light, which the sea reflects; renderer: computes the waves
 * and bakes the plants' impostors. compile(object): compiles an object's shaders before
 * it shows; inTurn(job): runs job(renderer) (a bake) while no other compile runs (post.js).
 */
export function createPlace(scene, { camera, sun: light, environment, renderer, compile, inTurn }) {
  const root = new THREE.Group();
  scene.add(root);

  // The land is created the first time a place is outdoors.
  let land = null;
  const groundOf = (x, z) => land ? land.groundAt(x, z) : 0;
  const plantState = { extent: 0, top: 0, lanes: [], lanesKey: '', view: { x: 0, y: 0, z: 0 }, sweep: null };
  // No further than the land is drawn. Tiles are generated within threejs-scatter's per-frame
  // build budget, but a tile is never split: smaller tiles than its default (64 m) keep each
  // one's work inside a frame, so plants stream in without stalls.
  const scatter = Scatter.create({ camera, terrain: groundOf, layers: [], maxDistance: VIEW, tileSize: TILE });
  // Where the biome holds the ground, off the cast's ground, its view and the travellers' lanes.
  const clearing = name => (species[name]?.height ?? Infinity) < FLOOR_PLANT ? 0 : CAST_CLEARING;
  const fromLane = (lane, x, z) => {
    const t = THREE.MathUtils.clamp((x - lane.x) * lane.dx + (z - lane.z) * lane.dz, -lane.length, lane.length);
    return Math.hypot(x - lane.x - lane.dx * t, z - lane.z - lane.dz * t) - lane.width;
  };
  // Floor plants don't count their leaves either: they grow right up to the cast.
  const density = (name, x, z) => {
    const clear = clearing(name), crowned = clear > 0 ? name : null, ground = groundOf(x, z);
    return fromView(crowned, x, z, ground, plantState) < clear || fromSweep(crowned, x, z, ground, plantState) < clear
      || plantState.lanes.some(lane => fromLane(lane, x, z) < clear) ? 0 : land.plantsAt(x, z);
  };
  const status = { baking: 0 };  // plant sets being made (their impostors bake meanwhile)
  let layers = [], grownFor = null, plantedFor = -1, bakes = Promise.resolve();
  // The leaf atlases drawn ahead (leaf-atlases.js), fetched while the start screen shows.
  const leaves = loadLeafLibrary().catch(error => { console.warn('Leaf atlases not loaded', error); return null; });
  // Compiles the plants' shaders before they show: a scatter that is never drawn makes
  // one of each mesh the real one can draw (every level of detail and impostor).
  const precompile = async built => {
    const probe = new Scatter({ camera, terrain: groundOf, layers: built, maxDistance: VIEW });
    built.forEach((layer, i) => { for (let level = 0; level < layer.lods.length + (layer.impostor ? 1 : 0); level++) probe.ensurePool(i, level, 1); });
    try { await compile(probe.object); } finally { probe.dispose(); }
  };
  // What a layer's levels cost in triangles round the camera, as threejs-trees reckons it
  // (fitLodBudget): its levels' distances as made, triangles, and plants per m² (a species'
  // variants share its density).
  const costOf = (layer, entry, variants, small) => ({
    small,
    distances: [...layer.lods.map(lod => lod.distance), ...layer.impostor ? [layer.impostor.distance] : []],
    triangles: layer.lods.map(lod => triangleCount(lod.geometry)),
    instancesPerM2: .6 / entry.spacing ** 2 * Math.min(1, entry.probability / variants),
    impostor: Boolean(layer.impostor),
  });
  const trianglesOf = costs => costs.reduce((sum, c) => sum + c.triangles.reduce((s, t, i) => s + c.instancesPerM2 * Math.PI * (c.distances[i] ** 2 - (c.distances[i - 1] ?? 0) ** 2) * t, 0), 0);
  // The trees' levels end as far as the budget the small plants leave them allows.
  function fit(all) {
    const costs = all.map(layer => layer.cost), trees = costs.filter(c => !c.small);
    const { distances } = fitLodBudget(trees, Math.max(TRIANGLE_BUDGET - trianglesOf(costs.filter(c => c.small)), TRIANGLE_BUDGET / 4));
    all.filter(layer => !layer.cost.small).forEach((layer, i) => layer.lods.forEach((lod, j) => { lod.distance = distances[i][j]; }));
  }
  // The plants are made one species at a time between frames, one set at a time (each
  // bakes its impostors through the shared renderer), and the scene keeps drawing
  // meanwhile. A new biome's plants stream in: the old ones go at once, and each species
  // shows, compiled, as soon as it is made (threejs-scatter places only the new one).
  function grow(biome) {
    grownFor = biome;
    const current = () => grownFor === biome;  // false once the place has changed
    const old = layers;
    scatter.set({ layers: layers = [] });
    disposeLayers(old);
    const widen = THREE.MathUtils.clamp(Math.sqrt(DENSE / plantsPerM2(biome)), 1, WIDEST);
    bakes = bakes.then(async () => {
      if (!current()) return;
      const assets = await leaves;
      status.baking++;
      const release = holdShaders(renderer);
      try {
        for (const entry of biome.scatter) {
          await afterFrame();
          if (!current()) break;
          const small = sizeOf(entry.species) < SMALL_PLANT;
          const made = await inTurn(async renderer => {
            const made = await createVegetationLayers({ assets, style: 'textured', triangleBudget: small ? TRIANGLE_BUDGET / biome.scatter.length : Infinity, crossfade: CROSSFADE,
              lodDistances: sizeOf(entry.species) < SMALL_PLANT ? LOD_DISTANCES.map(d => d * widen) : LOD_DISTANCES, species: [{ name: entry.species, spacing: entry.spacing, density: entry.probability }], density, renderer });
            uprightImpostors(renderer, made);
            return made;
          });
          if (current() && made.length) await precompile(made);
          if (!current()) { disposeLayers(made); break; }
          for (const layer of made) layer.cost = costOf(layer, entry, made.length, small);
          fit(layers = [...layers, ...made]);
          scatter.set({ layers });
        }
      } finally { status.baking--; release(); }
    });
  }
  root.add(scatter.object);

  const state = { indoor: 0, snow: 0, wet: 0 };
  const makeLand = () => land ??= createLand(scene, { camera, renderer, sun: light, environment });
  return {
    // Makes the land ahead (call it while the start screen shows), so the first page
    // outdoors doesn't wait for it. It stays hidden until a page is outdoors.
    prepare: () => makeLand().ready,
    // Height of the ground or water at local (x, z), in metres above the stage (0 indoors and with no place).
    heightAt: (x, z) => root.visible && land ? land.heightAt(x, z) : 0,
    // Whether local (x, z) is open sea, and how high its waves stand there now (metres above
    // the still sea; see land.js).
    seaAt: (x, z) => root.visible && land ? land.seaAt(x, z) : false,
    waveAt: (x, z) => root.visible && land ? land.waveAt(x, z) : 0,
    get crest() { return root.visible && land ? land.crest : 0; },
    // Where a model fits nearest local (x, z) (see land.js `settle`); null where nothing fits or there is no land.
    settle: (x, z, options) => root.visible && land ? land.settle(x, z, options) : null,
    // Changes whenever the land moves or changes shape, so placements are redone.
    get version() { return root.visible && land ? land.version : -1; },
    /*
     * setting: the place's catalog entry (shared/catalog/settings.js), or null for no
     * place. build: how its land lies (plan.build: water, hills, mountains), or null for
     * its defaults. ground: { snow, puddles, current } from plan.ground; wind
     * 0–1 (eased, gusts included); seaWind 0–1, the answer itself, which raises the sea's waves (the
     * stage's spot depends on how high they reach, so it must not drift while the wind
     * eases). key: the DirectionalLight lighting the scene now (the sun, or the moon at night). skyLight 0–1: how much of the sky's light gets through its clouds. foam: the water's foam colour (a Color). side: the
     * camera side's azimuth (a new place puts its water opposite it). extent: how far the
     * cast reaches; top: how high it stands (local y); lanes: the lines travellers walk (stage.js), kept clear of plants too;
     * view: where the shot stands, before it moves (local x, y, z); sweep: the lane a following shot moves
     * along (as stage.js lanes, its middle relative to the followed subject), or null. Returns whether the place
     * is outdoors (drawn).
     */
    update(dt, { setting, build, ground, wind, seaWind, key, skyLight, foam, side, extent, top, lanes, view, sweep }) {
      state.indoor = damp(state.indoor, setting && !setting.biome ? 1 : 0, 3, dt);
      const outdoors = Boolean(setting?.biome) && state.indoor < .5;
      root.visible = outdoors;
      land?.update(dt, { visible: outdoors, snow: state.snow, current: ground.current, wind: seaWind, light: key, skyLight, foam });
      if (!outdoors) return false;

      // The land: the place's biome, shaped by the likeliest options of its answers (so a
      // small drift in doubt doesn't move the stage).
      makeLand();
      land.shape({
        biome: setting.biome, city: Boolean(setting.city), open: setting.land === false,
        water: likeliest(build?.water ?? { none: 1 }),
        hills: Math.round((build?.hills ?? 0) * 4) / 4, mountains: Math.round((build?.mountains ?? 0) * 4) / 4,
      }, side, seaWind);
      // The biome's plants, on its open land only (a city street has its own street trees; open
      // water has no land in sight): grown again for a new biome, placed again when the land
      // changes, the cast reaches into them (a smaller cast keeps its clearing, so plants don't
      // vanish and regrow), the travellers' lanes change or the shot moves well away.
      const planted = !setting.city && setting.land !== false;
      scatter.object.visible = planted;
      if (planted) {
        if (land.biome && land.biome !== grownFor) grow(land.biome);
        const reach = Math.ceil(extent);
        const lanesKey = JSON.stringify([...lanes, ...sweep ? [sweep] : []].map(lane => Object.values(lane).map(v => Math.round(v * 10))));
        const moved = Math.hypot(view.x - plantState.view.x, view.y - plantState.view.y, view.z - plantState.view.z) > VIEW_SLACK * (plantState.extent + CAST_CLEARING);
        if (land.version !== plantedFor || reach > plantState.extent || Math.ceil(top) > plantState.top || lanesKey !== plantState.lanesKey || moved) {
          const kept = land.version === plantedFor;
          Object.assign(plantState, { extent: Math.max(reach, kept ? plantState.extent : 0), top: Math.max(Math.ceil(top), kept ? plantState.top : 0), lanes, lanesKey, view: { x: view.x, y: view.y, z: view.z }, sweep });
          plantedFor = land.version;
          scatter.regenerate();
        }
        scatter.update();
      }
      // Snow builds up and plants dry off over several seconds.
      state.snow = damp(state.snow, amount(ground.snow), .25, dt);
      state.wet = damp(state.wet, ground.puddles ?? 0, .25, dt);
      // Impostors bake still: the wind is left as the bake set it meanwhile.
      setTreeEnvironment({ ...!status.baking && { windStrength: .05 + .6 * wind, windDirection: WIND_DIRECTION.toArray() }, sun: light, snow: state.snow, wetness: state.wet });

      return true;
    },
  };
}
