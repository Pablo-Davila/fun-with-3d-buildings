import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createRoomBounds } from '../client/world/room-bounds.js';

const room = {
  view: {
    plan: [
      [-4, -2],
      [4, -2],
      [8, 12],
      [-8, 12],
    ],
    low: 1,
    high: 3,
  },
  floor: { min: [-4, -1.5], max: [5, 0.5] },
  blocked: [{ min: [2, -0.5], max: [3, 0.5] }],
};
const near = (a, b) => Math.abs(a - b) < 1e-9;

test('the camera stays inside the walls, under the ceiling and above the seats, however the room turns', () => {
  for (const turn of [0, 1, Math.PI]) {
    const bounds = createRoomBounds(room, turn);
    const toRoom = p => [p.x * Math.cos(turn) - p.z * Math.sin(turn), p.x * Math.sin(turn) + p.z * Math.cos(turn)];
    // Behind the stage: onto its wall. Beside the stage, where the hall is narrow: onto the side wall.
    for (const [x, z, wall] of [
      [0, -10, ([, rz]) => near(rz, -2)],
      [-6, 0, ([rx, rz]) => near(rx, -4 - (4 * (rz + 2)) / 14)],
    ]) {
      const p = new Vector3(x, 9, z).applyAxisAngle(new Vector3(0, 1, 0), turn);
      assert.equal(bounds.keepInView(p), true);
      assert.ok(wall(toRoom(p)), `${turn} ${toRoom(p)}`);
      assert.equal(p.y, 3);
    }
    const inside = new Vector3(5, 2, 8).applyAxisAngle(new Vector3(0, 1, 0), turn);
    assert.equal(bounds.keepInView(inside), false);
  }
});

test('the cast stands on the floor, clear of what stands there', () => {
  const bounds = createRoomBounds(room, 0);
  const off = bounds.settle(0, 6); // out in the seats
  assert.ok(off.z <= 0.5 - 0.3 + 1e-9 && off.dry);
  const lectern = bounds.settle(2.5, 0);
  assert.ok(lectern.x < 2 - 0.3 + 1e-9 || lectern.x > 3 + 0.3 - 1e-9 || lectern.z < -0.8 || lectern.z > 0.8);
  const fine = bounds.settle(0, 0);
  assert.ok(near(fine.x, 0) && near(fine.z, 0));
});

test('a walk reaches no farther than the floor or what stands on it', () => {
  const bounds = createRoomBounds(room, 0);
  // Along +x from the middle: the lectern at x = 2, less a body's margin.
  const along = bounds.reach(0, 0, Math.PI / 2);
  assert.ok(along > 1.4 && along <= 1.7, String(along));
  // Out in the seats nobody can walk.
  assert.equal(bounds.reach(0, 6, 0), 0);
  // Fliers circle within the nearest wall.
  assert.equal(bounds.aroundOrigin, 2);
});
