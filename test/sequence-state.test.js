import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  createSequenceState,
  createPageProgress,
  extendsSource,
  addedText,
  sameStoryRevision,
} from '../shared/sequence-state.js';
import { pageBeats } from '../shared/beats.js';
import { createPropAttachments } from '../client/interaction/prop-attachments.js';
import { createStoryAgent } from '../client/interaction/story-agent.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { loadModel } from './helpers/load-model.js';
import { RIGS } from '../client/stage/retarget.js';

test('saving a completed draft keeps its ordered timeline and does not schedule a second interpretation', () => {
  const requested = { text: 'Anna sits and picks up an apple.', index: 0, generation: 1, newScene: false };
  const beats = ['sit', 'stand', 'approach', 'pick_up'].map(text => ({ text, plan: { subjects: [] } }));
  const drawn = { ...requested, plan: beats.at(-1).plan, beats },
    savedRequest = { ...requested };
  assert.equal(sameStoryRevision(drawn, savedRequest), true);
  assert.equal(sameStoryRevision(requested, savedRequest), true, 'adding a page reuses its completed request');
  const page = {
    text: savedRequest.text,
    ...(sameStoryRevision(drawn, savedRequest) ? { plan: drawn.plan, beats: drawn.beats } : {}),
  };
  assert.deepEqual(
    pageBeats(page).map(b => b.text),
    ['sit', 'stand', 'approach', 'pick_up'],
  );
  assert.equal(sameStoryRevision(drawn, { ...savedRequest, text: 'Anna leaves.' }), false);
  assert.equal(sameStoryRevision(drawn, { ...savedRequest, newScene: true }), false);
});
import { compileWorkPlan } from '../shared/work-plan.js';

const work = (profile, actorId = 'casual_woman', targetId = 'apple', destination) => ({
  status: 'ready',
  key: JSON.stringify({ profile, actorId, targetId, destination }),
  pace: 1,
  repeat: false,
  intent: {
    profile,
    action: { grasp: 'pick_up', support: 'sit' }[profile] ?? profile,
    actorId,
    targetId,
    actorScale: 1,
    targetScale: 1,
    ...(destination ? { destination } : {}),
  },
});

test('pickup → page change → give → throw respects achieved ownership, not actor mentions', () => {
  const state = createSequenceState();
  const pickup = work('grasp'),
    give = work('give', 'casual_woman', 'apple', 'noblewoman'),
    throwApple = work('throw', 'noblewoman');
  state.validate(pickup);
  assert.deepEqual(state.holding, {}, 'planning is not execution');
  state.complete(pickup);
  assert.deepEqual(state.snapshot({ setting: 'grassland' }).holding, { apple: 'casual_woman' });
  assert.throws(() => state.validate(throwApple), /held by casual_woman/);
  state.validate(give);
  state.complete(give);
  assert.deepEqual(state.holding, { apple: 'noblewoman' });
  assert.throws(() => state.validate(work('throw')), /held by noblewoman/);
  state.validate(throwApple);
  state.complete(throwApple);
  assert.deepEqual(state.holding, {});
  assert.throws(() => state.validate(work('give', 'noblewoman', 'apple', 'casual_woman')), /must pick up/);
  state.complete(work('grasp', 'noblewoman'));
  state.validate(throwApple);
  state.clear();
  assert.deepEqual(state.holding, {});
});

test('standing releases seated state; carrying to a surface releases ownership', () => {
  const state = createSequenceState(),
    seat = work('support', 'casual_woman', 'wooden_chair');
  state.complete(seat);
  assert.deepEqual(state.snapshot().seated, { casual_woman: 'wooden_chair' });
  const scene = { subjects: [{ id: 'casual_woman', count: 1, scale: 1, pace: 1 }] };
  const stand = compileWorkPlan(scene, { 'casual_woman.work': { choice: 'stand' } });
  assert.equal(stand.status, 'control');
  state.complete(stand);
  assert.deepEqual(state.snapshot().seated, {});
  state.complete(work('carry'));
  assert.deepEqual(state.holding, { apple: 'casual_woman' });
  state.complete(work('carry', 'casual_woman', 'apple', 'dining_table'));
  assert.deepEqual(state.holding, {});
  assert.deepEqual(state.snapshot().supported, { apple: 'dining_table' });
});

