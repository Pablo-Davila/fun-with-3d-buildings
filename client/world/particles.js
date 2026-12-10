import * as THREE from 'three/webgpu';
import * as Q from 'three.quarks/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { scenery } from '../../shared/catalog/index.js';
import { loadFile } from '../stage/subject.js';
import { WIND_DIRECTION } from '../stage/effects.js';

// Wind on particles: PUSH is m/s² per m/s of wind, until a particle moves at its own speed plus DRIFT of the
// wind's, as air holds a snowflake. That cap slows the whole velocity, so particles without gravity are also
// pulled the way they start.
const PUSH = 0.11,
  DRIFT = 0.4;

/*
 * Particle effects, run by three.quarks. Scene answers set the amounts of weather and ambient effects round
 * the stage; switched-on props emit from themselves.
 *
 * Preset fields
 *   sprite | model      texture in assets/textures/particles/ (Kenney Particle Pack), or a scenery model id
 *   additive            glows
 *   rate                particles per second at amount 1
 *   life, size, speed   [min, max] seconds, metres, m/s (negative speeds fall from an area)
 *   max                 most alive at once (default 2000)
 *   colors              two hex colours each particle picks between
 *   alpha               peak opacity
 *   shape               'area'    a disc `width` across at `height`; particles leaving it come back on the far side
 *                       'sphere'  `radius`
 *                       'ring'    `radius` from the stage, `thickness` thick, at `height`
 *                       'sky'     a dome of `radius`
 *                       'up'      a narrow upward cone
 *   gravity             m/s² downward (negative rises)
 *   wind                how strongly wind pushes it (× PUSH)
 *   wander, drift       random movement, and how often it turns (default .4; lower is smoother)
 *   spin                tumbling, radians/s
 *   stretch             streaks along its motion, this long per m/s
 *   twinkle             size pulses, rather than fading in and out
 */
const PRESETS = {
  snow: {
    sprite: 'circle_05',
    rate: 700,
    life: [11, 15],
    size: [0.05, 0.1],
    speed: [-1.2, -0.8],
    colors: [0xffffff, 0xf2f6ff],
    alpha: 0.9,
    shape: 'area',
    width: 36,
    height: 12,
    wind: 1.5,
    wander: 0.4,
    max: 11000,
  },
  hail: {
    sprite: 'circle_05',
    rate: 2500,
    life: [1.1, 1.3],
    size: [0.03, 0.05],
    speed: [-14, -11],
    colors: [0xffffff, 0xeef4ff],
    alpha: 0.95,
    shape: 'area',
    width: 36,
    height: 15,
    wind: 0.5,
    max: 3500,
  },
  fireflies: {
    sprite: 'light_01',
    additive: true,
    rate: 20,
    life: [6, 10],
    size: [0.1, 0.22],
    speed: [0, 0.03],
    colors: [0xd4ff5a, 0xfff07a],
    shape: 'ring',
    radius: 10,
    thickness: 3,
    height: 1,
    wander: 0.3,
    drift: 0.15,
    twinkle: true,
  },
  leaves: {
    model: 'leaf',
    rate: 10,
    life: [7, 10],
    size: [1, 1.4],
    speed: [0, 0],
    colors: [0xd9541e, 0xf2b630],
    shape: 'area',
    width: 18,
    height: 9,
    gravity: 0.6,
    wind: 1.5,
    wander: 0.6,
    spin: 3,
  },
  greenLeaves: {
    model: 'leaf',
    rate: 10,
    life: [7, 10],
    size: [1, 1.4],
    speed: [0, 0],
    colors: [0x5c9a2c, 0x2f6e1e],
    shape: 'area',
    width: 18,
    height: 9,
    gravity: 0.6,
    wind: 1.5,
    wander: 0.6,
    spin: 3,
  },
  petals: {
    model: 'blossom',
    rate: 12,
    life: [7, 10],
    size: [0.8, 1.2],
    speed: [0, 0],
    colors: [0xffc4dc, 0xffffff],
    shape: 'area',
    width: 18,
    height: 9,
    gravity: 0.4,
    wind: 1.5,
    wander: 0.8,
    spin: 2.5,
  },
  bubbles: {
    sprite: 'circle_05',
    rate: 8,
    life: [4, 7],
    size: [0.1, 0.3],
    speed: [0.4, 0.8],
    colors: [0xdff6ff, 0xffffff],
    alpha: 0.7,
    shape: 'area',
    width: 10,
    height: 0,
    wander: 0.5,
  },
  sparkles: {
    sprite: 'star_06',
    additive: true,
    rate: 20,
    life: [1, 2.5],
    size: [0.1, 0.3],
    speed: [0, 0.2],
    colors: [0xfff1a8, 0xffffff],
    shape: 'sphere',
    radius: 4,
    height: 1.5,
    twinkle: true,
  },
  confetti: {
    sprite: null,
    rate: 60,
    life: [4, 6],
    size: [0.05, 0.09],
    speed: [0, 0],
    colors: [0xff4f7a, 0x4fc3ff],
    shape: 'area',
    width: 12,
    height: 7,
    gravity: 0.8,
    wind: 1,
    wander: 1,
    spin: 6,
  },
  shootingStars: {
    sprite: 'trace_01',
    additive: true,
    rate: 0.5,
    life: [0.6, 1],
    size: [0.3, 0.5],
    speed: [25, 35],
    colors: [0xffffff, 0xcfe0ff],
    shape: 'sky',
    radius: 30,
    stretch: 0.08,
  },
  smoke: {
    sprite: 'smoke_01',
    rate: 6,
    life: [3, 5],
    size: [0.4, 1.6],
    speed: [0.6, 1],
    colors: [0x6b6b6b, 0x9a9a9a],
    alpha: 0.45,
    shape: 'up',
    wind: 1.2,
    wander: 0.3,
  },
  sparks: {
    sprite: 'spark_05',
    additive: true,
    rate: 10,
    life: [0.6, 1.4],
    size: [0.04, 0.1],
    speed: [1.5, 3],
    colors: [0xffb347, 0xffe08a],
    shape: 'up',
    gravity: 1,
    wind: 0.5,
    wander: 0.6,
  },
};

