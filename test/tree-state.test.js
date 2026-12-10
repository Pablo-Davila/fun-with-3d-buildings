import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../shared/catalog/index.js';
import { assetStateCapabilities, assetStateQuestions, readAssetStates } from '../shared/asset-state.js';
import { applyAction, compileWorkPlan } from '../shared/work-plan.js';
import { createTreeStateRig, treeStateFiles, createTreeFall } from '../client/interaction/tree-state.js';
import { createSequenceState } from '../shared/sequence-state.js';
import { profileFiles } from '../shared/interaction-profiles.js';
import { createProfileRig, fitProfile } from '../client/interaction/profile-fit.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { createStoryAgent } from '../client/interaction/story-agent.js';
import { loadModel } from './helpers/load-model.js';
import { decideScene } from '../server/scene-decision.js';
import { interpret } from '../shared/interpret.js';

const choice = choice => ({ type: 'choice', choice, probabilities: { [choice]: 1 } });
const cache = new Map(),
  get = file => {
    if (!cache.has(file)) cache.set(file, loadModel(file));
    return cache.get(file);
  };
async function rigFor(intent) {
  return createTreeStateRig(
    Object.fromEntries(
      await Promise.all(Object.entries(treeStateFiles(intent)).map(async ([k, f]) => [k, await get(f)])),
    ),
    intent,
  );
}
const intent = (id = 'oak_tree') => ({
  action: 'tree_state',
  profile: 'world',
  targetId: id,
  targetScale: 1,
  form: 'summer',
  actorId: 'farmer',
  actorScale: 1,
});

test('capability metadata builds only supported state fields for each asset', () => {
  assert.ok(assetStateQuestions(byId.get('oak_tree'), { work: true })['oak_tree.state.posture']);
  assert.ok(!assetStateQuestions(byId.get('oak_tree'))['oak_tree.state.posture']);
  assert.ok(!assetStateQuestions(byId.get('apple'), { work: true })['apple.state.posture']);
  assert.ok(
    !assetStateQuestions(byId.get('refrigerator'))['refrigerator.toggle'],
    'replacement refrigerator has no animated door',
  );
  assert.equal(
    assetStateQuestions({ id: 'toggle_fixture', label: 'door', toggle: { ask: 'Is the door open?' } })[
      'toggle_fixture.toggle'
    ].type,
    'noul',
  );
  assert.ok(assetStateCapabilities(byId.get('oak_tree')).every(c => c.handler));
  assert.equal(readAssetStates(byId.get('oak_tree'), { 'oak_tree.state.posture': choice('fallen') }).posture, 'fallen');
  assert.equal(
    readAssetStates(byId.get('oak_tree'), { 'oak_tree.state.posture': choice('invented') }).posture,
    'standing',
  );
});

test('fallen is a desired object state independent of a current chopping action', () => {
  const tree = { id: 'oak_tree', scale: 1, count: 1, form: 'summer' };
  for (const people of [[], [{ id: 'farmer', count: 1, scale: 1, pace: 1 }]]) {
    const p = compileWorkPlan(
      { subjects: [...people, tree] },
      { 'oak_tree.state.posture': choice('fallen'), 'farmer.work': choice('none') },
    );
    assert.equal(p.status, 'ready');
    assert.equal(p.intent.profile, 'world');
    assert.equal(p.worldState, 'fallen');
  }
  assert.equal(
    compileWorkPlan({ subjects: [{ ...tree, count: 2 }] }, { 'oak_tree.state.posture': choice('fallen') }).status,
    'blocked',
  );
  const standing = felled =>
    compileWorkPlan({ subjects: [tree] }, { 'oak_tree.state.posture': choice('standing') }, { felled });
  assert.equal(standing('oak_tree').worldState, 'standing');
  assert.equal(standing(null).status, 'none', 'a tree that never fell has nothing to do');
});

for (const targetId of ['oak_tree', 'birch_tree', 'pine_tree', 'palm_tree'])
  test(`actual ${targetId} tips away, stays above ground, and does not accumulate rotation`, async () => {
    const rig = await rigFor(intent(targetId));
    try {
      assert.ok(rig.fall.direction.z > 0.99, 'away from someone facing it');
      assert.equal(rig.root.children.length, 1, 'only the tree is drawn');
      rig.fall.set('fallen');
      for (let n = 0; n < 20; n++) {
        rig.pose(n * 0.1);
        rig.fall.tick(0.1);
        assert.ok(new THREE.Box3().setFromObject(rig.target, true).min.y >= -1e-7);
      }
      assert.ok(rig.fall.done);
      assert.ok(Math.abs(rig.fall.angle - Math.PI / 2) < 1e-8);
      const first = rig.target.matrixWorld.clone();
      rig.fall.set('fallen');
      rig.fall.tick(0.1);
      assert.ok(first.elements.every((v, i) => Math.abs(v - rig.target.matrixWorld.elements[i]) < 1e-7));
      rig.fall.set('standing');
      for (let n = 0; n < 20; n++) rig.fall.tick(0.1);
      assert.ok(rig.fall.done);
      assert.ok(rig.fall.angle < 1e-8);
      assert.throws(() => rig.fall.set('broken'), /Unknown/);
    } finally {
      rig.dispose();
    }
  });

test('a falling tree leaves what the person does, and where they sit, alone', () => {
  const work = { status: 'ready', worldState: 'fallen', intent: intent() },
    scene = { subjects: [{ id: 'farmer', interaction: { kind: 'approach', target: 'oak_tree' } }, { id: 'oak_tree' }] };
  assert.equal(applyAction(scene, work), scene);
  const state = createSequenceState();
  state.restore({ seated: { farmer: 'bench' } });
  state.complete(work, 'The tree falls.', scene);
  assert.deepEqual(state.snapshot(scene).seated, { farmer: 'bench' });
});

