// Who stands where and which way they face, for contact actions and for any other sentence, as a story grows.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId } from '../shared/catalog/index.js';
import { facingYaw, turnBetween } from '../shared/facing.js';
import { interpret, upgradePlan } from '../shared/interpret.js';
import { INTERACTION_PROFILES } from '../shared/interaction-profiles.js';
import { continueScene } from '../shared/continue-scene.js';
import { workParticipants } from '../client/app/story-work.js';
import { createMountedWork } from '../client/interaction/mounted-work.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { createCast } from '../client/stage/cast.js';
import { keepFacing } from '../client/stage/facing.js';
import { layoutSubjects, rideAlong } from '../client/stage/layout.js';
import { meetingDistance, updateInteractions } from '../client/stage/movement.js';
import { bodyRadius } from '../client/stage/navigation.js';
import { Subject } from '../client/stage/subject.js';
import { loadModel } from './helpers/load-model.js';
import { sectionAt } from '../client/interaction/contact-fit.js';

const cache = new Map(),
  load = file => cache.get(file) ?? cache.set(file, loadModel(file)).get(file);
const pick = value => ({ choice: value, probabilities: { [value]: 1 } });
const present = (...ids) => Object.fromEntries(ids.map(id => [id + '.present', { noul: 1 }]));
const yawOf = node => {
  const d = node.getWorldDirection(new THREE.Vector3());
  return Math.atan2(d.x, d.z);
};
const near = (a, b, slack = 1e-3) => Math.abs(turnBetween(a, b)) < slack;
const toward = (a, b) => Math.atan2(b.home.x - a.home.x, b.home.z - a.home.z);

async function add(subjects, plan) {
  for (const p of plan.subjects) {
    const def = byId.get(p.id);
    if (!subjects.has(p.id))
      subjects.set(p.id, new Subject(def, await load(def.file ?? Object.values(def.forms)[0].file)));
    subjects.get(p.id).setPlan(p);
  }
}
const ground = () => ({ pathLength: 6, circleRadius: 4 });
const layout = (subjects, options) => layoutSubjects(subjects, [...subjects.keys()], ground(), options);
const dispose = subjects => [...subjects.values()].forEach(s => s.dispose());

test('each way of facing, and no direction from what one is on', () => {
  const here = { x: 0, z: 0, yaw: 0.3 },
    there = { x: 2, z: 0, yaw: -1 };
  assert.ok(near(facingYaw('toward', here, there), Math.PI / 2));
  assert.ok(near(facingYaw('away', here, there), -Math.PI / 2));
  assert.ok(near(facingYaw('with', here, there), -1));
  assert.ok(near(facingYaw('front', here, there), Math.PI - 1));
  assert.equal(facingYaw('toward', here, { x: 0, z: -0.1, yaw: 2 }), 0.3);
});

// Every profile with a target that stays put, from all round it.
const TARGETS = {
  strike: 'oak_tree',
  grasp: 'treasure_chest',
  support: 'bench',
  use: 'fern',
  open: 'refrigerator',
  push: 'crate',
  kick: 'crate',
  hug: 'oak_tree',
};
test('a target keeps its place and direction, whatever is done to it and from whichever side', async () => {
  for (const [profile, targetId] of Object.entries(TARGETS)) {
    if (!byId.has(targetId)) assert.fail(`${targetId} is not in the catalog`);
    const how = INTERACTION_PROFILES[profile].facing ?? 'toward';
    const subjects = new Map();
    await add(subjects, interpret(present('farmer', targetId)));
    const actor = subjects.get('farmer'),
      target = subjects.get(targetId);
    for (const side of [0, 1.2, 2.5, 4, 5.4]) {
      target.home.set(1, 0, -2);
      target.heading = 0.6;
      actor.home.set(1 + 3 * Math.sin(side), 0, -2 + 3 * Math.cos(side));
      actor.heading = 2;
      actor.interaction = target.interaction = null;
      for (const s of subjects.values()) {
        Object.assign(s.state, { x: s.home.x, y: 0, z: s.home.z, yaw: s.heading });
        s.update(0, 0, ground());
      }
      const scene = new THREE.Scene(),
        work = createMountedWork({ scene, subjects, compile: async () => {} });
      const from = work.at('farmer'),
        intent = {
          profile,
          actorId: 'farmer',
          targetId,
          ...(INTERACTION_PROFILES[profile].tool && { tool: 'axe', hold: 'swing', clip: 'mine' }),
          ...(target.form && { form: target.form }),
        };
      const rig = await prepareWork({ ...intent, stance: work.stanceOf(intent) }, load);
      rig.pose(0);
      await work.mount(rig, { hide: workParticipants(intent) });
      scene.updateMatrixWorld(true);
      const at = `${profile} from ${side}`,
        stands = rig.target.getWorldPosition(new THREE.Vector3());
      assert.ok(near(yawOf(rig.target), 0.6, 0.01), `${at}: the ${targetId} turned to ${yawOf(rig.target)}`);
      assert.ok(Math.hypot(stands.x - 1, stands.z + 2) < 0.01, `${at}: the ${targetId} moved`);
      assert.notEqual(rig.result.status, 'declined', at);
      // A chop may step round to wood it can reach.
      if (profile !== 'strike') {
        const yaw = facingYaw(how, from, { x: 1, z: -2, yaw: 0.6 });
        assert.ok(near(yawOf(rig.actor.pivot), yaw, 0.2), `${at}: the farmer faces ${yawOf(rig.actor.pivot)}`);
      }
      await work.mount(null);
      rig.dispose();
    }
    dispose(subjects);
  }
});