const v3 = (x, y, z) => new Q.Vector3(x, y, z);
const v4 = hex => {
  const c = new THREE.Color(hex);
  return new Q.Vector4(c.r, c.g, c.b, 1);
};
const range = ([a, b]) => new Q.IntervalValue(a, b);
const curve = (...points) => new Q.PiecewiseBezier([[new Q.Bezier(...points), 0]]);

function shapeOf(preset) {
  switch (preset.shape) {
    // A cone with no spread: a disc emitting along its axis (three.quarks' RectangleEmitter emits outward
    // from its edge).
    case 'area':
      return new Q.ConeEmitter({ radius: preset.width / 2, angle: 0, thickness: 1 });
    case 'sphere':
      return new Q.SphereEmitter({ radius: preset.radius });
    case 'ring':
      return new Q.DonutEmitter({ radius: preset.radius, donutRadius: preset.thickness / 2 });
    case 'sky':
      return new Q.HemisphereEmitter({ radius: preset.radius, thickness: 0 });
    default:
      return new Q.ConeEmitter({ radius: 0.08, angle: 0.25 });
  }
}

// Brings a particle that leaves the box `size` across round `center` back in on the far side.
class WrapAround {
  constructor(box) {
    this.type = 'WrapAround';
    this.box = box;
  }
  initialize() {}
  update(particle) {
    const { center, size } = this.box,
      half = size / 2;
    for (const axis of ['x', 'z']) {
      const offset = particle.position[axis] - center[axis] + half;
      particle.position[axis] = center[axis] - half + offset - Math.floor(offset / size) * size;
    }
  }
  frameUpdate() {}
  toJSON() {
    return { type: this.type };
  }
  clone() {
    return new WrapAround(this.box);
  }
  reset() {}
}

function build(preset, map, geometry) {
  const additive = preset.additive;
  const material = geometry
    ? new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
    : new THREE.MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        side: THREE.DoubleSide,
      });
  const rate = new Q.ConstantValue(0),
    wind = new Q.ConstantValue(0),
    speed = range(preset.speed);
  const peak = preset.alpha ?? 1;
  const behaviors = [
    new Q.ColorOverLife(
      new Q.Gradient(
        [
          [v3(1, 1, 1), 0],
          [v3(1, 1, 1), 1],
        ],
        [
          [0, 0],
          [peak, 0.15],
          [peak, 0.75],
          [0, 1],
        ],
      ),
    ),
    new Q.SizeOverLife(preset.twinkle ? curve(0.2, 1.6, -0.4, 1) : curve(0.6, 1, 1, 0.8)),
  ];
  if (preset.gravity) behaviors.push(new Q.ApplyForce(v3(0, -1, 0), new Q.ConstantValue(preset.gravity)));
  // Blown the scene's way (effects.js), as the rain, clouds and plants are.
  const limit = new Q.ConstantValue(Infinity),
    own = (preset.speed[0] + preset.speed[1]) / 2;
  if (preset.wind)
    behaviors.push(
      new Q.ApplyForce(v3(WIND_DIRECTION.x, 0, WIND_DIRECTION.y), wind),
      new Q.LimitSpeedOverLife(limit, 0.5),
    );
  if (preset.wind && !preset.gravity && own)
    behaviors.push(
      new Q.ApplyForce(v3(0, Math.sign(own), 0), new Q.ConstantValue((preset.wind * PUSH * Math.abs(own)) / DRIFT)),
    );
  if (preset.wander)
    behaviors.push(new Q.Noise(new Q.ConstantValue(preset.drift ?? 0.4), new Q.ConstantValue(preset.wander)));
  if (preset.spin && geometry)
    behaviors.push(
      new Q.Rotation3DOverLife(new Q.AxisAngleGenerator(v3(0.3, 1, 0.5).normalize(), new Q.ConstantValue(preset.spin))),
    );
  else if (preset.spin) behaviors.push(new Q.RotationOverLife(new Q.ConstantValue(preset.spin)));
  const box = { center: new THREE.Vector3(), size: preset.width };
  if (preset.shape === 'area') behaviors.push(new WrapAround(box));
  const system = new Q.ParticleSystem({
    looping: true,
    duration: 10,
    worldSpace: true,
    maxParticle: preset.max ?? 2000,
    shape: shapeOf(preset),
    material,
    startLife: range(preset.life),
    startSize: range(preset.size),
    startSpeed: speed,
    startColor: new Q.RandomColor(v4(preset.colors[0]), v4(preset.colors[1])),
    startRotation: geometry ? new Q.RandomQuatGenerator() : new Q.IntervalValue(0, Math.PI * 2),
    emissionOverTime: rate,
    behaviors,
    renderMode: geometry
      ? Q.RenderMode.Mesh
      : preset.stretch
        ? Q.RenderMode.StretchedBillBoard
        : Q.RenderMode.BillBoard,
    ...(preset.stretch && { rendererEmitterSettings: { speedFactor: preset.stretch, lengthFactor: 1 } }),
    ...(geometry && { instancingGeometry: geometry }),
  });
  // Emitters face +Z; areas, rings and cones turn to face up, the sky dome too.
  if (preset.shape !== 'sphere') system.emitter.rotation.x = -Math.PI / 2;
  return { system, rate, wind, speed, limit, box };
}

