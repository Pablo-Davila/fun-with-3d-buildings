import * as THREE from 'three/webgpu';
import { World, WorldTerrain, DEFAULT_WORLD, BIOMES, createSample } from 'threejs-biomes';
import { Ocean, Rivers } from 'threejs-water';
import { windSpeed } from './effects.js';
import { CityGenerator, createBuildingMaterial, createRoadMaterial } from 'three/addons/generators/CityGenerator.js';

/*
 * The land outdoors: a threejs-biomes world of the place's one biome, with threejs-water's
 * sea and rivers and, for a city, three.js's CityGenerator. The biome sets the world's
 * climate (its own temperature and moisture) and Jev's answers its hills and mountains.
 * The stage stands nearest the origin where the biome is (some appear only by the sea, on
 * peaks or in the cold), with the water Jev asked for (a shore or a riverbank) behind it as
 * the camera first sees it, or out on open water far from land. The stage is held level,
 * and everything placed on it asks the land where it fits (models that float go on water,
 * the rest on dry ground).
 */
const SEED = 'jev';
// The world's shape near the coast (threejs-biomes' continent height curve and coast band):
// beaches rise out of the sea within a few dozen metres, above the waves, rather than
// lying flat for hundreds.
const COAST = { continents: { curve: [[-1, -140], [-.45, -70], [-.2, -12], [-.01, -2], [0, 0], [.01, 3], [.15, 8], [.45, 30], [1, 70]] }, rules: { coastHeight: 4 } };
export const VIEW = 300;              // metres of land drawn round the camera
// haze: the stage's own fog. bump: a quarter of the ground's fine relief (the package's default
// is 1), whose shading the pencil drawing scatters over the ground as specks.
const TERRAIN = { viewDistance: VIEW, receiveShadow: true, material: { haze: 0, bump: .25 } };
// The stage spot is chosen from a survey of the world: a grid of SURVEY.step metres out
// to SURVEY.reach round the origin.
const SURVEY = { reach: 6000, step: 150 };
const CANDIDATES = 24;                // nearest fitting cells refined to an exact spot
const FIT = .5;                       // a spot's biome weight, at least this share of the best in the survey
const CITY_SLOPE = .08;               // steepest average slope (rise per metre) a city's cell may have
const OPEN_WATER = VIEW;              // out on open water, no land within this many metres if the survey allows
const FLAT = { radius: 20, falloff: 40 };  // the stage is held level this far round
const SEABED = { depth: 30, reach: 4 * VIEW, falloff: 50 };  // out on open water, the seabed lies this deep (below the storm
                                            // waves' troughs, so it never shows between them) this far round, any land there sunk
                                            // (open water has none in sight), blending back over falloff metres
const SHORE = 12;                     // metres from the stage centre to the water's edge, at least: on a sea
                                      // shore, as far inland again as the ground lies below the waves' crests
const SEARCH = { step: 1.5, reach: 60, turns: 16 };  // how far a model looks for a spot that fits it
// Answers → world settings (see docs/SCENERY.md). The climate varies this many °C round
// the biome's own temperature, and moisture is offset from the world's mean on land.
const CLIMATE = { range: 3, moisture: .55 };
const RELIEF = { hills: [6, 120], mountains: 1400 };
// What the world needs for a biome placed by terrain rather than climate to appear at all.
const NEEDS = { volcanic: { volcanoes: { chance: 1, regionSize: 6000 } }, alpine: { mountains: 1 }, peaks: { mountains: 1 } };
const SNOW_SPREAD = 20;               // °C round the stage's own temperature over which the snow answer moves the snow line
const FLOW = [.3, 2.5];               // river flow speed for the still … rapids answers
const CALM = 2;                       // m/s of wind the sea always has (it still ripples in still air)
const FOAM = .3;                      // how much of its foam the sea shows (threejs-water's `foam`, 0–1; its whitecaps cover a storm's sea)
const SWELL = [.25, 6];               // metres the sea's longest swell rises (threejs-water `waves.amplitude`, default .25) in still air … a storm
const CITY = { seed: 94, blocksX: 2, blocksZ: 2, lotsX: 2, lotsZ: 2 };  // the smallest grid round a crossroads; 2 × 2 lots a block (three.js's default is 3 × 2)
const RIVER = .02;                    // river strength from which water is a river rather than the sea (threejs-water's own)