test('completed steps cross page boundaries and clear with the story', () => {
  const state = createSequenceState();
  state.complete(work('support', 'girl', 'plain_chair'), 'Anna sits on a chair.');
  state.complete({ status: 'control', intent: { actorId: 'girl', action: 'stand' } }, 'Anna stands up.');
  state.complete({ status: 'none' }, 'Anna walks to the apple.');
  state.complete(work('grasp', 'girl'), 'Anna picks up the apple.');
  assert.deepEqual(state.completed, [
    'Anna sits on a chair.',
    'Anna stands up.',
    'Anna walks to the apple.',
    'Anna picks up the apple.',
  ]);
  assert.deepEqual(state.snapshot().seated, {});
  const copy = state.completed;
  copy.push('Not actually played');
  assert.equal(state.completed.length, 4);
  state.clear();
  assert.deepEqual(state.completed, []);
});

test('words added to a page keep its completed steps; the same words, however punctuated, add nothing', () => {
  const progress = createPageProgress(),
    text = 'Elsa casts a magic spell.';
  assert.equal(progress.begin(3, text).added, true);
  progress.complete(3, 'Elsa casts a magic spell.');
  progress.finish(3, text);
  const extension = 'Elsa casts a magic spell and makes a snowman.';
  const next = progress.begin(3, extension);
  assert.equal(next.added, true);
  assert.equal(next.restore, null);
  assert.deepEqual(next.completed, ['Elsa casts a magic spell.']);
  progress.complete(3, 'A snowman appears in front of Elsa.');
  progress.finish(3, extension);
  assert.equal(progress.begin(3, extension).added, false, 'an unchanged page is a no-op');
  for (const same of ['Elsa casts a magic spell and makes a snowman', 'Elsa casts a magic spell, and makes a snowman!'])
    assert.equal(progress.begin(3, same).added, false, `${same}: no words were added`);
  assert.deepEqual(progress.begin(4, 'Anna enters the forest.').completed, [], 'new page has independent progress');
  assert.deepEqual(
    progress.begin(3, 'Elsa runs away instead.').completed,
    [],
    'a correction starts a new interpretation',
  );
  assert.equal(extendsSource('Elsa runs', 'Elsa runs toward Anna.'), true);
  assert.equal(extendsSource('Elsa runs.', 'Elsa runs slowly.'), true, 'a full stop the writer types past');
  assert.equal(extendsSource('Elsa runs', 'Elsa runslowly'), false);
  assert.equal(extendsSource('A girl', 'A girls'), false);
  assert.equal(extendsSource('Elsa runs. Anna waits.', 'Elsa walks. Anna waits.'), false, 'a word changed earlier on');
  progress.clear();
  assert.deepEqual(progress.begin(3, text).completed, []);
});

test('the words just written are those past the ones already played, from the first new word', () => {
  assert.equal(addedText('', ' A fox runs. '), 'A fox runs.');
  assert.equal(
    addedText('A cook holds a melon', 'A cook holds a melon and gives it to a camel'),
    'and gives it to a camel',
  );
  assert.equal(
    addedText('A boy skips beside a well.', 'A boy skips beside a well. the goose is near.'),
    'the goose is near.',
  );
  assert.equal(addedText('The bird sings.', 'The bird sings. The bird sings.'), 'The bird sings.');
  assert.equal(addedText('Elsa runs.', 'Elsa runs!'), '');
});

test('an interrupted expansion retains completed prerequisites but does not commit its source', () => {
  const progress = createPageProgress();
  progress.begin(1, 'Anna gives the apple. Elsa throws it.');
  progress.complete(1, 'Anna gives the apple to Elsa.');
  const retry = progress.begin(1, 'Anna gives the apple. Elsa throws it.');
  assert.equal(retry.source, '');
  assert.deepEqual(retry.completed, ['Anna gives the apple to Elsa.']);
  assert.deepEqual(retry.since, ['Anna gives the apple to Elsa.'], 'sent as already acted out');
  assert.equal(retry.added, true, 'the whole page is asked about again, with the steps completed');
});

