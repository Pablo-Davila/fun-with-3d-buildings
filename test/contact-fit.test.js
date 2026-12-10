import test, { before, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId } from '../shared/catalog/index.js';
import { CONTACT_CASES } from '../labs/specs/contact-cases.js';
import {
  createContactRig,
  placeContactRig,
  contactMetrics,
  placementPasses,
  inferTrunk,
  sampleSwing,
  findStrike,
  MANUAL_STAND,
} from '../client/interaction/contact-fit.js';
import { inferTool } from '../client/interaction/hold.js';
import { Subject } from '../client/stage/subject.js';
import { loadModel } from './helpers/load-model.js';

const loaded = new Map();
const get = file => {
  if (!loaded.has(file)) loaded.set(file, loadModel(file));
  return loaded.get(file);
};
async function rigFor(scenario = {}) {
  const actorId = scenario.actorId ?? 'farmer',
    targetId = scenario.targetId ?? 'oak_tree',
    toolId = scenario.toolId ?? 'axe',
    form = scenario.form ?? 'summer';
  const def = byId.get(targetId);
  const assets = Object.fromEntries(
    await Promise.all(
      Object.entries({
        farmer: byId.get(actorId).file,
        tree: def.forms ? def.forms[form].file : def.file,
        tool: byId.get(toolId).file,
        animations: 'animations/humanoid_ual2.glb',
      }).map(async ([key, file]) => [key, await get(file)]),
    ),
  );
  return createContactRig(assets, { actorId, targetId, toolId, form });
}
before(async () => {
  const rig = await rigFor();
  rig.dispose();
});

// Test execution success is distinct from the placement quality score. The
// default/manual baselines can correctly execute yet fail the contact criteria.
for (const method of ['default', 'manual', 'fit'])
  describe('placement approach: ' + method, () => {
    for (const scenario of CONTACT_CASES)
      test(scenario.label, async () => {
        const rig = await rigFor(scenario);
        try {
          const placement = placeContactRig(rig, method, scenario),
            metrics = contactMetrics(rig, placement);
          for (const name of ['strikeError', 'maxCycleTipPenetration', 'bodyClearance', 'strikeTime'])
            assert.ok(Number.isFinite(metrics[name]), name);
          assert.ok(metrics.strikeError >= 0 && metrics.maxCycleTipPenetration >= 0);
          assert.ok(Math.abs(rig.actor.pivot.position.y) < 1e-9, 'root remains on the ground');
          if (method === 'fit') {
            assert.ok(metrics.strikeError < 0.005, 'fitted tip meets the actual wood surface');
            assert.equal(
              placementPasses(metrics),
              !scenario.expectedFailure,
              'quality includes cycle penetration, body clearance and obstacles, not just the fitted residual',
            );
          } else if (method === 'manual') {
            const expected = MANUAL_STAND.clone().applyMatrix4(rig.target.matrixWorld);
            expected.y = 0;
            assert.ok(
              rig.actor.pivot.position.distanceTo(expected) < 1e-8,
              'uses the same authored point across cases',
            );
            if (scenario.id === 'reference')
              assert.equal(
                placementPasses(metrics),
                false,
                'the historical manual point does not fit the replacement tree',
              );
          } else assert.ok(!placementPasses(metrics), 'default row spacing does not produce axe contact');
          if (scenario.expectedFailure)
            assert.ok(!placementPasses(metrics), 'no approach silently counts a blocked stance as success');
        } finally {
          rig.dispose();
        }
      });
  });

test('trunk inference excludes foliage, detects the offset trunk and follows target transforms', async () => {
  for (const targetId of ['oak_tree', 'birch_tree', 'pine_tree', 'palm_tree']) {
    const rig = await rigFor({ targetId });
    const initial = inferTrunk(rig.target);
    assert.ok(initial.radius > 0.03 && initial.radius < 1, targetId + ': trunk rather than full canopy');
    assert.ok(initial.center.toArray().every(Number.isFinite), 'measured trunk centre is finite');
    rig.target.scale.setScalar(1.2);
    rig.target.position.set(3, 0, -2);
    rig.target.rotation.y = Math.PI / 2;
    const transformed = inferTrunk(rig.target);
    const expected = initial.center
      .clone()
      .multiplyScalar(1.2)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2)
      .add(new THREE.Vector3(3, 0, -2));
    assert.ok(transformed.center.distanceTo(expected) < 0.001);
    assert.ok(Math.abs(transformed.radius - initial.radius * 1.2) < 0.001);
    rig.dispose();
  }
});

test('the handle and the striking end are found however a model lies in its file', async () => {
  const shapes = { axe: [0, 1, 0], broom: [0, -1, 0], sledgehammer: [0, 0, -1], frying_pan: [0, 0, -1] };
  for (const [id, shaft] of Object.entries(shapes)) {
    const tool = inferTool(new Subject(byId.get(id), await get(byId.get(id).file)).template);
    assert.ok(tool.shaft.distanceTo(new THREE.Vector3(...shaft)) < 1e-9, `${id}: ${tool.shaft.toArray()}`);
    assert.ok(Math.abs(tool.front.dot(tool.shaft)) < 1e-9 && Math.abs(tool.length - byId.get(id).size) < 0.01);
    assert.ok(tool.tip.clone().sub(tool.butt).dot(tool.shaft) > tool.length * 0.7, id + ' strikes with its far end');
  }
});

