import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  playSentences,
  sentences,
  waitForStep,
  continueScene,
  currentStepAnswers,
  placeParticipant,
  placeObject,
  releaseTool,
  castReady,
} from '../client/app/sentence-loop.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { createStoryAgent } from '../client/interaction/story-agent.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { loadModel } from './helpers/load-model.js';

test('sentences run strictly in order and completed context excludes future actions', async () => {
  const events = [],
    controller = new AbortController();
  let finish;
  const pending = playSentences(
    'A farmer cuts an oak tree.\nThe farmer stops.\nThe farmer picks up an apple.',
    async (text, { index, completed }) => {
      events.push({ text, completed });
      if (index === 0)
        await new Promise(resolve => {
          finish = resolve;
        });
    },
    controller.signal,
  );
  assert.equal(events.length, 1);
  finish();
  await pending;
  assert.equal(events.length, 3);
  assert.deepEqual(
    events[2].completed,
    events.slice(0, 2).map(e => e.text),
  );
  assert.deepEqual(sentences('One step. Two steps.\nThird step.'), ['One step.', 'Two steps.', 'Third step.']);
});

test('edits cancel the remaining sequence and failures never skip a prerequisite', async () => {
  const controller = new AbortController(),
    seen = [];
  await assert.rejects(
    playSentences(
      'First. Second.',
      async text => {
        seen.push(text);
        controller.abort();
      },
      controller.signal,
    ),
    { name: 'AbortError' },
  );
  assert.deepEqual(seen, ['First.']);
  await assert.rejects(
    playSentences(
      'First. Second.',
      async () => {
        throw Error('Fit failed');
      },
      new AbortController().signal,
    ),
    /Fit failed/,
  );
  await assert.rejects(
    waitForStep(() => false, new AbortController().signal, { timeout: -1 }),
    /did not finish/,
  );
});

test('unrelated participants, sizes and background survive each sentence', () => {
  const farmer = { id: 'farmer', scale: 1, count: 1, side: 0, depth: 0 },
    tree = { id: 'oak_tree' },
    old = { setting: 'grassland', subjects: [farmer, tree], lighting: { day: 1 } };
  const next = {
    setting: 'coast',
    subjects: [{ id: 'farmer', scale: 2, count: 2, clips: { walk: 1 } }, { id: 'apple' }],
  };
  const kept = continueScene(old, next, { 'sequence.change.farmer': { noul: 1 } });
  assert.equal(kept.setting, 'grassland');
  assert.equal(kept.lighting, old.lighting);
  assert.equal(kept.subjects[1], tree);
  assert.equal(kept.subjects[0].scale, 1);
  assert.equal(kept.subjects[0].count, 1);
  assert.ok(kept.subjects.some(s => s.id === 'apple'));
});

