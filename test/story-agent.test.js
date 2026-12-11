import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAction, compileWorkPlan, upgradeWork } from '../shared/work-plan.js';
import { createStoryAgent } from '../client/interaction/story-agent.js';
import { detailQuestions } from '../shared/questions.js';
import { byId } from '../shared/catalog/index.js';
import { decideScene } from '../server/scene-decision.js';
import { interpret } from '../shared/interpret.js';

const choice = value => ({ type: 'choice', choice: value, probabilities: { [value]: 1 } });
const entity = (id, more = {}) => ({ id, count: 1, scale: 1, pace: 1, ...more });
const scene = (...ids) => ({ subjects: ids.map(id => (typeof id === 'string' ? entity(id) : id)) });
const answers = (action = 'pick_up', target = 'apple', support = 'ground') => ({
  'farmer.work': choice(action),
  'farmer.work_target': choice(target),
  'farmer.work_support': choice(support),
  'farmer.work_tool': choice('hammer'),
});
const plan = (key = 'one', profile = 'grasp') => ({
  status: 'ready',
  key,
  pace: 1,
  intent: { profile, actorId: 'farmer', targetId: 'apple' },
});
function fakeRig(profile = 'grasp', status = 'pass') {
  return {
    scenario: { profile },
    duration: 1,
    result: { status },
    poses: [],
    disposed: false,
    pose(t) {
      this.poses.push(t);
    },
    dispose() {
      this.disposed = true;
    },
  };
}

