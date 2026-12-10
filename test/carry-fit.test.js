import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { compileWorkPlan } from '../shared/work-plan.js';
import { createStoryAgent } from '../client/interaction/story-agent.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { loadModel } from './helpers/load-model.js';

const cache = new Map();
const load = file => {
  if (!cache.has(file)) cache.set(file, loadModel(file));
  return cache.get(file);
};
const choice = value => ({ choice: value });
const entity = id => ({ id, count: 1, scale: 1, pace: 1 });

function carryPlan() {
  return compileWorkPlan(
    { subjects: ['farmer', 'apple', 'coffee_table', 'crate'].map(entity) },
    {
      'farmer.work': choice('carry'),
      'farmer.work_target': choice('apple'),
      'farmer.work_support': choice('coffee_table'),
      'farmer.work_destination': choice('crate'),
    },
  );
}

test('a carry walks the held apple off the table and leaves it on the crate', async () => {
  const plan = carryPlan();
  assert.equal(plan.status, 'ready');
  let mounted;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, load),
    mount: rig => {
      mounted = rig;
    },
  });
  await agent.apply(plan, agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  assert.equal(mounted.held, false);
  const home = mounted.actor.pivot.position.clone();
  const hand = () => mounted.actor.pivot.worldToLocal(mounted.bone('rightHand').getWorldPosition(new THREE.Vector3()));
  mounted.pose(0.2);
  const knelt = hand();
  let walking = false;
  for (let t = 0.2; t < mounted.duration; t += 0.1) {
    mounted.pose(t);
    if (!mounted.held || mounted.actor.pivot.position.distanceTo(home) < 0.8) continue;
    walking = true;
    assert.equal(mounted.actor.actions.pick_up.getEffectiveWeight(), 0);
    assert.ok(hand().distanceTo(knelt) > 0.05, 'the carry clip moves the hand out of the kneel');
    break;
  }
  assert.equal(walking, true);

  for (let n = 0; n < Math.ceil(mounted.duration / 0.1) + 3; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'completed');
  assert.equal(mounted.held, false);
  assert.match(agent.state.message, /let go/);
  const apple = mounted.target.getWorldPosition(new THREE.Vector3());
  const crate = new THREE.Box3().setFromObject(mounted.destination, true);
  assert.ok(Math.abs(apple.y - crate.max.y) < 0.08, 'the apple rests on the crate');
  assert.ok(Math.hypot(apple.x - (crate.min.x + crate.max.x) / 2, apple.z - (crate.min.z + crate.max.z) / 2) < 0.2);
  assert.ok(apple.distanceTo(home) > 1, 'the apple leaves the coffee table');
  agent.clear();
});

test('a carry from the ground sets the object on the named surface', async () => {
  const plan = compileWorkPlan(
    { subjects: ['farmer', 'apple', 'dining_table'].map(entity) },
    {
      'farmer.work': choice('carry'),
      'farmer.work_target': choice('apple'),
      'farmer.work_support': choice('ground'),
      'farmer.work_destination': choice('dining_table'),
    },
  );
  assert.equal(plan.status, 'ready');
  let mounted;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, load),
    mount: rig => {
      mounted = rig;
    },
  });
  await agent.apply(plan, agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  let carried = false;
  for (let t = 0; t < mounted.duration; t += 0.1) {
    mounted.pose(t);
    if (mounted.held) carried = true;
  }
  assert.equal(carried, true);
  for (let n = 0; n < Math.ceil(mounted.duration / 0.1) + 3; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'completed');
  assert.equal(mounted.held, false);
  const apple = mounted.target.getWorldPosition(new THREE.Vector3());
  const table = new THREE.Box3().setFromObject(mounted.destination, true);
  assert.ok(Math.abs(apple.y - table.max.y) < 0.08, 'the apple rests on the dining table');
  assert.ok(Math.hypot(apple.x - (table.min.x + table.max.x) / 2, apple.z - (table.min.z + table.max.z) / 2) < 0.2);
  agent.clear();
});

test('a carry with no destination walks while holding the apple', async () => {
  const plan = compileWorkPlan(
    { subjects: ['farmer', 'apple'].map(entity) },
    { 'farmer.work': choice('carry'), 'farmer.work_target': choice('apple'), 'farmer.work_support': choice('ground') },
  );
  assert.equal(plan.status, 'ready');
  assert.equal(plan.intent.destination, undefined);
  let mounted;
  const agent = createStoryAgent({
    prepare: intent => prepareWork(intent, load),
    mount: rig => {
      mounted = rig;
    },
  });
  await agent.apply(plan, agent.invalidate());
  assert.equal(agent.state.phase, 'acting');
  let carried = false;
  for (let t = 0; t < mounted.duration; t += 0.1) {
    mounted.pose(t);
    if (mounted.held && mounted.actor.pivot.position.length() > 0.5) carried = true;
  }
  assert.equal(carried, true);
  for (let n = 0; n < Math.ceil(mounted.duration / 0.1) + 3; n++) agent.tick(0.1);
  assert.equal(agent.state.phase, 'completed');
  assert.equal(mounted.held, true);
  assert.match(agent.state.message, /stays in the hand/);
  agent.clear();
});