test('real chopping stops, hands become idle, and real pickup finishes held instead of looping', async () => {
  const cache = new Map(),
    load = file => {
      if (!cache.has(file)) cache.set(file, loadModel(file));
      return cache.get(file);
    };
  let mounted;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, load),
    mount: rig => {
      mounted = rig;
    },
    loop: true,
  });
  const scene = {
    subjects: ['farmer', 'oak_tree', 'apple', 'axe'].map(id => ({
      id,
      count: 1,
      scale: 1,
      pace: 1,
      ...(id === 'oak_tree' ? { form: 'summer' } : {}),
    })),
  };
  const answers = action => ({
    'farmer.work': { choice: action },
    'farmer.work_target': { choice: action === 'chop' ? 'oak_tree' : 'apple' },
  });
  await agent.apply({ ...compileWorkPlan(scene, answers('chop')), repeat: false }, agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  const chop = mounted;
  for (let i = 0; i < 120; i++) agent.tick(0.1);
  assert.ok(agent.progress.elapsed >= agent.progress.duration);
  agent.stop();
  const elapsed = agent.progress.elapsed;
  agent.tick(0.1);
  assert.equal(agent.progress.elapsed, elapsed);
  assert.equal(chop.actor.actions.chop.getEffectiveWeight(), 0);
  assert.equal(chop.actor.actions.idle.getEffectiveWeight(), 1);
  // Handoff copies the actual fitted position, not its original layout slot.
  const subject = { home: new THREE.Vector3(), state: {}, instances: [{ pivot: new THREE.Group() }] };
  chop.root.position.set(2, 0, 3);
  placeParticipant(subject, chop.actor.pivot);
  assert.ok(subject.home.distanceTo(chop.actor.pivot.getWorldPosition(new THREE.Vector3()).setY(0)) < 1e-8);
  subject.def = { id: 'axe' };
  const grip = chop.grip.getWorldPosition(new THREE.Vector3()).setY(0);
  releaseTool(chop, subject);
  assert.equal(chop.grip.visible, false);
  assert.ok(subject.home.distanceTo(grip) < 1e-8);
  assert.throws(() => releaseTool(chop, { def: { id: 'apple' } }), /no release adapter/);
  const stop = compileWorkPlan(scene, answers('stop'));
  assert.equal(stop.status, 'control');
  const release = compileWorkPlan(scene, { ...answers('put_down'), 'farmer.work_target': { choice: 'axe' } });
  assert.equal(release.intent.targetId, 'axe');
  agent.clear();
  await agent.apply({ ...compileWorkPlan(scene, answers('pick_up')), repeat: false }, agent.invalidate());
  for (let i = 0; i < 120; i++) agent.tick(0.1);
  assert.equal(agent.progress.completed, true);
  assert.equal(agent.progress.held, true);
  const time = agent.progress.elapsed;
  agent.tick(0.1);
  assert.equal(agent.progress.elapsed, time);
  agent.clear();
});

test('an unrelated inferred fallen tree cannot override an explicitly selected pickup', () => {
  const scene = {
    subjects: ['farmer', 'oak_tree', 'apple'].map(id => ({ id, count: 1, scale: 1, pace: 1, form: 'summer' })),
  };
  const answers = {
    'farmer.work': { choice: 'pick_up' },
    'farmer.work_target': { choice: 'apple' },
    'oak_tree.state.posture': { choice: 'fallen' },
    'sequence.change.oak_tree': { noul: 0 },
  };
  assert.equal(compileWorkPlan(scene, answers).worldState, 'fallen');
  assert.equal(compileWorkPlan(scene, currentStepAnswers(scene, answers)).intent.action, 'pick_up');
  assert.equal(
    compileWorkPlan(scene, currentStepAnswers(scene, { ...answers, 'sequence.change.oak_tree': { noul: 1 } }))
      .worldState,
    'fallen',
  );
});

test('a new location drops old furniture while preserving an arriving character’s held apple', () => {
  const anna = { id: 'casual_woman' },
    apple = { id: 'apple', on: 'coffee_table' };
  const old = { setting: 'city', subjects: [anna, apple, { id: 'coffee_table' }, { id: 'wooden_chair' }] };
  const next = {
    setting: 'alpineMeadow',
    subjects: [anna, { id: 'noblewoman' }, { id: 'campfire' }, { id: 'wooden_chair' }],
  };
  const cut = continueScene(
    old,
    next,
    { 'sequence.location': { noul: 1 }, 'sequence.keep.wooden_chair': { noul: 0 } },
    { holding: { apple: 'casual_woman' } },
  );
  assert.equal(cut.setting, 'alpineMeadow');
  assert.deepEqual(
    cut.subjects.map(s => s.id),
    ['casual_woman', 'noblewoman', 'campfire', 'apple'],
  );
  assert.equal(cut.subjects.at(-1).on, undefined);
  const alone = continueScene(
    old,
    { setting: 'coast', subjects: [{ id: 'noblewoman' }] },
    { 'sequence.location': { noul: 1 } },
    { holding: { apple: 'casual_woman' } },
  );
  assert.deepEqual(
    alone.subjects.map(s => s.id),
    ['noblewoman'],
    'offstage owners do not bring their items',
  );
});