const lerp = THREE.MathUtils.lerp;
// Waits until a frame has been drawn, then a little more, so work that follows runs between frames.
export const afterFrame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
// How strongly the world's one biome holds a sampled point (0 where its rule doesn't place it).
const strength = sample => sample.count ? sample.weights[0] : 0;

export function createLand(scene, { camera, renderer, sun, environment }) {
  const world = new World({ seed: SEED, ...COAST });
  const scratch = createSample(), wave = { depth: 0, height: 0, surface: [0, 0, 0], normal: [0, 1, 0] };
  const root = new THREE.Group();
  scene.add(root);
  const state = { key: '', crest: 0, biome: null, spot: null, city: null, cityBounds: null, flatten: null, seaNear: false, riverNear: false, temperature: 0, wind: -1, light: null, foam: '', skyLight: 1, version: 0 };
  let terrain = null, ocean = null, rivers = null;
  // Each part is made between frames.
  const ready = (async () => {
    terrain = await WorldTerrain.create({ world, camera, scene, ...TERRAIN, createWorker: () => new Worker('/vendor/threejs-biomes/worker.js', { type: 'module' }) });
    // It adds itself to the scene (whose renders also update it); it belongs in `root`, hidden
    // until a page is outdoors, or it would draw over the start screen while the water is made.
    root.add(terrain.object);
    await afterFrame();
    // The sea and rivers update only while some lie within sight (see `update`). The sea
    // reflects the sky's light (`environment`), not whatever the scene's is at the moment,
    // which would rebuild its material when a page moves outdoors.
    ocean = await Ocean.create({ world, camera, renderer, sun, environment, foam: FOAM });
    await afterFrame();
    rivers = await Rivers.create({ world, camera, renderer, sun, maxDistance: VIEW });
    root.add(ocean.object, rivers.object);
    if (state.spot) moveTo(state.spot);
  })();

  // Water at world (x, z): how deep it is (0 on dry land) and its surface height.
  const waterAt = (x, z) => {
    const s = world.sample(x, z);
    return s.waterLevel > s.elevation ? { depth: s.waterLevel - s.elevation, level: s.waterLevel, river: s.river } : { depth: 0, level: s.elevation, river: 0 };
  };
  // Local (stage) coordinates ↔ world coordinates: the stage spot is at the origin.
  const wx = x => x + (state.spot?.x ?? 0), wz = z => z + (state.spot?.z ?? 0), base = () => state.spot?.h ?? 0;
  const inCity = (x, z) => {
    const b = state.cityBounds;
    return b && b.blocks.some(([x0, z0, x1, z1]) => x > x0 && x < x1 && z > z0 && z < z1);
  };

  // Sets the sea's wind (the scene's wind speed, effects.js) and, with it, how high its swell
  // rolls (whole metres per second, so the waves are rebuilt only on a real change); returns the speed.
  function setWind(wind) {
    const speed = Math.max(CALM, Math.round(windSpeed(wind)));
    if (speed !== state.wind) {
      state.wind = speed;
      const strength = (speed - CALM) / (windSpeed(1) - CALM);
      ocean.set({ wind: { speed }, waves: { amplitude: lerp(...SWELL, strength * strength) } });
    }
    return speed;
  }

  // The temperature below which snow lies, for a snow answer: from well below the stage's own to well above it.
  const snowLine = snow => state.temperature - SNOW_SPREAD + 2 * SNOW_SPREAD * snow;

  function moveTo(spot) {
    const origin = [spot.x, spot.h, spot.z];
    terrain?.setOrigin(origin);
    ocean?.setOrigin(origin);
    rivers?.setOrigin(origin);
  }

  // A grid of the world round the origin: heights, which cells are sea or river, which
  // are deep ocean (threejs-biomes' own depth for it), and how strongly the biome holds each.
  function survey() {
    const n = Math.round(2 * SURVEY.reach / SURVEY.step) + 1, h = new Float32Array(n * n), wet = new Uint8Array(n * n), deep = new Uint8Array(n * n), fit = new Float32Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const s = world.sample(-SURVEY.reach + i * SURVEY.step, -SURVEY.reach + j * SURVEY.step), k = i * n + j;
      h[k] = s.elevation;
      fit[k] = strength(s);
      if (s.waterLevel > s.elevation) {
        wet[k] = s.river >= RIVER ? 2 : 1;
        deep[k] = s.waterLevel - s.elevation >= world.options.rules.deepWater;
      }
    }
    return { n, h, wet, deep, fit, at: (i, j) => i * n + j, x: i => -SURVEY.reach + i * SURVEY.step };
  }

  // Out on open water: the deep sea nearest the origin with no land within OPEN_WATER,
  // or the sea furthest from land when the survey has none that far out.
  function openSpot({ n, wet, deep, at, x }) {
    const reach = Math.ceil(OPEN_WATER / SURVEY.step);
    let best = null;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (wet[at(i, j)] !== 1 || !deep[at(i, j)]) continue;
      let shore = Infinity;
      for (let di = -reach; di <= reach; di++) for (let dj = -reach; dj <= reach; dj++) {
        const a = i + di, b = j + dj;
        if (a >= 0 && b >= 0 && a < n && b < n && !wet[at(a, b)]) shore = Math.min(shore, Math.hypot(di, dj) * SURVEY.step);
      }
      const score = shore === Infinity ? Infinity : shore, near = Math.hypot(x(i), x(j));
      if (!best || score > best.score || score === best.score && near < best.near) best = { score, near, x: x(i), z: x(j) };
    }
    if (!best) return null;
    return { x: best.x, z: best.z, h: waterAt(best.x, best.z).level, afloat: true };
  }

  /*
   * The dry spot nearest the origin where the biome is (at least FIT of its strongest in
   * the survey), with the water asked for (shore or river) behind the stage, SHORE metres
   * off, or no water next to it; a city also needs level ground for its blocks.
   */
  function findSpot(grid, { water: kind, behind, city, crest }) {
    const { n, h, wet, fit, at, x } = grid, wantWet = { shore: 1, river: 2 }[kind] ?? 0;
    let fitted = 0;
    for (let k = 0; k < fit.length; k++) if (!wet[k]) fitted = Math.max(fitted, fit[k]);
    const dirs = Array.from({ length: 8 }, (_, d) => [Math.round(Math.cos(d * Math.PI / 4)), Math.round(Math.sin(d * Math.PI / 4))]);
    const cells = [];
    for (let i = 2; i < n - 2; i++) for (let j = 2; j < n - 2; j++) {
      const k = at(i, j);
      if (wet[k] || fit[k] < FIT * fitted) continue;
      let toward = -Infinity, nearWet = false, slope = 0;
      for (const [di, dj] of dirs) {
        slope += Math.abs(h[at(i + di, j + dj)] - h[k]) / SURVEY.step / 8;
        for (const r of [1, 2]) {
          const c = at(i + r * di, j + r * dj);
          if (wet[c]) nearWet = true;
          if (wantWet && wet[c] === wantWet) toward = Math.max(toward, (di * behind.x + dj * behind.z) / Math.hypot(di, dj));
        }
      }
      if (wantWet ? toward < .5 : nearWet) continue;
      if (city && slope > CITY_SLOPE) continue;
      cells.push({ near: Math.hypot(x(i), x(j)), x: x(i), z: x(j) });
    }
    cells.sort((a, b) => a.near - b.near);
    const gap = city ? Math.max(city.layout.cityW, city.layout.cityD) / 2 + city.layout.street : SHORE;
    for (const cell of cells.slice(0, CANDIDATES)) {
      const spot = refine(cell, { wantWet, behind, gap, city, crest });
      if (spot) return spot;
    }
    const cell = cells[0] ?? { x: 0, z: 0 };
    return { x: cell.x, z: cell.z, h: world.height(cell.x, cell.z), shore: Infinity };
  }

  // The exact spot near a surveyed cell: on a shore, `gap` metres inland from where the
  // water starts behind it, and on a sea shore on ground above `crest` (how high the
  // waves reach above sea level); elsewhere the cell itself. Null when it doesn't fit.
  function refine(cell, { wantWet, behind, gap, city, crest }) {
    let { x, z } = cell, shore = Infinity;
    if (wantWet) {
      let edge = null;
      for (let d = 0; d < 3 * SURVEY.step && edge === null; d += 2) {
        const w = waterAt(cell.x + behind.x * d, cell.z + behind.z * d);
        if (w.depth > 0 && (w.river >= RIVER ? 2 : 1) === wantWet) edge = d;
      }
      if (edge === null) return null;
      if (wantWet === 1 && !city) {
        const above = world.options.seaLevel + crest;
        while (gap <= edge + SURVEY.step && world.height(cell.x + behind.x * (edge - gap), cell.z + behind.z * (edge - gap)) < above) gap += 2;
        if (gap > edge + SURVEY.step) return null;
      }
      x = cell.x + behind.x * (edge - gap); z = cell.z + behind.z * (edge - gap); shore = gap;
    }
    if (waterAt(x, z).depth > 0) return null;
    if (city) for (const [fx, fz] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
      if (waterAt(x + fx * city.layout.cityW / 2, z + fz * city.layout.cityD / 2).depth > 0) return null;
    }
    return { x, z, h: world.height(x, z), shore };
  }

  function buildCity(on) {
    if (!on) return void (state.city?.removeFromParent(), state.city = state.cityBounds = null);
    if (state.city) return;
    const city = new CityGenerator(CITY), L = city.layout;
    const group = new THREE.Group();
    const road = new THREE.Mesh(new THREE.PlaneGeometry(L.cityW + 2 * L.street, L.cityD + 2 * L.street).rotateX(-Math.PI / 2), createRoadMaterial(L));
    road.position.y = .01;
    road.receiveShadow = true;
    group.add(road, city.build({ building: createBuildingMaterial(L, city.seedNode) }));
    root.add(group);
    // Each block's building zone (inside its sidewalk), where nothing else can stand.
    const blocks = [];
    for (let bx = 0; bx < L.blocksX; bx++) for (let bz = 0; bz < L.blocksZ; bz++) {
      const x0 = -L.cityW / 2 + bx * (L.blockW + L.street), z0 = -L.cityD / 2 + bz * (L.blockD + L.street);
      blocks.push([x0 + L.sidewalkWidth, z0 + L.sidewalkWidth, x0 + L.blockW - L.sidewalkWidth, z0 + L.blockD - L.sidewalkWidth]);
    }
    state.city = group;
    state.cityBounds = { blocks, half: [L.cityW / 2 + L.street, L.cityD / 2 + L.street], generator: city };
  }

  return {
    ready,
    get version() { return state.version; },
    /*
     * Shapes the world for a place and moves the stage to its spot (only when the place
     * changes). place: { biome: a threejs-biomes biome id, city: true for a city street,
     * open: true out on open water, water: 'none' | 'river' | 'shore', hills 0–1,
     * mountains 0–1 }; facing: the camera side's azimuth,
     * so the water lies behind the stage; wind 0–1, the answer (not an eased value). A new
     * wind only changes the waves; the spot is chosen again only if they would reach it.
     */
    shape(place, facing, wind) {
      // How high the sea's waves reach (threejs-water's own waves at the answered wind):
      // the stage waits for the sea.
      if (!ocean) return;
      setWind(wind);
      const crest = ocean.surfaceWaves.reduce((sum, wave) => sum + Math.abs(wave.amplitude), 0);
      const key = JSON.stringify(place);
      if (key === state.key && (crest <= state.crest || state.spot.afloat || state.spot.h >= world.options.seaLevel + crest)) return;
      state.key = key;
      state.crest = crest;
      const biome = state.biome = BIOMES.find(b => b.id === place.biome);
      const needs = NEEDS[biome.placement] ?? {};
      world.set({
        biomes: [biome],
        climate: { baseTemperature: biome.temperature, temperatureRange: CLIMATE.range, moistureBias: THREE.MathUtils.clamp(biome.moisture - CLIMATE.moisture, -.5, .5) },
        hills: { height: lerp(...RELIEF.hills, place.hills) },
        mountains: { height: RELIEF.mountains * Math.max(place.mountains, needs.mountains ?? 0) },
        volcanoes: needs.volcanoes ?? DEFAULT_WORLD.volcanoes,
      });
      buildCity(place.city);
      if (state.flatten) world.removeModifier(state.flatten);
      state.flatten = null;
      const city = state.cityBounds?.generator, grid = survey();
      const spot = place.open && openSpot(grid) || findSpot(grid, { water: place.water, behind: { x: -Math.sin(facing), z: -Math.cos(facing) }, city, crest });
      // The stage is held level; out on the water, the seabed in sight is lowered instead.
      if (!spot.afloat) {
        const radius = city ? Math.hypot(...state.cityBounds.half) + 10 : Math.min(FLAT.radius, spot.shore - 4);
        state.flatten = { type: 'circle', center: [spot.x, 0, spot.z], radius, falloff: city ? 60 : Math.min(FLAT.falloff, spot.shore), height: spot.h };
      } else state.flatten = { type: 'circle', center: [spot.x, 0, spot.z], radius: SEABED.reach, falloff: SEABED.falloff, height: world.options.seaLevel - SEABED.depth };
      world.addModifier(state.flatten);
      // Out on the water no ground is in sight (it lies SEABED.depth down, past the view), so none is drawn.
      terrain.object.visible = !spot.afloat;
      state.spot = spot;
      // The sea and rivers are drawn only when some lie within sight.
      const near = [false, false, false];
      for (let i = 0; i < grid.n; i++) for (let j = 0; j < grid.n; j++)
        if (Math.hypot(grid.x(i) - spot.x, grid.x(j) - spot.z) < VIEW) near[grid.wet[grid.at(i, j)]] = true;
      state.seaNear = near[1]; state.riverNear = near[2];
      state.temperature = world.sample(spot.x, spot.z).temperature;
      moveTo(spot);
      state.version++;
    },
    /*
     * visible: false with no place; snow 0–1 (see `snowLine`); current 0–1
     * river flow; wind 0–1; light: the DirectionalLight lighting the scene now (the sun, or the
     * moon at night), which lights the water's body and glint (threejs-water's `sun`); skyLight 0–1, how much of the sky's light gets through its clouds
     * (the water reflects that much of it: threejs-water's `environmentIntensity`); foam: the
     * water's foam colour (a Color; threejs-water's `foamColor`).
     */
    update(dt, { visible, snow, current, wind, light, skyLight, foam }) {
      root.visible = visible && Boolean(terrain);
      if (!terrain || !state.spot) return;
      ocean.object.visible = state.seaNear;
      rivers.object.visible = state.riverNear;
      if (root.visible && state.seaNear) ocean.update(dt);
      if (root.visible && state.riverNear) rivers.update(dt);
      terrain.uniforms.snowTemperature.value = snowLine(snow);
      // The ground's own sun (snow melts first on slopes facing it): the key light's direction.
      terrain.uniforms.sunDirection.value.subVectors(sun.position, sun.target.position).normalize();
      setWind(wind);
      rivers.set({ flowSpeed: lerp(...FLOW, current) });
      const foamColor = '#' + foam.getHexString();
      if (foamColor !== state.foam) {
        state.foam = foamColor;
        ocean.set({ foamColor });
        rivers.set({ foamColor });
      }
      if (light !== state.light) {
        state.light = light;
        ocean.set({ sun: light });
        rivers.set({ sun: light });
      }
      if (Math.abs(skyLight - state.skyLight) > .01) {
        state.skyLight = skyLight;
        ocean.set({ environmentIntensity: skyLight });
        rivers.set({ environmentIntensity: skyLight });
      }
    },
    // The place's biome (its threejs-biomes definition, with its scatter table), or null before the first place.
    get biome() { return state.biome; },
    // Ground height at local (x, z), metres above the stage.
    groundAt: (x, z) => state.spot ? world.height(wx(x), wz(z)) - base() : 0,
    // Height of what stands at local (x, z), the ground or the water's surface, metres above the stage.
    heightAt(x, z) {
      if (!state.spot) return 0;
      const s = world.sample(wx(x), wz(z));
      return (s.waterLevel > s.elevation ? s.waterLevel : s.elevation) - base();
    },
    // Water at local (x, z): its depth and surface height above the stage (depth 0 on dry land).
    waterAt(x, z) { const w = waterAt(wx(x), wz(z)); return { depth: w.depth, level: w.depth > 0 ? w.level - base() : 0 }; },
    // Whether local (x, z) is open sea (not land, a river or a lake).
    seaAt(x, z) {
      if (!state.spot || !state.seaNear) return false;
      const w = waterAt(wx(x), wz(z));
      return w.depth > 0 && w.river < RIVER;
    },
    // How high the sea's waves stand at local (x, z) now, metres above the still sea
    // (threejs-water's own waves, which the sea draws), wherever the sea is (see `seaAt`);
    // 0 with no sea near. Local is the sea's render space: its origin is the stage spot.
    waveAt: (x, z) => state.spot && state.seaNear ? ocean.waterAt(x, 0, z, wave).height : 0,
    // How strongly the biome holds local (x, z), 0–1: 0 in water, in the city's blocks and where its rule doesn't place it.
    plantsAt(x, z) {
      if (!state.spot || inCity(x, z)) return 0;
      const s = world.sample(wx(x), wz(z), scratch);
      return s.waterLevel > s.elevation ? 0 : strength(s);
    },
    /*
     * The nearest spot to local (x, z) where a model fits: on water at least `draft` deep
     * when it floats, otherwise on dry ground outside the city's blocks; at least `clear`
     * metres from the stage centre. Returns { x, z, y } (y: the water surface or ground),
     * or null when nothing within reach fits.
     */
    settle(x, z, { floats = false, draft = .5, clear = 0 } = {}) {
      const fits = (px, pz) => {
        if (Math.hypot(px, pz) < clear) return null;
        const w = this.waterAt(px, pz);
        if (floats) return w.depth >= draft ? { x: px, z: pz, y: w.level } : null;
        return w.depth > 0 || inCity(px, pz) ? null : { x: px, z: pz, y: this.groundAt(px, pz) };
      };
      for (let r = 0; r <= SEARCH.reach; r += SEARCH.step) {
        const turns = r ? SEARCH.turns : 1;
        for (let t = 0; t < turns; t++) {
          const a = t / turns * Math.PI * 2, spot = fits(x + Math.sin(a) * r, z + Math.cos(a) * r);
          if (spot) return spot;
        }
      }
      return null;
    },
  };
}
