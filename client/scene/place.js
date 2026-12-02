import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec3, vec4, min, max, mix, smoothstep, emissive, sign, cross, dot, length, varying, positionLocal, mx_noise_float } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { SURFACE_COLORS, WALL_COLORS, blendColors } from './effects.js';

const damp = THREE.MathUtils.damp;
const FLAT = 24;              // metres around the stage kept level, so subjects and background models stand flat
const HILL_HEIGHT = 16;       // metres at the hilliest answer
const MOUNTAIN_HEIGHT = 220;  // metres of the distant range when the answer is yes
const RADIUS = 1500;          // the ground reaches almost to the horizon
const WALL_HEIGHT = 4.5;
const SKY_GAIN = .5;
const SKY_PEAK = 1.2;  // the brightest the sky is drawn: only the sun reaches above 1
export const ROOM_MARGIN = 11;  // indoors, how far beyond the cast the walls stand (metres)
const ROOM_LIGHT = .35;  // indoors, how brightly the walls and floor light the scene (a room is far dimmer than open sky)

// A ground disc of rings that widen with distance: fine near the stage, coarse far away.
function discGeometry() {
  const rings = [0];
  for (let r = 3; r < RADIUS; r *= 1.12) rings.push(r);
  rings.push(RADIUS);
  const segments = 128, positions = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const corner = (ri, sj) => { const a = sj / segments * Math.PI * 2; return [rings[ri] * Math.cos(a), 0, rings[ri] * Math.sin(a)]; };
      positions.push(...corner(i, j), ...corner(i + 1, j + 1), ...corner(i + 1, j), ...corner(i, j), ...corner(i, j + 1), ...corner(i + 1, j + 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

/*
 * One terrain material, after three.js's procedural terrain example: height from
 * warped noise (rolling hills beyond the stage, a mountain range far off), and
 * colour from the answers, with natural variation: the surface colour in light and
 * dark patches, rock on steep slopes, snow lying in patches that join up as the
 * snow answer grows (and on high peaks), and darker wet ground with puddles.
 */
function terrainMaterial(u) {
  const elevation = Fn(([xz]) => {
    const r = length(xz);
    const warped = xz.add(mx_noise_float(xz.mul(.004)).mul(40));
    // Hills: a few octaves, sharpened (sign · n²) so valleys stay broad.
    const n = mx_noise_float(warped.mul(.018)).add(mx_noise_float(warped.mul(.05).add(9.1)).mul(.35)).toVar();
    const hills = sign(n).mul(n.mul(n)).mul(2.2).add(n.mul(.5)).mul(u.hills).mul(HILL_HEIGHT).mul(smoothstep(FLAT, FLAT + 45, r));
    // Mountains: ridged noise, rising only far away.
    const ridge = mx_noise_float(warped.mul(.0035).add(3.7)).abs().oneMinus().pow(2.5)
      .add(mx_noise_float(warped.mul(.011)).abs().oneMinus().pow(2).mul(.35));
    const mountains = ridge.mul(u.mountains).mul(MOUNTAIN_HEIGHT).mul(smoothstep(300, 800, r));
    return hills.add(mountains);
  });

  const vNormal = varying(vec3(0, 1, 0)), vPosition = varying(vec3());
  const material = new THREE.MeshStandardNodeMaterial({ flatShading: true });
  material.positionNode = Fn(() => {
    const step = float(1.5);
    const position = positionLocal.toVar(), a = positionLocal.add(vec3(step, 0, 0)).toVar(), b = positionLocal.add(vec3(0, 0, step.negate())).toVar();
    position.y.addAssign(elevation(position.xz));
    a.y.addAssign(elevation(a.xz));
    b.y.addAssign(elevation(b.xz));
    vNormal.assign(cross(a.sub(position).normalize(), b.sub(position).normalize()));
    vPosition.assign(position);
    return position;
  })();

  const xz = vPosition.xz;
  const broad = mx_noise_float(xz.mul(.07)), fine = mx_noise_float(xz.mul(.6).add(5.3));
  const wetSpots = mx_noise_float(xz.mul(.22).add(17.1));
  material.colorNode = Fn(() => {
    // The surface in lighter and darker patches with fine speckle.
    const color = mix(u.ground.mul(vec3(.8, .84, .78)), u.ground.mul(vec3(1.12, 1.1, 1.02)), smoothstep(-.35, .35, broad)).mul(fine.mul(.06).add(1)).toVar();
    // Rock where the slope is steep.
    const slope = dot(vNormal, vec3(0, 1, 0)).oneMinus();
    color.assign(mix(color, u.rock, smoothstep(.22, .4, slope)));
    // Snow: patches that join up as the answer grows, and always on the high peaks.
    const patches = smoothstep(u.snow.mul(-1.6).add(.85), u.snow.mul(-1.6).add(1), broad.mul(.5).add(.5).add(fine.mul(.08)));
    const peaks = smoothstep(MOUNTAIN_HEIGHT * .55, MOUNTAIN_HEIGHT * .6, vPosition.y.add(fine.mul(6)));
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
 * with its own clouds (three.js SkyMesh) over the terrain; indoors, a floor and
 * three walls standing behind the stage as the camera sees it. The sky also
 * lights the scene (environment map).
 */
export function createPlace(scene, pmrem) {
  const root = new THREE.Group();
  scene.add(root);

  // The sky is physically bright; it is drawn at the exposure three.js's sky example
  // uses, capped so it doesn't white out the frame. Only the sun's core, the part
  // above 1, gives off light, so only it glows.
  const makeSky = () => {
    const mesh = new SkyMesh();
    mesh.scale.setScalar(2000);
    const physical = mesh.material.colorNode;
    mesh.material.colorNode = Fn(() => {
      const color = min(physical.rgb.mul(SKY_GAIN), SKY_PEAK);
      emissive.assign(color.mul(smoothstep(1, SKY_PEAK, max(color.r, max(color.g, color.b)))));
      return vec4(color, 1);
    })();
    return mesh;
  };
  const sky = makeSky();
  // A second sky in its own scene renders the environment map the models reflect,
  // without the sun disc (which would glint on every model).
  const lightSky = makeSky();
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
    hills: uniform(0), mountains: uniform(0), snow: uniform(0), wet: uniform(0),
  };
  const land = new THREE.Mesh(discGeometry(), terrainMaterial(u));
  land.receiveShadow = true;
  land.frustumCulled = false;  // the shader raises it
  const wallMaterial = new THREE.MeshStandardMaterial({ roughness: .9 });
  const walls = new THREE.Group();
  for (const [x, z, turn] of [[0, -1, 0], [-1, 0, Math.PI / 2], [1, 0, -Math.PI / 2]]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), wallMaterial);
    wall.userData.at = [x, z];
    wall.rotation.y = turn;
    wall.receiveShadow = true;
    walls.add(wall);
  }
  root.add(sky, land, walls);

  const state = { indoor: 0, wall: new THREE.Color(WALL_COLORS.plaster) };
  const background = new THREE.Color();
  const ease = (dt, rate = 2) => 1 - Math.exp(-rate * dt);
  return {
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
      u.ground.value.lerp(blendColors(SURFACE_COLORS, build?.surface ?? { grass: 1 }), ease(dt, 3));
      state.wall.lerp(blendColors(WALL_COLORS, build?.walls ?? { plaster: 1 }), ease(dt, 3));
      wallMaterial.color.copy(state.wall);
      // Ground cover builds up and dries off over several seconds.
      u.hills.value = damp(u.hills.value, indoor ? 0 : build?.hills ?? 0, 2, dt);
      u.mountains.value = damp(u.mountains.value, indoor ? 0 : ground.mountains, 1, dt);
      u.snow.value = damp(u.snow.value, indoor ? 0 : ground.snow, .25, dt);
      u.wet.value = damp(u.wet.value, indoor ? 0 : ground.puddles, .25, dt);

      sky.visible = !indoor;
      land.visible = !ocean;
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