test('text updates preserve a partially fallen tree and its completed state', async () => {
  const p = { status: 'ready', key: JSON.stringify(intent()), intent: intent(), pace: 1, worldState: 'fallen' };
  let rig,
    loads = 0;
  const agent = createStoryAgent({
    prepare: async i => {
      loads++;
      rig = await rigFor(i);
      return rig;
    },
  });
  await agent.apply(p, agent.invalidate());
  for (let n = 0; n < 5; n++) agent.tick(0.1);
  const angle = rig.fall.angle;
  await agent.apply(p, agent.invalidate());
  assert.equal(loads, 1);
  assert.equal(rig.fall.angle, angle);
  for (let n = 0; n < 20; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'completed');
  await agent.apply(p, agent.invalidate());
  assert.equal(agent.state.phase, 'completed');
  assert.ok(rig.fall.done);
  await agent.apply({ ...p, worldState: 'standing' }, agent.invalidate());
  for (let n = 0; n < 20; n++) agent.tick(0.1);
  assert.equal(loads, 1);
  assert.ok(rig.fall.angle < 1e-8);
  assert.equal(agent.state.message, 'The tree is standing.');
  agent.clear();
});

test('opt-in Jev pipeline asks object capabilities and compiles the explicit falling outcome', async () => {
  const calls = [];
  const request = async (url, options) => {
    const { questions } = JSON.parse(options.body);
    calls.push(questions);
    const answers = Object.fromEntries(
      Object.entries(questions).map(([key, q]) => {
        if (q.type === 'noul')
          return [
            key,
            {
              noul: ['farmer.present', 'oak_tree.present', 'cast.people/men.any', 'cast.plants/trees.any'].includes(key)
                ? 0.99
                : 0,
            },
          ];
        if (q.type === 'score') return [key, { score: 2 }];
        const value =
          { 'farmer.work': 'chop', 'farmer.work_target': 'oak_tree', 'oak_tree.state.posture': 'fallen' }[key] ??
          Object.keys(q.criteria)[0];
        assert.ok(Object.hasOwn(q.criteria, value));
        return [key, choice(value)];
      }),
    );
    return Response.json({ answers, usage: { input_tokens: 10 } });
  };
  const [status, body] = await decideScene(
    { page: 'A farmer chops an oak tree. The tree fell down.', work: true },
    'test-key',
    request,
  );
  assert.equal(status, 200);
  assert.equal(calls.length, 3);
  assert.ok(calls[2]['oak_tree.state.posture']);
  assert.equal(compileWorkPlan(interpret(body.answers), body.answers).worldState, 'fallen');
});

test('a chopped tree falls from where it stands, away from who chops it, wherever on stage that is', async () => {
  const at = node => node.getWorldPosition(new THREE.Vector3());
  for (const yaw of [0, 1.2, 2.5]) {
    const rig = await prepareWork({ ...intent(), action: 'chop', profile: 'strike', tool: 'axe' }, get);
    rig.root.position.set(5, 2, -3);
    rig.root.rotation.y = yaw;
    rig.pose(0);
    const tree = at(rig.target),
      away = tree.clone().sub(at(rig.actor.pivot)).setY(0).normalize();
    rig.fall.set('fallen');
    for (let i = 0; i < 100; i++) rig.fall.tick(0.02);
    const box = new THREE.Box3().setFromObject(rig.target, true),
      fell = box.getCenter(new THREE.Vector3()).sub(tree).setY(0);
    assert.ok(fell.normalize().dot(away) > 0.8, `turned ${yaw}`);
    assert.ok(box.distanceToPoint(tree) < 0.5 && Math.abs(box.min.y - 2) < 0.05, 'it lies on the ground, by its stump');
    rig.dispose();
  }
});

test('an existing actual chopping scene transitions once to fallen and stops the swing', async () => {
  const chop = { ...intent(), action: 'chop', profile: 'strike', tool: 'axe' };
  const assets = Object.fromEntries(
    await Promise.all(
      Object.entries(profileFiles(chop, byId, HUMANOID_ACTIONS, HUMANOID_SOURCES)).map(async ([k, f]) => [
        k,
        await get(f),
      ]),
    ),
  );
  const rig = createProfileRig(assets, chop);
  fitProfile(rig, 'fit');
  rig.fall = createTreeFall(rig.target, { actorPosition: rig.actor.pivot.getWorldPosition(new THREE.Vector3()) });
  let loads = 0;
  const agent = createStoryAgent({
    prepare: async () => {
      loads++;
      return rig;
    },
  });
  await agent.apply({ status: 'ready', key: JSON.stringify(chop), intent: chop, pace: 1 }, agent.invalidate());
  for (let n = 0; n < 15; n++) agent.tick(0.1);
  assert.equal(rig.fall.angle, 0, 'chopping alone does not fell a tree');
  const world = intent();
  await agent.apply(
    { status: 'ready', key: JSON.stringify(world), intent: world, pace: 1, worldState: 'fallen' },
    agent.invalidate(),
  );
  assert.equal(loads, 1, 'reuse existing tree and actor rather than rebuilding their scene');
  assert.equal(rig.actor.actions.chop.getEffectiveWeight(), 0);
  assert.equal(rig.actor.actions.idle.getEffectiveWeight(), 1);
  for (let n = 0; n < 20; n++) agent.tick(0.1);
  assert.ok(rig.fall.done);
  assert.equal(agent.state.phase, 'completed');
  agent.clear();
});