test('someone already on a seat sits the way it faces', async () => {
  for (const seat of ['bench', 'sofa', 'wooden_chair', 'armchair']) {
    const subjects = new Map();
    await add(subjects, interpret({ ...present('girl', seat), 'girl.on': pick(seat), 'girl.posture': pick('sit') }));
    layout(subjects);
    const work = createMountedWork({ scene: new THREE.Scene(), subjects, compile: async () => {} });
    const { yaw, turn } = work.stanceOf({ profile: 'support', actorId: 'girl', targetId: seat });
    assert.ok(near(yaw, subjects.get(seat).heading) && near(turn, 0), seat);
    dispose(subjects);
  }
});

test('what is sent somewhere is sent by someone behind it, facing where it goes', async () => {
  const subjects = new Map();
  await add(subjects, interpret(present('farmer', 'crate', 'witch')));
  for (const [id, x, z] of [
    ['farmer', 0, 3],
    ['crate', 0, 0],
    ['witch', 4, 0],
  ])
    subjects.get(id).home.set(x, 0, z);
  const work = createMountedWork({ scene: new THREE.Scene(), subjects, compile: async () => {} });
  const intent = { actorId: 'farmer', targetId: 'crate', destination: 'witch' };
  assert.ok(near(work.stanceOf({ ...intent, profile: 'push' }).yaw, Math.PI / 2));
  const thrown = work.stanceOf({ ...intent, profile: 'throw' });
  assert.ok(
    thrown.meets === 'actor' && near(thrown.yaw, Math.atan2(4, -3)),
    'a throw is made from where the thrower stands',
  );
  dispose(subjects);
});

test('anyone can face anything from a distance, and the two need not agree', async () => {
  const subjects = new Map();
  await add(
    subjects,
    interpret({
      ...present('horse', 'apple', 'fox'),
      'horse.facing': pick('apple'),
      'fox.facing': pick('horse'),
      'fox.facing_how': pick('away'),
    }),
  );
  layout(subjects);
  const [horse, apple, fox] = ['horse', 'apple', 'fox'].map(id => subjects.get(id));
  assert.ok(near(horse.heading, toward(horse, apple)));
  assert.ok(near(fox.heading, toward(fox, horse) + Math.PI));
  dispose(subjects);
});

test('a later sentence turns someone to a newcomer without moving anyone', async () => {
  const subjects = new Map();
  await add(subjects, interpret({ ...present('girl', 'oak_tree'), 'girl.facing': pick('viewer') }));
  layout(subjects);
  const girl = subjects.get('girl'),
    home = girl.home.clone(),
    tree = subjects.get('oak_tree').home.clone();
  const anchors = new Set(subjects.keys()),
    front = 2; // the scene is seen from elsewhere by now
  await add(
    subjects,
    interpret({
      ...present('girl', 'oak_tree', 'shiba'),
      'girl.facing': pick('shiba'),
      'shiba.facing': pick('girl'),
    }),
  );
  layout(subjects, { anchors, front });
  const dog = subjects.get('shiba');
  assert.ok(girl.home.distanceTo(home) < 1e-9 && subjects.get('oak_tree').home.distanceTo(tree) < 1e-9);
  assert.ok(near(girl.heading, toward(girl, dog)) && near(dog.heading, toward(dog, girl)), 'they face each other');
  // It follows one that walks off, but not its every step.
  const before = girl.heading;
  dog.home.x += 0.05;
  keepFacing(subjects);
  assert.equal(girl.heading, before);
  dog.home.copy(girl.home).x -= 4;
  keepFacing(subjects);
  assert.ok(near(girl.heading, -Math.PI / 2));
  dispose(subjects);
});

