// The side a scene is seen from, for subjects in any arrangement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseView, scoreViews, arrival, behind, BETTER } from '../client/stage/viewpoint.js';
import { turnBetween } from '../shared/facing.js';

const person = (x, z, yaw, more) => ({
  x,
  y: 0.8,
  z,
  width: 0.5,
  height: 1.6,
  depth: 0.4,
  yaw,
  yaws: [yaw],
  living: true,
  weight: 1,
  ...more,
});
const off = (a, b) => Math.abs(turnBetween(a, b));
const ANGLES = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6);

test('one subject is never seen from behind, whichever way it faces', () => {
  for (const yaw of ANGLES) assert.ok(off(chooseView([person(0, 0, yaw)]), yaw) < 2.2, `facing ${yaw}`);
  assert.equal(chooseView([person(0, 0, 0)]), 0);
});

test('two facing each other are both seen, from the side, along any line', () => {
  for (const line of ANGLES) {
    const a = person(-Math.sin(line), -Math.cos(line), line),
      b = person(Math.sin(line), Math.cos(line), line + Math.PI, { weight: 0.8 });
    const view = chooseView([a, b]);
    for (const p of [a, b]) assert.ok(off(view, p.yaws[0]) < 2.3, `line ${line}: one is seen from behind`);
    const gap = Math.abs((a.x - b.x) * Math.cos(view) - (a.z - b.z) * Math.sin(view));
    assert.ok(gap > 0.5, `line ${line}: one hides the other`);
  }
});

test('something big never stands in front of the main subject', () => {
  for (const at of ANGLES) {
    const tree = { ...person(2 * Math.sin(at), 2 * Math.cos(at), 0), width: 2, depth: 2, height: 4, y: 2, yaws: [] };
    const view = chooseView([person(0, 0, at), { ...tree, living: false, weight: 0.6 }]);
    assert.ok(off(view, at) > 0.5, `the tree at ${at} hides them`);
  }
});

test('the view holds until another is clearly better, and the text can ask for a back', () => {
  const views = [person(0, 0, 0.4)];
  assert.equal(chooseView(views, { front: 0, present: 0 }), 0);
  assert.notEqual(chooseView([person(0, 0, 2.8)], { front: 0, present: 0 }), 0);
  const score = scoreViews(views);
  assert.ok(score(0) + BETTER >= score(chooseView(views)));
  assert.ok(off(chooseView([person(0, 0, Math.PI)], { stated: 1 }), 0) < 0.6, 'walking away from the viewer');
});

test('one walking up to another is judged where it will stand', () => {
  const at = arrival({ x: 0, z: 5, yaw: 0 }, { x: 0, z: 0, yaw: 0 }, 1);
  assert.ok(Math.abs(at.z - 1) < 1e-9 && off(at.yaw, Math.PI) < 1e-9);
});

test('a long body blocks what is behind it, not what is beside it', () => {
  const horse = yaw => ({ ...person(0, 2, yaw), width: 0.6, depth: 2.6, height: 2 }),
    main = { ...person(1, 0, 0), living: false, yaws: [] };
  const alone = scoreViews([main])(0),
    end = scoreViews([main, { ...horse(0), weight: 0 }])(0),
    side = scoreViews([main, { ...horse(Math.PI / 2), weight: 0 }])(0);
  assert.equal(end, alone, 'end on, it is clear of them');
  assert.ok(side < alone, 'side on, it is in the way');
});

test('a chase is seen from the side, whichever way it goes', () => {
  for (const yaw of ANGLES) {
    const run = { yaws: [yaw, yaw + Math.PI] },
      back = behind({ x: 0, z: 0, yaw }, 2.5);
    const view = chooseView([person(0, 0, yaw, run), person(back.x, back.z, yaw, { ...run, weight: 0.8 })]);
    assert.ok(Math.abs(Math.sin(view - yaw)) > 0.8, `running ${yaw}, seen from ${view}`);
  }
});
