import * as THREE from 'three/webgpu';
import { World, WorldTerrain, DEFAULT_WORLD, createSample } from 'threejs-biomes';
import { Ocean, Rivers } from 'threejs-water';
import { CityGenerator, createBuildingMaterial, createRoadMaterial } from 'three/addons/generators/CityGenerator.js';

/*
 * The land outdoors: one threejs-biomes world, with threejs-water's sea and rivers and,
 * for a city, three.js's CityGenerator. The place's biome sets the world's climate (the
 * biome's own temperature and moisture) and Jev's answers its hills and mountains; the
 * stage then stands where that biome is, in a valley, on a hillside or summit, on a
 * shore or riverbank or away from water, with the water behind the stage as the camera
 * first sees it, or out on open water far from land. The world is drawn only a small
 * patch round the stage, the stage held level, and everything placed on it asks the
 * land where it fits (models that float go on water, the rest on dry ground).
 */
const SEED = 'jev';
// The world's shape near the coast (threejs-biomes' continent height curve and coast band):
// beaches rise out of the sea within a few dozen metres, above the waves, rather than
// lying flat for hundreds.
const COAST = { continents: { curve: [[-1, -140], [-.45, -70], [-.2, -12], [-.01, -2], [0, 0], [.01, 3], [.15, 8], [.45, 30], [1, 70]] }, rules: { coastHeight: 4 } };
const VIEW = 1500;                    // metres of land drawn round the camera
const TERRAIN = { viewDistance: VIEW, lodFactor: 1.2, minChunkSize: 4, receiveShadow: true, material: { haze: 0 } };
const OCEAN = { spectrum: { resolution: 128 } };
// The stage spot is chosen from a survey of the world: a grid of SURVEY.step metres out
// to SURVEY.reach round the origin.
const SURVEY = { reach: 6000, step: 150 };
const CANDIDATES = 24;                // best-scoring cells refined to an exact spot
const FIT = .5;                       // a spot's biome weight, at least this share of the best in the survey
const OPEN_WATER = VIEW;              // out on open water, no land within this many metres if the survey allows
const NEAR_BIOMES = { reach: 900, step: 150, weight: .05 };  // biomes this strong this near the stage grow their plants
const FLAT = { radius: 20, falloff: 40 };  // the stage is held level this far round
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
const WIND = [2, 16];                 // ocean wind speed (m/s) for still air … a gale
const CITY = { seed: 94, blocksX: 2, blocksZ: 2 };
const RIVER = .02;                    // river strength from which water is a river rather than the sea (threejs-water's own)

const lerp = THREE.MathUtils.lerp;
// Waits until a frame has been drawn, then a little more, so work that follows runs between frames.
export const afterFrame = () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
const weightOf = (sample, index) => { for (let k = 0; k < sample.count; k++) if (sample.biomes[k] === index) return sample.weights[k]; return 0; };

