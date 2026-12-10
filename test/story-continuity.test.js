import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId } from '../shared/catalog/index.js';
import { createSequenceState } from '../shared/sequence-state.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { currentStepAnswers, continueScene, rerunsCamera, settleReactions } from '../client/app/sentence-loop.js';
import { layoutSubjects } from '../client/stage/layout.js';
import { placeWorkRig, stanceFor } from '../client/interaction/work-placement.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { createStoryAgent } from '../client/interaction/story-agent.js';
import { loadModel } from './helpers/load-model.js';
import { Subject } from '../client/stage/subject.js';

const choice = choice => ({ choice, probabilities: { [choice]: 1 } });
const entity = id => ({ id, count: 1, scale: 1, pace: 1, clips: { idle: 1 } });
// Puts a rig among participants standing where these nodes are.
const place = (rig, nodes) => {
  const { actorId, targetId, destination } = rig.scenario,
    at = id => nodes[id] && { x: nodes[id].position.x, z: nodes[id].position.z, yaw: nodes[id].rotation.y },
    spot = id => nodes[id]?.position;
  placeWorkRig(rig, stanceFor(rig.scenario, at), {
    actor: spot(actorId),
    target: spot(targetId),
    destination: spot(destination),
  });
};
const cache = new Map(),
  load = file => {
    if (!cache.has(file)) cache.set(file, loadModel(file));
    return cache.get(file);
  };

test('one initiating actor wins over contradictory change flags and receiver action answers', () => {
  const scene = { subjects: ['girl', 'noblewoman'].map(entity) },
    answers = {
      'sequence.actor': choice('noblewoman'),
      'sequence.change.noblewoman': { noul: 0.37 },
      'noblewoman.work': choice('kick'),
      'noblewoman.work_target': choice('girl'),
      'girl.work': choice('kick'),
      'girl.work_target': choice('noblewoman'),
    };
  const work = compileWorkPlan(scene, currentStepAnswers(scene, answers));
  assert.equal(work.status, 'ready');
  assert.equal(work.intent.actorId, 'noblewoman');
  assert.equal(work.intent.targetId, 'girl');
  const next = continueScene(
    scene,
    { subjects: [entity('girl'), { ...entity('noblewoman'), clips: { kick: 1 } }] },
    answers,
  );
  assert.equal(next.subjects[1].clips.kick, 1);
});

test('weather changes preserve camera, and only an explicit camera request replaces it', () => {
  const old = { subjects: [entity('girl')], camera: { side: 'front' }, setting: 'mountainPeaks' };
  const next = { subjects: [entity('girl')], camera: { side: 'behind' }, setting: 'mountainPeaks', snow: 1 };
  assert.equal(continueScene(old, next, { 'sequence.environment': { noul: 1 } }).camera, old.camera);
  assert.equal(continueScene(old, next, { 'sequence.camera': { noul: 1 } }).camera, next.camera);
});

test('a holding assertion binds an initial prop; it cannot steal a known held object', () => {
  const state = createSequenceState(),
    scene = { subjects: ['girl', 'apple', 'noblewoman'].map(entity) };
  state.establishHolding(scene, { 'girl.holding': choice('apple') }, { status: 'none' });
  assert.deepEqual(state.holding, { apple: 'girl' });
  assert.throws(
    () => state.establishHolding(scene, { 'noblewoman.holding': choice('apple') }, { status: 'none' }),
    /must be given/,
  );
  state.complete({ status: 'none' }, 'Elsa sits on the ground.', {
    subjects: [{ id: 'noblewoman', clips: { sit_ground: 1 } }],
  });
  assert.deepEqual(state.snapshot().seated, { noblewoman: 'ground' });
});

test('anchored participants retain both their world position and heading on reflow', () => {
  const subjects = new Map(
    ['girl', 'noblewoman', 'campfire'].map((id, i) => [
      id,
      {
        def: byId.get(id),
        plan: {
          ...entity(id),
          travel: 0,
          side: { value: 0, weight: 0 },
          depth: { value: 0, weight: 0 },
          facing: { yaw: -2, weight: 1 },
        },
        home: new THREE.Vector3(i * 2, 0, i),
        heading: 0.75, // turned by an action since they were placed
        stated: -2,
        footprint: { width: 0.6, depth: 0.4 },
        instances: [],
        goOnFrom: Subject.prototype.goOnFrom,
      },
    ]),
  );
  const before = new Map([...subjects].map(([id, s]) => [id, s.home.clone()]));
  layoutSubjects(subjects, [...subjects.keys()], { pathLength: 6 }, { anchors: new Set(['girl', 'noblewoman']) });
  for (const id of ['girl', 'noblewoman']) {
    assert.ok(subjects.get(id).home.distanceTo(before.get(id)) < 1e-9);
    assert.equal(subjects.get(id).heading, 0.75);
  }
  subjects.get('girl').plan.facing = { yaw: 1, weight: 1 };
  layoutSubjects(subjects, [...subjects.keys()], { pathLength: 6 }, { anchors: new Set(['girl', 'noblewoman']) });
  assert.notEqual(subjects.get('girl').heading, 0.75, 'a new direction turns them');
  assert.ok(subjects.get('girl').home.distanceTo(before.get('girl')) < 1e-9, 'where they stand');
});