test('a newcomer stands clear of everyone, on the side of the picture the text gives, from any camera', async () => {
  for (const front of [0, 1, 2.6, -1.7])
    for (const side of ['left', 'right']) {
      const subjects = new Map();
      await add(subjects, interpret(present('girl', 'bench')));
      layout(subjects);
      const anchors = new Set(subjects.keys());
      await add(subjects, interpret({ ...present('girl', 'bench', 'horse'), 'horse.side': pick(side) }));
      layout(subjects, { anchors, front });
      const horse = subjects.get('horse'),
        others = ['girl', 'bench'].map(id => subjects.get(id)),
        across = p => p.x * Math.cos(front) - p.z * Math.sin(front),
        middle = others.reduce((sum, s) => sum + across(s.home) / 2, 0);
      assert.equal(Math.sign(across(horse.home) - middle), side === 'left' ? -1 : 1, `${side} from ${front}`);
      for (const s of others) assert.ok(horse.home.distanceTo(s.home) > 0.8, `clear of the ${s.def.id}`);
      dispose(subjects);
    }
});

test('plans saved with the old facing still turn their subjects', () => {
  const plan = upgradePlan({ ...interpret({}), subjects: [{ id: 'fox', faces: 'horse' }, { id: 'horse' }] });
  assert.deepEqual(plan.subjects[0].facing, { yaw: 0, weight: 0, target: 'horse', how: 'toward' });
  assert.equal(plan.subjects[0].faces, undefined);
});

test('what a subject does lasts until a step changes it; which way it faces is decided every step', () => {
  const before = interpret(present('girl', 'shiba')),
    step = { 'sequence.actor': pick('girl'), 'sequence.change.shiba': { noul: 0.04 } };
  const dogAfter = answers => {
    const next = interpret({ ...present('girl', 'shiba'), 'shiba.travel': { noul: 1 }, ...answers });
    return continueScene(before, next, step).subjects.find(s => s.id === 'shiba');
  };
  const turned = dogAfter({ 'shiba.facing': pick('girl') }),
    old = before.subjects.find(s => s.id === 'shiba');
  assert.equal(turned.facing.target, 'girl');
  assert.equal(turned.travel, old.travel, 'nothing else about it changes');
  const unsaid = dogAfter({ 'shiba.facing': pick('unspecified') });
  assert.deepEqual([unsaid.facing.target, unsaid.facing.weight], [undefined, 0], 'it stays as it is (layout.js)');
});

test('several on one seat leave it as it stands, and the rig moves with the ground under it', async () => {
  const subjects = new Map();
  await add(subjects, interpret(present('girl', 'witch', 'bench')));
  const bench = subjects.get('bench');
  bench.home.set(2, 0, 1);
  bench.heading = -0.9;
  for (const s of subjects.values()) s.update(0, 0, ground());
  const scene = new THREE.Scene(),
    work = createMountedWork({ scene, subjects, compile: async () => {} }),
    intent = {
      profile: 'support',
      actorId: 'girl',
      targetId: 'bench',
      actorScale: 1,
      targetScale: 1,
      companions: [{ actorId: 'witch', actorScale: 1 }],
    };
  const rig = await prepareWork({ ...intent, stance: work.stanceOf(intent) }, load);
  rig.pose(0);
  await work.mount(rig, { hide: ['girl', 'witch', 'bench'] });
  scene.updateMatrixWorld(true);
  for (const id of ['girl', 'witch'])
    assert.ok(near(work.settledAt(id).yaw, -0.9, 0.01), `the ${id} faces as the bench does`);
  const seat = rig.rigs[0].target.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.hypot(seat.x - 2, seat.z - 1) < 0.01);
  bench.root.position.y = 0.7;
  work.sync();
  assert.ok(Math.abs(rig.rigs[0].target.getWorldPosition(new THREE.Vector3()).y - seat.y - 0.7) < 1e-6);
  rig.dispose();
  dispose(subjects);
});