export function createLand(scene, { camera, renderer, sun }) {
  const world = new World({ seed: SEED, ...COAST });
  const scratch = createSample();
  const root = new THREE.Group();
  scene.add(root);
  const state = { key: '', spot: null, city: null, cityBounds: null, flatten: null, seaNear: false, riverNear: false, temperature: 0, wind: -1, near: [], version: 0 };
  let terrain = null, ocean = null, rivers = null;
  // Each part is made between frames.
  const ready = (async () => {
    terrain = await WorldTerrain.create({ world, camera, scene, ...TERRAIN, createWorker: () => new Worker('/vendor/threejs-biomes/worker.js', { type: 'module' }) });
    await afterFrame();
    // The sea and rivers update only while some lie within sight (see `update`).
    ocean = await Ocean.create({ world, camera, renderer, sun, ...OCEAN });
    await afterFrame();
    rivers = await Rivers.create({ world, camera, renderer, sun, maxDistance: VIEW });
    terrain.object.removeFromParent();
    root.add(terrain.object, ocean.object, rivers.object);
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

  // Sets the sea's wind (whole metres per second, so the waves are rebuilt only on a real change); returns the speed.
  function setWind(wind) {
    const speed = Math.round(lerp(...WIND, wind));
    if (speed !== state.wind) { state.wind = speed; ocean.set({ wind: { speed } }); }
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
  // are deep ocean (threejs-biomes' own depth for it), and how strongly the place's
  // biome holds each.
  function survey(biome) {
    const n = Math.round(2 * SURVEY.reach / SURVEY.step) + 1, h = new Float32Array(n * n), wet = new Uint8Array(n * n), deep = new Uint8Array(n * n), fit = new Float32Array(n * n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const s = world.sample(-SURVEY.reach + i * SURVEY.step, -SURVEY.reach + j * SURVEY.step), k = i * n + j;
      h[k] = s.elevation;
      fit[k] = weightOf(s, biome);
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
    return { x: best.x, z: best.z, h: waterAt(best.x, best.z).level, shore: 0, afloat: true };
  }

  /*
   * The spot that best fits the answers. A valley floor is low with the land rising far
   * off, a summit high with the land falling away, a hillside half-way up with ground
   * rising on one side and falling on the other; a shore or riverbank has its water
   * behind the stage, SHORE metres off; a city needs dry level ground for its blocks.
   * All of them stand where the place's biome is strong.
   */
  function findSpot(grid, { lie, water: kind, behind, city, crest }) {
    const { n, h, wet, deep, fit, at, x } = grid, wantWet = { shore: 1, river: 2 }[kind] ?? 0;
    let low = Infinity, high = -Infinity, fitted = 0;
    for (let k = 0; k < h.length; k++) if (!wet[k]) { low = Math.min(low, h[k]); high = Math.max(high, h[k]); fitted = Math.max(fitted, fit[k]); }
    const span = Math.max(1, high - low), dirs = Array.from({ length: 8 }, (_, d) => [Math.round(Math.cos(d * Math.PI / 4)), Math.round(Math.sin(d * Math.PI / 4))]);
    const scored = [];
    for (let i = 4; i < n - 4; i++) for (let j = 4; j < n - 4; j++) {
      const k = at(i, j);
      if (wet[k] || fit[k] < FIT * fitted) continue;
      let slope = 0, rise = 0, far = 0, lowest = Infinity, highest = -Infinity, toward = -Infinity, nearWet = false;
      for (const [di, dj] of dirs) {
        const d1 = (h[at(i + di, j + dj)] - h[k]) / span;
        slope += Math.abs(h[at(i + di, j + dj)] - h[k]) / SURVEY.step / 8;
        rise += d1 / 8; lowest = Math.min(lowest, d1); highest = Math.max(highest, d1);
        far += (h[at(i + 4 * di, j + 4 * dj)] - h[k]) / span / 8;
        for (const r of [1, 2]) {
          const c = at(i + r * di, j + r * dj);
          if (wet[c]) nearWet = true;
          if (wantWet && wet[c] === wantWet) toward = Math.max(toward, (di * behind.x + dj * behind.z) / Math.hypot(di, dj));
        }
      }
      if (wantWet ? toward < .5 : nearWet) continue;
      if (city && slope > .08) continue;
      const altitude = (h[k] - low) / span;
      const lies = { valley: 2 * far - 2 * altitude - 4 * slope, summit: -2 * rise + altitude - slope, slope: 2 * Math.min(highest, -lowest) - Math.abs(altitude - .45) - .5 * slope };
      const score = (lies[lie] ?? lies.valley) + fit[k] + toward - Math.hypot(x(i), x(j)) / 1e5;
      scored.push({ score, x: x(i), z: x(j) });
    }
    scored.sort((a, b) => b.score - a.score);
    const gap = city ? Math.max(city.layout.cityW, city.layout.cityD) / 2 + city.layout.street : SHORE;
    for (const cell of scored.slice(0, CANDIDATES)) {
      const spot = refine(cell, { wantWet, behind, gap, city, crest });
      if (spot) return spot;
    }
    const cell = scored[0] ?? { x: 0, z: 0 };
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
     * open: true out on open water, water: 'none' | 'river' | 'shore', lie: 'valley' |
     * 'slope' | 'summit', hills 0–1, mountains 0–1 }; facing: the camera side's azimuth,
     * so the water lies behind the stage; wind 0–1, the answer (not an eased value, so the
     * spot is chosen once per place and wind).
     */
    shape(place, facing, wind) {
      // How high the sea's waves reach (threejs-water's own waves at the answered wind):
      // the stage waits for the sea.
      if (!ocean) return;
      const key = JSON.stringify([place, setWind(wind)]);
      if (key === state.key) return;
      state.key = key;
      const crest = ocean.surfaceWaves.reduce((sum, wave) => sum + Math.abs(wave.amplitude), 0);
      const biomes = world.options.biomes, index = biomes.findIndex(b => b.id === place.biome), biome = biomes[index];
      const needs = NEEDS[biome.placement] ?? {};
      world.set({
        climate: { baseTemperature: biome.temperature, temperatureRange: CLIMATE.range, moistureBias: THREE.MathUtils.clamp(biome.moisture - CLIMATE.moisture, -.5, .5) },
        hills: { height: lerp(...RELIEF.hills, place.hills) },
        mountains: { height: RELIEF.mountains * Math.max(place.mountains, needs.mountains ?? 0) },
        volcanoes: needs.volcanoes ?? DEFAULT_WORLD.volcanoes,
      });
      buildCity(place.city);
      if (state.flatten) world.removeModifier(state.flatten);
      state.flatten = null;
      const city = state.cityBounds?.generator, grid = survey(index);
      const spot = place.open && openSpot(grid) || findSpot(grid, { lie: place.lie, water: place.water, behind: { x: -Math.sin(facing), z: -Math.cos(facing) }, city, crest });
      // The stage is held level, except out on the water.
      if (!spot.afloat) {
        const radius = city ? Math.hypot(...state.cityBounds.half) + 10 : Math.min(FLAT.radius, spot.shore - 4);
        state.flatten = { type: 'circle', center: [spot.x, 0, spot.z], radius, falloff: city ? 60 : Math.min(FLAT.falloff, spot.shore), height: spot.h };
        world.addModifier(state.flatten);
      }
      state.spot = spot;
      // The sea and rivers are drawn only when some lie within sight.
      const near = [false, false, false];
      for (let i = 0; i < grid.n; i++) for (let j = 0; j < grid.n; j++)
        if (Math.hypot(grid.x(i) - spot.x, grid.x(j) - spot.z) < VIEW) near[grid.wet[grid.at(i, j)]] = true;
      state.seaNear = near[1]; state.riverNear = near[2];
      state.temperature = world.sample(spot.x, spot.z).temperature;
      // The biomes round the stage, whose plants grow there.
      const found = new Set(), r = NEAR_BIOMES.reach;
      for (let dx = -r; dx <= r; dx += NEAR_BIOMES.step) for (let dz = -r; dz <= r; dz += NEAR_BIOMES.step) {
        const s = world.sample(spot.x + dx, spot.z + dz);
        for (let k = 0; k < s.count; k++) if (s.weights[k] >= NEAR_BIOMES.weight) found.add(s.biomes[k]);
      }
      state.near = [...found].map(i => biomes[i]);
      moveTo(spot);
      state.version++;
    },
    /*
     * visible: false indoors or with no place; snow 0–1 (see `snowLine`); current 0–1
     * river flow; wind 0–1.
     */
    update(dt, { visible, snow, current, wind }) {
      root.visible = visible && Boolean(terrain);
      if (!terrain || !state.spot) return;
      ocean.object.visible = state.seaNear;
      rivers.object.visible = state.riverNear;
      if (root.visible && state.seaNear) ocean.update(dt);
      if (root.visible && state.riverNear) rivers.update(dt);
      terrain.uniforms.snowTemperature.value = snowLine(snow);
      setWind(wind);
      rivers.set({ flowSpeed: lerp(...FLOW, current) });
    },
    // The biomes round the stage (threejs-biomes biome definitions), whose plants grow there.
    get biomes() { return state.near; },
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
    /*
     * Where plants can grow at local (x, z) for a snow answer (0–1), not in water, on snow
     * or in the city: the world's sample there (its `biomes`, indices into
     * `world.options.biomes`, and their `weights`; valid until the next call), else null.
     */
    plantsAt(x, z, snow) {
      if (!state.spot) return null;
      const c = state.cityBounds;
      if (c && Math.abs(x) < c.half[0] && Math.abs(z) < c.half[1]) return null;
      const s = world.sample(wx(x), wz(z), scratch);
      return s.waterLevel > s.elevation || s.temperature < snowLine(snow) ? null : s;
    },
    // Index of a biome by id in the world's biome list (what `plantsAt` refers to).
    biomeIndex: id => world.options.biomes.findIndex(b => b.id === id),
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