test('words only tried while typing, which played nothing, do not count as a correction', () => {
  const progress = createPageProgress();
  progress.begin(1, 'A boy runs in the park.');
  progress.complete(1, 'A boy runs in the park.');
  progress.finish(1, 'A boy runs in the park.');
  // A pause mid-word: the draft breaks off and plays nothing.
  assert.equal(progress.begin(1, 'A boy runs in the park. He sits down on a b').restore, null);
  const next = progress.begin(1, 'A boy runs in the park. He sits down on a bench.');
  assert.equal(next.restore, null, 'the page goes on; it does not play again from its start');
  assert.deepEqual(next.completed, ['A boy runs in the park.']);
  assert.deepEqual(next.since, []);
  // Once a step of those words has played, changing them is a correction.
  progress.complete(1, 'A bench stands in the park.');
  const corrected = progress.begin(1, 'A boy runs in the park. He jumps.', { world: {} });
  assert.ok(corrected.restore);
  assert.deepEqual(corrected.completed, []);
});

test('a correction cut short before anything plays still starts the next run from the page’s start', () => {
  const text = 'A girl walks in a park and waves to a dog.';
  for (const [tried, final] of [
    ['A girl walks in a park and waves to a', 'A girl walks in a park and waves.'],
    ['A girl walks in a park and waves to a', 'A girl walks in a park and waves to a cat.'],
    ['A girl walks', 'A girl walks in a park.'],
  ]) {
    const progress = createPageProgress(),
      start = { name: 'before the page' };
    progress.begin(0, text, start);
    progress.complete(0, text);
    progress.finish(0, text);
    assert.equal(progress.begin(0, tried, { name: 'on stage' }).restore, start, `${tried}: a correction`);
    // Cut short by the next keystroke: nothing played, so the page on stage is still the old one.
    const next = progress.begin(0, final, { name: 'on stage' });
    assert.equal(next.restore, start, `${final}: still undone from the page's start`);
    assert.deepEqual(next.completed, []);
    progress.complete(0, final);
    progress.finish(0, final);
    assert.equal(progress.begin(0, final + ' It rains.').restore, null, 'once a step played, words add on');
  }
});

test('what someone uses is in their hand, and takes the place of what they held', () => {
  const state = createSequenceState(),
    scene = { subjects: ['farmer', 'axe', 'broom', 'watering_can', 'fern'].map(id => ({ id })) };
  const chop = { status: 'ready', intent: { profile: 'strike', actorId: 'farmer', targetId: 'oak_tree', tool: 'axe' } };
  assert.deepEqual(state.free(chop), []);
  state.complete(chop, 'The farmer chops.', scene);
  assert.deepEqual(state.holding, { axe: 'farmer' });
  const sweep = { status: 'none', uses: { actorId: 'farmer', tool: 'broom', hold: 'swing', clip: 'mine' } };
  assert.deepEqual(state.free(sweep), ['axe']);
  state.establishHolding(scene, {}, sweep);
  assert.deepEqual(state.holding, { broom: 'farmer' });
  assert.deepEqual(state.free(sweep), [], 'it is already in hand');
  assert.deepEqual(state.free({ status: 'ready', intent: { profile: 'kick', actorId: 'farmer' } }), []);
});

