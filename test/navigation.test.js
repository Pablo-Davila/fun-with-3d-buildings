import test from 'node:test';
import assert from 'node:assert/strict';
import { routeWaypoint, avoidFreeTravel, approachGoal } from '../client/stage/navigation.js';
import { pairView } from '../client/interaction/work-placement.js';
import * as THREE from 'three';

test('a walker routes around an intervening trunk and reaches the target with clearance', () => {
  const p = { x: -5, z: 0 },
    goal = { x: 5, z: 0 },
    circles = [{ id: 'tree', x: 0, z: 0, r: 0.6 }],
    cache = {};
  let most = 0;
  for (let i = 0; i < 1000 && Math.hypot(goal.x - p.x, goal.z - p.z) > 0.05; i++) {
    const to = routeWaypoint(p, goal, circles, 0.3, cache),
      d = Math.hypot(to.x - p.x, to.z - p.z),
      step = Math.min(0.03, d);
    if (d) {
      p.x += ((to.x - p.x) / d) * step;
      p.z += ((to.z - p.z) / d) * step;
    }
    assert.ok(Math.hypot(p.x, p.z) >= 1.015, 'the body keeps trunk clearance');
    most = Math.max(most, Math.abs(p.z));
  }
  assert.ok(Math.abs(p.x - 5) < 0.1);
  assert.ok(most > 1);
});

test('a free-travelling horse detours while passengers remain owned by rideAlong', () => {
  const horse = {
      def: { travel: 'line' },
      plan: { travel: 1 },
      footprint: { width: 1, depth: 2, height: 1.5 },
      instances: [{ pivot: new THREE.Group() }],
    },
    tree = {
      def: {},
      plan: {},
      footprint: { width: 1, depth: 1, height: 6 },
      instances: [{ pivot: new THREE.Group() }],
    };
  const map = new Map([
    ['horse', horse],
    ['tree', tree],
  ]);
  let detour = 0;
  for (let i = 0; i < 400; i++) {
    horse.instances[0].pivot.position.set(-5 + i * 0.03, 0, 0);
    avoidFreeTravel(map, 1 / 60);
    const p = horse.instances[0].pivot.position;
    assert.ok(Math.hypot(p.x, p.z) >= 1.1);
    detour = Math.max(detour, Math.abs(p.z));
  }
  assert.ok(detour > 1);
  assert.ok(horse.instances[0].pivot.position.x > 5);
});

test('unobstructed paths stay direct, and a side camera separates a contact pair', () => {
  const from = { x: 0, z: 0 },
    end = { x: 3, z: 0 };
  assert.deepEqual(routeWaypoint(from, end, [], 0.4), end);
  const side = pairView(0, { x: 0, z: 0 }, { x: 0, z: 1 });
  assert.ok(Math.abs(Math.sin(side)) > 0.99);
  assert.equal(pairView(Math.PI / 2, { x: 0, z: 0 }, { x: 0, z: 1 }), Math.PI / 2);
});

test('a person wedged beside a seated target and campfire escapes to a clear stopping point', () => {
  const p = { x: -0.6114, z: -0.5317 },
    target = { x: -0.891, z: -0.286 },
    obstacles = [{ id: 'campfire', x: 0.0345, z: 0.03, r: 0.55 }],
    cache = {};
  for (let i = 0; i < 1500 && Math.abs(Math.hypot(p.x - target.x, p.z - target.z) - 0.96) > 0.03; i++) {
    const goal = approachGoal(p, target, 0.96, obstacles, 0.19),
      to = routeWaypoint(p, goal, obstacles, 0.19, cache),
      d = distance(p, to),
      step = Math.min(0.02, d);
    if (d) {
      p.x += ((to.x - p.x) / d) * step;
      p.z += ((to.z - p.z) / d) * step;
    }
  }
  assert.ok(Math.abs(Math.hypot(p.x - target.x, p.z - target.z) - 0.96) < 0.03, 'arrives beside the target');
  assert.ok(distance(p, obstacles[0]) > 0.86, 'ends outside the fire');
});
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