test('someone walking up to another starts at their own place and apart, whoever loads first', async t => {
  const create = Subject.create;
  t.after(() => (Subject.create = create));
  const plan = interpret({
    ...present('fox', 'horse'),
    'fox.interaction': pick('approach'),
    'fox.target': pick('horse'),
    'horse.by': pick('fox'),
  });
  assert.equal(plan.subjects.find(s => s.id === 'fox').interaction?.target, 'horse');
  const starts = [];
  for (const first of ['fox', 'horse']) {
    const ready = {},
      loaded = id => new Promise(resolve => (ready[id] = resolve));
    Subject.create = async (def, form) => {
      await loaded(def.id);
      return new Subject(def, await load(form ? def.forms[form].file : def.file), [], form);
    };
    const subjects = new Map(),
      scene = new THREE.Scene(),
      compile = async () => {},
      place = {
        version: 0,
        heightAt: () => 0,
        waveAt: () => 0,
        seaAt: () => false,
        settle: (x, z) => ({ x, y: 0, z }),
      },
      work = createMountedWork({ scene, subjects, compile }),
      cast = createCast({ scene, place, subjects, work, compile });
    cast.show(plan, { samePage: false, preserveLayout: false });
    for (const id of [first, first === 'fox' ? 'horse' : 'fox']) {
      ready[id]();
      while (!subjects.get(id)) {
        assert.ok(subjects.has(id), `the ${id} did not load`);
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      // Frames are drawn while the other loads.
      if (id === first)
        for (let n = 0; n < 30; n++) {
          cast.interact(1 / 60);
          cast.update(1 / 60, n / 60);
        }
    }
    const [fox, horse] = ['fox', 'horse'].map(id => subjects.get(id));
    for (const s of [fox, horse]) assert.ok(s.instances[0].pivot.position.distanceTo(s.home) < 1e-9, `${first} first`);
    assert.ok(fox.home.distanceTo(horse.home) > meetingDistance(fox, horse), `${first} first: they start apart`);
    starts.push(fox.home.clone().sub(horse.home));
    dispose(subjects);
  }
  assert.ok(starts[0].distanceTo(starts[1]) < 1e-6, 'the order they load in changes nothing');
});

// The cast and its interactions, played without a renderer.
function createScene(t) {
  const create = Subject.create;
  t.after(() => (Subject.create = create));
  Subject.create = async (def, form) =>
    new Subject(
      def,
      await load(form ? def.forms[form].file : (def.file ?? Object.values(def.forms)[0].file)),
      [],
      form,
    );
  const subjects = new Map(),
    scene = new THREE.Scene(),
    compile = async () => {},
    place = { version: 0, heightAt: () => 0, waveAt: () => 0, seaAt: () => false, settle: (x, z) => ({ x, y: 0, z }) };
  const work = createMountedWork({ scene, subjects, compile, onBegin: () => cast.begin() }),
    cast = createCast({ scene, place, subjects, work, compile });
  let time = 0;
  return {
    subjects,
    work,
    cast,
    async show(plan, options) {
      cast.show(plan, { samePage: false, preserveLayout: false, ...options });
      while (!cast.loaded) await new Promise(resolve => setTimeout(resolve, 2));
    },
    frame(dt = 1 / 60) {
      time += dt;
      cast.interact(dt);
      work.tick(dt);
      work.sync();
      cast.update(dt, time);
      work.syncHeld();
      scene.updateMatrixWorld(true);
    },
    where: id => work.nodeOf(id).getWorldPosition(new THREE.Vector3()),
    async mount(intent) {
      const rig = await prepareWork({ ...intent, stance: work.stanceOf(intent) }, load);
      (rig.lead ? rig.enter : rig.pose)(0);
      await work.mount(rig, { hide: workParticipants(intent) });
      return rig;
    },
  };
}

// Every action, with someone or something it is done to.
const ACTIONS = {
  strike: { targetId: 'oak_tree', tool: 'sledgehammer' },
  grasp: { targetId: 'treasure_chest' },
  carry: { targetId: 'apple', destination: 'crate' },
  support: { targetId: 'bench' },
  use: { targetId: 'fern', tool: 'watering_can', hold: 'upright', clip: 'water_plants' },
  open: { targetId: 'refrigerator' },
  push: { targetId: 'crate', destination: 'witch' },
  kick: { targetId: 'crate' },
  punch: { targetId: 'witch' },
  throw: { targetId: 'apple', destination: 'witch' },
  give: { targetId: 'apple', destination: 'witch' },
  hug: { targetId: 'witch' },
};
test('every action is walked to: nobody jumps, nothing is walked through, from any side and distance', async t => {
  assert.deepEqual(
    Object.keys(ACTIONS)
      .filter(p => p !== 'carry')
      .sort(),
    Object.keys(INTERACTION_PROFILES).sort(),
    'every profile is tried',
  );
  for (const [profile, { targetId, destination, tool, hold, clip }] of Object.entries(ACTIONS))
    for (const [side, distance] of [
      [0.3, 3],
      [2.4, 1.6],
      [4.4, 5],
    ]) {
      const at = `${profile} from ${side}, ${distance} m off`,
        stage = createScene(t),
        { subjects, work } = stage,
        ids = ['farmer', targetId, destination, tool].filter(Boolean),
        plan = interpret({
          ...present(...ids),
          ...(profile === 'support' && { 'farmer.on': pick(targetId), 'farmer.posture': pick('sit') }),
        }),
        form = plan.subjects.find(s => s.id === targetId).form,
        intent = {
          profile,
          actorId: 'farmer',
          targetId,
          ...(destination && { destination }),
          ...(tool && { tool, hold, clip }),
          ...(form && { form }),
        };
      await stage.show(plan, { intent });
      // They stand where an earlier step left them, turned any way.
      const meets = subjects.get(profile === 'give' ? destination : targetId),
        farmer = subjects.get('farmer');
      [...subjects.values()].forEach((s, i) => {
        s.home.set(s === meets ? 1 : 7, 0, s === meets ? -2 : 3 + i);
        s.heading = 0.6;
      });
      farmer.home.set(1 + distance * Math.sin(side), 0, -2 + distance * Math.cos(side));
      for (const s of subjects.values()) s.arrive();
      const inHand = tool ?? (INTERACTION_PROFILES[profile]?.inHand && targetId);
      if (inHand) work.hold({ [inHand]: 'farmer' });
      for (let n = 0; n < 60; n++) stage.frame();
      const start = new Map(ids.map(id => [id, stage.where(id)])),
        people = ids.filter(id => byId.get(id).clips),
        rig = await stage.mount(intent),
        last = new Map(start);
      let begun = false,
        frames = 0;
      work.setTick(() => (begun = work.bring()));
      for (; !begun && frames < 1200; frames++) {
        stage.frame();
        for (const id of people) {
          const now = stage.where(id),
            step = Math.hypot(now.x - last.get(id).x, now.z - last.get(id).z);
          assert.ok(
            step < 0.06,
            `${at}: the ${id} jumps ${step.toFixed(2)} m, ${begun ? 'as it begins' : 'on the way'}`,
          );
          last.set(id, now);
        }
        const solid = // a tree's is its trunk
          profile !== 'strike' &&
          meets.footprint.height > 0.35 &&
          Math.min(meets.footprint.width, meets.footprint.depth) / 2;
        const gap = Math.hypot(last.get('farmer').x - 1, last.get('farmer').z + 2);
        assert.ok(!solid || gap > solid * 0.9, `${at}: the farmer walks into the ${meets.def.id}`);
      }
      assert.ok(begun, `${at}: the action never begins`);
      const turned = yawOf(work.nodeOf('farmer'));
      stage.frame();
      assert.ok(near(yawOf(work.nodeOf('farmer')), turned, 0.06), `${at}: the farmer turns at once`);
      for (const id of ids.filter(id => id !== 'farmer')) {
        const moved = Math.hypot(stage.where(id).x - start.get(id).x, stage.where(id).z - start.get(id).z);
        if (id !== inHand) assert.ok(moved < 0.05, `${at}: the ${id} moved ${moved} m`);
      }
      await work.mount(null);
      rig.dispose();
      dispose(subjects);
    }
});

test('whatever is put down lies on the ground, wherever it was picked up and whoever it was said to be on', async t => {
  for (const item of ['apple', 'bottle', 'sledgehammer'])
    for (const on of ['dining_table', 'farmer']) {
      const stage = createScene(t),
        { subjects, work, cast } = stage,
        picked = interpret({ ...present('farmer', 'dining_table', item), [item + '.on']: pick(on) }),
        held = { [item]: 'farmer' },
        at = `the ${item}, said to be on the ${on}`;
      assert.equal(picked.subjects.find(p => p.id === item).on, on);
      await stage.show(picked, {});
      work.hold(held);
      for (let n = 0; n < 60; n++) stage.frame();
      // Jev may say again that it is on whoever holds it.
      const again = interpret({ ...present('farmer', 'dining_table', item), [item + '.on']: pick('farmer') }),
        next = continueScene(picked, again, { [`sequence.change.${item}`]: { noul: 1 } }, { holding: held });
      assert.equal(next.subjects.find(p => p.id === item).on, undefined, at);
      await stage.show(next, { samePage: true, preserveLayout: true });
      work.release(item);
      cast.pin(item);
      for (let n = 0; n < 60; n++) stage.frame();
      const { min } = new THREE.Box3().setFromObject(work.nodeOf(item));
      assert.ok(Math.abs(min.y) < 0.03, `${at}: ${min.y.toFixed(2)} m off the ground`);
      // Put on something else, it rests there.
      const table = interpret({ ...present('farmer', 'dining_table', item), [item + '.on']: pick('dining_table') }),
        put = continueScene(next, table, { [`sequence.change.${item}`]: { noul: 1 } }, { holding: held });
      assert.equal(put.subjects.find(p => p.id === item).on, 'dining_table', at);
      dispose(subjects);
    }
});

test('what hides the main subject turns see-through, but never what they hold', async t => {
  const stage = createScene(t),
    { subjects, work, cast } = stage;
  await stage.show(interpret(present('farmer', 'sledgehammer', 'crate')), {});
  const [farmer, hammer, crate] = ['farmer', 'sledgehammer', 'crate'].map(id => subjects.get(id)),
    fades = () => [farmer, hammer, crate].map(s => s.instances[0].fade > 0.5);
  const look = (main, from) => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.copy(from);
    for (let n = 0; n < 60; n++) {
      stage.frame();
      cast.clearView(1 / 60, { main, camera });
    }
  };
  farmer.home.set(0, 0, 0);
  hammer.home.set(5, 0, 0);
  crate.home.set(0, 0, 4);
  for (const s of subjects.values()) s.arrive();
  work.hold({ sledgehammer: 'farmer' });
  look(farmer, new THREE.Vector3(0, 0.2, 6));
  assert.deepEqual(fades(), [false, false, true], 'the crate is in the way');
  // From right behind the hammer, wherever the hand has it.
  const at = new THREE.Box3().setFromObject(work.nodeOf('sledgehammer')).getCenter(new THREE.Vector3()),
    middle = farmer.instanceBox(farmer.instances[0]).getCenter(new THREE.Vector3());
  look(farmer, at.clone().add(at.clone().sub(middle).multiplyScalar(4)));
  assert.equal(hammer.instances[0].fade > 0.5, false, 'the hammer is theirs');
  look(crate, new THREE.Vector3(0, 0.4, -5));
  assert.deepEqual(fades(), [true, true, false], 'in the way, they fade with what they hold; the crate is seen again');
  dispose(subjects);
});

