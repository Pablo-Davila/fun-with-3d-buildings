import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES, CONTACT_RIGS } from '../shared/catalog/index.js';
import { PROFILE_CASES, profileFiles } from '../shared/interaction-profiles.js';
import { createProfileRig, fitProfile } from '../client/interaction/profile-fit.js';
import { inferSeat } from '../client/interaction/contact-points.js';
import report from '../labs/results/profile-results.js';
import { loadModel } from './helpers/load-model.js';

const cache = new Map(),
  get = file => {
    if (!cache.has(file)) cache.set(file, loadModel(file));
    return cache.get(file);
  };
async function rigFor(c) {
  if (typeof c === 'string') c = PROFILE_CASES.find(s => s.id === c);
  const assets = Object.fromEntries(
    await Promise.all(
      Object.entries(profileFiles(c, byId, HUMANOID_ACTIONS, HUMANOID_SOURCES)).map(async ([key, file]) => [
        key,
        await get(file),
      ]),
    ),
  );
  return createProfileRig(assets, c);
}

for (const c of PROFILE_CASES)
  for (const method of ['default', 'fit'])
    test(`${c.profile} profile · ${c.id} · ${method}`, async () => {
      const rig = await rigFor(c);
      try {
        const result = fitProfile(rig, method),
          saved = report.results.find(r => r.caseId === c.id && r.method === method);
        assert.notEqual(result.status, 'error');
        assert.equal(result.status, saved.status);
        if (c.expected === 'declined') {
          assert.equal(result.status, 'declined');
          assert.equal(result.gapM, null);
          const initial = rig.target.position.clone();
          rig.pose(rig.duration * 0.9);
          assert.ok(rig.target.position.distanceTo(initial) < 1e-9);
          assert.equal(rig.held, false);
          assert.equal(rig.actor.actions[rig.profile.action].getEffectiveWeight(), 0);
        } else {
          assert.ok(Number.isFinite(result.gapM));
          assert.ok(result.eventPhase >= 0 && result.eventPhase < 1);
          assert.ok(Math.abs(result.gapM - saved.gapM) < 1e-7);
          if (method === 'default') assert.equal(result.status, 'fail');
          // Failed quality outcomes are valid experiment results, not test errors.
          if (result.status === 'pass') assert.ok(result.gapM <= rig.profile.gapLimit);
        }
      } finally {
        rig.dispose();
      }
    });

test('pickup height changes the selected phase without lowering the character through the floor', async () => {
  const ground = await rigFor('grasp-ground'),
    raised = await rigFor('grasp-coffee-table');
  try {
    const a = fitProfile(ground, 'fit'),
      b = fitProfile(raised, 'fit');
    assert.ok(a.eventPhase > b.eventPhase + 0.1);
    assert.ok(a.gapM > 0.2);
    assert.equal(a.status, 'fail');
    assert.equal(b.status, 'pass');
    assert.ok(b.gapM < 0.03);
    assert.equal(ground.actor.pivot.position.y, 0);
    assert.equal(raised.actor.pivot.position.y, 0);
    ground.pose(ground.duration * 0.9);
    assert.equal(ground.held, false, 'an unreachable grasp must not attach the fruit');
  } finally {
    ground.dispose();
    raised.dispose();
  }
});

test('successful pickup preserves the prop transform at attachment and replays deterministically', async () => {
  const rig = await rigFor('grasp-coffee-table');
  try {
    fitProfile(rig, 'fit');
    const event = rig.eventPhase * rig.duration;
    rig.pose(event - 1e-8);
    const before = rig.target.getWorldPosition(new THREE.Vector3());
    rig.pose(event);
    assert.equal(rig.held, true);
    assert.ok(rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(before) < 1e-7);
    const transforms = [];
    for (const phase of [0.6, 0.7, 0.9]) {
      rig.pose(rig.duration * phase);
      transforms.push(rig.bone('rightHand').matrixWorld.clone().invert().multiply(rig.target.matrixWorld));
    }
    // Relative to the largest value: a rig in centimetres (bones scaled by .01) has hand-relative values around 100.
    const largest = Math.max(...transforms[0].elements.map(Math.abs));
    assert.ok(
      transforms.every(m => m.elements.every((v, i) => Math.abs(v - transforms[0].elements[i]) < 1e-6 * largest)),
      'full relative transform, not only position, stays fixed',
    );
    const end = rig.target.getWorldPosition(new THREE.Vector3());
    rig.pose(0.1 * rig.duration);
    assert.equal(rig.held, false);
    assert.ok(rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(end) > 0.1);
    rig.pose(0.9 * rig.duration);
    assert.ok(rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(end) < 1e-8);
  } finally {
    rig.dispose();
  }
});

