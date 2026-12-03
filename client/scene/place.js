import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, vec4, min, max, mix, smoothstep, emissive, dot, normalLocal, positionWorld, mx_noise_float } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { Scatter, disposeLayers } from 'threejs-scatter';
import { createVegetationLayers, setTreeEnvironment, species as PLANTS } from 'threejs-trees';
import { SURFACE_COLORS, WALL_COLORS, blendColors } from './effects.js';
import { createLand, discGeometry, RADIUS } from './land.js';

const damp = THREE.MathUtils.damp;
const WALL_HEIGHT = 4.5;
// Plants on the land (threejs-trees species, streamed by threejs-scatter), set up as the
// threejs-worldgen scatter demo: trees round about, by the forest and trees answers, and
// low plants on the ground, by the plants and cover answers, in patches and clearings as
// the demo's ferns and shrubs. The likeliest species share the answer's level in
// proportion to their likelihood: trees share one set of points, as the demo's broadleaf
// trees, so trunks never meet; low plants of different sizes each scatter on their own
// points and stack. Plants grow right up to the cast and the camera, only not on the
// cast or in the lane between them.
const VEGETATION = { seed: 3, variants: 3, impostor: { mode: 'octahedral', frames: 8, size: 512, hemisphere: true, alphaTest: .5 } };
const VEGETATION_REACH = 900;  // metres round the camera
const FOREST_CLEARING = 1;    // metres between the cast's reach and the nearest trunks
const COVER_CLEARING = 1.5;   // half-width of the lane low plants leave toward the camera
const PLANT_EDGE = 2;         // metres over which plants thicken to the full density
const PLANT_SPECIES = 4;      // per answer, the likeliest species with at least PLANT_SHARE each
const PLANT_SHARE = .15;
const COVER_PATCHES = { scale: 30, threshold: .45, strength: .8 };  // the demo's fern and shrub patches
const TREELINE = .8;          // plants grow up to this share of the snowline
// The sky as drawn is exposed darker than the sky that lights the scene, so it reads as
// blue rather than white over the horizon.
const SKY_GAIN = .2, SKY_LIGHT_GAIN = .5;
const SNOW_DOUBT = .1;  // snow answers below this (a "None" held with some doubt) show no snow
const SKY_PEAK = 1.2;  // the brightest the sky is drawn: only the sun reaches above 1
export const ROOM_MARGIN = 11;  // indoors, how far beyond the cast the walls stand (metres)
const ROOM_LIGHT = .35;  // indoors, how brightly the walls and floor light the scene (a room is far dimmer than open sky)

/*
 * The terrain's colour from the answers, after three.js's procedural terrain
 * example, with natural variation: the surface colour in light and dark patches,
 * rock on steep slopes, snow lying in patches that join up as the snow answer grows
 * (and on high peaks), and darker wet ground with puddles.
 */
function terrainMaterial(u) {
  const material = new THREE.MeshStandardNodeMaterial();
  const xz = positionWorld.xz;
  const broad = mx_noise_float(xz.mul(.07)), fine = mx_noise_float(xz.mul(.6).add(5.3));
  const wetSpots = mx_noise_float(xz.mul(.22).add(17.1));
  material.colorNode = Fn(() => {
    // The surface in lighter and darker patches with fine speckle.
    const shade = smoothstep(-.35, .35, broad), speckle = fine.mul(.06).add(1);
    const color = mix(u.ground.mul(vec3(.8, .84, .78)), u.ground.mul(vec3(1.12, 1.1, 1.02)), shade).mul(speckle).toVar();
    // Rock where the slope is steep, in light and dark layers broken by cracks.
    const slope = dot(normalLocal, vec3(0, 1, 0)).oneMinus();
    const layers = mx_noise_float(vec3(positionWorld.x.mul(.02), positionWorld.y.mul(.35), positionWorld.z.mul(.02)));
    const rock = u.rock.mul(layers.mul(.28).add(.92)).mul(fine.mul(.12).add(1)).mul(smoothstep(.55, .75, mx_noise_float(xz.mul(.3).add(31))).mul(-.25).add(1));
    color.assign(mix(color, rock, smoothstep(.22, .4, slope.add(broad.mul(.06)))));
    // Snow: patches that join up as the answer grows, and always on the high peaks.
    const patches = smoothstep(u.snow.mul(-1.6).add(.85), u.snow.mul(-1.6).add(1), broad.mul(.5).add(.5).add(fine.mul(.08))).mul(smoothstep(0, .1, u.snow));
    const peaks = smoothstep(u.snowline, u.snowline.add(15), positionWorld.y.add(fine.mul(8)).add(broad.mul(20)));
    color.assign(mix(color, vec3(.93, .95, .98), patches.max(peaks).mul(smoothstep(.15, .3, slope).oneMinus().max(peaks))));
    // Wet ground is darker; puddles are darker still (and smooth, below).
    return color.mul(mix(1, .62, u.wet)).mul(mix(1, .45, puddle()));
  })();
  function puddle() { return smoothstep(.55, .62, wetSpots.add(u.wet.mul(.35))).mul(smoothstep(.45, .8, u.wet)); }
  material.roughnessNode = mix(mix(.95, .6, u.wet), .06, puddle());
  return material;
}