test("they go to an action the way Jev says: running, sneaking, or walking if it doesn't", async t => {
  const times = {};
  for (const gait of ['sprint', 'walk', 'sneak', undefined]) {
    const stage = createScene(t),
      plan = interpret({ ...present('farmer', 'witch'), ...(gait && { 'farmer.gait': pick(gait) }) }),
      intent = { profile: 'hug', actorId: 'farmer', targetId: 'witch' };
    await stage.show(plan, { intent });
    const { home } = stage.subjects.get('witch');
    stage.subjects.get('farmer').home.copy(home).x += 6;
    stage.subjects.get('farmer').arrive();
    const rig = await stage.mount(intent);
    let begun = false,
      frames = 0;
    stage.work.setTick(() => (begun = stage.work.bring()));
    for (; !begun && frames < 1200; frames++) {
      stage.frame();
      if (frames === 40) assert.ok(stage.subjects.get('farmer').state.clips[gait ?? 'walk'] > 0.5, `${gait} is shown`);
    }
    assert.ok(begun);
    times[gait] = frames;
    await stage.work.mount(null);
    rig.dispose();
    dispose(stage.subjects);
  }
  assert.ok(times.sprint < times.walk && times.walk < times.sneak, JSON.stringify(times));
});

test('an action taken back on the way to it leaves them where they are, and free', async t => {
  const stage = createScene(t),
    intent = { profile: 'support', actorId: 'girl', targetId: 'bench' },
    plan = interpret(present('girl', 'bench'));
  await stage.show(plan, { intent });
  const girl = stage.subjects.get('girl');
  girl.home.copy(stage.subjects.get('bench').home).z += 5;
  girl.arrive();
  const rig = await stage.mount(intent);
  stage.work.setTick(() => stage.work.bring());
  for (let n = 0; n < 60; n++) stage.frame();
  const at = stage.where('girl');
  await stage.work.mount(null);
  stage.work.setTick(() => {});
  for (let n = 0; n < 60; n++) stage.frame();
  assert.ok(stage.where('girl').distanceTo(at) < 0.1 && !girl.errand && !girl.interaction);
  rig.dispose();
  dispose(stage.subjects);
});

