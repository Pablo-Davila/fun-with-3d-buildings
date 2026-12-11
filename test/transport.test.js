import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId } from '../shared/catalog/index.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { applyTransport } from '../shared/transport.js';
import { currentStepAnswers } from '../shared/continue-scene.js';
import { layoutSubjects, rideAlong } from '../client/stage/layout.js';
import { createSequenceState } from '../shared/sequence-state.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { Subject } from '../client/stage/subject.js';
import { loadModel } from './helpers/load-model.js';
const entity = id => ({
  id,
  count: 1,
  scale: 1,
  pace: 1,
  clips: { idle: 1, sit: 0 },
  travel: 0,
  side: { value: 0, weight: 0 },
  depth: { value: 0, weight: 0 },
  facing: { yaw: 0, weight: 0 },
});
const choice = choice => ({ choice });
const answers = (action, ids = ['princess', 'farmer']) =>
  Object.assign(
    { 'sequence.actor': choice(ids[0]) },
    ...ids.map(id => ({ [id + '.work']: choice(action), [id + '.work_target']: choice('horse') })),
  );

test('shared riding preserves both actors, validates capacity and records their supports', () => {
  const scene = { subjects: ['princess', 'farmer', 'horse'].map(entity) };
  const a = currentStepAnswers(scene, answers('mount')),
    work = compileWorkPlan(scene, a);
  assert.equal(work.status, 'control');
  assert.deepEqual(work.intent.actors, ['princess', 'farmer']);
  // The other one rides along even when only one of them is said to change.
  const changes = { 'sequence.change.princess': { noul: 0.8 }, 'sequence.change.farmer': { noul: 0.3 } };
  assert.equal(currentStepAnswers(scene, { ...answers('ride'), ...changes })['farmer.work'].choice, 'ride');
  const mounted = applyTransport(scene, work);
  assert.ok(mounted.subjects.filter(p => p.on === 'horse').length === 2);
  const state = createSequenceState();
  state.complete(work, 'They mount.', mounted);
  assert.deepEqual(state.snapshot(mounted).supported, { princess: 'horse', farmer: 'horse' });
  const leaving = compileWorkPlan(mounted, answers('dismount'));
  state.complete(leaving, 'They get off.');
  assert.deepEqual(state.snapshot().supported, {});
  const crowded = { subjects: [...scene.subjects, entity('ice_queen')] };
  assert.equal(compileWorkPlan(crowded, answers('mount', ['princess', 'farmer', 'ice_queen'])).status, 'blocked');
  const mount = target => ({ 'princess.work': choice('mount'), 'princess.work_target': choice(target) });
  // Something with no seats can't be ridden; something with no model is noted as missing.
  assert.equal(compileWorkPlan({ subjects: [...scene.subjects, entity('apple')] }, mount('apple')).status, 'blocked');
  assert.equal(compileWorkPlan(scene, mount('apple')).missing, true);
});

test('real riders mount separate seats, follow a translated and turning horse, survive reflow and dismount', async () => {
  const cache = new Map(),
    load = f => {
      if (!cache.has(f)) cache.set(f, loadModel(f));
      return cache.get(f);
    };
  const rigs = await Promise.all(
    ['princess', 'farmer'].map(actorId =>
      prepareWork({ profile: 'support', actorId, targetId: 'wooden_chair', actorScale: 1, targetScale: 1 }, load),
    ),
  );
  const horse = new Subject(byId.get('horse'), await load(byId.get('horse').forms.saddled.file));
  horse.addInstance();
  const subjects = new Map([['horse', horse], ...rigs.map(r => [r.person.def.id, r.person])]),
    stage = { pathLength: 8, circleRadius: 4 };
  const base = { subjects: ['horse', 'princess', 'farmer'].map(entity) },
    work = compileWorkPlan(base, answers('mount'));
  let plan = applyTransport(base, work);
  try {
    for (const p of plan.subjects) {
      const s = subjects.get(p.id);
      s.setPlan(p);
      s.instances[0].pivot.position.set(p.id === 'horse' ? 0 : -2, 0, 0);
    }
    layoutSubjects(
      subjects,
      plan.subjects.map(p => p.id),
      stage,
    );
    const frames = n => {
      for (let i = 0; i < n; i++) {
        for (const s of subjects.values()) s.update(1 / 60, i / 60, stage);
        rideAlong(subjects, 1 / 60);
      }
    };
    frames(180);
    assert.ok(rigs.every(r => r.person.mounted));
    const pos = s => s.instances[0].pivot.getWorldPosition(new THREE.Vector3());
    assert.ok(pos(rigs[0].person).distanceTo(pos(rigs[1].person)) > 0.4);
    horse.instances[0].pivot.position.set(4, 0, 3);
    horse.instances[0].pivot.rotation.y = 0.7;
    rideAlong(subjects, 0.1);
    const before = rigs.map(r => pos(r.person));
    for (const r of rigs) {
      const relative = horse.instances[0].pivot.worldToLocal(pos(r.person));
      assert.ok(Math.abs(relative.x) < 0.02);
    }
    layoutSubjects(
      subjects,
      plan.subjects.map(p => p.id),
      stage,
      { anchors: new Set(subjects.keys()) },
    );
    horse.instances[0].pivot.position.set(4, 0, 3);
    horse.instances[0].pivot.rotation.y = 0.7;
    rideAlong(subjects, 0.1);
    rigs.forEach((r, i) => assert.ok(pos(r.person).distanceTo(before[i]) < 0.02));
    plan = applyTransport(plan, compileWorkPlan(plan, answers('dismount')));
    for (const p of plan.subjects) subjects.get(p.id).setPlan(p);
    frames(180);
    assert.ok(rigs.every(r => !r.person.passenger));
    for (const r of rigs) assert.ok(Math.abs(pos(r.person).y) < 0.01);
  } finally {
    for (const r of rigs) r.dispose();
    horse.dispose();
  }
});

