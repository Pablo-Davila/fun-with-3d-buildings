import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId, fileOf } from '../shared/catalog/index.js';
import { Subject } from '../client/stage/subject.js';
import { createGroups, modelOf, restOf } from '../client/stage/groups.js';
import { navigationObstacles } from '../client/stage/navigation.js';
import { updateInteractions } from '../client/stage/movement.js';
import { loadModel } from './helpers/load-model.js';

let fox;
before(async () => {
  fox = await loadModel(fileOf(byId.get('fox')));
});
const person = { id: 'farmer', count: 1, clips: { idle: 1 }, travel: 0 },
  flock = (extra = {}) => ({ id: 'fox', count: 12, scale: 1, clips: { idle: 0, walk: 1 }, travel: 1, ...extra }),
  hug = { actorId: 'farmer', targetId: 'fox', profile: 'hug' },
  byIdOf = list => Object.fromEntries(list.map(p => [p.id, p])),
  rest = restOf('fox');

test('one of a group takes part in an action; the rest go on as they were', () => {
  const split = createGroups();
  assert.deepEqual(split([person, flock()]), [person, flock()]);
  const acting = flock({ clips: { idle: 1, walk: 0 }, travel: 0, by: { target: 'farmer' } }),
    during = byIdOf(split([person, acting], { intent: hug, keep: true }));
  assert.equal(during.fox.copies, 1);
  assert.equal(during.fox.by.target, 'farmer');
  assert.equal(during[rest].copies, 11);
  assert.equal(during[rest].travel, 1);
  assert.equal(during[rest].by, undefined);
  // The next step says nothing new of them, then that they stop by the farmer.
  const after = byIdOf(split([person, acting], { keep: true }));
  assert.equal(after[rest].travel, 1);
  assert.equal(after[rest].by, undefined);
  const told = byIdOf(split([person, flock({ clips: { idle: 1, walk: 0 }, travel: 0.1 })], { keep: true }));
  assert.equal(told[rest].travel, 0.1);
  // More arrive; then a new scene, where they are one group again.
  assert.equal(byIdOf(split([person, flock({ count: 14 })], { keep: true }))[rest].copies, 13);
  assert.deepEqual(split([flock()]), [flock()]);
});

test('those on stage for the first time stand by; all of a group that acts stays whole', () => {
  const split = createGroups();
  const shown = byIdOf(split([person, flock()], { intent: hug }));
  assert.equal(shown[rest].travel, 0);
  assert.equal(shown[rest].clips.walk, 0);
  const sitters = { id: 'farmer', count: 3, clips: {} },
    seats = { id: 'plain_chair', count: 4, clips: {} },
    sit = {
      actorId: 'farmer',
      targetId: 'plain_chair',
      seats: 3,
      companions: [{ actorId: 'farmer' }, { actorId: 'farmer' }],
    };
  const seated = byIdOf(createGroups()([sitters, seats], { intent: sit }));
  assert.equal(seated[restOf('farmer')], undefined);
  assert.equal(seated.plain_chair.copies, 3);
  assert.equal(seated[restOf('plain_chair')].copies, 1);
});

test('one picked up, or with something on it, is singled out; the others stay where they rest', () => {
  const apples = { id: 'apple', count: 3, on: 'table', clips: {} },
    split = createGroups();
  split([apples]);
  const held = byIdOf(split([{ ...apples, on: undefined }], { held: ['apple'], keep: true }));
  assert.equal(held.apple.on, undefined);
  assert.equal(held[restOf('apple')].on, 'table');
  const posts = byIdOf(
    createGroups()([
      { id: 'crate', count: 4 },
      { id: 'fox', count: 1, on: 'crate' },
    ]),
  );
  assert.equal(posts.crate.copies, 1);
});

const positions = subject => subject.instances.map(({ pivot }) => pivot.position.clone());
const ground = { pathLength: 6, circleRadius: 4 };
function herd(count) {
  const subject = new Subject(byId.get('fox'), fox);
  subject.setPlan({ ...subject.plan, id: 'fox', count, clips: {}, presence: 1 });
  subject.home.set(2, 0, -1);
  subject.heading = subject.formation = 0.7;
  subject.arrive();
  for (let i = 0; i < 200; i++) subject.update(1 / 60, i / 60, ground);
  return subject;
}