// A scenery model as one particle shape, scaled to its catalog size.
async function modelGeometry(id) {
  const gltf = await loadFile(scenery[id].file);
  gltf.scene.updateMatrixWorld(true);
  // Merged into one geometry with only the attributes every part has.
  const parts = [];
  gltf.scene.traverse(node => {
    if (!node.isMesh) return;
    const part = node.geometry.toNonIndexed().applyMatrix4(node.matrixWorld);
    for (const name of Object.keys(part.attributes))
      if (name !== 'position' && name !== 'normal') part.deleteAttribute(name);
    parts.push(part);
  });
  const geometry = mergeGeometries(parts);
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3());
  geometry.center().scale(...Array(3).fill(scenery[id].size / Math.max(size.x, size.y, size.z)));
  return geometry;
}

export function createParticles(scene) {
  const batch = new Q.BatchedRenderer();
  scene.add(batch);
  const textures = new THREE.TextureLoader();
  const live = new Map();
  const loading = new Set();

  async function create(key, effect) {
    loading.add(key);
    try {
      const preset = PRESETS[effect];
      const map = preset.sprite ? await textures.loadAsync(`/assets/textures/particles/${preset.sprite}.png`) : null;
      const geometry = preset.model ? await modelGeometry(preset.model) : null;
      const entry = { ...build(preset, map, geometry), preset };
      batch.addSystem(entry.system);
      scene.add(entry.system.emitter);
      live.set(key, entry);
    } catch (error) {
      console.warn('particle effect unavailable:', effect, error.message ?? error);
    }
  }

  return {
    /*
     * wanted: [{ key, effect, amount, position, scale }], every effect that should run now; others stop
     * emitting. scale (default 1) grows the area, size, speed and wind together, so it looks the same from a
     * camera that much farther off. wind: m/s.
     */
    update(dt, wanted, wind) {
      const seen = new Set();
      for (const { key, effect, amount, position, scale = 1 } of wanted) {
        // Pages saved earlier may name an effect that has since been removed.
        if (!PRESETS[effect]) continue;
        seen.add(key);
        const entry = live.get(key);
        if (!entry) {
          if (!loading.has(key) && amount > 0.01) create(key, effect);
          continue;
        }
        entry.rate.value = PRESETS[effect].rate * amount;
        const { preset } = entry,
          drift = DRIFT * wind * scale;
        entry.wind.value = (preset.wind ?? 0) * wind * PUSH * scale;
        entry.limit.value = Math.hypot(Math.max(...preset.speed.map(Math.abs)) * scale, drift);
        const y = ['area', 'sphere', 'ring'].includes(preset.shape) ? preset.height * scale : 0;
        entry.system.emitter.position.set(position.x, position.y + y, position.z);
        entry.box.center.copy(position);
        entry.box.size = preset.width * scale;
        entry.system.emitter.scale.setScalar(scale);
        [entry.speed.a, entry.speed.b] = entry.preset.speed.map(v => v * scale);
      }
      for (const [key, entry] of live) if (!seen.has(key)) entry.rate.value = 0;
      batch.update(dt);
    },
  };
}
