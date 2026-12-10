import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { subjects as catalog, byId, fileOf } from '../shared/catalog/index.js';
import { applyTransport } from '../shared/transport.js';
import { Subject } from '../client/stage/subject.js';
import { layoutSubjects, rideAlong } from '../client/stage/layout.js';
import { RIGS } from '../client/stage/retarget.js';
import { INTERACTION_PROFILES } from '../shared/interaction-profiles.js';
import { createScene } from './helpers/stage-scene.js';
import { loadModel } from './helpers/load-model.js';

const entity = (id, more) => ({
  id,
  count: 1,
  scale: 1,
  pace: 1,
  clips: { idle: 1, sit: 0 },
  travel: 0,
  side: { value: 0, weight: 0 },
  depth: { value: 0, weight: 0 },
  facing: { yaw: 0, weight: 0 },
  ...more,
});
const PEOPLE = ['king', 'farmer', 'dancer', 'princess', 'ice_queen', 'witch', 'knight', 'nurse'].filter(id =>
  byId.has(id),
);
const carriers = catalog.filter(def => def.passengers);
const down = new THREE.Vector3(0, -1, 0),
  stage = { pathLength: 8, circleRadius: 4 };

// How far under each rider what they rest on is: their soles on a deck, their seat on a back.
async function gaps(def, form, { scale, boarded }) {
  const { pose, seats } = def.passengers,
    riders = PEOPLE.slice(0, seats.length),
    posture = pose === 'straddle' ? { idle: 0, sit: 1 } : { idle: 1, sit: 0 };
  const people = riders.map(id => entity(id, boarded ? {} : { on: def.id, clips: posture }));
  let plan = { subjects: [entity(def.id, { scale, form, clips: {} }), ...people] };
  if (boarded)
    plan = applyTransport(plan, { status: 'control', intent: { action: 'mount', actors: riders, targetId: def.id } });
  const subjects = new Map();
  for (const p of plan.subjects) {
    const own = byId.get(p.id),
      subject = new Subject(own, await loadModel(fileOf(own, p.form)), [], p.form);
    subject.setPlan(p);
    subject.addInstance();
    subjects.set(p.id, subject);
  }
  try {
    layoutSubjects(subjects, [...subjects.keys()], stage);
    for (let i = 0; i < 240; i++) {
      for (const s of subjects.values()) s.update(1 / 60, i / 60, stage);
      rideAlong(subjects, 1 / 60);
    }
    const carrier = subjects.get(def.id).root;
    for (const s of subjects.values()) s.root.updateMatrixWorld(true);
    return riders.map(id => {
      const { def: own, size, instances } = subjects.get(id),
        [{ pivot, model }] = instances,
        at = pivot.getWorldPosition(new THREE.Vector3());
      if (pose === 'straddle') {
        model.getObjectByName(RIGS[own.rig].hips).getWorldPosition(at);
        at.y -= size.y * INTERACTION_PROFILES.support.pelvisOffsetRatio;
      }
      const ray = new THREE.Raycaster(at.clone().setY(at.y + 0.4), down);
      return { id, at, gap: at.y - ray.intersectObject(carrier, true)[0]?.point.y };
    });
  } finally {
    for (const s of subjects.values()) s.dispose();
  }
}

for (const def of carriers)
  for (const form of def.forms ? Object.keys(def.forms) : [undefined])
    test(`${form ?? ''} ${def.id}: everyone aboard rests on it, boarded or simply on it, whatever its size`, async () => {
      assert.ok(PEOPLE.length >= def.passengers.seats.length);
      assert.ok((def.forms?.[form]?.seats ?? def.passengers.seats).length === def.passengers.seats.length);
      for (const scale of [1, 1.6])
        for (const boarded of [true, false]) {
          const found = await gaps(def, form, { scale, boarded });
          for (const { id, gap } of found)
            assert.ok(Math.abs(gap) < 0.12, `${id} ${gap?.toFixed(2)} m above it (×${scale}, boarded: ${boarded})`);
          for (const a of found)
            for (const b of found)
              assert.ok(a === b || a.at.distanceTo(b.at) > 0.4, `${a.id} and ${b.id} are in the same place`);
        }
    });

test('wheels turn about their own middle, wherever their file puts the pivot', async () => {
  for (const def of catalog.filter(s => s.wheels)) {
    const car = new Subject(def, await loadModel(fileOf(def)));
    car.addInstance();
    const [{ wheels, model }] = car.instances,
      middles = () => {
        model.updateMatrixWorld(true);
        return wheels.map(({ node }) => new THREE.Box3().setFromObject(node, true).getCenter(new THREE.Vector3()));
      };
    const still = middles();
    car.state.wheel = Math.PI / 2;
    car.animateInstance(car.instances[0], 0);
    middles().forEach((at, i) =>
      assert.ok(at.distanceTo(still[i]) < 0.03, `${def.id}: ${wheels[i].node.name} moved ${at.distanceTo(still[i])} m`),
    );
    assert.ok(wheels.length >= 3, def.id);
    car.dispose();
  }
});

test('the camera sees a captain where the ship has them, from the side rather than from behind', async t => {
  const { create } = Subject;
  t.after(() => (Subject.create = create));
  Subject.create = async (def, form) => new Subject(def, await loadModel(fileOf(def, form)), [], form);
  const scene = createScene(),
    look = { light: { none: 1 }, emit: { none: 1 }, presence: 1 },
    ashore = {
      subjects: [entity('king', { ...look, focus: 1 }), entity('sailing_ship', { ...look, focus: 0, clips: {} })],
    },
    sail = { status: 'control', intent: { action: 'ride', actors: ['king'], targetId: 'sailing_ship' } };
  await scene.show(ashore, {});
  scene.play(1);
  await scene.show(applyTransport(ashore, sail), { samePage: true, preserveLayout: true });
  scene.play(4);
  const pivotOf = id => scene.subjects.get(id).instances[0].pivot,
    king = pivotOf('king').getWorldPosition(new THREE.Vector3()),
    ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(
      pivotOf('sailing_ship').getWorldQuaternion(new THREE.Quaternion()),
    ),
    toCamera = scene.camera.position.clone().sub(king).setY(0).normalize();
  assert.ok(Math.abs(ahead.setY(0).normalize().dot(toCamera)) < 0.75, `${ahead.dot(toCamera)} along the ship`);
});
