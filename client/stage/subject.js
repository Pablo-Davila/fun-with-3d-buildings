import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { byId, fileOf, lists, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { sure } from '../../shared/interpret.js';
import { turnBetween } from '../../shared/facing.js';
import { addSway, addFlames, SUBJECT_LIGHT_COLORS } from './effects.js';
import { restoreRider, poseRider } from './riding.js';
import { describeRig, describeSubject, retarget, RIGS } from './retarget.js';
import { easeBack } from './posture.js';

const { damp } = THREE.MathUtils;
const AXES = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const floatPoint = new THREE.Vector3(); // a point under a floating hull, in world space
const groundPoint = new THREE.Vector3(); // a traveller's point on its path, in world space
// 'z', '+x', '-y' … → the unit vector along that axis.
const axisVector = name => AXES[name.at(-1)].clone().multiplyScalar(name.startsWith('-') ? -1 : 1);
const SPACING = 1.25,
  ELEVATION = { air: 2.6, hang: 1.7 };

let loader;
const files = new Map();
export function setupLoader() {
  loader = new GLTFLoader()
    .setDRACOLoader(new DRACOLoader().setDecoderPath('/vendor/three/examples/jsm/libs/draco/gltf/'))
    .setMeshoptDecoder(MeshoptDecoder);
}
// Each model file is downloaded once and kept as bytes.
const bytes = new Map();
export function download(file) {
  if (!bytes.has(file))
    bytes.set(
      file,
      fetch('/assets/models/' + file)
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(file + ': HTTP ' + r.status))))
        .catch(error => {
          bytes.delete(file);
          throw error;
        }),
    );
  return bytes.get(file);
}
// Each file is parsed once, when first shown; subjects clone what they show.
export function loadFile(file) {
  if (!files.has(file))
    files.set(
      file,
      download(file)
        .then(data => loader.parseAsync(data.slice(0), '/assets/models/'))
        .catch(error => {
          files.delete(file);
          throw error;
        }),
    );
  return files.get(file);
}
// Library sources and their rig descriptions, measured once per page.
const sources = new Map();
function librarySource(key) {
  if (!sources.has(key))
    sources.set(
      key,
      (async () => {
        const spec = HUMANOID_SOURCES[key];
        const gltf = await loadFile(spec.file ?? byId.get(spec.subject).file);
        return { gltf, rig: describeRig(gltf, spec.rig, spec.rest) };
      })(),
    );
  return sources.get(key);
}

// The subject's humanoid library clips, retargeted onto its own skeleton.
async function libraryClips(def, gltf) {
  const library = Object.entries(def.clips ?? {}).filter(([, spec]) => spec.library);
  if (!library.length) return [];
  const target = describeSubject(gltf, def);
  return Promise.all(
    library.map(async ([key, spec]) => {
      const source = await librarySource(spec.from);
      const clip = source.gltf.animations.find(a => a.name === spec.clip);
      const fitted = retarget(clip, source.rig, target, Boolean(spec.speed));
      return Object.assign(spec.bend ? easeBack(fitted, gltf.scene, def.rig, spec.bend) : fitted, { name: key });
    }),
  );
}

const materialsOf = node => [node.material].flat().filter(Boolean);

// The radius of a traveller's turns at the ends of its path (metres, from its footprint).
export const trackRadius = footprint => Math.max(0.6, 0.4 * Math.max(footprint.width, footprint.depth));

/*
 * A point `distance` metres round a running track: out from `path` metres behind home to `path` ahead, a half
 * circle of `radius` to the left, and back one lane over. along: metres ahead of home; side: metres to the
 * left; turn: radians turned left from the heading.
 */
function trackPosition(distance, path, radius) {
  const straight = 2 * path,
    arc = Math.PI * radius,
    loop = 2 * (straight + arc);
  const u = ((distance % loop) + loop) % loop;
  if (u < straight) return { along: u - path, side: 0, turn: 0 };
  if (u < straight + arc) {
    const a = (u - straight) / radius;
    return { along: path + radius * Math.sin(a), side: radius * (1 - Math.cos(a)), turn: a };
  }
  if (u < 2 * straight + arc) return { along: path - (u - straight - arc), side: 2 * radius, turn: Math.PI };
  const a = (u - 2 * straight - arc) / radius;
  return { along: -path - radius * Math.sin(a), side: radius * (1 + Math.cos(a)), turn: Math.PI + a };
}

const LOOP = 4,
  LOOP_MAX = 3.5;
// How far a flier's loop swells past its radius (followLoop: the widest of three copies, at its widest).
const LOOP_SWELL = (1 + 2 * 0.25) * (1 + 0.35 + 0.2);