test('whatever is swung is held by its handle, keeps its own size and meets the wood', async () => {
  const tools = ['axe', 'hammer', 'sledgehammer', 'broom', 'wrench', 'frying_pan', 'bottle', 'flashlight'];
  for (const actorId of ['farmer', 'girl'])
    for (const toolId of tools) {
      const rig = await rigFor({ actorId, toolId });
      try {
        const placement = placeContactRig(rig, 'fit', { actorScale: 0.8 }),
          metrics = contactMetrics(rig, placement),
          hand = rig.tool.parent.getWorldPosition(new THREE.Vector3()),
          length = byId.get(toolId).size;
        assert.ok(placementPasses(metrics), `${actorId} with ${toolId}: ${JSON.stringify(metrics)}`);
        assert.ok(Math.abs(rig.tool.getWorldScale(new THREE.Vector3()).x - 1) < 1e-6, toolId + ' keeps its size');
        assert.ok(rig.tip.getWorldPosition(new THREE.Vector3()).distanceTo(hand) < length, toolId + ' is in the hand');
      } finally {
        rig.dispose();
      }
    }
});

test('real retargeted swings and the rigid tool attachment work on both skeleton conventions', async () => {
  for (const actorId of ['farmer', 'casual_woman', 'dancer']) {
    const rig = await rigFor({ actorId }),
      swing = sampleSwing(rig);
    const hand = rig.tool.parent;
    assert.ok(hand?.isBone, 'the tool is attached to a real hand bone');
    const localPositions = [];
    for (const sample of swing) {
      assert.ok([...sample.tip.toArray(), ...sample.feet.flatMap(p => p.toArray())].every(Number.isFinite));
      rig.pose(sample.time);
      localPositions.push(hand.worldToLocal(rig.tip.getWorldPosition(new THREE.Vector3())));
    }
    assert.ok(
      localPositions.every(p => p.distanceTo(localPositions[0]) < 1e-7),
      'tool does not detach from the primary hand',
    );
    assert.ok(findStrike(swing, rig.farmer.size.y).time > 0);
    rig.dispose();
  }
});

test('fitting is repeatable and measurements detect an independently perturbed placement', async () => {
  const rig = await rigFor(),
    a = placeContactRig(rig, 'fit'),
    first = a.standing.clone();
  const b = placeContactRig(rig, 'fit');
  assert.ok(b.standing.distanceTo(first) < 1e-7, 'resampling does not accumulate pose transforms');
  const correct = contactMetrics(rig, b);
  rig.actor.pivot.position.x -= 0.2;
  const moved = contactMetrics(rig, b);
  assert.ok(correct.strikeError < 1e-6 && Math.abs(moved.strikeError - 0.2) < 1e-6);
  assert.ok(!placementPasses(moved), 'metrics inspect the pose instead of returning cached fit values');
  rig.dispose();
});

test('a blocked preferred side is avoided, and fully blocked stances remain explicit failures', async () => {
  const rig = await rigFor();
  const reference = placeContactRig(rig, 'fit');
  const blocked = CONTACT_CASES.find(s => s.id === 'blocked-side');
  const alternative = placeContactRig(rig, 'fit', blocked);
  assert.ok(alternative.feasible && !alternative.collision);
  assert.ok(Math.abs(alternative.yaw - reference.yaw) > 0.2, 'uses a different standing side');
  const impossible = placeContactRig(
    rig,
    'fit',
    CONTACT_CASES.find(s => s.id === 'blocked-all'),
  );
  assert.ok(!impossible.feasible && impossible.collision);
  rig.dispose();
});

test('invalid transforms, absent geometry and unsupported placement methods fail explicitly', async () => {
  const rig = await rigFor();
  for (const options of [{ actorScale: 0 }, { treeScale: -1 }, { treeYaw: NaN }, { treeX: Infinity }])
    assert.throws(() => placeContactRig(rig, 'fit', options), /finite|positive/);
  assert.throws(() => placeContactRig(rig, 'invented'), /Unknown placement/);
  assert.throws(() => inferTrunk(new THREE.Group()), /cross-section/);
  assert.throws(() => findStrike([{ tip: new THREE.Vector3(0, 9, 0) }], 1.75), /downswing/);
  rig.dispose();
});

test('strike heuristic chooses forward reach only among downward reachable samples', () => {
  const sample = (y, z) => ({ time: z, tip: new THREE.Vector3(0, y, z) });
  const swing = [
    sample(1.8, 0.2),
    sample(1.6, 0.6),
    sample(1.5, 0.9),
    sample(1.7, 9),
    sample(0.2, 10),
    sample(0.1, 11),
  ];
  assert.equal(findStrike(swing, 2), swing[2], 'rejects upward motion and low samples even if they reach farther');
  assert.throws(() => findStrike([sample(0.2, 1), sample(0.1, 2)], 2), /downswing/);
});