test('a traveller is joined and turns where it is now, not where it set off', async () => {
  for (const direction of ['left', 'right', 'away', 'viewer']) {
    const subjects = new Map(),
      stage = ground(),
      plan = more => interpret({ ...present('deer'), 'deer.travel': { noul: 1 }, ...more });
    await add(subjects, plan({ 'deer.facing': pick('right') }));
    layoutSubjects(subjects, ['deer'], stage);
    const deer = subjects.get('deer');
    deer.arrive();
    deer.plan.clips = { ...deer.plan.clips, 'AnimalArmature|Gallop': 1 };
    for (let n = 0; n < 240; n++) deer.update(1 / 60, n / 60, stage);
    const was = deer.instances[0].pivot.position.clone();
    assert.ok(was.distanceTo(deer.home) > 5, 'it has run off');
    await add(subjects, plan({ ...present('wolf'), 'deer.facing': pick(direction) }));
    layoutSubjects(subjects, ['deer', 'wolf'], stage, { anchors: new Set(['deer']) });
    deer.update(0, 4, stage);
    assert.ok(deer.instances[0].pivot.position.distanceTo(was) < 0.01, `${direction}: it turns on the spot`);
    assert.ok(subjects.get('wolf').home.distanceTo(was) < 5, `${direction}: the wolf joins it there`);
    dispose(subjects);
  }
});