/*
 * One catalog subject on stage: copies that all follow the same plan. Every control eases toward its target,
 * so new answers blend in. The stage sets `home` and `heading`.
 */
export class Subject {
  // form: one of the subject's forms (seasons, states), each its own file. shape: one of the file's shapes
  // (tree variants).
  static async create(def, form, shape = 0) {
    const gltf = await loadFile(fileOf(def, form));
    return new Subject(def, gltf, await libraryClips(def, gltf), form, shape);
  }

  constructor(def, gltf, borrowed = [], form = null, shape = 0) {
    this.def = def;
    this.gltf = gltf;
    this.borrowed = borrowed;
    this.form = form;
    this.shape = shape;
    this.clips = new Map([...gltf.animations, ...borrowed].map(clip => [clip.name, clip]));
    this.root = new THREE.Group();
    this.root.name = def.id;
    this.root.userData.subjectId = def.id; // finds the model again inside a fitted rig
    this.instances = [];
    this.swayHeight = uniform(1);
    this.swayBase = uniform(0);
    this.burning = uniform(0);
    this.template = this.prepare(cloneSkinned(gltf.scene), shape);
    this.state = {
      scale: 0,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      pace: 1,
      travel: 0,
      spin: 0,
      wheel: 0,
      clips: {},
    };
    this.travelled = 0;
    this.leaving = false;
    this.home = new THREE.Vector3();
    this.heading = 0;
    this.setPlan({
      count: 1,
      scale: 1,
      pace: 1,
      clips: {},
      travel: 0,
      facing: { yaw: 0, weight: 0 },
      side: { value: 0, weight: 0 },
      depth: { value: 0, weight: 0 },
    });
  }

  // A circling flier's loop radius: round the subjects on the ground (stage.circleRadius); alone, LOOP times
  // its own size, up to LOOP_MAX metres.
  loopRadius(stage) {
    const size = Math.max(this.size.x, this.size.z) * (this.plan.scale ?? 1);
    const radius = Math.max(stage.circleRadius, 1.2 * size, Math.min(LOOP * size, LOOP_MAX));
    // Inside a room's walls (place.js circleReach).
    return Math.min(radius, (stage.circleReach ?? Infinity) / LOOP_SWELL);
  }

  // How far its traveller's track reaches either side of its place (layout.js), kept to where it can walk
  // (`walkLimit`, from place.js reach).
  pathLength(stage) {
    return Math.min(this.layoutPathLength ?? stage.pathLength, this.walkLimit ?? Infinity);
  }