test('real give keeps actor and receiver at their achieved positions, faces the receiver and ends at their hand', async () => {
  const rig = await prepareWork(
    { profile: 'give', actorId: 'girl', targetId: 'apple', destination: 'noblewoman', actorScale: 1, targetScale: 1 },
    load,
  );
  const scene = new THREE.Group(),
    actor = new THREE.Group(),
    target = new THREE.Group(),
    receiver = new THREE.Group();
  scene.add(actor, target, receiver);
  actor.position.set(2, 0, -3);
  actor.rotation.y = -2;
  receiver.position.set(3, 0, -1);
  target.position.set(2, 1, -3);
  scene.updateMatrixWorld(true);
  try {
    place(rig, { girl: actor, apple: target, noblewoman: receiver });
    rig.pose(0);
    assert.ok(rig.actor.pivot.getWorldPosition(new THREE.Vector3()).distanceTo(actor.position) < 1e-7);
    assert.ok(
      rig.receiver.instances[0].pivot.getWorldPosition(new THREE.Vector3()).distanceTo(receiver.position) < 1e-7,
    );
    const facing = rig.actor.pivot.getWorldDirection(new THREE.Vector3()),
      toward = receiver.position.clone().sub(actor.position).normalize();
    assert.ok(facing.dot(toward) > 0.99, 'the handoff faces Elsa, independent of old heading');
    const { RIGS } = await import('../client/stage/retarget.js');
    rig.pose(rig.duration);
    const hand = rig.receiver.instances[0].model.getObjectByName(RIGS[rig.receiver.def.rig].rightHand);
    assert.ok(
      rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3())) < 0.25,
    );
  } finally {
    rig.dispose();
  }
});

test('real kick contacts once, reacts after contact and returns to idle without replay', async () => {
  let rig;
  const work = {
    status: 'ready',
    key: 'elsa-kicks-anna',
    repeat: false,
    pace: 1,
    intent: { profile: 'kick', action: 'kick', actorId: 'noblewoman', targetId: 'girl', actorScale: 1, targetScale: 1 },
  };
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, load),
    mount: next => {
      rig = next;
    },
  });
  try {
    await agent.apply(work, agent.invalidate());
    assert.equal(agent.state.phase, 'acting');
    assert.equal(rig.reaction.active, false);
    rig.pose(rig.reaction.event + 0.05);
    assert.equal(rig.reaction.active, true);
    rig.pose(0);
    assert.equal(rig.reaction.active, false);
    for (let i = 0; i < 100 && !agent.progress.completed; i++) agent.tick(0.1);
    assert.equal(agent.progress.completed, true);
    assert.equal(rig.reaction.active, false);
    const position = rig.target.position.clone(),
      elapsed = agent.progress.elapsed;
    for (let i = 0; i < 120; i++) agent.tick(0.1);
    assert.equal(agent.progress.elapsed, elapsed);
    assert.ok(rig.target.position.distanceTo(position) < 1e-8);
    const settled = settleReactions({ subjects: [{ ...entity('girl'), clips: { hit: 1, idle: 0 }, travel: 1 }] });
    assert.equal(settled.subjects[0].clips.hit, 0);
    assert.equal(settled.subjects[0].clips.idle, 1);
    assert.equal(settled.subjects[0].travel, 0);
  } finally {
    agent.clear();
  }
});

test('new princess and ice queen assets execute the actual pickup, handoff, kick and hug adapters', async () => {
  const scene = { subjects: ['princess', 'ice_queen', 'apple'].map(entity) },
    state = createSequenceState();
  for (const [actor, action, target, destination] of [
    ['princess', 'pick_up', 'apple'],
    ['princess', 'give', 'apple', 'ice_queen'],
    ['ice_queen', 'throw', 'apple'],
    ['ice_queen', 'kick', 'princess'],
    ['princess', 'hug', 'ice_queen'],
  ]) {
    const answers = {
      [actor + '.work']: choice(action),
      [actor + '.work_target']: choice(target),
      ...(destination ? { [actor + '.work_destination']: choice(destination) } : {}),
    };
    const work = { ...compileWorkPlan(scene, answers, { holding: state.holding }), repeat: false };
    state.validate(work);
    let mounted;
    const agent = createStoryAgent({
      prepare: intent => prepareWork(intent, load),
      mount: rig => {
        mounted = rig;
      },
    });
    try {
      await agent.apply(work, agent.invalidate());
      assert.equal(agent.state.phase, 'acting', action);
      assert.equal(mounted.result.status, 'pass', action);
      for (let n = 0; n < 1000 && !agent.progress.completed && agent.progress.elapsed < agent.progress.duration; n++)
        agent.tick(0.1);
      assert.ok(Number.isFinite(mounted.target.getWorldPosition(new THREE.Vector3()).y), action);
      if (['pick_up', 'give', 'throw', 'kick'].includes(action)) assert.equal(agent.progress.completed, true, action);
      state.complete(work, action, scene);
      if (action === 'give') assert.deepEqual(state.holding, { apple: 'ice_queen' });
      if (action === 'throw') assert.deepEqual(state.holding, {});
    } finally {
      agent.clear();
    }
  }
});