test('those who move together stay together, whether they arrive together or one joins later', async () => {
  for (const joins of [false, true]) {
    const subjects = new Map(),
      stage = ground(),
      moving = { 'farmer.travel': { noul: 1 }, 'beagle.travel': { noul: 1 } };
    const run = seconds => {
      for (let n = 0; n < seconds * 60; n++) {
        const before = subjects.get('beagle').instances[0]?.pivot.position.clone();
        for (const s of subjects.values()) s.update(1 / 60, n / 60, stage);
        rideAlong(subjects, 1 / 60);
        const step = before?.distanceTo(subjects.get('beagle').instances[0].pivot.position) ?? 0;
        assert.ok(step < 0.15, `joins ${joins}: the dog jumps ${step} m`);
      }
    };
    const apart = interpret({ ...present('farmer', 'beagle'), ...moving }),
      together = structuredClone(apart);
    together.subjects.find(s => s.id === 'beagle').by = { target: 'farmer', side: 'left', along: true, toward: false };
    for (const plan of [apart, together])
      for (const s of plan.subjects) {
        const walk = Object.entries(byId.get(s.id).clips).find(([, clip]) => clip.speed > 0)[0];
        s.clips = { [walk]: 1 };
      }
    await add(subjects, joins ? apart : together);
    layout(subjects);
    for (const s of subjects.values()) s.arrive();
    run(2);
    if (joins) {
      await add(subjects, together);
      layout(subjects, { anchors: new Set(subjects.keys()) });
      run(5);
    }
    const gap = () => {
      const [a, b] = ['farmer', 'beagle'].map(id => subjects.get(id).instances[0].pivot.position);
      return a.distanceTo(b);
    };
    assert.ok(gap() < 1.5, `joins ${joins}: ${gap()} m apart`);
    const before = gap();
    layout(subjects, { anchors: new Set(subjects.keys()) }); // the next step
    run(5);
    assert.ok(Math.abs(gap() - before) < 0.1, `joins ${joins}: they drift from ${before} to ${gap()} m`);
    dispose(subjects);
  }
});

test('a step that has one walk with another sets both off, even when only one is said to change', () => {
  const before = interpret(present('farmer', 'beagle', 'fox')),
    walk = id => ({ [id + '.travel']: { noul: 1 } });
  for (const [one, other] of [
    ['farmer', 'beagle'],
    ['beagle', 'farmer'],
  ]) {
    const next = interpret({
      ...present('farmer', 'beagle', 'fox'),
      ...walk('farmer'),
      ...walk('beagle'),
      ...walk('fox'),
      [one + '.by']: pick(other),
    });
    for (const actor of [one, other]) {
      const after = continueScene(before, next, { 'sequence.actor': pick(actor) }),
        plan = id => after.subjects.find(s => s.id === id);
      assert.deepEqual([plan(one).by?.target, plan(one).by?.along], [other, true], `${actor} acts`);
      assert.ok(plan(other).travel > 0.5, `${actor} acts: the ${other} walks`);
      assert.ok(plan('fox').travel < 0.5, 'nobody else does');
    }
  }
});

test('one who has just walked up to another can walk on with them', async () => {
  const subjects = new Map(),
    stage = ground(),
    approach = interpret({
      ...present('farmer', 'beagle'),
      'farmer.interaction': pick('approach'),
      'farmer.target': pick('beagle'),
    }),
    together = interpret({
      ...present('farmer', 'beagle'),
      'farmer.travel': { noul: 1 },
      'beagle.travel': { noul: 1 },
      'farmer.by': pick('beagle'),
    });
  const run = seconds => {
    for (let n = 0; n < seconds * 60; n++) {
      updateInteractions(subjects, 1 / 60, stage);
      for (const s of subjects.values()) s.update(1 / 60, n / 60, stage);
      rideAlong(subjects, 1 / 60);
    }
  };
  for (const s of together.subjects)
    s.clips = { [Object.entries(byId.get(s.id).clips).find(([, clip]) => clip.speed > 0)[0]]: 1 };
  await add(subjects, approach);
  layout(subjects);
  for (const s of subjects.values()) s.arrive();
  run(6);
  const [farmer, beagle] = ['farmer', 'beagle'].map(id => subjects.get(id));
  assert.ok(farmer.interaction.arrived);
  await add(subjects, together);
  layout(subjects, { anchors: new Set(subjects.keys()) });
  const from = beagle.instances[0].pivot.position.clone();
  run(6);
  const [a, b] = [farmer, beagle].map(s => s.instances[0].pivot.position);
  assert.ok(b.distanceTo(from) > 2, 'they set off');
  assert.ok(a.distanceTo(b) < 1.5, `they are ${a.distanceTo(b)} m apart`);
  dispose(subjects);
});