test('typed planning binds actor, target and explicit pickup support', () => {
  const p = compileWorkPlan(scene('farmer', 'apple', 'crate'), answers('pick_up', 'apple', 'crate'));
  assert.equal(p.status, 'ready');
  assert.equal(p.intent.profile, 'grasp');
  assert.equal(p.intent.targetId, 'apple');
  assert.equal(p.intent.pedestal, 'crate');
  const q = compileWorkPlan(scene('farmer', 'apple'), answers());
  assert.equal(q.status, 'ready');
  assert.equal(q.intent.pedestal, undefined);
  assert.notEqual(q.key, p.key);
});
test('a carry names a different destination and refuses to set the object back where it started', () => {
  const carry = answers('carry', 'apple', 'coffee_table');
  carry['farmer.work_destination'] = choice('crate');
  const p = compileWorkPlan(scene('farmer', 'apple', 'coffee_table', 'crate'), carry);
  assert.equal(p.status, 'ready');
  assert.equal(p.intent.profile, 'carry');
  assert.equal(p.intent.pedestal, 'coffee_table');
  assert.equal(p.intent.destination, 'crate');
  const same = compileWorkPlan(scene('farmer', 'apple', 'coffee_table'), {
    ...carry,
    'farmer.work_destination': choice('coffee_table'),
  });
  assert.equal(same.status, 'ready');
  assert.equal(same.intent.destination, 'coffee_table');
  const held = compileWorkPlan(scene('farmer', 'apple', 'coffee_table', 'crate'), {
    ...carry,
    'farmer.work_destination': choice('none'),
  });
  assert.equal(held.status, 'ready');
  assert.equal(held.intent.destination, undefined);
  const unnamed = compileWorkPlan(scene('farmer', 'apple', 'crate'), {
    ...carry,
    'farmer.work_support': choice('ground'),
    'farmer.work_destination': choice('missing'),
  });
  assert.equal(unnamed.status, 'ready');
  assert.equal(unnamed.intent.destination, undefined);
  assert.equal(unnamed.intent.pedestal, undefined);
  const live = 2 ** ((1.8 - 2) * 0.75);
  assert.equal(
    compileWorkPlan(
      scene('farmer', 'apple', entity('coffee_table', { scale: live }), entity('crate', { scale: live })),
      carry,
    ).status,
    'ready',
  );
  assert.equal(
    compileWorkPlan(scene('farmer', 'apple', entity('coffee_table', { scale: 0.5 }), 'crate'), carry).status,
    'ready',
  );
  const anywhere = answers('carry', 'bread', 'ground');
  anywhere['farmer.work_destination'] = choice('dining_table');
  const table = compileWorkPlan(scene('farmer', 'bread', 'dining_table'), anywhere);
  assert.equal(table.status, 'ready');
  assert.equal(table.intent.targetId, 'bread');
  assert.equal(table.intent.destination, 'dining_table');
  assert.equal(table.intent.pedestal, undefined);
  const justCarry = compileWorkPlan(scene('farmer', 'bread', 'dining_table'), {
    ...anywhere,
    'farmer.work_destination': choice('bread'),
  });
  assert.equal(justCarry.status, 'ready');
  assert.equal(justCarry.intent.destination, undefined);
  assert.equal(compileWorkPlan(scene('farmer', 'apple'), answers('carry', 'apple')).status, 'ready');
  assert.equal(
    compileWorkPlan(scene('farmer', 'bread', 'dining_table'), answers('pick_up', 'bread', 'dining_table')).intent
      .pedestal,
    'dining_table',
  );
  // The destination question can miss "carries it to a table" and leave that place on the apple.
  const carried = {
    ...answers('carry', 'apple', 'ground'),
    'farmer.work_destination': choice('none'),
    'apple.on': choice('dining_table'),
  };
  const toTable = compileWorkPlan(scene('farmer', 'apple', 'dining_table'), carried);
  assert.equal(toTable.intent.destination, 'dining_table');
  const fromTable = {
    ...answers('carry', 'apple', 'coffee_table'),
    'farmer.work_destination': choice('none'),
    'apple.on': choice('coffee_table'),
  };
  assert.equal(compileWorkPlan(scene('farmer', 'apple', 'coffee_table'), fromTable).intent.destination, undefined);
});
test('a carried object starts on its support, not on the place it is carried to', () => {
  const present = id => ({ [id + '.present']: { noul: 1 } });
  const carried = {
    ...present('farmer'),
    ...present('apple'),
    ...present('dining_table'),
    ...answers('carry', 'apple', 'ground'),
    'farmer.work_destination': choice('none'),
    'apple.on': choice('dining_table'),
  };
  const page = interpret(carried);
  assert.equal(page.subjects.find(s => s.id === 'apple').on, undefined);
  assert.equal(compileWorkPlan(page, carried).intent.destination, 'dining_table');
  const pickup = {
    ...present('farmer'),
    ...present('apple'),
    ...present('coffee_table'),
    ...answers('pick_up', 'apple', 'coffee_table'),
    'apple.on': choice('crate'),
  };
  assert.equal(interpret(pickup).subjects.find(s => s.id === 'apple').on, 'coffee_table');
  const resting = { ...present('apple'), ...present('dining_table'), 'apple.on': choice('dining_table') };
  assert.equal(interpret(resting).subjects.find(s => s.id === 'apple').on, 'dining_table');
});
test('planner chooses distinct contact profiles and preserves target form', () => {
  const p = compileWorkPlan(scene('farmer', entity('oak_tree', { form: 'autumn' })), answers('chop', 'oak_tree'));
  assert.equal(p.intent.profile, 'strike');
  assert.equal(p.intent.tool, 'hammer');
  assert.equal(p.intent.form, 'autumn');
  assert.equal(
    compileWorkPlan(scene('farmer', 'wooden_chair'), answers('sit', 'wooden_chair')).intent.profile,
    'support',
  );
});
test('unsupported and incompatible plans are blocked before asset loading', () => {
  for (const [s, a] of [
    [scene('farmer', 'apple'), answers('insert', 'apple')],
    [scene('farmer', 'apple'), answers('__proto__', 'apple')],
    [scene('farmer', 'oak_tree'), answers('sit', 'oak_tree')],
    [scene(entity('farmer', { scale: NaN }), 'apple'), answers()],
    [scene('farmer', entity('oak_tree', { form: 'invented' })), answers('chop', 'oak_tree')],
  ])
    assert.equal(compileWorkPlan(s, a).status, 'blocked');
  // Something with no model: the step plays without its action, and the reader is told.
  assert.deepEqual(
    [
      compileWorkPlan(scene('farmer', 'apple'), answers('pick_up', 'none')),
      compileWorkPlan(scene('farmer'), answers()),
    ].map(p => [p.status, p.missing]),
    [
      ['none', true],
      ['none', true],
    ],
  );
  assert.equal(compileWorkPlan(scene('farmer', 'crate'), answers('pick_up', 'crate')).status, 'ready');
  assert.equal(
    compileWorkPlan(scene('farmer', 'apple'), answers('pick_up', 'apple', 'crate')).intent.pedestal,
    undefined,
  );
  assert.equal(compileWorkPlan(scene('farmer', 'apple'), answers('pick_up', 'apple', 'unsupported')).status, 'ready');
  assert.equal(
    compileWorkPlan(scene('farmer', 'apple'), {}).status,
    'blocked',
    'old servers report missing planner questions',
  );
  assert.equal(compileWorkPlan(scene('farmer', 'apple'), answers('none')).status, 'none');
});
test('multiple actors with simultaneous work do not silently choose one', () => {
  const a = { ...answers(), 'witch.work': choice('sit'), 'witch.work_target': choice('wooden_chair') };
  assert.equal(compileWorkPlan(scene('farmer', 'witch', 'apple', 'wooden_chair'), a).status, 'blocked');
});
test('a request that cannot be carried out does not block one that can', () => {
  // "gives the apple to the witch, who is sitting by a campfire": the sit has no seat.
  const a = {
    ...answers('give', 'apple'),
    'farmer.work_destination': choice('witch'),
    'witch.work': choice('sit'),
    'witch.work_target': choice('campfire'),
  };
  const p = compileWorkPlan(scene('farmer', 'witch', 'apple'), a);
  assert.equal(p.status, 'ready');
  assert.equal(p.intent.profile, 'give');
  assert.equal(p.intent.destination, 'witch');
  assert.equal(
    compileWorkPlan(scene('witch'), { 'witch.work': choice('sit'), 'witch.work_target': choice('campfire') }).missing,
    true,
    'alone, the real reason still shows',
  );
});
test('plan identity ignores descriptive text and pace while tracking sizes and participants', () => {
  const a = compileWorkPlan(scene('farmer', 'apple'), answers());
  const b = compileWorkPlan(scene(entity('farmer', { pace: 1.6 }), 'apple'), answers());
  assert.equal(a.key, b.key);
  assert.equal(b.pace, 1.6);
  const c = compileWorkPlan(scene(entity('farmer', { scale: 0.75 }), 'apple'), answers());
  assert.notEqual(a.key, c.key);
});
test('planner questions are opt-in and only apply to supported humanoid rigs', () => {
  assert.ok(!detailQuestions(byId.get('farmer'))['farmer.work']);
  assert.ok(detailQuestions(byId.get('farmer'), { work: true })['farmer.work']);
  assert.ok(!detailQuestions(byId.get('fox'), { work: true })['fox.work']);
});
test('what an action is done with is offered from the page and the tools, and older saved actions keep their axe', () => {
  const { criteria } = detailQuestions(byId.get('farmer'), {
    work: true,
    cast: ['farmer', 'frying_pan', 'plain_chair'],
  })['farmer.work_tool'];
  assert.ok(criteria.frying_pan && criteria.axe && criteria.sledgehammer);
  assert.ok(criteria.none && !criteria.plain_chair && !criteria.farmer);
  const chop = { status: 'ready', key: 'k', intent: { profile: 'strike', actorId: 'farmer', targetId: 'oak_tree' } };
  assert.equal(upgradeWork(chop).intent.tool, 'axe');
  const hug = { ...chop, intent: { ...chop.intent, profile: 'hug' } };
  for (const kept of [hug, upgradeWork(chop), null]) assert.equal(upgradeWork(kept), kept);
  const water = upgradeWork({ ...chop, intent: { ...chop.intent, profile: 'water' } });
  assert.deepEqual([water.intent.profile, water.intent.clip], ['use', 'water_plants']);
});
test('any action is done with what Jev says, on whatever it is done to', () => {
  const does = (work, target, tool, more = {}) => ({
    ...answers(work, target),
    'farmer.work_tool': choice(tool),
    'farmer.work_hold': choice('upright'),
    'farmer.work_motion': choice('water_plants'),
    ...more,
  });
  const water = compileWorkPlan(scene('farmer', 'fern'), does('use', 'fern', 'watering_can')).intent;
  assert.deepEqual(
    [water.profile, water.clip, water.tool, water.hold],
    ['use', 'water_plants', 'watering_can', 'upright'],
  );
  // Bare hands, and a chop at something that is no tree or with nothing to chop with, are uses too.
  assert.equal(compileWorkPlan(scene('farmer', 'crate'), does('use', 'crate', 'none')).intent.tool, undefined);
  assert.equal(compileWorkPlan(scene('farmer', 'apple'), does('chop', 'apple', 'axe')).intent.profile, 'use');
  const oak = entity('oak_tree', { form: 'summer' });
  assert.equal(compileWorkPlan(scene('farmer', oak), does('chop', 'oak_tree', 'none')).intent.profile, 'use');
  assert.equal(compileWorkPlan(scene('farmer', oak), does('chop', 'oak_tree', 'axe')).intent.hold, 'swing');
  // What the body does, and what another person does, uses no tool.
  assert.equal(compileWorkPlan(scene('farmer', 'crate'), does('kick', 'crate', 'axe')).intent.tool, undefined);
  const present = Object.fromEntries(['farmer', 'witch', 'fern'].map(id => [id + '.present', { noul: 1 }]));
  const cast = more => interpret({ ...present, ...does('use', 'fern', 'watering_can', more) }).subjects.map(s => s.id);
  assert.ok(cast().includes('watering_can'), 'what is needed is in the scene, though the text never names it');
  assert.ok(!cast({ 'sequence.actor': choice('witch') }).includes('watering_can'));
  assert.ok(!cast({ 'farmer.work': choice('hug') }).includes('watering_can'));
});
test('with nothing to do it to, they do it where they are, holding what they use', () => {
  const given = {
    ...answers('use', 'none'),
    'farmer.present': { noul: 1 },
    'farmer.work_tool': choice('broom'),
    'farmer.work_hold': choice('swing'),
    'farmer.work_motion': choice('mine'),
  };
  const plan = interpret(given),
    work = compileWorkPlan(plan, given);
  assert.deepEqual(
    [work.status, work.uses],
    ['none', { actorId: 'farmer', tool: 'broom', hold: 'swing', clip: 'mine' }],
  );
  const after = Object.fromEntries(applyAction(plan, work).subjects.map(s => [s.id, s]));
  assert.equal(after.farmer.clips.mine, 1);
  assert.equal(after.broom.hold, 'swing');
  const resting = { ...plan, subjects: plan.subjects.map(p => (p.id === 'broom' ? { ...p, on: 'farmer' } : p)) };
  assert.equal(
    applyAction(resting, work).subjects.find(p => p.id === 'broom').on,
    undefined,
    'in the hand, it rests on nobody',
  );
  // Looking through binoculars is done with them, not to them.
  const seen = { ...given, 'farmer.work_target': choice('broom') };
  assert.equal(compileWorkPlan(interpret(seen), seen).status, 'none');
});
test('work targets are offered only among the cast drawn on the page', () => {
  const questions = detailQuestions(byId.get('farmer'), {
    work: true,
    cast: ['farmer', 'plain_chair', 'laptop', 'dining_table'],
  });
  assert.deepEqual(Object.keys(questions['farmer.work_target'].criteria).sort(), [
    'dining_table',
    'laptop',
    'none',
    'plain_chair',
  ]);
  assert.deepEqual(Object.keys(questions['farmer.work_destination'].criteria), [
    'none',
    'plain_chair',
    'laptop',
    'dining_table',
  ]);
  assert.equal(Object.keys(questions['farmer.work_support'].criteria)[0], 'ground');
  assert.ok(questions['farmer.work_support'].criteria.dining_table);
});
test('Jev pipeline carries typed work in the scene requests without a new agent call', async () => {
  for (const active of [[], ['farmer', 'apple', 'crate']]) {
    const calls = [];
    const request = async (url, options) => {
      const { questions } = JSON.parse(options.body);
      calls.push(questions);
      const result = Object.fromEntries(
        Object.entries(questions).map(([key, q]) => {
          if (q.type === 'noul')
            return [
              key,
              {
                type: 'noul',
                noul: [
                  'farmer.present',
                  'apple.present',
                  'crate.present',
                  'cast.people/men.any',
                  'cast.objects/food.any',
                  'cast.objects/containers.any',
                ].includes(key)
                  ? 0.99
                  : 0,
              },
            ];
          if (q.type === 'score') return [key, { type: 'score', score: 2 }];
          const value =
            { 'farmer.work': 'pick_up', 'farmer.work_target': 'apple', 'farmer.work_support': 'crate' }[key] ??
            Object.keys(q.criteria)[0];
          assert.ok(Object.hasOwn(q.criteria, value));
          return [key, choice(value)];
        }),
      );
      return Response.json({ answers: result, usage: { input_tokens: 10 } });
    };
    const [status, body] = await decideScene(
      { page: 'A farmer picks up an apple from a wooden crate.', active, setting: 'grassland', work: true },
      'test-key',
      request,
    );
    assert.equal(status, 200);
    assert.equal(calls.length, active.length ? 1 : 3);
    assert.equal(compileWorkPlan(interpret(body.answers), body.answers).intent.pedestal, 'crate');
  }
});
test('executor commits only a passing fit and holds the last safe scene after a failure', async () => {
  const good = fakeRig(),
    bad = fakeRig('grasp', 'fail');
  let mounts = 0;
  const agent = createStoryAgent({
    prepare: async intent => (intent.bad ? bad : good),
    mount: () => {
      mounts++;
    },
  });
  let version = agent.invalidate();
  await agent.apply(plan(), version);
  agent.tick(0.1);
  const before = good.poses.length;
  version = agent.invalidate();
  await agent.apply({ ...plan('two'), intent: { bad: true } }, version);
  agent.tick(0.1);
  assert.equal(agent.state.phase, 'blocked');
  assert.equal(mounts, 1);
  assert.equal(bad.disposed, true);
  assert.equal(good.disposed, false);
  assert.equal(good.poses.length, before);
});
test('continuing the same intent updates pace without reloading or resetting playback', async () => {
  let loads = 0;
  const rig = fakeRig(),
    agent = createStoryAgent({
      prepare: async () => {
        loads++;
        return rig;
      },
    });
  await agent.apply(plan(), agent.invalidate());
  agent.tick(0.1);
  const time = rig.poses.at(-1);
  await agent.apply({ ...plan(), pace: 1.5 }, agent.invalidate());
  agent.tick(0.1);
  assert.equal(loads, 1);
  assert.ok(rig.poses.at(-1) > time);
  assert.ok(Math.abs(rig.poses.at(-1) - 0.25) < 1e-9);
});
test('an unrelated scene addition resumes the current fitted action without replacing it', async () => {
  let loads = 0;
  const rig = fakeRig('strike'),
    agent = createStoryAgent({
      prepare: async () => {
        loads++;
        return rig;
      },
    });
  await agent.apply(plan('chop', 'strike'), agent.invalidate());
  agent.tick(0.1);
  const before = agent.progress.elapsed;
  const stale = agent.invalidate(),
    latest = agent.invalidate();
  agent.resume(stale);
  agent.tick(0.1);
  assert.equal(agent.progress.elapsed, before);
  agent.resume(latest);
  agent.tick(0.1);
  assert.equal(loads, 1);
  assert.ok(agent.progress.elapsed > before);
  assert.equal(rig.disposed, false);
});
test('older asynchronous preparation cannot overwrite a newer typed instruction', async () => {
  let finish;
  const old = fakeRig(),
    latest = fakeRig();
  const agent = createStoryAgent({
    prepare: intent =>
      intent.old
        ? new Promise(resolve => {
            finish = resolve;
          })
        : Promise.resolve(latest),
  });
  const pending = agent.apply({ ...plan('old'), intent: { old: true } }, agent.invalidate());
  await agent.apply(plan('new'), agent.invalidate());
  finish(old);
  await pending;
  assert.equal(agent.state.plan.key, 'new');
  assert.equal(old.disposed, true);
  assert.equal(latest.disposed, false);
});
test('cancellation pauses motion and discards pending loads without dropping a held prop', async () => {
  const rig = fakeRig(),
    agent = createStoryAgent({ prepare: async () => rig });
  await agent.apply(plan(), agent.invalidate());
  agent.tick(0.1);
  const pose = rig.poses.at(-1);
  agent.cancel();
  agent.tick(0.1);
  assert.equal(rig.poses.at(-1), pose);
  assert.equal(rig.disposed, false);
  agent.clear();
  assert.equal(rig.disposed, true);
  assert.equal(agent.state.phase, 'idle');
  let finish;
  const pendingRig = fakeRig(),
    other = createStoryAgent({
      prepare: () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    });
  const pending = other.apply(plan(), other.invalidate());
  other.cancel();
  finish(pendingRig);
  await pending;
  assert.equal(pendingRig.disposed, true);
  assert.equal(other.state.phase, 'cancelled');
});
test('one-shot pickup holds its final pose; looping contact profiles keep playing', async () => {
  const rig = fakeRig(),
    agent = createStoryAgent({ prepare: async () => rig });
  await agent.apply(plan(), agent.invalidate());
  for (let n = 0; n < 12; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'completed');
  assert.equal(rig.poses.at(-1), 1);
  const count = rig.poses.length;
  agent.tick(0.1);
  assert.equal(rig.poses.length, count);
  const strike = fakeRig('strike'),
    loop = createStoryAgent({ prepare: async () => strike });
  await loop.apply(plan('strike', 'strike'), loop.invalidate());
  for (let n = 0; n < 12; n++) loop.tick(0.1);
  assert.equal(loop.state.phase, 'acting');
  assert.ok(strike.poses.at(-1) < 1);
});
test('the story page replays a finished action instead of holding the last frame', async () => {
  const rig = fakeRig(),
    agent = createStoryAgent({ prepare: async () => rig, loop: true });
  await agent.apply(plan(), agent.invalidate());
  for (let n = 0; n < 12; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'acting');
  assert.ok(rig.poses.at(-1) < 0.2);
});
test('failed asset tools and stale plan responses do not start an action', async () => {
  let calls = 0;
  const agent = createStoryAgent({
    prepare: async () => {
      calls++;
      throw Error('Missing file');
    },
  });
  const stale = agent.invalidate();
  agent.invalidate();
  await agent.apply(plan(), stale);
  assert.equal(calls, 0);
  await agent.apply(plan(), agent.revision);
  assert.equal(agent.state.phase, 'blocked');
  assert.match(agent.state.message, /Missing file/);
});