test('splitting a group moves none of its copies', () => {
  const subject = herd(12),
    before = positions(subject);
  const others = subject.split(1, modelOf(rest));
  subject.setPlan({ ...subject.plan, copies: 1 });
  others.setPlan({ ...others.plan, id: rest, copies: 11 });
  for (let i = 0; i < 60; i++) for (const s of [subject, others]) s.update(1 / 60, i / 60, ground);
  const after = [...positions(subject), ...positions(others)];
  assert.equal(after.length, 12);
  after.forEach((p, i) => assert.ok(p.distanceTo(before[i]) < 1e-3, 'copy ' + i));
  assert.ok(new THREE.Vector3(subject.home.x, before[0].y, subject.home.z).distanceTo(before[0]) < 1e-3);
  assert.ok(
    navigationObstacles(new Map([['x', others]]), 'fox').every(o => o.r < 0.5),
    'each is its own size',
  );
  for (const s of [subject, others]) s.dispose();
});

test('those singled out are the nearest', () => {
  const subject = herd(12),
    nearest = Math.min(...positions(subject).map(p => p.x)),
    others = subject.split(1, modelOf(rest), p => p.x);
  assert.equal(positions(subject)[0].x, nearest);
  for (const s of [subject, others]) s.dispose();
});

test('a group grows without jumping, and turns and walks without wheeling round', () => {
  const subject = herd(9);
  let last = positions(subject);
  const largest = () => {
    const now = positions(subject),
      step = Math.max(...last.map((p, i) => p.distanceTo(now[i])));
    last = now;
    return step;
  };
  subject.setPlan({ ...subject.plan, count: 16 });
  for (let i = 0; i < 120; i++) {
    subject.update(1 / 60, i / 60, ground);
    assert.ok(largest() < 0.25);
  }
  const start = positions(subject);
  subject.heading += Math.PI;
  for (let i = 0; i < 200; i++) subject.update(1 / 60, i / 60, ground);
  positions(subject).forEach((p, i) => assert.ok(p.distanceTo(start[i]) < 0.05));
  subject.errand = { x: 8, z: 3, yaw: 0 };
  const all = new Map([['fox', subject]]);
  last = positions(subject);
  for (let i = 0; i < 1500; i++) {
    updateInteractions(all, 1 / 60, ground);
    subject.update(1 / 60, i / 60, ground);
    assert.ok(largest() < 0.2);
  }
  assert.ok(subject.interaction.arrived);
  assert.ok(Math.hypot(subject.middle.x - 8, subject.middle.z - 3) < 0.1);
  subject.dispose();
});

test('one can walk out of the middle of a group, and into it', () => {
  const others = herd(15),
    walker = herd(1),
    all = new Map([
      ['fox', walker],
      [rest, others],
    ]);
  others.setPlan({ ...others.plan, id: rest });
  const [one] = positions(others),
    { x, z } = others.home;
  const go = (from, to) => {
    Object.assign(walker, { errand: null, interaction: null });
    walker.home.set(from.x, 0, from.z);
    walker.arrive();
    walker.errand = { ...to, yaw: 1 };
    let seconds = 0;
    for (; seconds < 30 && !walker.interaction?.arrived; seconds += 1 / 60) {
      updateInteractions(all, 1 / 60, ground);
      for (const s of all.values()) s.update(1 / 60, seconds, ground);
    }
    assert.ok(seconds < 20, 'it took ' + seconds);
    return Math.hypot(walker.home.x - to.x, walker.home.z - to.z);
  };
  const gap = { x: (x + one.x) / 2 + 0.1, z: (z + one.z) / 2 };
  assert.ok(go(gap, { x: x + 6, z: z + 2 }) < 0.05);
  assert.ok(go({ x: x - 6, z }, gap) < 0.05);
  for (const s of all.values()) s.dispose();
});
