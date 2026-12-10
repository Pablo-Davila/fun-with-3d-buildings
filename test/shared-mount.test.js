import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId } from '../shared/catalog/index.js';
import { interpret } from '../shared/interpret.js';
import { Subject } from '../client/stage/subject.js';
import { layoutSubjects, rideAlong, shareSurface } from '../client/stage/layout.js';
import { loadModel } from './helpers/load-model.js';
import { RIGS } from '../client/stage/retarget.js';
import { INTERACTION_PROFILES } from '../shared/interaction-profiles.js';

const choice = value => ({ choice: value, probabilities: { [value]: 1 } });
const ids = ['horse', 'king', 'dancer'],
  models = new Map();
before(async () => {
  for (const id of ids) {
    const def = byId.get(id);
    models.set(id, await loadModel(def.file ?? (def.forms.summer ?? Object.values(def.forms)[0]).file));
  }
});

test('two riders on one horse each get their own seat, one behind the other, on its back', () => {
  const answers = { 'horse.present': { noul: 1 } };
  for (const rider of ['king', 'dancer'])
    Object.assign(answers, {
      [rider + '.present']: { noul: 1 },
      [rider + '.on']: choice('horse'),
      [rider + '.posture']: choice('sit'),
    });
  const plan = interpret(answers),
    subjects = new Map(),
    stage = { pathLength: 6, circleRadius: 4 };
  for (const p of plan.subjects) {
    const s = new Subject(byId.get(p.id), models.get(p.id));
    s.setPlan(p);
    subjects.set(p.id, s);
  }
  try {
    layoutSubjects(
      subjects,
      plan.subjects.map(p => p.id),
      stage,
    );
    for (let n = 0; n < 120; n++) {
      for (const s of subjects.values()) s.update(1 / 60, n / 60, stage);
      rideAlong(subjects);
    }
    const king = subjects.get('king'),
      dancer = subjects.get('dancer');
    // In the horse's frame: lined up along its back, not side by side across it.
    assert.ok(Math.abs(king.aboard.x - dancer.aboard.x) < 1e-6);
    assert.ok(king.aboard.z > dancer.aboard.z, 'the first named rides in front');
    const gap = king.aboard.z - dancer.aboard.z,
      room = (king.footprint.depth + dancer.footprint.depth) / 2;
    assert.ok(gap >= room - 1e-6, `riders ${gap.toFixed(2)} m apart, need ${room.toFixed(2)}`);
    const at = s => s.instances[0].pivot.getWorldPosition(new THREE.Vector3());
    assert.ok(at(king).distanceTo(at(dancer)) >= room - 1e-3, 'they stay apart as the horse carries them');
    // Seated on its back, not floating over it: each pelvis rests on the horse's top right under it.
    const ray = new THREE.Raycaster(),
      down = new THREE.Vector3(0, -1, 0);
    for (const s of subjects.values()) s.root.updateMatrixWorld(true);
    for (const rider of [king, dancer]) {
      const hips = rider.instances[0].model
        .getObjectByName(RIGS[rider.def.rig].hips)
        .getWorldPosition(new THREE.Vector3());
      const pelvis = hips.y - rider.size.y * rider.plan.scale * INTERACTION_PROFILES.support.pelvisOffsetRatio;
      ray.set(new THREE.Vector3(hips.x, 10, hips.z), down);
      const back = ray.intersectObject(subjects.get('horse').root, true)[0].point.y;
      assert.ok(
        Math.abs(pelvis - back) < 0.08,
        `${rider.def.id} sits ${(pelvis - back).toFixed(2)} m above the horse's back`,
      );
    }
  } finally {
    for (const s of subjects.values()) s.dispose();
  }
});

test('a wide surface still seats several side by side, and an overfull one spaces them by their own sizes', () => {
  const sofa = { left: -1, right: 1, back: -0.3, front: 0.3, z: 0, y: 0.5 };
  const person = { width: 0.6, depth: 0.4 };
  const three = shareSurface(sofa, 1, [person, person, person]);
  assert.deepEqual(
    three.map(s => s.z),
    [0, 0, 0],
  );
  assert.ok(three[1].x - three[0].x >= 0.6 - 1e-9 && Math.abs(three[1].x) < 1e-9);
  const crowded = shareSurface(sofa, 1, Array(5).fill(person));
  for (let i = 1; i < crowded.length; i++) assert.ok(crowded[i].x - crowded[i - 1].x >= 0.6 - 1e-9);
  assert.deepEqual(shareSurface(sofa, 2, [person]), [{ x: 0, z: 0 }], 'one alone sits in the middle');
});