test('a spell stays unchanged while its result appears, and unrelated work does not replay', () => {
  const elsa = { id: 'noblewoman', clips: { spell: 1 }, scale: 1, count: 1 },
    old = { setting: 'taiga', subjects: [elsa] };
  const next = { setting: 'grassland', subjects: [{ ...elsa, clips: { idle: 1 } }, { id: 'snowman' }] };
  const result = continueScene(old, next, { 'sequence.change.noblewoman': { noul: 0 } });
  assert.equal(result.setting, 'taiga');
  assert.deepEqual(result.subjects[0].clips, elsa.clips);
  assert.equal(result.subjects[1].id, 'snowman');
  const answers = currentStepAnswers(old, {
    'sequence.change.noblewoman': { noul: 0 },
    'noblewoman.work': { choice: 'sit' },
  });
  assert.equal(answers['noblewoman.work'].choice, 'none');
});

test('retiring a prop retains its height and rotation instead of dropping it to the floor', () => {
  const root = new THREE.Group(),
    node = new THREE.Group();
  node.position.set(2, 1.2, -3);
  node.rotation.y = 0.8;
  root.position.y = 0.6;
  root.updateMatrixWorld(true);
  node.updateMatrixWorld(true);
  const subject = { root, home: new THREE.Vector3(), state: {}, instances: [{ pivot: new THREE.Group() }] };
  placeObject(subject, node);
  assert.ok(Math.abs(subject.home.y - 0.6) < 1e-8);
  assert.ok(Math.abs(subject.state.yaw - 0.8) < 1e-8);
  assert.ok(root.localToWorld(subject.instances[0].pivot.position.clone()).distanceTo(node.position) < 1e-8);
});

test('cast readiness counts rendered flower clumps and waits for missing participants', () => {
  const plans = [
    { id: 'flowers', count: 2 },
    { id: 'princess', count: 1 },
  ];
  assert.equal(
    castReady(plans, id => ({ count: id === 'flowers' ? 8 : 1 })),
    true,
  );
  assert.equal(
    castReady(plans, id => (id === 'flowers' ? { count: 8 } : null)),
    false,
  );
  assert.equal(
    castReady(plans, id => ({ count: id === 'flowers' ? 2 : 1 })),
    false,
  );
});

test('a separate scene in the same biome drops the old snowman without disturbing ordinary continuation', () => {
  const old = { setting: 'taiga', subjects: [{ id: 'ice_queen' }, { id: 'snowman' }], camera: { side: 'left' } };
  const next = {
    setting: 'taiga',
    subjects: [{ id: 'ice_queen' }, { id: 'snowman' }, { id: 'princess' }, { id: 'farmer' }, { id: 'oak_tree' }],
  };
  const cut = continueScene(old, next, {
    'sequence.scene': { choice: 'cut' },
    'sequence.keep.ice_queen': { noul: 0 },
    'sequence.keep.snowman': { noul: 0 },
  });
  assert.deepEqual(
    cut.subjects.map(p => p.id),
    ['princess', 'farmer', 'oak_tree'],
  );
  assert.equal(cut.setting, 'taiga');
  const continuous = continueScene(
    old,
    { setting: 'taiga', subjects: [{ id: 'fox' }] },
    { 'sequence.scene': { choice: 'continue' } },
  );
  assert.deepEqual(
    continuous.subjects.map(p => p.id),
    ['ice_queen', 'snowman', 'fox'],
  );
});

test('saving an atmospheric beat retains the fitted hug and explicit next actions replace it', async () => {
  const { continuingWork } = await import('../client/app/sentence-loop.js');
  const hug = { status: 'ready', intent: { actorId: 'princess', targetId: 'ice_queen', profile: 'hug' } },
    scene = { subjects: [{ id: 'princess' }, { id: 'ice_queen' }] },
    none = { status: 'none' };
  assert.equal(
    continuingWork(none, hug, scene, {
      'sequence.actor': { choice: 'none' },
      'sequence.change.princess': { noul: 0.7 },
    }),
    hug,
  );
  assert.equal(
    continuingWork(none, hug, scene, {
      'sequence.actor': { choice: 'princess' },
      'sequence.change.princess': { noul: 1 },
    }),
    null,
  );
  assert.equal(continuingWork(none, hug, { subjects: [{ id: 'princess' }] }, {}), null);
  assert.equal(continuingWork(none, hug, scene, {}, true), null);
});
