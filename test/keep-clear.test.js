import test from 'node:test';
import assert from 'node:assert/strict';
import { crownReach, fromView, fromSweep } from '../client/world/keep-clear.js';

const CLEAR = 1; // place.js CAST_CLEARING

test('a crown reaches nowhere below it and spreads with height', () => {
  assert.equal(crownReach('oak', 2), 0, 'an oak (crown from 2.4 m on its smallest copy) leaves eye level open');
  assert.ok(crownReach('oak', 6) > 6, 'an oak crown spreads over 6 m by mid-height');
  assert.ok(crownReach('spruce', 2) > 5, 'a spruce is widest at its foot');
  assert.equal(crownReach('boulder', 5), 0);
  assert.equal(crownReach(null, 5), 0);
  let last = 0;
  for (let h = 0; h < 30; h += 0.25) {
    const r = crownReach('beech', h);
    assert.ok(r >= last);
    last = r;
  }
});

test('a low shot keeps the clearing it had; a high one keeps crowns off its line of sight', () => {
  const plant = { x: 3, z: -6 }; // 6 m to the side of a shot standing 10 m off along -z
  const low = { view: { x: 0, y: 1, z: -10 }, extent: 4, top: 1.5 };
  const high = { view: { x: 0, y: 8, z: -10 }, extent: 4, top: 1.5 };
  assert.equal(fromView('oak', plant.x, plant.z, 0, low), 3 - 4, 'the trunk distance less the cast reach, as before');
  assert.ok(fromView('oak', 6, -6, 0, low) >= CLEAR, 'an oak 6 m to the side of a low shot may grow');
  assert.ok(
    fromView('oak', 6, -6, 0, high) < CLEAR,
    'but not beside a high one, whose camera would stand in its crown',
  );
  // Floor plants (passed without a name) keep the ground-only clearing.
  assert.equal(fromView(null, 6, -6, 0, high), 6 - 4);
});

// Every plant the clearing lets grow keeps its crown (at the largest size threejs-trees grows it)
// off the line from the camera to the cast, wherever the shot stands.
test('no kept tree crown crosses the camera’s line of sight to the cast', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const name of ['oak', 'beech', 'maple', 'spruce', 'pine', 'palm']) {
    for (let shot = 0; shot < 40; shot++) {
      const angle = random() * Math.PI * 2,
        distance = 3 + random() * 25;
      const state = {
        view: { x: Math.sin(angle) * distance, y: 0.3 + random() * 12, z: Math.cos(angle) * distance },
        extent: 4,
        top: 0.5 + random() * 2,
      };
      for (let k = 0; k < 400; k++) {
        const x = (random() - 0.5) * 80,
          z = (random() - 0.5) * 80;
        if (fromView(name, x, z, 0, state) < CLEAR) continue;
        // Along the line from the camera to the top of the cast (at the origin).
        for (let s = 0; s <= 1; s += 0.02) {
          const px = state.view.x * s,
            pz = state.view.z * s,
            py = state.top + (state.view.y - state.top) * s;
          const reach = crownReach(name, py);
          assert.ok(
            Math.hypot(px - x, pz - z) > reach,
            `${name} at ${x.toFixed(1)}, ${z.toFixed(1)} reaches the line of sight from ${JSON.stringify(state.view)}`,
          );
        }
      }
    }
  }
});

test('a following shot keeps crowns off the whole sweep at its camera height', () => {
  const sweep = { x: 0, z: 0, dx: 1, dz: 0, length: 50 };
  const low = { sweep, view: { x: 0, y: 1, z: 6 }, extent: 4 };
  const high = { sweep, view: { x: 0, y: 9, z: 6 }, extent: 4 };
  assert.ok(fromSweep('oak', 30, 12, 0, low) >= CLEAR);
  assert.ok(fromSweep('oak', 30, 12, 0, high) < CLEAR);
  assert.equal(fromSweep('oak', 30, 12, 0, { ...low, sweep: null }), Infinity);
});