test('a new atmospheric effect keeps established lighting and other effects until explicitly changed', () => {
  const old = {
    subjects: [entity('princess')],
    lighting: { sky: { sunset: 1 } },
    particles: { petals: 1, fireflies: 0 },
  };
  const next = {
    subjects: [entity('princess')],
    lighting: { sky: { dark: 1 } },
    particles: { petals: 0, fireflies: 1 },
  };
  const answers = {
    'sequence.environment': { noul: 1 },
    'sequence.lighting': { noul: 0 },
    'sequence.particles.petals': { noul: 0 },
    'sequence.particles.fireflies': { noul: 1 },
  };
  const result = continueScene(old, next, answers);
  assert.deepEqual(result.lighting, old.lighting);
  assert.deepEqual(result.particles, { petals: 1, fireflies: 1 });
  const removed = continueScene(
    result,
    { ...next, particles: { petals: 0, fireflies: 0 } },
    { ...answers, 'sequence.particles.petals': { noul: 1 } },
  );
  assert.equal(removed.particles.petals, 0, 'explicit removal is applied');
});

test('the princess and ice queen hold a finite face-to-face embrace instead of resetting at its duration', async () => {
  let rig;
  const work = {
    status: 'ready',
    key: 'finite-hug',
    intent: {
      profile: 'hug',
      action: 'hug',
      actorId: 'princess',
      targetId: 'ice_queen',
      actorScale: 1,
      targetScale: 1,
    },
    pace: 1,
    repeat: false,
  };
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, load),
    mount: next => {
      if (next) rig = next;
    },
    loop: true,
  });
  try {
    await agent.apply(work, agent.invalidate());
    assert.equal(agent.state.phase, 'acting');
    const actor = new THREE.Group(),
      target = new THREE.Group();
    actor.position.set(-2, 0, 1);
    target.position.set(1, 0, -1);
    actor.rotation.y = -2;
    actor.updateMatrixWorld(true);
    target.updateMatrixWorld(true);
    place(rig, { princess: actor, ice_queen: target });
    for (let n = 0; n < 200; n++) agent.tick(0.1);
    assert.equal(agent.progress.completed, true);
    assert.equal(rig.once, true);
    const a = rig.actor.pivot,
      b = rig.target,
      ap = a.getWorldPosition(new THREE.Vector3()),
      bp = b.getWorldPosition(new THREE.Vector3()),
      toward = bp.clone().sub(ap).setY(0).normalize();
    assert.ok(a.getWorldDirection(new THREE.Vector3()).dot(toward) > 0.95);
    assert.ok(b.getWorldDirection(new THREE.Vector3()).dot(toward.clone().negate()) > 0.95);
    assert.ok(ap.distanceTo(bp) < 1, 'participants are close enough to embrace');
    const hand = rig.bone('rightHand').getWorldPosition(new THREE.Vector3());
    for (let n = 0; n < 100; n++) agent.tick(0.1);
    assert.ok(
      hand.distanceTo(rig.bone('rightHand').getWorldPosition(new THREE.Vector3())) < 1e-8,
      'completed hug holds the arm pose',
    );
  } finally {
    agent.clear();
  }
});

test('a step bringing in someone new decides the camera again; one with the same cast keeps it', () => {
  const old = { subjects: [entity('girl')], camera: { side: 'front', shot: { close: 1 } }, setting: 'mountainPeaks' };
  const same = { subjects: [entity('girl')], camera: { side: 'left', shot: { wide: 1 } }, setting: 'mountainPeaks' };
  const joined = {
    subjects: [entity('girl'), entity('fox')],
    camera: { side: 'left', shot: { wide: 1 } },
    setting: 'mountainPeaks',
  };
  assert.equal(continueScene(old, same, {}).camera, old.camera);
  assert.equal(rerunsCamera(old, same, {}), false);
  assert.equal(continueScene(old, joined, {}).camera, joined.camera);
  assert.equal(rerunsCamera(old, joined, {}), true);
});