test('a tool let go of mid-action lies beside its holder, not inside what it was used on, on its side if held by one end', async t => {
  for (const intent of [
    { profile: 'strike', targetId: 'oak_tree', tool: 'sledgehammer', hold: 'swing' },
    { profile: 'strike', targetId: 'oak_tree', tool: 'axe', hold: 'swing' },
    { profile: 'use', targetId: 'fern', tool: 'watering_can', hold: 'upright', clip: 'water_plants' },
  ].map(i => ({ ...i, actorId: 'farmer' }))) {
    const at = `the ${intent.tool} used on the ${intent.targetId}`,
      stage = createScene(t),
      plan = interpret(present('farmer', intent.targetId, intent.tool)),
      form = plan.subjects.find(s => s.id === intent.targetId).form;
    if (form) intent.form = form;
    await stage.show(plan, { intent });
    stage.work.hold({ [intent.tool]: 'farmer' });
    const rig = await stage.mount(intent);
    let time = 0;
    stage.work.setTick(dt => {
      if (stage.work.bring()) rig.pose((time = Math.min(rig.duration, time + dt)));
    });
    for (let n = 0; n < 1200 && time < rig.duration * rig.eventPhase; n++) stage.frame();
    assert.ok(time >= rig.duration * rig.eventPhase, `${at}: the action never lands`);
    // What it was used on, where it meets the ground: its solid part (a tree's trunk), or all of it (a fern).
    const target = stage.work.nodeOf(intent.targetId),
      bounds = new THREE.Box3().setFromObject(target),
      { center, radius } = (() => {
        try {
          return sectionAt(target, bounds.min.y + 0.05);
        } catch {
          const size = bounds.getSize(new THREE.Vector3());
          return { center: bounds.getCenter(new THREE.Vector3()), radius: Math.min(size.x, size.z) / 2 };
        }
      })(),
      farmer = stage.where('farmer'),
      yaw = yawOf(stage.work.nodeOf('farmer'));
    stage.work.release(intent.tool);
    stage.cast.pin(intent.tool);
    await stage.work.mount(null);
    for (let n = 0; n < 60; n++) stage.frame();
    const box = new THREE.Box3().setFromObject(stage.work.nodeOf(intent.tool)),
      gap = Math.hypot(
        center.x - THREE.MathUtils.clamp(center.x, box.min.x, box.max.x),
        center.z - THREE.MathUtils.clamp(center.z, box.min.z, box.max.z),
      ),
      off = stage.where(intent.tool).sub(farmer),
      right = -off.x * Math.cos(yaw) + off.z * Math.sin(yaw);
    assert.ok(
      gap > radius,
      `${at}: it reaches ${gap.toFixed(2)} m from the middle of it (${radius.toFixed(2)} m wide)`,
    );
    assert.ok(right > bodyRadius(stage.subjects.get('farmer')), `${at}: it lies ${right.toFixed(2)} m to the right`);
    assert.ok(Math.hypot(off.x, off.z) < 1, `${at}: it lies ${Math.hypot(off.x, off.z).toFixed(2)} m away`);
    const size = box.getSize(new THREE.Vector3()),
      standing = stage.subjects.get(intent.tool).size.y * (stage.subjects.get(intent.tool).plan.scale ?? 1);
    if (intent.hold === 'swing')
      assert.ok(size.y <= Math.min(size.x, size.z) + 1e-3, `${at}: it lies ${size.toArray().map(v => v.toFixed(2))}`);
    else assert.ok(Math.abs(size.y - standing) < 0.05, `${at}: it stands ${size.y.toFixed(2)} m, not ${standing}`);
    assert.ok(Math.abs(box.min.y) < 0.03, `${at}: it is ${box.min.y.toFixed(2)} m off the ground`);
    // Taken up again, it is as it stands.
    stage.work.hold({ [intent.tool]: 'farmer' });
    const model = stage.subjects.get(intent.tool).instances[0].model;
    const { standing: rest } = model.userData;
    assert.ok(!rest || model.quaternion.equals(rest.quaternion), `${at}: it is still lying in the hand`);
    rig.dispose();
    dispose(stage.subjects);
  }
});