/*
 * A place built from Jev's answers rather than a photo: outdoors, a physical sky
 * with its own clouds (three.js SkyMesh) over a mountain range (land.js), with low
 * plants on the ground and forest round about (threejs-trees); indoors, a floor and three walls
 * standing behind the stage as the camera sees it. The sky also lights the scene
 * (environment map). camera: what the plants stream round; sun: the key light that
 * shines through leaves; water: the ground's water (ground.js), where no plants grow;
 * renderer: bakes the plants' far impostors.
 */
export function createPlace(scene, pmrem, { camera, sun: light, water, renderer }) {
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
  // Indoors the scene is lit by its own room instead: a box in the walls' colour
  // with the floor's colour below.
  const roomFaces = Array.from({ length: 6 }, () => new THREE.MeshBasicMaterial({ side: THREE.BackSide }));
  const roomScene = new THREE.Scene();
  roomScene.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), roomFaces));
  let roomLit = null;
  const roomFor = { wall: new THREE.Color(-1, -1, -1), floor: new THREE.Color(-1, -1, -1) };
  const differs = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > .05;

  const u = {
    ground: uniform(new THREE.Color(SURFACE_COLORS.grass)), rock: uniform(new THREE.Color(SURFACE_COLORS.rock)),
    near: uniform(0), far: uniform(0), snow: uniform(0), wet: uniform(0), snowline: uniform(1e4),
  };
  // The ground: a disc raised to the land's shape round the stage's spot, the near
  // and far relief scaled by the answers. The range is baked the first time it's needed.
  let land = null;
  const terrain = new THREE.Mesh(discGeometry(), terrainMaterial(u));
  terrain.receiveShadow = true;
  terrain.frustumCulled = false;  // its bounds change as the land rises
  const raised = { spot: null, near: 0, far: 0 }, shapes = { near: null, far: null };
  const heightOf = (x, z, shape) => land ? land.elevation(x, z, shape) : 0;
  function raise(spot) {
    const near = u.near.value, far = u.far.value;
    if (spot === raised.spot && Math.abs(raised.near - near) + Math.abs(raised.far - far) < 1e-4) return;
    const position = terrain.geometry.attributes.position;
    if (spot !== raised.spot) Object.assign(shapes, land.shapes(position.array, spot));
    Object.assign(raised, { spot, near, far });
    for (let i = 0; i < shapes.near.length; i++) position.array[i * 3 + 1] = near * shapes.near[i] + far * shapes.far[i];
    position.needsUpdate = true;
    terrain.geometry.computeVertexNormals();
  }

  // Plants, on the land as it will stand once it has risen.
  const planted = { spot: null, near: 0, far: 0, water: -1 };
  const status = { baking: 0 };  // impostor bakes in progress (see `baking` below)
  const vegetation = (() => {
    let bakes = Promise.resolve();  // one at a time: each renders through the shared renderer
    const state = { clearings: {}, side: 0, treeline: Infinity };
    const open = (x, z, clearing) => {
      if (water.covers(x, z) || heightOf(x, z, planted) > state.treeline) return 0;
      const along = x * Math.sin(state.side) + z * Math.cos(state.side), across = Math.abs(x * Math.cos(state.side) - z * Math.sin(state.side));
      return THREE.MathUtils.smoothstep(along > 0 ? across : Math.hypot(x, z), clearing, clearing + PLANT_EDGE);
    };
    const scatter = Scatter.create({ camera, terrain: (x, z) => heightOf(x, z, planted), layers: [], seed: VEGETATION.seed, maxDistance: VEGETATION_REACH });
    let kinds = '', plantedFor = '', layers = [];
    // Each species' density goes to the package as in the demo, so its triangle budget
    // knows how many plants to expect; the density callback only clears the stage. Trees
    // get impostors far off; low plants are too small for them and end with their
    // simplified mesh instead.
    const grow = sets => bakes = bakes.then(async () => {
      const names = JSON.stringify(sets);
      if (names !== kinds) return;  // the answers moved on meanwhile
      status.baking++;
      const built = [];
      try {
        for (const { densities, impostors, cluster, group } of sets) {
          if (!Object.keys(densities).length) continue;
          built.push(...await createVegetationLayers({
            ...VEGETATION, renderer: impostors ? renderer : undefined,
            species: Object.entries(densities).map(([name, density]) => ({ name, density, cluster, group })),
            density: (name, x, z) => open(x, z, state.clearings[name] ?? 0),
          }));
        }
      } finally { status.baking--; }
      if (names !== kinds) return disposeLayers(built);
      const old = layers;
      scatter.set({ layers: layers = built });
      disposeLayers(old);
    });
    return {
      object: scatter.object,
      update: () => scatter.update(),
      // answers: [{ level 0–1, answer: { species: likelihood }, clearing in metres, impostors, cluster, group }]; side: the camera's azimuth.
      plant(answers, side) {
        const sets = [], clearings = {};
        for (const { level, answer, clearing, impostors, cluster = null, group } of answers) {
          const densities = {};
          sets.push({ densities, impostors, cluster, group });
          const picked = Object.entries(answer).filter(([name, share]) => PLANTS[name] && share >= PLANT_SHARE).sort((a, b) => b[1] - a[1]).slice(0, PLANT_SPECIES);
          const total = picked.reduce((sum, [, share]) => sum + share, 0);
          for (const [name, share] of picked) {
            const density = Math.round(level * share / total * 20) / 20;
            if (density) { densities[name] = density; clearings[name] = Math.round(clearing); }
          }
        }
        const goal = { clearings, side: Math.round(side / .2) * .2,
          treeline: planted.spot ? land.snowline(planted.spot, planted.far) * TREELINE : Infinity };
        const key = JSON.stringify([goal, sets, planted]);
        if (key === plantedFor) return;
        plantedFor = key;
        Object.assign(state, goal);
        const names = JSON.stringify(sets);
        if (names !== kinds) { kinds = names; grow(sets); } else scatter.regenerate();
      },
    };
  })();
  const wallMaterial = new THREE.MeshStandardMaterial({ roughness: .9 });
  const walls = new THREE.Group();
  for (const [x, z, turn] of [[0, -1, 0], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMaterial);
    wall.userData.at = [x, z];
    wall.rotation.y = turn;
    wall.receiveShadow = true;
    walls.add(wall);
  }
  root.add(sky, terrain, walls, vegetation.object);

  const state = { indoor: 0, wall: new THREE.Color(WALL_COLORS.plaster) };
  const background = new THREE.Color();
  const ease = (dt, rate = 2) => 1 - Math.exp(-rate * dt);
  return {
    // True while plants' impostors are being baked: render nothing meanwhile.
    get baking() { return status.baking > 0; },
    // Height of the ground as it stands now at (x, z), in metres (0 indoors and with no place).
    heightAt: (x, z) => root.visible && terrain.visible ? heightOf(x, z, raised) : 0,
    /*
     * build: plan.build (or null for no place). ocean: open water replaces the ground.
     * ground: { snow, puddles, mountains } (0–1) from plan.ground; clouds 0–1; wind 0–1.
     * sun: unit vector toward the sun; turbidity from the light preset. side: the
     * camera side's azimuth, which the walls turn with. extent: how far the cast
     * reaches. Returns { environment, background } for the scene, or nulls when hidden.
     */
    update(dt, { build, ocean, ground, clouds, wind, sun, turbidity, side, extent }) {
      root.visible = Boolean(build || ocean);
      if (!root.visible) return { environment: null, background: null };
      state.indoor = damp(state.indoor, ocean ? 0 : build?.indoor ?? 0, 3, dt);
      const indoor = state.indoor > .5;
      // The ground in the likeliest surface's colour (the answer's other options are doubt, not a mix).
      const surfaces = build?.surface ?? { grass: 1 }, surface = Object.keys(surfaces).reduce((a, b) => surfaces[b] > surfaces[a] ? b : a);
      u.ground.value.lerp(new THREE.Color(SURFACE_COLORS[surface] ?? SURFACE_COLORS.grass), ease(dt, 3));
      state.wall.lerp(blendColors(WALL_COLORS, build?.walls ?? { plaster: 1 }), ease(dt, 3));
      wallMaterial.color.copy(state.wall);
      // The land: where the stage lies in the range (the likeliest answer) and how much of
      // its relief shows, near (the hills answer) and far (the mountains answer, at least
      // as much as near). Moving the stage to another spot lowers the land and raises it
      // again round the new one.
      if (!indoor && !land) land = createLand();
      const lies = build?.lie ?? { valley: 1 }, lie = Object.keys(lies).reduce((a, b) => lies[b] > lies[a] ? b : a);
      const spot = land?.spot(lie) ?? null, moving = raised.spot && spot !== raised.spot;
      const near = indoor || moving ? 0 : (build?.hills ?? 0) ** 1.5, far = indoor || moving ? 0 : Math.max(near, ground.mountains);
      u.near.value = damp(u.near.value, near, 2, dt);
      u.far.value = damp(u.far.value, far, 1, dt);
      if (moving && u.near.value + u.far.value < .01) u.near.value = u.far.value = 0;
      if (land) raise(moving && u.near.value + u.far.value > 0 ? raised.spot : spot);
      if (spot) u.snowline.value = damp(u.snowline.value, land.snowline(spot, u.far.value), 1, dt);
      // Ground cover builds up and dries off over several seconds.
      const snow = Math.max(0, ground.snow - SNOW_DOUBT) / (1 - SNOW_DOUBT);
      u.snow.value = damp(u.snow.value, indoor ? 0 : snow, .25, dt);
      u.wet.value = damp(u.wet.value, indoor ? 0 : ground.puddles, .25, dt);
      // Replant once the land has nearly risen to its new shape, or the water has moved;
      // low plants don't grow under snow.
      const settled = raised.spot === spot && Math.abs(u.near.value - near) < .01 && Math.abs(u.far.value - far) < .01;
      if ((settled && (planted.spot !== spot || Math.abs(planted.near - u.near.value) > .01 || Math.abs(planted.far - u.far.value) > .01)) || planted.water !== water.version) {
        Object.assign(planted, { spot: raised.spot, near: u.near.value, far: u.far.value, water: water.version });
      }
      const outside = !indoor && !ocean;
      if (land && settled) {
        vegetation.plant(outside ? [
          { level: build?.forest ?? 0, answer: build?.trees ?? { oak: 1 }, clearing: extent + FOREST_CLEARING, impostors: true, group: 'trees' },
          { level: (build?.plants ?? 0) * (1 - snow), answer: build?.cover ?? {}, clearing: COVER_CLEARING, impostors: false, cluster: COVER_PATCHES },
        ] : [], side);
      }
      vegetation.object.visible = outside;
      if (outside) vegetation.update();
      setTreeEnvironment({ windStrength: .05 + .6 * wind, sun: light, snow: u.snow.value, wetness: u.wet.value });

      sky.visible = !indoor;
      terrain.visible = !ocean;
      walls.visible = indoor;
      if (indoor) {
        // Walls round the back and sides, open toward the camera.
        const reach = extent + ROOM_MARGIN;
        walls.rotation.y = side;
        for (const wall of walls.children) {
          const [x, z] = wall.userData.at;
          wall.position.set(x * reach, WALL_HEIGHT / 2, z * reach - (x ? reach * .35 : 0));
          wall.scale.set(x ? reach * 1.3 : reach * 2, WALL_HEIGHT, 1);
        }
        // Re-light from the room only when its colours have changed noticeably.
        if (!roomLit || differs(roomFor.wall, state.wall) || differs(roomFor.floor, u.ground.value)) {
          roomFor.wall.copy(state.wall);
          roomFor.floor.copy(u.ground.value);
          roomFaces.forEach((face, i) => face.color.copy(i === 3 ? roomFor.floor : roomFor.wall).multiplyScalar(ROOM_LIGHT));
          roomLit?.dispose();
          roomLit = pmrem.fromScene(roomScene);
        }
        return { environment: roomLit.texture, background: background.copy(state.wall).multiplyScalar(.35) };
      }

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
      if (!litFor || litFor.angleTo(sun) > .05 || Math.abs(sky.cloudCoverage.value - litClouds) > .1) {
        litFor = sun.clone();
        litClouds = sky.cloudCoverage.value;
        lit?.dispose();
        lit = pmrem.fromScene(lightScene);
      }
      return { environment: lit.texture, background: null };
    },
  };
}