  // Scales the model to its real size, turns it to face +Z (the camera) and stands it at the origin.
  prepare(model, shape = 0) {
    const def = this.def;
    // A file holding several shapes of one model keeps only the chosen one.
    const spec = def.forms ? (def.forms[this.form] ?? Object.values(def.forms)[0]) : def;
    const shapes = (spec.shapes ?? []).map(name => model.getObjectByName(name)).filter(Boolean);
    shapes.forEach((node, i) => {
      if (i !== shape % shapes.length) node.removeFromParent();
    });
    model.traverse(node => {
      if (node.isLight) node.visible = false;
      if (!node.isMesh) return;
      node.castShadow = node.receiveShadow = true;
      node.userData.cast = true; // drawing styles draw the cast with finer strokes than the scenery
      // Some sources ship glass as an opaque texture; replace it with clear glass.
      if (lists(def.glass, node.material))
        node.material = new THREE.MeshPhysicalMaterial({
          name: node.material.name,
          roughness: 0.05,
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        });
      // Light passes through glass, so a lamp shines out of its own.
      if (materialsOf(node).every(m => m.transparent && m.opacity < 1)) node.castShadow = false;
      if (node.morphTargetInfluences) node.morphTargetInfluences.fill(0);
    });
    // A source built facing another way is turned to stand up facing +Z first.
    if (def.axes) {
      const forward = axisVector(def.axes.forward),
        up = axisVector(def.axes.up);
      model.quaternion
        .setFromRotationMatrix(
          new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, forward), up, forward),
        )
        .invert();
    }
    model.updateMatrixWorld(true); // skinned bounds read bone matrices
    const box = new THREE.Box3().setFromObject(model, true);
    const size = box.getSize(new THREE.Vector3());
    const scale = def.size ? def.size / Math.max(size.x, size.y, size.z, 1e-6) : 1;
    const mount = new THREE.Group();
    mount.add(model);
    mount.scale.setScalar(scale);
    const center = box.getCenter(new THREE.Vector3());
    mount.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    const oriented = new THREE.Group();
    oriented.add(mount);
    oriented.rotation.y = def.yaw ?? 0;
    oriented.updateMatrixWorld(true);
    this.size = new THREE.Box3().setFromObject(oriented, true).getSize(new THREE.Vector3());
    // Light shines from the glow materials' centre, or from near the top without any.
    const glowing = new THREE.Box3();
    model.traverse(node => {
      if (node.isMesh && materialsOf(node).some(material => lists(def.glow, material)))
        glowing.union(new THREE.Box3().setFromObject(node));
    });
    this.anchor = glowing.isEmpty()
      ? new THREE.Vector3(0, this.size.y * 0.85, 0)
      : glowing.getCenter(new THREE.Vector3());
    // How far the glowing part reaches from that centre.
    this.glowRadius = glowing.isEmpty() ? 0 : glowing.getSize(new THREE.Vector3()).length() / 2;
    this.glow = new Set();
    return oriented;
  }

  // Gives a copy its own materials, so glow and fading stay on it, and patches their shaders.
  ownMaterials(model) {
    const def = this.def,
      own = [];
    model.traverse(node => {
      if (!node.isMesh) return;
      const adopt = source => {
        const material = source.clone();
        if (def.sway)
          addSway(material, this.swayHeight, this.swayBase, def.sway.stiffness, !def.sway.rigid?.includes(source.name));
        if (lists(def.flames, material)) {
          node.updateWorldMatrix(true, false);
          addFlames(
            material,
            node.geometry,
            new THREE.Vector3(0, 1, 0).transformDirection(node.matrixWorld.clone().invert()),
            this.burning,
          );
        }
        if (lists(def.glow, material)) this.glow.add(material);
        own.push({ material, opacity: material.opacity, transparent: material.transparent });
        return material;
      };
      node.material = Array.isArray(node.material) ? node.material.map(adopt) : adopt(node.material);
    });
    return own;
  }

  addInstance() {
    const def = this.def,
      index = this.instances.length;
    const pivot = new THREE.Group(),
      model = cloneSkinned(this.template);
    pivot.rotation.order = 'YXZ'; // heading first, then rocking and rolling about the subject's own axes
    pivot.add(model);
    this.root.add(pivot);
    const mixer = new THREE.AnimationMixer(model);
    const clip = name => this.clips.get(name);
    const actions = {};
    for (const [name, spec] of Object.entries(def.clips ?? {})) {
      const animation = clip(name);
      if (!animation) continue;
      const action = mixer.clipAction(animation);
      if (spec.once) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      action.setEffectiveWeight(0).play();
      action.time = animation.duration * ((index * 0.37) % 1);
      actions[name] = action;
    }
    const nodes = names =>
      (names ?? [])
        .map(name => model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name)))
        .filter(Boolean)
        .map(node => ({ node, base: node.quaternion.clone() }));
    const wheels = [];
    if (def.wheels)
      model.traverse(node => {
        if (def.wheels.nodes.some(name => node.name.startsWith(name))) wheels.push(wheelOf(node));
      });
    const hands = {};
    if (def.clock) {
      const axis = axisVector(def.clock.axis),
        up = axisVector(def.clock.up ?? 'y');
      for (const hand of ['hour', 'minute', 'second']) {
        const [entry] = nodes([def.clock[hand]]);
        if (entry) hands[hand] = { ...entry, axis, rest: restAngle(entry.node, axis, up) };
      }
    }
    const instance = {
      pivot,
      model,
      mixer,
      actions,
      hands,
      spinners: nodes(def.spin?.nodes),
      wheels,
      materials: this.ownMaterials(model),
      index,
      offset: null, // from the group's middle, once placed
      phase: index * 2.399,
      grow: 0,
      fade: 0,
    };
    this.instances.push(instance);
  }

  // Eases each copy toward its goal in `goals` (0 solid, 1 invisible).
  updateFade(goals, dt) {
    this.instances.forEach((instance, i) => {
      const fade = damp(instance.fade, goals[i] ?? 0, 6, dt);
      if (Math.abs(fade - instance.fade) < 1e-3) return;
      instance.fade = fade;
      for (const { material, opacity, transparent } of instance.materials) {
        material.opacity = opacity * (1 - fade);
        const see = transparent || fade > 0.01;
        if (material.transparent !== see) {
          material.transparent = see;
          material.needsUpdate = true;
        }
      }
      instance.pivot.visible = fade < 0.99;
    });
  }

  removeInstance() {
    const instance = this.instances.pop();
    instance.mixer.stopAllAction();
    instance.pivot.removeFromParent();
    for (const { material } of instance.materials) {
      this.glow.delete(material);
      material.dispose();
    }
  }

  setPlan(plan) {
    for (const instance of this.instances)
      for (const [name, action] of Object.entries(instance.actions))
        if (this.def.clips[name]?.recover && (plan.clips?.[name] ?? 0) > 0.5 && (this.plan?.clips?.[name] ?? 0) <= 0.5)
          action.reset().play();
    this.plan = plan;
    // Light colour: the light answer's colours blended by probability.
    this.lightColor = new THREE.Color(0, 0, 0);
    const lit = Object.entries(plan.light ?? {}).filter(([kind]) => kind !== 'none');
    const total = lit.reduce((sum, [, w]) => sum + w, 0);
    for (const [kind, w] of lit)
      if (total > 0) this.lightColor.add(new THREE.Color(SUBJECT_LIGHT_COLORS[kind]).multiplyScalar(w / total));
  }

  // Where the hand held furthest out from the body is, in the world, on the first copy; null without hands.
  outstretchedHand() {
    const instance = this.instances[0],
      names = RIGS[this.def.rig];
    if (!instance || !names) return null;
    instance.palms ??= ['leftHand', 'rightHand']
      .map(name => instance.model.getObjectByName(names[name]))
      .filter(Boolean);
    const body = instance.pivot.getWorldPosition(new THREE.Vector3()),
      out = hand => Math.hypot(hand.x - body.x, hand.z - body.z);
    const hands = instance.palms.map(hand => hand.getWorldPosition(new THREE.Vector3()));
    return hands.length ? hands.reduce((a, b) => (out(b) > out(a) ? b : a)) : null;
  }

  // A humanoid is measured in a T-pose; its body, not its arm span, is its width.
  get bodyWidth() {
    return this.def.actions ? Math.min(this.size.x, this.size.y * 0.35) : this.size.x;
  }

  // One copy's box, turned with it: where it stands (`at`), its `yaw`, and its size (`box`, in its own frame).
  // It comes from the subject's measured size: three.js's is wrong for a skinned model whose file scales its
  // meshes. full: as if done growing in.
  turnedBox({ pivot, grow }, { full = false } = {}) {
    const scale = pivot.getWorldScale(new THREE.Vector3()).y / (full ? grow : 1),
      direction = pivot.getWorldDirection(new THREE.Vector3()),
      across = (this.bodyWidth * scale) / 2,
      along = (this.size.z * scale) / 2;
    return {
      at: pivot.getWorldPosition(new THREE.Vector3()),
      yaw: Math.atan2(direction.x, direction.z),
      box: new THREE.Box3(new THREE.Vector3(-across, 0, -along), new THREE.Vector3(across, this.size.y * scale, along)),
    };
  }

  // The world's box round that.
  instanceBox(instance, box = new THREE.Box3(), options) {
    const { at, yaw, box: own } = this.turnedBox(instance, options),
      cos = Math.abs(Math.cos(yaw)),
      sin = Math.abs(Math.sin(yaw)),
      x = own.max.x * cos + own.max.z * sin,
      z = own.max.x * sin + own.max.z * cos;
    box.min.set(at.x - x, at.y, at.z - z);
    box.max.set(at.x + x, at.y + own.max.y, at.z + z);
    return box;
  }

  // The box round all showing copies where they are now, at full size.
  bounds(box = new THREE.Box3()) {
    const one = new THREE.Box3();
    box.makeEmpty();
    for (const instance of this.instances)
      if (instance.grow > 0.05) box.union(this.instanceBox(instance, one, { full: true }));
    return box;
  }

  get instanceCount() {
    return this.plan.copies ?? this.plan.count * (this.def.patch ?? 1);
  }

  // One copy's size at the target scale.
  get body() {
    const { scale } = this.plan;
    return { width: this.bodyWidth * scale, depth: this.size.z * scale };
  }

  /*
   * Splits a group in two: this subject keeps the `count` copies for which `far(position)` is least, and the rest go
   * to the one returned, whose model is `def`. Every copy stays exactly where it is.
   */
  split(count, def, far = () => 0) {
    this.instances.sort((a, b) => far(a.pivot.position) - far(b.pivot.position));
    const rest = new Subject(def, this.gltf, this.borrowed, this.form, this.shape),
      { step } = this.footprint,
      formation = this.formationNow;
    // The shaders of the copies it takes read these.
    for (const key of ['swayHeight', 'swayBase', 'burning']) rest[key] = this[key];
    rest.setPlan(this.plan);
    rest.state = { ...this.state, clips: { ...this.state.clips } };
    for (const key of [
      'heading',
      'formation',
      'stated',
      'travelled',
      'layoutPathLength',
      'walkLimit',
      'onWater',
      'onSea',
    ])
      rest[key] = this[key];
    rest.home.copy(this.home);
    rest.root.position.copy(this.root.position);
    rest.instances = this.instances.splice(count);
    for (const { pivot, materials } of rest.instances) {
      rest.root.add(pivot);
      for (const { material } of materials) {
        if (this.glow.delete(material)) rest.glow.add(material);
      }
    }
    for (const part of [this, rest]) {
      const middle = new THREE.Vector3();
      for (const { offset } of part.instances) if (offset) middle.addScaledVector(offset, 1 / part.instances.length);
      part.slots = part.instances.map(({ offset }) =>
        (offset ? offset.sub(middle) : new THREE.Vector3()).clone().divideScalar(step),
      );
      const { x, z } = middle.applyAxisAngle(AXES.y, formation);
      part.home.x += x;
      part.home.z += z;
      part.state.x += x;
      part.state.z += z;
    }
    return rest;
  }

  // Which way the group's rows lie. Its copies turn where they stand, so it isn't the way they face.
  get formationNow() {
    return this.state.formation ?? this.state.yaw;
  }

  // Where each copy is, from the middle of the group.
  get spread() {
    return this.instances.map(({ offset }) =>
      (offset ?? new THREE.Vector3()).clone().applyAxisAngle(AXES.y, this.formationNow),
    );
  }

  // The middle of the group where it is drawn now.
  get middle() {
    const { pivot, offset } = this.instances[0] ?? {};
    if (!pivot) return this.home;
    return offset
      ? pivot.position.clone().sub(offset.clone().applyAxisAngle(AXES.y, this.formationNow))
      : pivot.position;
  }

  // Footprint of the whole group at the target scale, for layout.
  get footprint() {
    const count = this.instanceCount,
      columns = Math.ceil(Math.sqrt(count)),
      rows = Math.ceil(count / columns);
    const { width, depth } = this.body,
      step = Math.max(width, depth) * (this.def.patch ? 0.7 : SPACING),
      height = this.size.y * this.plan.scale + this.elevation;
    if (this.slots?.length === count) {
      const reach = key => 2 * Math.max(...this.slots.map(slot => Math.abs(slot[key]))) * step;
      return { width: reach('x') + width, depth: reach('z') + depth, height, columns, rows, step };
    }
    const spread = this.def.patch && count > 1 ? 2 * step * Math.sqrt(count) * 0.6 : 0;
    return {
      width: spread || (columns - 1) * step + width,
      depth: spread || (rows - 1) * step + depth,
      height,
      columns,
      rows,
      step,
    };
  }

  // Where copy i belongs in the group: a slightly uneven grid, or a sunflower spiral for a patch. Those of a group
  // split in two keep the places they had in it, until their number changes.
  slotOf(i, instance, { columns, rows, step }) {
    const count = this.instanceCount;
    if (this.slots?.length === count && this.slots[i]) return this.slots[i].clone().multiplyScalar(step);
    if (count === 1) return new THREE.Vector3();
    if (this.def.patch) {
      const radius = step * 0.6 * Math.sqrt(i + 0.5),
        angle = i * 2.39996;
      return new THREE.Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    }
    const col = i % columns,
      row = Math.floor(i / columns),
      jitter = 0.18 * step;
    return new THREE.Vector3(
      (col - (columns - 1) / 2) * step + Math.sin(instance.phase * 7.1) * jitter,
      0,
      (row - (rows - 1) / 2) * step + Math.cos(instance.phase * 5.3) * jitter,
    );
  }
  get elevation() {
    return this.def.elevation ?? ELEVATION[this.def.place] ?? 0;
  }

  // Makes where it is now ({ x, z, yaw }) its place, so a traveller's path goes on from there.
  goOnFrom({ x, z, yaw }) {
    const { home, state } = this;
    if (x === home.x && z === home.z) return;
    // What it was still easing through goes on.
    state.x += x - home.x;
    state.z += z - home.z;
    state.yaw += yaw - this.heading;
    home.set(x, home.y, z);
    this.heading = yaw;
    this.travelled = 0;
  }

  // Puts it at its place at once, rather than easing there.
  arrive() {
    const { x, y, z } = this.home;
    Object.assign(this.state, { x, y, z, yaw: this.heading, formation: this.formation });
    for (const { pivot } of this.instances) {
      pivot.position.set(x, y, z);
      pivot.rotation.y = this.heading;
    }
  }

  // One frame: the subject's state eases toward its plan, then each copy is placed and animated.
  update(dt, time, stage) {
    const count = this.instanceCount;
    while (!this.leaving && this.instances.length < count) this.addInstance();
    this.easeState(dt, time);
    const footprint = this.footprint;
    const path = this.pathLength(stage);
    this.instances.forEach((instance, i) => {
      instance.grow = damp(instance.grow, i >= count || this.leaving ? 0 : 1, 6, dt);
      this.placeInstance(instance, i, { footprint, path, time, stage, dt });
      this.animateInstance(instance, dt);
    });
    while (this.instances.length > count && this.instances.at(-1).grow < 0.01) this.removeInstance();
  }

  // Eases the state toward the plan (or a running interaction), and sets the light, glow, uniforms, distance
  // travelled and tint that follow from it.
  easeState(dt, time) {
    const def = this.def,
      plan = this.plan,
      s = this.state;
    const interaction = !this.leaving && this.interaction;
    const clipTargets = interaction ? interaction.clips : plan.clips;
    s.scale = damp(s.scale, this.leaving ? 0 : plan.scale, 6, dt);
    s.x = interaction ? interaction.x : damp(s.x, this.home.x, 3, dt);
    s.z = interaction ? interaction.z : damp(s.z, this.home.z, 3, dt);
    s.y = interaction ? 0 : damp(s.y, this.home.y, 3, dt); // resting on top of another subject
    s.yaw = interaction ? interaction.yaw : dampAngle(s.yaw, this.heading, 4, dt);
    if (this.formation !== undefined) s.formation = dampAngle(s.formation ?? this.formation, this.formation, 4, dt);
    s.pace = damp(s.pace, plan.pace, 4, dt);
    s.travel = interaction ? 0 : damp(s.travel, plan.travel, 3, dt);
    s.spin = damp(s.spin, plan.spin ?? 0, 1.5, dt);
    s.rock = damp(s.rock ?? 0, plan.rock ?? 0, 2, dt);
    // Afloat by the plan, unless the stage found it no water to float on (`onWater` false).
    s.afloat = damp(s.afloat ?? 1, this.onWater === false ? 0 : (plan.afloat ?? 1), 2, dt);
    // Lit only as Jev grows sure it gives off light (the same curve as what it gives off).
    s.light = damp(s.light ?? 0, sure(1 - (plan.light?.none ?? 1)), 3, dt);
    // Firelight flickers: its light and glow waver together.
    const fire = (plan.light?.fire ?? 0) / Math.max(1e-3, 1 - (plan.light?.none ?? 1));
    this.flicker = 1 - 0.2 * fire * (1 - Math.sin(time * 13.1) * Math.sin(time * 7.3 + 1));
    for (const material of this.glow) {
      material.emissive.copy(this.lightColor).multiplyScalar(s.light * this.flicker);
      material.emissiveIntensity = 2;
    }
    this.swayHeight.value = this.size.y * s.scale;
    this.swayBase.value = this.root.getWorldPosition((this.rootPosition ??= new THREE.Vector3())).y;
    this.burning.value = s.light;

    // Travel: the subject's own speed, or the clip-weighted speed, times pace.
    const clipSpeed = Object.entries(def.clips ?? {}).reduce(
      (sum, [name, spec]) => sum + (s.clips[name] ?? 0) * (spec.speed ?? 0),
      0,
    );
    const speed = (def.speed ?? clipSpeed) * s.pace * s.travel;
    this.travelled += speed * dt;
    s.wheel += (speed * dt) / (def.wheels?.radius ?? 1);

    // Clips missing from the plan ease out like any other.
    for (const name of new Set([...Object.keys(s.clips), ...Object.keys(clipTargets)]))
      s.clips[name] = damp(s.clips[name] ?? 0, clipTargets[name] ?? 0, 5, dt);
  }

  // Where copy `i` stands this frame: its spot in the group, along its track or loop, then wings, rocking and
  // waves.
  placeInstance(instance, i, { footprint, path, time, stage, dt }) {
    const def = this.def,
      s = this.state,
      pivot = instance.pivot;
    // Those already there make room as their number changes; a newcomer appears at its place.
    const slot = this.slotOf(i, instance, footprint);
    if (instance.offset) instance.offset.lerp(slot, 1 - Math.exp(-3 * dt));
    else instance.offset = slot;
    pivot.scale.setScalar(
      Math.max(1e-4, s.scale * instance.grow * (def.patch ? 0.75 + 0.5 * ((instance.phase * 0.618) % 1) : 1)),
    );
    pivot.rotation.y = s.yaw + (def.patch ? instance.phase * 3.7 : 0);
    pivot.position.copy(instance.offset).applyAxisAngle(AXES.y, this.formationNow);
    pivot.position.x += s.x;
    pivot.position.z += s.z;
    pivot.position.y = this.elevation + s.y;
    if (def.travel === 'line') this.followTrack(instance, footprint, path, stage);
    else if (def.travel === 'circle') this.followLoop(instance, instance.index, time, stage);
    pivot.rotation.x = pivot.rotation.z = 0;
    // Wings fold and open: the model squashes along the flap axis.
    if (def.flap)
      instance.model.scale[def.flap.axis] =
        0.2 + 0.8 * Math.abs(Math.sin((time * Math.PI) / def.flap.period + instance.phase));
    if (def.rock)
      pivot.rotation[def.rock.axis] =
        s.rock *
        THREE.MathUtils.degToRad(def.rock.degrees) *
        Math.sin(((time * Math.PI * 2) / def.rock.period) * s.pace + instance.phase);
    if (def.bob) this.rideWaves(pivot, stage);
    // Made by someone: it comes out of their outstretched hand as it grows in, and comes down below it
    // (stage.reveal).
    const from = instance.grow < 0.99 && instance.source?.();
    if (from) {
      const { x, z } = pivot.parent.worldToLocal(from.below.clone());
      this.home.setX(x).setZ(z);
      Object.assign(s, { x, z });
      pivot.position.lerp(pivot.parent.worldToLocal(from.hand.clone()), 1 - instance.grow);
    } else instance.source = null;
  }

  // Walks the track (see trackPosition), setting off from where it stands. A group's copies are all at one point
  // of it, each at its own place in the group, so the group keeps together.
  followTrack(instance, footprint, path, stage) {
    const s = this.state,
      pivot = instance.pivot;
    const distance = this.travelled + path;
    const { along, side, turn } = trackPosition(distance, path, trackRadius(footprint));
    pivot.position.addScaledVector(new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw)), along * s.travel);
    pivot.position.addScaledVector(new THREE.Vector3(Math.cos(s.yaw), 0, -Math.sin(s.yaw)), side * s.travel);
    pivot.rotation.y += turn;
    // Over uneven land it keeps as high above the ground as where it stands.
    if (stage.heightAt) {
      groundPoint.copy(pivot.position);
      this.root.localToWorld(groundPoint);
      pivot.position.y += stage.heightAt(groundPoint.x, groundPoint.z) - this.root.position.y;
    }
  }

  // A wandering loop round the stage, turned along the path: its radius and height swell and dip as it goes.
  // Several spread out over wider loops.
  followLoop(instance, i, time, stage) {
    const pivot = instance.pivot;
    const radius = this.loopRadius(stage) * (1 + (i % 3) * 0.25),
      angle = this.travelled / radius + instance.phase;
    const at = a => {
      const r = radius * (1 + 0.35 * Math.sin(2 * a + instance.phase * 5) + 0.2 * Math.sin(5 * a + instance.phase * 9));
      return [Math.cos(a) * r, Math.sin(a) * r];
    };
    const [x, z] = at(angle),
      [ax, az] = at(angle + 0.01);
    pivot.position.set(
      x,
      this.elevation +
        radius *
          (0.17 * Math.sin(time * 0.8 + instance.phase) + 0.11 * Math.sin(angle * 3 + instance.phase) + (i % 2) * 0.25),
      z,
    );
    pivot.rotation.y = Math.atan2(ax - x, az - z);
  }

  // Rides the sea's waves: raised to their mean height under its bow, stern and sides, and tilted to their
  // slope.
  rideWaves(pivot, stage) {
    const s = this.state;
    const length = this.size.z * s.scale,
      width = this.size.x * s.scale,
      cos = Math.cos(s.yaw),
      sin = Math.sin(s.yaw);
    const wave = (along, across) => {
      floatPoint.set(
        pivot.position.x + sin * along + cos * across,
        pivot.position.y,
        pivot.position.z + cos * along - sin * across,
      );
      this.root.localToWorld(floatPoint);
      return this.onSea ? stage.waveAt(floatPoint.x, floatPoint.z) : 0;
    };
    const bow = wave(length / 2, 0),
      stern = wave(-length / 2, 0),
      left = wave(0, -width / 2),
      right = wave(0, width / 2);
    pivot.position.y += (s.afloat * (bow + stern + left + right)) / 4;
    pivot.rotation.x += s.afloat * Math.atan2(stern - bow, length);
    pivot.rotation.z += s.afloat * Math.atan2(right - left, width);
  }

  // Plays clips at their eased weights, and turns spinners, wheels and clock hands.
  animateInstance(instance, dt) {
    const def = this.def,
      s = this.state;
    for (const [name, action] of Object.entries(instance.actions)) action.setEffectiveWeight(s.clips[name] ?? 0);
    for (const [name, action] of Object.entries(instance.actions))
      if (def.clips[name]?.recover && action.time >= action.getClip().duration) {
        action.setEffectiveWeight(0);
        instance.actions.idle?.setEffectiveWeight(1);
      }
    instance.mixer.timeScale = s.pace;
    restoreRider(instance);
    instance.mixer.update(dt);
    if (this.plan.on) poseRider(instance, def, this.astride);

    instance.spinAngle = (instance.spinAngle ?? 0) + dt * s.spin * s.pace * (def.spin?.rps ?? 0) * Math.PI * 2;
    for (const { node, base } of instance.spinners)
      node.quaternion
        .copy(base)
        .multiply(new THREE.Quaternion().setFromAxisAngle(AXES[def.spin.axis], instance.spinAngle));
    for (const { node, base, hub, middle } of instance.wheels) {
      node.quaternion.copy(base).multiply(new THREE.Quaternion().setFromAxisAngle(AXES[def.wheels.axis], s.wheel));
      node.position.copy(hub).sub(middle.clone().applyQuaternion(node.quaternion));
    }
    if (def.clock) setClock(instance.hands);
  }

  get gone() {
    return this.leaving && this.state.scale < 0.01;
  }

  // The light and particles each shown copy gives off, and from where in the world.
  sources() {
    // What it gives off shows only as Jev grows sure of it (the same curve as weather).
    const effects = Object.entries(this.plan.emit ?? {})
      .filter(([effect]) => effect !== 'none')
      .map(([effect, p]) => [effect, sure(p)])
      .filter(([, w]) => w > 0.01);
    if (this.state.light < 0.01 && !effects.length) return [];
    return this.instances
      .filter(i => i.grow > 0.5)
      .slice(0, 3)
      .map((instance, i) => ({
        key: this.def.id + ':' + i,
        position: instance.pivot.localToWorld(this.anchor.clone()),
        radius: this.glowRadius * instance.pivot.getWorldScale(new THREE.Vector3()).y,
        light: this.state.light * instance.grow,
        color: this.lightColor,
        flicker: this.flicker,
        emit: effects.map(([effect, w]) => ({ effect, amount: w * instance.grow })),
      }));
  }

  dispose() {
    while (this.instances.length) this.removeInstance();
    this.root.removeFromParent();
    this.template.traverse(node => {
      if (node.isMesh) materialsOf(node).forEach(m => m.dispose());
    });
  }
}

