import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../shared/catalog/index.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { profileFiles } from '../shared/interaction-profiles.js';
import { createProfileRig, fitProfile } from '../client/interaction/profile-fit.js';
import { createStoryAgent } from '../client/interaction/story-agent.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { loadModel } from './helpers/load-model.js';

const cache = new Map(),
  get = file => {
    if (!cache.has(file)) cache.set(file, loadModel(file));
    return cache.get(file);
  };
const entity = id => ({ id, count: 1, scale: 1, pace: 1 });
const choice = choice => ({ choice });
const plan = support =>
  compileWorkPlan(
    { subjects: ['farmer', 'apple', 'crate', 'coffee_table'].map(entity) },
    { 'farmer.work': choice('pick_up'), 'farmer.work_target': choice('apple'), 'farmer.work_support': choice(support) },
  );
async function prepare(intent) {
  const assets = Object.fromEntries(
    await Promise.all(
      Object.entries(profileFiles(intent, byId, HUMANOID_ACTIONS, HUMANOID_SOURCES)).map(async ([key, file]) => [
        key,
        await get(file),
      ]),
    ),
  );
  const rig = createProfileRig(assets, intent);
  fitProfile(rig, 'fit');
  return rig;
}

test('a validated typed plan executes a real pickup once and preserves the held fruit through text updates', async () => {
  let mounted,
    loads = 0;
  const agent = createStoryAgent({
    prepare: async intent => {
      loads++;
      return prepare(intent);
    },
    mount: rig => {
      mounted = rig;
    },
  });
  const p = plan('coffee_table');
  await agent.apply(p, agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  const before = mounted.target.getWorldPosition(new THREE.Vector3());
  for (let n = 0; n < 25; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'completed');
  assert.equal(mounted.held, true);
  const after = mounted.target.getWorldPosition(new THREE.Vector3());
  assert.ok(after.y > before.y + 0.25);
  await agent.apply({ ...p, pace: 1.2 }, agent.invalidate());
  agent.tick(0.1);
  assert.equal(loads, 1);
  assert.equal(agent.state.phase, 'completed');
  assert.ok(mounted.target.getWorldPosition(new THREE.Vector3()).distanceTo(after) < 1e-8);
  agent.clear();
});

test('a ground pickup deepens the kneel and attaches only after contact', async () => {
  let mounted;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, get),
    mount: rig => {
      mounted = rig;
    },
  });
  await agent.apply(plan('ground'), agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  assert.equal(mounted.held, false);
  assert.equal(mounted.actor.actions.pick_up.getEffectiveWeight(), 1);
  for (let n = 0; n < 25; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'completed');
  assert.equal(mounted.held, true);
  assert.ok(mounted.result.gapM < 0.03);
  agent.clear();
});

test('a missed raised pickup starts on the support and attaches during the reaching clip', async () => {
  let mounted;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, get),
    mount: rig => {
      mounted = rig;
    },
  });
  const subjects = ['dancer', 'apple', 'crate'].map(entity);
  const typed = {
    'dancer.work': choice('pick_up'),
    'dancer.work_target': choice('apple'),
    'dancer.work_support': choice('crate'),
  };
  await agent.apply(compileWorkPlan({ subjects }, typed), agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  assert.equal(mounted.held, false);
  const start = mounted.target.getWorldPosition(new THREE.Vector3());
  for (let n = 0; n < 60 && !agent.progress.completed; n++) agent.tick(0.1);
  assert.equal(agent.progress.completed, true);
  assert.equal(mounted.held, true);
  assert.ok(mounted.target.getWorldPosition(new THREE.Vector3()).distanceTo(start) > 0.05);
  agent.clear();
});

test('the replacement crate is within reach of the farmer and mounts the pickup once', async () => {
  let mounts = 0;
  const agent = createStoryAgent({
    prepare,
    mount: () => {
      mounts++;
    },
  });
  await agent.apply(plan('crate'), agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  assert.equal(mounts, 1);
  assert.ok(agent.state.result.gapM <= 0.03);
});

test('a sit eases down from standing into the seat before its seated loop', async () => {
  let mounted;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, get),
    mount: rig => {
      mounted = rig;
    },
  });
  const typed = { 'dancer.work': choice('sit'), 'dancer.work_target': choice('wooden_chair') };
  await agent.apply(compileWorkPlan({ subjects: ['dancer', 'wooden_chair'].map(entity) }, typed), agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  assert.ok(mounted.lead > 0);
  const hips = () => (mounted.rigs ? mounted.rigs[0].hips() : mounted.hips());
  const start = hips().y;
  for (let t = 0; t < mounted.lead + 0.2; t += 0.1) agent.tick(0.1);
  assert.ok(start - hips().y > 0.15, 'the hips come down into the seat');
  agent.clear();
});