test('new character seating remains stable across repeated samples instead of accumulating IK', async () => {
  const r = await prepareWork(
    { profile: 'support', actorId: 'princess', targetId: 'wooden_chair', actorScale: 1, targetScale: 1 },
    loadModel,
  );
  try {
    assert.equal(r.result.status, 'pass');
    r.pose(0.1);
    const first = r.bone('leftLowerLeg').getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 120; i++) r.pose(0.1);
    assert.ok(r.bone('leftLowerLeg').getWorldPosition(new THREE.Vector3()).distanceTo(first) < 1e-5);
    assert.ok(r.result.groundErrorM < 0.01);
  } finally {
    r.dispose();
  }
});

test('boarding a sailboat stops it, then carries the standing passenger through translation and rotation', async () => {
  const { fileOf } = await import('../shared/catalog/index.js');
  const boat = new Subject(byId.get('sailboat'), await loadModel(fileOf(byId.get('sailboat'))));
  boat.addInstance();
  const rig = await prepareWork(
    { profile: 'support', actorId: 'ice_queen', targetId: 'wooden_chair', actorScale: 1, targetScale: 1 },
    loadModel,
  );
  const person = rig.person,
    subjects = new Map([
      ['sailboat', boat],
      ['ice_queen', person],
    ]),
    stage = { pathLength: 8, circleRadius: 4 };
  const answer = action => ({ 'ice_queen.work': choice(action), 'ice_queen.work_target': choice('sailboat') });
  let plan = { subjects: [{ ...entity('sailboat'), travel: 1 }, entity('ice_queen')] };
  try {
    const mount = compileWorkPlan(plan, answer('mount'));
    assert.equal(mount.status, 'control');
    plan = applyTransport(plan, mount);
    assert.equal(plan.subjects[0].travel, 0);
    assert.equal(plan.subjects[1].clips.idle, 1);
    for (const p of plan.subjects) subjects.get(p.id).setPlan(p);
    layoutSubjects(
      subjects,
      plan.subjects.map(p => p.id),
      stage,
    );
    for (let i = 0; i < 120; i++) {
      for (const s of subjects.values()) s.update(1 / 60, i / 60, stage);
      rideAlong(subjects, 1 / 60);
    }
    assert.equal(person.mounted, true);
    assert.equal(person.astride, 0, 'standing, not astride');
    const local = () =>
      boat.instances[0].pivot.worldToLocal(person.instances[0].pivot.getWorldPosition(new THREE.Vector3()));
    const before = local();
    assert.ok(Math.abs(before.y - 0.257) < 1e-5);
    boat.instances[0].pivot.position.set(8, 1, 12);
    boat.instances[0].pivot.rotation.set(0.1, 0.8, 0.15);
    rideAlong(subjects, 0.1);
    assert.ok(local().distanceTo(before) < 1e-5, 'passenger stays fixed on the moving deck');
    const ride = compileWorkPlan(plan, answer('ride'));
    plan = applyTransport(plan, ride);
    assert.equal(plan.subjects[0].travel, 1);
    assert.equal(plan.subjects[0].afloat, 1);
    const state = createSequenceState();
    state.complete(mount, 'She boards.', plan);
    assert.deepEqual(state.snapshot(plan).supported, { ice_queen: 'sailboat' });
    assert.deepEqual(state.snapshot(plan).seated, {});
  } finally {
    rig.dispose();
    boat.dispose();
  }
});
