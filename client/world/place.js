import * as THREE from 'three/webgpu';
import { texture, uv, screenUV } from 'three/tsl';
import { SPZLoader } from 'three/addons/loaders/SPZLoader.js';
import { GaussianSplat } from 'three/addons/objects/GaussianSplat.js';
import { Scatter, disposeLayers, fitLodBudget } from 'threejs-scatter';
import { createVegetationLayers, setTreeEnvironment, species, rocks, triangleCount } from 'threejs-trees';
import { WIND_DIRECTION } from '../stage/effects.js';
import { createLand, afterFrame } from './land.js';
import { createCuller } from './cull.js';
import { fromView, fromSweep } from './keep-clear.js';
import { loadLeafLibrary } from './leaf-atlases.js';
import { createRoomBounds } from './room-bounds.js';
import { settings } from '../../shared/catalog/index.js';

const damp = THREE.MathUtils.damp;
// ms a room may take to build, from when it is first chosen, before the page goes on without it (it appears
// once built). Its file is fetched ahead (prepareRooms), so this only runs out on a slow connection.
const ROOM_MOST = 8000;
// Plants: the biome's scatter table (threejs-biomes), grown by threejs-trees, spread round the camera by
// threejs-scatter. Farther plants are simplified, then impostors (baked pictures); those distances shrink
// until the triangles fit TRIANGLE_BUDGET (threejs-trees' default). Each small plant gets an even share; the
// trees share what is left (see `fit`).
const TRIANGLE_BUDGET = 3e6;
// Share of a level's distance over which plants dither to the next (threejs-trees' default .12): the dots
// show as speckles, so none.
const CROSSFADE = 0;
// Where each level ends for a 15 m tree, before the budget scales it (threejs-trees' default [35, 110, 600]).
// The simplified level costs about a quarter of a full tree and casts shadows here too, so it reaches far:
// trees behind the cast stay meshes rather than flat impostors.
const LOD_DISTANCES = [100, 320, 1200];
// Plants under SMALL_PLANT metres simplify early, which looks patchy where they are few. Their levels reach
// farther the sparser the biome is next to a woodland (DENSE plants per m²), up to WIDEST times.
const SMALL_PLANT = 3,
  DENSE = 0.0475,
  WIDEST = 4;
const sizeOf = name => species[name]?.height ?? rocks[name]?.size ?? Infinity;
const plantsPerM2 = biome =>
  biome.scatter.reduce((sum, entry) => sum + (0.6 * entry.probability) / entry.spacing ** 2, 0);