test('a high stool seats the feet on its footrest, not the floor', async () => {
  const rig = await rigFor('sit-stool');
  try {
    const result = fitProfile(rig, 'fit');
    assert.ok(result.gapM < 1e-6);
    assert.equal(result.status, 'pass');
    const foot = rig.bone('leftFoot').getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(foot.y - rig.footTarget(foot).y) < 0.02);
    assert.ok(foot.y > 0.2, 'the feet rest on the rung, above the floor');
  } finally {
    rig.dispose();
  }
});

test('root fitting is stable under repeated fits and rigid scene transformations', async () => {
  const a = await rigFor('grasp-crate'),
    b = await rigFor('grasp-transformed');
  try {
    const first = fitProfile(a, 'fit'),
      p = a.actor.pivot.position.clone(),
      again = fitProfile(a, 'fit'),
      transformed = fitProfile(b, 'fit');
    assert.ok(a.actor.pivot.position.distanceTo(p) < 1e-8);
    assert.ok(Math.abs(first.gapM - again.gapM) < 1e-8);
    assert.ok(Math.abs(first.gapM - transformed.gapM) < 1e-8);
    assert.ok(Math.abs(first.eventPhase - transformed.eventPhase) < 1e-8);
    assert.throws(() => fitProfile(a, 'invented'), /Unknown/);
    assert.throws(() => inferSeat(new THREE.Group()), /seat patch/);
  } finally {
    a.dispose();
    b.dispose();
  }
});

test('profile report keeps unreachable pickup failures, negative cases and unmeasured full interactions', () => {
  assert.equal(report.results.length, PROFILE_CASES.length * 2);
  assert.equal(report.fullInteractionScore, 'unmeasured');
  assert.equal(report.results.find(r => r.caseId === 'grasp-ground' && r.method === 'fit').status, 'fail');
  for (const row of report.summary) {
    const c = PROFILE_CASES.filter(c => c.profile === row.profile && c.expected !== 'declined');
    assert.equal(row.positive, c.length);
    assert.equal(row.errors, 0);
  }
});

test('every humanoid that can sit has its legs chained from the hips', async () => {
  // A thigh hung off the root stays standing when the hips drop; a foot hung off the
  // root ignores its shin. Catalog `reparent` fixes such files at build time.
  const { subjects } = await import('../shared/catalog/index.js');
  const { RIGS } = await import('../client/stage/retarget.js');
  for (const def of subjects.filter(s => s.actions === 'humanoid' && CONTACT_RIGS.includes(s.rig))) {
    const gltf = await get(def.file),
      bone = k => gltf.scene.getObjectByName(RIGS[def.rig][k]);
    for (const side of ['left', 'right']) {
      assert.equal(bone(side + 'UpperLeg').parent, bone('hips'), `${def.id}: ${side} thigh hangs off the hips`);
      assert.equal(
        bone(side + 'LowerLeg').parent,
        bone(side + 'UpperLeg'),
        `${def.id}: ${side} shin hangs off the thigh`,
      );
      assert.equal(bone(side + 'Foot').parent, bone(side + 'LowerLeg'), `${def.id}: ${side} foot hangs off the shin`);
    }
  }
});