test('a new sentence replaces an action that is still holding a prop', async () => {
  let calls = 0;
  const first = fakeRig(),
    next = fakeRig('support');
  const agent = createStoryAgent({
    prepare: async () => {
      calls++;
      return calls === 1 ? first : next;
    },
  });
  await agent.apply(plan(), agent.invalidate());
  first.held = true;
  await agent.apply(plan('sit', 'support'), agent.invalidate());
  assert.equal(calls, 2);
  assert.equal(first.disposed, true);
  assert.equal(agent.state.phase, 'acting');
});
test('several people sitting on the same seat plan one shared fit; other mixes stay blocked', () => {
  const a = { ...answers('sit', 'sofa'), 'witch.work': choice('sit'), 'witch.work_target': choice('sofa') };
  const p = compileWorkPlan(scene('farmer', 'witch', 'sofa'), a);
  assert.equal(p.status, 'ready');
  assert.equal(p.intent.actorId, 'farmer');
  assert.deepEqual(p.intent.companions, [{ actorId: 'witch', actorScale: 1 }]);
  assert.equal(
    compileWorkPlan(scene('farmer', 'witch', 'sofa', 'wooden_chair'), {
      ...a,
      'witch.work_target': choice('wooden_chair'),
    }).status,
    'blocked',
  );
});
test('two of the same person sitting on one seat plan a shared fit, one sitter each', () => {
  const p = compileWorkPlan(scene(entity('farmer', { count: 2 }), 'sofa'), answers('sit', 'sofa'));
  assert.equal(p.status, 'ready');
  assert.equal(p.intent.actorId, 'farmer');
  assert.deepEqual(p.intent.companions, [{ actorId: 'farmer', actorScale: 1 }]);
});
test('give, hug and open take whoever or whatever the page names', () => {
  const given = compileWorkPlan(scene('farmer', 'apple', 'witch'), {
    ...answers('give', 'apple'),
    'farmer.work_destination': choice('witch'),
  });
  assert.equal(given.status, 'ready');
  assert.equal(given.intent.profile, 'give');
  assert.equal(given.intent.destination, 'witch');
  const implied = {
    ...answers('give', 'apple'),
    'farmer.work_destination': choice('none'),
    'apple.on': choice('witch'),
  };
  assert.equal(compileWorkPlan(scene('farmer', 'apple', 'witch'), implied).intent.destination, 'witch');
  const fed = { ...answers('give', 'fox'), 'farmer.work_motion': choice('plant_seeds') },
    toFox = compileWorkPlan(scene('farmer', 'fox'), fed).intent;
  assert.equal(toFox.profile, 'use', 'nothing is handed over: it is done to the fox');
  assert.equal(toFox.clip, 'plant_seeds');
  const handed = { ...fed, 'farmer.work_destination': choice('witch') };
  assert.equal(compileWorkPlan(scene('farmer', 'fox', 'witch'), handed).intent.profile, 'give');
  assert.equal(compileWorkPlan(scene('farmer', 'crate'), answers('hug', 'crate')).intent.profile, 'hug');
  assert.equal(
    compileWorkPlan(scene('farmer', 'dining_table'), answers('open', 'dining_table')).intent.profile,
    'open',
  );
  assert.equal(compileWorkPlan(scene('farmer', 'refrigerator'), answers('open', 'refrigerator')).status, 'ready');
});
test('kick takes any object on the page', () => {
  assert.equal(compileWorkPlan(scene('farmer', 'crate'), answers('kick', 'crate')).intent.profile, 'kick');
  assert.equal(compileWorkPlan(scene('farmer', 'apple'), answers('kick', 'apple')).status, 'ready');
  assert.equal(compileWorkPlan(scene('farmer', 'dining_table'), answers('kick', 'dining_table')).status, 'ready');
  assert.equal(compileWorkPlan(scene('farmer', 'crate'), answers('push', 'crate')).intent.profile, 'push');
  assert.equal(compileWorkPlan(scene('farmer', 'apple'), answers('throw', 'apple')).intent.profile, 'throw');
  const score = n => ({ type: 'score', score: n });
  const far = compileWorkPlan(scene('farmer', 'crate'), {
    ...answers('kick', 'crate'),
    'farmer.work_distance': score(3),
    'farmer.work_height': choice('high'),
    'farmer.work_bearing': choice('left'),
  });
  assert.equal(far.intent.reach, 2.2);
  assert.equal(far.intent.height, 'high');
  assert.equal(far.intent.bearing, 'left');
  const ordinary = compileWorkPlan(scene('farmer', 'crate'), answers('kick', 'crate'));
  assert.equal(ordinary.intent.reach, undefined);
  assert.equal(ordinary.intent.height, undefined);
  assert.equal(ordinary.intent.bearing, undefined);
  const toward = compileWorkPlan(scene('farmer', 'crate', 'wooden_chair'), {
    ...answers('kick', 'crate'),
    'farmer.work_destination': choice('wooden_chair'),
  });
  assert.equal(toward.intent.destination, 'wooden_chair');
  assert.equal(compileWorkPlan(scene('farmer', 'dining_table'), answers('pick_up', 'dining_table')).status, 'ready');
});
test('two people sitting on two of a seat plan one seat each, however many seats there are', () => {
  for (const count of [2, 3]) {
    const p = compileWorkPlan(
      scene(entity('farmer', { count: 2 }), entity('plain_chair', { count })),
      answers('sit', 'plain_chair'),
    );
    assert.equal(p.status, 'ready');
    assert.equal(p.intent.seats, 2);
  }
});
test('an action by or to a group is planned as one to one', () => {
  const one = compileWorkPlan(scene('farmer', 'apple'), answers()),
    many = compileWorkPlan(scene(entity('farmer', { count: 3 }), entity('apple', { count: 12 })), answers());
  assert.equal(many.status, 'ready');
  assert.equal(many.key, one.key);
});