const TILE = 24; // metres per scatter tile (see the scatter below)
const PLANT_VIEW = 100; // metres round the camera plants are drawn (the land reaches farther: land.js VIEW)
const CAST_CLEARING = 1; // metres between the cast's reach and the nearest plant
// Plants under this height (metres: ferns, flowers, grass) grow right up to the cast, without the clearing.
const FLOOR_PLANT = 1;
// Taller plants also stay off the ground between the cast and the camera (keep-clear.js), so no shot stands
// in a tree or looks through one. Within a page the cleared ground only grows, and only when a new shot or
// lane reaches past it by more than this share of its half-width: placing plants again is slow.
const VIEW_SLACK = 0.5;
// For amounts whose lowest option is "None" (snow): answers up to this are "None" held with some doubt.
const NONE_DOUBT = 0.1;
const amount = level => Math.max(0, (level ?? 0) - NONE_DOUBT) / (1 - NONE_DOUBT);
const likeliest = answer => Object.keys(answer).reduce((a, b) => (answer[b] > answer[a] ? b : a));
// Keeps the shader programs three.js frees until the returned function is called. Each impostor bake disposes
// its materials, so every tree variant would otherwise recompile the same shaders.
function holdShaders(renderer) {
  const pipelines = renderer._pipelines;
  if (!pipelines) return () => {};
  const held = new Map(); // pipeline or program → the method that frees it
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

// Turns the impostor pictures the right way up: threejs-scatter 0.1.0 reads its atlas bottom row first, but
// three.js (r187) stores it top row first, so far trees stood on their crowns. Remove once threejs-scatter is
// fixed.
function uprightImpostors(renderer, layers) {
  const atlases = new Set(),
    seen = new Set();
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
  const copy = new THREE.MeshBasicNodeMaterial(),
    quad = new THREE.QuadMesh(copy);
  renderer.setMRT(null);
  renderer.autoClear = true;
  try {
    for (const atlas of atlases) {
      const target = atlas.renderTarget;
      const flipped = new THREE.RenderTarget(target.width, target.height, { depthBuffer: false, type: atlas.type });
      for (const [from, to, uvNode] of [
        [atlas, flipped, uv().flipY()],
        [flipped.texture, target, uv()],
      ]) {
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
 * A place built from Jev's answers: the land (land.js) and its biome's plants. The sky is lighting.js's.
 *
 * camera            what the land and plants stream round
 * sun               the key light: lights the water, shines through leaves
 * environment       the sky's light, which the sea reflects
 * renderer          computes the waves and bakes the impostors
 * compile(object)   compiles an object's shaders before it shows
 * inTurn(job)       runs a bake while no other compile runs (post.js)
 */
export function createPlace(scene, { camera, sun: light, environment, renderer, compile, inTurn }) {
  const root = new THREE.Group();
  scene.add(root);

  // The land is created the first time a place is drawn.
  let land = null;
  const groundOf = (x, z) => (land ? land.groundAt(x, z) : 0);
  // The cleared ground: how far the cast reaches, how high it stands, and every shot ({ view }), traveller's
  // lane ({ lane }) and followed lane ({ view, sweep }) cleared on this page. Each page starts afresh, so a
  // long story in one place doesn't wear its plants away.
  const plantState = { extent: 0, top: 0, clearings: [] };
  // Tiles smaller than threejs-scatter's default (64 m): a tile is never split between frames, so big ones
  // stall.
  const scatter = Scatter.create({ camera, terrain: groundOf, layers: [], maxDistance: PLANT_VIEW, tileSize: TILE });
  // Where the biome holds the ground, off the cast's ground, its view and the travellers' lanes.
  const clearing = name => ((species[name]?.height ?? Infinity) < FLOOR_PLANT ? 0 : CAST_CLEARING);
  const fromLane = (lane, x, z) => {
    const t = THREE.MathUtils.clamp((x - lane.x) * lane.dx + (z - lane.z) * lane.dz, -lane.length, lane.length);
    return Math.hypot(x - lane.x - lane.dx * t, z - lane.z - lane.dz * t) - lane.width;
  };
  // How far (x, z) is outside a clearing, for the plant `name` standing on `ground` there. A named plant also
  // keeps its crown out of the line of sight (keep-clear.js).
  const fromClearing = (c, x, z, name = null, ground = 0) => {
    const { extent, top } = plantState;
    return c.sweep
      ? fromSweep(name, x, z, ground, { sweep: c.sweep, view: c.view, extent })
      : c.lane
        ? fromLane(c.lane, x, z)
        : fromView(name, x, z, ground, { view: c.view, extent, top });
  };
  const cleared = (x, z, margin, name, ground) =>
    plantState.clearings.some(c => fromClearing(c, x, z, name, ground) < margin);
  // Whether a clearing is already cleared: points along its middle lie at least (1 - VIEW_SLACK) of its
  // half-width inside.
  const covered = c => {
    const margin = -(1 - VIEW_SLACK) * (c.lane ? c.lane.width : plantState.extent),
      steps = [-1, -0.5, 0, 0.5, 1];
    const points = c.lane
      ? steps.map(t => [c.lane.x + t * c.lane.length * c.lane.dx, c.lane.z + t * c.lane.length * c.lane.dz])
      : c.sweep
        ? steps.flatMap(t =>
            [0, 0.5, 1].map(v => [
              c.sweep.x + t * c.sweep.length * c.sweep.dx + v * c.view.x,
              c.sweep.z + t * c.sweep.length * c.sweep.dz + v * c.view.z,
            ]),
          )
        : steps.filter(t => t >= 0).map(t => [t * c.view.x, t * c.view.z]);
    // Crowns are cleared for a camera's height, so only a clearing from about the same spot, at least as
    // high, counts.
    const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) <= VIEW_SLACK * plantState.extent;
    const high =
      c.lane ||
      plantState.clearings.some(
        o =>
          o.view &&
          o.view.y >= c.view.y - 1 &&
          near(o.view, c.view) &&
          (c.sweep
            ? o.sweep && near(o.sweep, c.sweep) && o.sweep.dx * c.sweep.dx + o.sweep.dz * c.sweep.dz > 0.99
            : !o.sweep),
      );
    return high && points.every(([x, z]) => cleared(x, z, margin));
  };
  // Floor plants don't count their leaves either: they grow right up to the cast.
  const density = (name, x, z) => {
    const clear = clearing(name);
    return cleared(x, z, clear, clear > 0 ? name : null, groundOf(x, z)) ? 0 : land.plantsAt(x, z);
  };
  const status = { baking: 0 }; // plant sets being made (their impostors bake meanwhile)
  let layers = [],
    grownFor = null,
    plantedFor = -1,
    plantedPage = null,
    bakes = Promise.resolve();
  // The leaf atlases drawn ahead (leaf-atlases.js), fetched while the start screen shows.
  const leaves = loadLeafLibrary().catch(error => {
    console.warn('Leaf atlases not loaded', error);
    return null;
  });
  // Compiles the plants' shaders before they show, using a scatter that is never drawn with one of each mesh.
  const precompile = async built => {
    const probe = new Scatter({ camera, terrain: groundOf, layers: built, maxDistance: PLANT_VIEW });
    built.forEach((layer, i) => {
      for (let level = 0; level < layer.lods.length + (layer.impostor ? 1 : 0); level++) probe.ensurePool(i, level, 1);
    });
    try {
      await compile(probe.object);
    } finally {
      probe.dispose();
    }
  };
  // What a layer costs in triangles, as threejs-trees' fitLodBudget reckons it. A species' variants share its
  // density.
  const costOf = (layer, entry, variants, small) => ({
    small,
    distances: [...layer.lods.map(lod => lod.distance), ...(layer.impostor ? [layer.impostor.distance] : [])],
    triangles: layer.lods.map(lod => triangleCount(lod.geometry)),
    instancesPerM2: (0.6 / entry.spacing ** 2) * Math.min(1, entry.probability / variants),
    impostor: Boolean(layer.impostor),
  });
  const trianglesOf = costs =>
    costs.reduce(
      (sum, c) =>
        sum +
        c.triangles.reduce(
          (s, t, i) => s + c.instancesPerM2 * Math.PI * (c.distances[i] ** 2 - (c.distances[i - 1] ?? 0) ** 2) * t,
          0,
        ),
      0,
    );
  // The trees' levels end as far as the budget the small plants leave them allows.
  function fit(all) {
    const costs = all.map(layer => layer.cost),
      trees = costs.filter(c => !c.small);
    const { distances } = fitLodBudget(
      trees,
      Math.max(TRIANGLE_BUDGET - trianglesOf(costs.filter(c => c.small)), TRIANGLE_BUDGET / 4),
    );
    all
      .filter(layer => !layer.cost.small)
      .forEach((layer, i) =>
        layer.lods.forEach((lod, j) => {
          lod.distance = distances[i][j];
        }),
      );
  }
  // Makes a biome's plants one species at a time between frames. The old ones go at once; each new species
  // shows as soon as it is compiled.
  function grow(biome) {
    grownFor = biome;
    const current = () => grownFor === biome; // false once the place has changed
    const old = layers;
    scatter.set({ layers: (layers = []) });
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
            const made = await createVegetationLayers({
              assets,
              style: 'textured',
              triangleBudget: small ? TRIANGLE_BUDGET / biome.scatter.length : Infinity,
              crossfade: CROSSFADE,
              lodDistances: sizeOf(entry.species) < SMALL_PLANT ? LOD_DISTANCES.map(d => d * widen) : LOD_DISTANCES,
              species: [{ name: entry.species, spacing: entry.spacing, density: entry.probability }],
              density,
              renderer,
            });
            uprightImpostors(renderer, made);
            for (const layer of made) for (const lod of layer.lods) lod.castShadow = true;
            return made;
          });
          if (current() && made.length) await precompile(made);
          if (!current()) {
            disposeLayers(made);
            break;
          }
          for (const layer of made) layer.cost = costOf(layer, entry, made.length, small);
          fit((layers = [...layers, ...made]));
          scatter.set({ layers });
        }
      } finally {
        status.baking--;
        release();
      }
    });
  }
  root.add(scatter.object);
  const cull = createCuller();

  // Indoor places: a real room captured as Gaussian splats (shared/catalog/settings.js `splat`). Its file is
  // fetched and unzipped behind the start screen (prepareRooms), and the room is built the first time it is
  // chosen, while the last picture is held (`building`). The cast stands at its origin, on its floor, and the
  // room turns so its audience side (+z) faces the shot's side, as a new outdoor place puts its water opposite
  // the camera. The room is drawn on its own into one picture that the stage shows as its background
  // (drawRoom): its millions of see-through splats then blend into one target, not into each of the stage
  // pass's targets (post.js), which is several times faster, and the cast always stands in front of it.
  const rooms = new Map(),
    roomFiles = new Map(),
    roomScene = new THREE.Scene(),
    roomSize = new THREE.Vector2();
  let roomShown = null,
    roomWanted = null,
    // The open space of the room in view, as it is turned now (room-bounds.js); null with none. `bounded`
    // counts its changes, so placements are redone.
    bounds = null,
    boundsFor = null,
    bounded = 0,
    roomTurn = 0;
  const roomTarget = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType });
  // The picture, laid over the screen as it was drawn (as a plain background it would show upside down).
  const roomPicture = texture(roomTarget.texture, screenUV);
  // A room's file, unzipped by the browser off the main thread; parsed later, when the room is built.
  function roomFile(setting) {
    if (!roomFiles.has(setting.id))
      roomFiles.set(
        setting.id,
        fetch(new URL('../../assets/models/' + setting.splat.file, import.meta.url), { priority: 'low' })
          .then(response => {
            if (!response.ok) throw new Error(`${response.status} ${response.url}`);
            return response.arrayBuffer();
          })
          .then(async buffer => {
            const head = new Uint8Array(buffer, 0, 2);
            // Not gzip: SPZ 4 (SPZLoader reads it whole), or SPZ the server already unzipped.
            if (head[0] !== 0x1f || head[1] !== 0x8b)
              return new DataView(buffer).getUint32(4, true) === 4 ? { buffer } : { bytes: new Uint8Array(buffer) };
            const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'));
            return { bytes: new Uint8Array(await new Response(stream).arrayBuffer()) };
          })
          .catch(error => {
            roomFiles.delete(setting.id); // tried again when the room is chosen
            throw error;
          }),
      );
    return roomFiles.get(setting.id);
  }
  // Draws `target` (a scene) for the camera into the room's picture.
  function drawInto(target) {
    renderer.getDrawingBufferSize(roomSize);
    if (roomTarget.width !== roomSize.x || roomTarget.height !== roomSize.y) roomTarget.setSize(roomSize.x, roomSize.y);
    const previous = { target: renderer.getRenderTarget(), mrt: renderer.getMRT() };
    renderer.setRenderTarget(roomTarget);
    renderer.setMRT(null);
    try {
      renderer.render(target, camera);
    } finally {
      renderer.setRenderTarget(previous.target);
      renderer.setMRT(previous.mrt);
    }
  }
  // The room's entry: { splat } once built, { failed } if it could not be; builds it on first use.
  function roomFor(setting) {
    if (!rooms.has(setting.id)) {
      const entry = { splat: null, failed: false, since: performance.now() };
      rooms.set(setting.id, entry);
      roomFile(setting)
        .then(async ({ bytes, buffer }) => {
          roomFiles.delete(setting.id); // the bytes are not needed once parsed
          const loader = new SPZLoader();
          const splat = new GaussianSplat(await (bytes ? loader.parseRawSPZ(bytes) : loader.parse(buffer)));
          // Compiled and drawn once on its own before it is shown, so its first frame doesn't stall.
          const warm = new THREE.Scene().add(splat);
          await renderer.compileAsync(warm, camera);
          drawInto(warm);
          splat.visible = false;
          roomScene.add(splat);
          entry.splat = splat;
        })
        .catch(error => {
          entry.failed = true;
          console.warn('Room not loaded', setting.id, error);
        });
    }
    return rooms.get(setting.id);
  }

  const state = { snow: 0, wet: 0 };
  const makeLand = () => (land ??= createLand(scene, { camera, renderer, sun: light, environment }));
  return {
    // Makes the land and fetches the leaf atlases ahead, behind the start screen. The land stays hidden until
    // a page has a place.
    prepare: () => Promise.all([makeLand().ready, leaves]),
    // Fetches and unzips every room's file ahead, after the rest is prepared, so a room is quick to build.
    prepareRooms() {
      for (const setting of settings) if (setting.splat) roomFile(setting).catch(() => {});
    },
    // Height of the ground or water at local (x, z), in metres above the stage (0 with no place).
    heightAt: (x, z) => (root.visible && land ? land.heightAt(x, z) : 0),
    // Whether local (x, z) is open sea, and its waves' height there now (metres above the still sea).
    seaAt: (x, z) => (root.visible && land ? land.seaAt(x, z) : false),
    waveAt: (x, z) => (root.visible && land ? land.waveAt(x, z) : 0),
    // Where a model fits nearest local (x, z), or null (land.js `settle`).
    settle: (x, z, options) =>
      bounds ? bounds.settle(x, z) : root.visible && land ? land.settle(x, z, options) : null,
    // How far one can walk from local (x, z) both ways along `yaw`, a lane `width` wide to its left kept free:
    // within a room's floor (room-bounds.js), and without end elsewhere.
    reach: (x, z, yaw, width) => (bounds ? bounds.reach(x, z, yaw, width) : Infinity),
    // Metres a flier may circle round the local origin: to a room's nearest wall, and without end elsewhere.
    get circleReach() {
      return bounds ? bounds.aroundOrigin : Infinity;
    },
    // The azimuth a room's seats face the stage from (its audience side), or null with no room.
    get roomFacing() {
      return bounds ? roomTurn : null;
    },
    // Moves a local point (THREE.Vector3) into the room's space the camera may be in; whether it moved.
    keepInView: point => Boolean(bounds?.keepInView(point)),
    // Leaves out the plants that neither the picture nor its shadows need (cull.js). Once the camera and lights
    // are set for the frame.
    cullPlants(lights) {
      if (root.visible && scatter.object.visible) cull(scatter.object, { camera, ...lights });
    },
    // Changes whenever the land moves or changes shape, so placements are redone.
    get version() {
      return root.visible && land ? land.version : -1 - bounded;
    },
    // Whether a new place is still being built: its land (land.js `building`), or its room, for at most
    // ROOM_MOST after it was first chosen.
    get building() {
      if (roomWanted)
        return !roomWanted.splat && !roomWanted.failed && performance.now() - roomWanted.since < ROOM_MOST;
      return root.visible && Boolean(land?.building);
    },
    // Draws the room in view (if any) as the camera sees it now, and returns the picture for the stage's
    // background (a node for scene.backgroundNode); null with no room. After the camera has moved this frame.
    drawRoom() {
      if (!roomShown) return null;
      drawInto(roomScene);
      return roomPicture;
    },
    /*
     * Draws the place for this frame; returns whether there is an outdoor one (an indoor room shows no sky).
     *
     * setting      the place's catalog entry (shared/catalog/settings.js), or null
     * build        how its land lies (plan.build: water, hills, mountains), or null for its defaults
     * ground       { snow, puddles, current } (plan.ground)
     * wind         0–1, eased, gusts included
     * seaWind      0–1, the answer itself: it sets the waves' height, and with it the stage's spot
     * key          the light now lighting the scene (sun or moon)
     * skyLight     0–1, how much of the sky's light its clouds let through
     * foam         the water's foam colour
     * side         the camera side's azimuth: a new place puts its water opposite it
     * extent, top  how far the cast reaches, and how high
     * lanes        the lines travellers walk (cast.js), kept clear of plants
     * view         where the shot stands, before it moves
     * sweep        the lane a following shot moves along, relative to its subject, or null
     * page         changes when another page is shown
     */
    update(
      dt,
      { setting, build, ground, wind, seaWind, key, skyLight, foam, side, extent, top, lanes, view, sweep, page },
    ) {
      const outdoors = Boolean(setting?.biome);
      root.visible = outdoors;
      roomWanted = setting?.splat ? roomFor(setting) : null;
      const room = roomWanted?.splat ?? null;
      // The stage end stays behind the cast: the room turns with the shot's side (not its orbit).
      if (room) room.rotation.y = side;
      const turned = setting?.splat?.bounds ? `${setting.id} ${side}` : null;
      if (turned !== boundsFor) {
        boundsFor = turned;
        bounds = turned && createRoomBounds(setting.splat.bounds, side);
        roomTurn = side;
        bounded++;
      }
      for (const { splat } of rooms.values()) if (splat) splat.visible = splat === room;
      roomShown = room;
      land?.update(dt, {
        visible: outdoors,
        snow: state.snow,
        current: ground.current,
        wind: seaWind,
        light: key,
        skyLight,
        foam,
      });
      if (!outdoors) return false;

      // Shaped by the likeliest options, so a small change in doubt doesn't move the stage.
      makeLand();
      land.shape(
        {
          biome: setting.biome,
          open: setting.land === false,
          water: likeliest(build?.water ?? { none: 1 }),
          hills: Math.round((build?.hills ?? 0) * 4) / 4,
          mountains: Math.round((build?.mountains ?? 0) * 4) / 4,
        },
        side,
        seaWind,
      );
      // Plants grow on land only: open water has no land in sight.
      const planted = setting.land !== false;
      scatter.object.visible = planted;
      if (planted) {
        if (land.biome && land.biome !== grownFor) grow(land.biome);
        const reach = Math.ceil(extent);
        if (land.version !== plantedFor || page !== plantedPage)
          Object.assign(plantState, { extent: 0, top: 0, clearings: [] });
        const spot = { x: view.x, y: view.y, z: view.z },
          height = Math.ceil(top);
        const wanted = [{ view: spot }, ...lanes.map(lane => ({ lane })), ...(sweep ? [{ view: spot, sweep }] : [])];
        const added = wanted.filter(c => !covered(c));
        if (added.length || reach > plantState.extent || height > plantState.top) {
          plantState.extent = Math.max(plantState.extent, reach);
          plantState.top = Math.max(plantState.top, height);
          plantState.clearings.push(...added);
          plantedFor = land.version;
          plantedPage = page;
          scatter.regenerate();
        }
        scatter.update();
      }
      // Snow builds up and plants dry off over several seconds.
      state.snow = damp(state.snow, amount(ground.snow), 0.25, dt);
      state.wet = damp(state.wet, ground.puddles ?? 0, 0.25, dt);
      // Impostors bake still: the wind is left as the bake set it meanwhile.
      setTreeEnvironment({
        ...(!status.baking && { windStrength: 0.05 + 0.6 * wind, windDirection: WIND_DIRECTION.toArray() }),
        sun: light,
        snow: state.snow,
        wetness: state.wet,
      });

      return true;
    },
  };
}