// A wheel turns about its own middle, wherever its file puts its pivot: `middle` from the pivot, and where that is in
// its parent (`hub`).
function wheelOf(node) {
  node.updateWorldMatrix(true, true);
  const toNode = node.matrixWorld.clone().invert(),
    box = new THREE.Box3();
  node.traverse(({ isMesh, geometry, matrixWorld }) => {
    if (!isMesh) return;
    geometry.computeBoundingBox();
    box.union(geometry.boundingBox.clone().applyMatrix4(toNode.clone().multiply(matrixWorld)));
  });
  const middle = box.getCenter(new THREE.Vector3()).multiply(node.scale),
    base = node.quaternion.clone();
  return { node, base, middle, hub: middle.clone().applyQuaternion(base).add(node.position) };
}

// Eases an angle toward another, the short way round.
const dampAngle = (current, target, lambda, dt) =>
  current + turnBetween(current, target) * (1 - Math.exp(-lambda * dt));

/*
 * Where a clock hand points at rest, since models are posed at any time: the direction to its farthest
 * vertex, clockwise from 12 o'clock (`up`), seen from the dial side (`axis`).
 */
function restAngle(node, axis, up) {
  const right = new THREE.Vector3().crossVectors(up, axis),
    local = new THREE.Matrix4().compose(new THREE.Vector3(), node.quaternion, node.scale);
  const v = new THREE.Vector3();
  let best = 0,
    angle = 0;
  node.traverse(mesh => {
    if (!mesh.isMesh) return;
    const matrix = mesh === node ? local : local.clone().multiply(mesh.matrix),
      position = mesh.geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(matrix);
      v.addScaledVector(axis, -v.dot(axis));
      if (v.lengthSq() > best) {
        best = v.lengthSq();
        angle = Math.atan2(v.dot(right), v.dot(up));
      }
    }
  });
  return angle;
}

// Shows the local time.
function setClock(hands) {
  const now = new Date();
  const seconds = now.getSeconds() + now.getMilliseconds() / 1000,
    minutes = now.getMinutes() + seconds / 60,
    hours = (now.getHours() % 12) + minutes / 60;
  const target = { hour: hours / 12, minute: minutes / 60, second: seconds / 60 };
  for (const [hand, { node, base, axis, rest }] of Object.entries(hands))
    node.quaternion
      .copy(base)
      .premultiply(new THREE.Quaternion().setFromAxisAngle(axis, rest - target[hand] * Math.PI * 2));
}