test('a measured grip survives fitted→ordinary handoff, actor motion, and a change of owner', () => {
  const scene = new THREE.Group(),
    ordinary = new THREE.Group(),
    rig = new THREE.Group();
  scene.add(ordinary, rig);
  ordinary.position.set(-2, 1, 3);
  ordinary.rotation.y = 0.4;
  const originalApple = new THREE.Group(),
    looseApple = new THREE.Group(),
    annaHand = new THREE.Group(),
    elsaHand = new THREE.Group();
  rig.add(originalApple, annaHand, elsaHand);
  ordinary.add(looseApple);
  annaHand.position.set(1, 1.3, 2);
  elsaHand.position.set(3, 1.4, -1);
  originalApple.position.set(1.1, 1.4, 2.2);
  let item = originalApple;
  const hands = { anna: annaHand, elsa: elsaHand };
  const bindings = createPropAttachments({
    itemNode: () => item,
    handNode: id => hands[id],
    visibleItem: () => looseApple,
  });
  bindings.set({ apple: 'anna' });
  bindings.sync();
  assert.ok(
    looseApple.getWorldPosition(new THREE.Vector3()).distanceTo(originalApple.getWorldPosition(new THREE.Vector3())) <
      1e-8,
  );
  const offset = looseApple.getWorldPosition(new THREE.Vector3()).sub(annaHand.getWorldPosition(new THREE.Vector3()));
  item = looseApple;
  annaHand.position.x += 4;
  bindings.set({ apple: 'anna' });
  bindings.sync();
  assert.ok(
    looseApple
      .getWorldPosition(new THREE.Vector3())
      .sub(annaHand.getWorldPosition(new THREE.Vector3()))
      .distanceTo(offset) < 1e-8,
  );
  // A far-away new owner must not inherit the old world's floating offset.
  bindings.set({ apple: 'elsa' });
  bindings.sync();
  const before = looseApple.getWorldPosition(new THREE.Vector3());
  assert.ok(before.distanceTo(elsaHand.getWorldPosition(new THREE.Vector3())) < 1e-8);
  elsaHand.position.z += 2;
  bindings.sync();
  assert.ok(looseApple.getWorldPosition(new THREE.Vector3()).distanceTo(before.add(new THREE.Vector3(0, 0, 2))) < 1e-8);
  bindings.set({});
  const released = looseApple.position.clone();
  elsaHand.position.x += 5;
  bindings.sync();
  assert.ok(looseApple.position.distanceTo(released) < 1e-8);
});

test('real pickup, handover and receiver throw finish sequentially with one owner at a time', async () => {
  const cache = new Map(),
    load = file => {
      if (!cache.has(file)) cache.set(file, loadModel(file));
      return cache.get(file);
    };
  const state = createSequenceState();
  let rig;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, load),
    mount: next => {
      rig = next;
    },
  });
  try {
    for (const action of [work('grasp', 'farmer'), work('give', 'farmer', 'apple', 'witch'), work('throw', 'witch')]) {
      state.validate(action);
      await agent.apply(action, agent.invalidate());
      assert.equal(agent.state.phase, 'acting');
      for (let n = 0; n < 500 && !agent.progress.completed; n++) agent.tick(0.1);
      assert.equal(agent.progress.completed, true, action.intent.profile);
      state.complete(action);
      if (action.intent.profile === 'grasp') assert.deepEqual(state.holding, { apple: 'farmer' });
      if (action.intent.profile === 'give') {
        assert.deepEqual(state.holding, { apple: 'witch' });
        const hand = rig.receiver.instances[0].model.getObjectByName(RIGS[rig.receiver.def.rig].rightHand);
        assert.ok(
          rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3())) <
            0.25,
        );
      }
    }
    assert.deepEqual(state.holding, {});
  } finally {
    agent.clear();
  }
});

test('a correction restores pre-page ownership and completed history instead of treating replaced actions as done', () => {
  const state = createSequenceState(),
    progress = createPageProgress();
  const baseline = {
    world: { holding: { apple: 'princess' }, seated: {}, supported: {} },
    completed: ['Anna picks up the apple.'],
    sceneBreak: false,
  };
  progress.begin(2, 'Anna gives the apple.', baseline);
  state.restore(baseline.world, baseline.completed);
  state.complete(
    { status: 'ready', intent: { profile: 'give', actorId: 'princess', targetId: 'apple', destination: 'ice_queen' } },
    'Anna gives the apple.',
  );
  progress.complete(2, 'Anna gives the apple.');
  progress.finish(2, 'Anna gives the apple.');
  const revised = progress.begin(2, 'Anna keeps the apple instead.', {
    ...baseline,
    world: state.snapshot(),
    completed: state.completed,
  });
  assert.ok(revised.restore);
  state.restore(revised.restore.world, revised.restore.completed);
  assert.deepEqual(state.holding, { apple: 'princess' });
  assert.deepEqual(state.completed, ['Anna picks up the apple.']);
  assert.deepEqual(revised.completed, []);
  const newScene = progress.begin(2, 'Anna keeps the apple instead.', { ...baseline, sceneBreak: true });
  assert.ok(newScene.restore, 'changing scene scope also restarts the page');
});