test('several people sit side by side on one seat; a seat too narrow for them declines', async () => {
  const { prepareWork } = await import('../client/interaction/prepare-work.js');
  const sofa = {
    action: 'sit',
    profile: 'support',
    actorId: 'casual_man',
    targetId: 'sofa',
    actorScale: 1,
    targetScale: 1,
    companions: [{ actorId: 'casual_woman', actorScale: 1 }],
  };
  const pair = await prepareWork(sofa, get);
  try {
    assert.equal(pair.result.status, 'pass');
    assert.equal(pair.rigs.length, 2);
    pair.pose(0.3);
    const [a, b] = pair.rigs.map(r => r.hips());
    assert.ok(Math.abs(a.x - b.x) > 0.5, 'each sits on their own share of the seat');
    assert.ok(Math.abs(a.y - b.y) < 0.03, 'both sit at the cushion height');
    assert.equal(pair.rigs.filter(r => r.prop.root.visible).length, 1, 'one sofa is drawn');
  } finally {
    pair.dispose();
  }
  const crowded = await prepareWork(
    { ...sofa, targetId: 'wooden_chair', companions: [{ actorId: 'casual_woman', actorScale: 1 }] },
    get,
  );
  try {
    assert.equal(crowded.result.status, 'declined');
    assert.equal(crowded.result.reason, 'seat_too_narrow');
  } finally {
    crowded.dispose();
  }
});

test('two people sitting on two copies of a seat sit one on each', async () => {
  const { prepareWork } = await import('../client/interaction/prepare-work.js');
  const pair = await prepareWork(
    {
      action: 'sit',
      profile: 'support',
      actorId: 'casual_man',
      targetId: 'plain_chair',
      actorScale: 1,
      targetScale: 1,
      companions: [{ actorId: 'casual_man', actorScale: 1 }],
      seats: 2,
    },
    get,
  );
  try {
    assert.equal(pair.result.status, 'pass');
    pair.pose(0.3);
    pair.root.updateMatrixWorld(true);
    const [a, b] = pair.rigs.map(r => r.hips());
    assert.ok(Math.abs(a.x - b.x) > 0.5, 'each on their own chair');
    assert.equal(pair.rigs.filter(r => r.prop.root.visible).length, 2, 'both chairs are drawn');
  } finally {
    pair.dispose();
  }
});

test('prepared ground pickups visibly reach before attaching, without an instant-held fallback', async () => {
  const { prepareWork } = await import('../client/interaction/prepare-work.js');
  for (const actorId of ['girl', 'farmer', 'witch']) {
    const rig = await prepareWork(
      {
        profile: 'grasp',
        actorId,
        targetId: 'apple',
        actorScale: actorId === 'girl' ? 0.8966 : 1,
        targetScale: 0.9897,
      },
      get,
    );
    try {
      assert.equal(rig.result.status, 'pass', actorId);
      const contact = rig.eventPhase * rig.duration;
      rig.pose(0);
      assert.equal(rig.held, false);
      const initial = rig.target.getWorldPosition(new THREE.Vector3());
      rig.pose(contact - 1e-7);
      assert.equal(rig.held, false);
      assert.ok(rig.target.getWorldPosition(new THREE.Vector3()).distanceTo(initial) < 1e-8);
      rig.pose(contact);
      assert.equal(rig.held, true);
      assert.ok(rig.palm().distanceTo(rig.contactPoint) < 0.03, 'hand actually reaches the apple centre');
      const atContact = rig.palm();
      rig.pose(contact);
      assert.ok(rig.palm().distanceTo(atContact) < 1e-7, 'repeated poses do not accumulate the hip correction');
      rig.pose(rig.duration);
      assert.equal(rig.held, true);
      rig.pose(0);
      assert.equal(rig.held, false, 'replay starts on the ground again');
    } finally {
      rig.dispose();
    }
  }
  const oversized = await prepareWork({ profile: 'grasp', actorId: 'girl', targetId: 'apple', targetScale: 10 }, get);
  try {
    assert.equal(oversized.result.status, 'pass');
    oversized.pose(oversized.duration);
    assert.equal(oversized.held, true);
  } finally {
    oversized.dispose();
  }
});
