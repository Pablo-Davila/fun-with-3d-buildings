/*
 * A room's open space (shared/catalog/settings.js `splat.bounds`), turned as the room is: `turn` radians about
 * y, so a room point (x, z) stands at local (x cos + z sin, −x sin + z cos). Keeps the camera inside its walls
 * and the cast on its floor, clear of what stands there.
 */

const SEARCH = { step: 0.25, reach: 12, turns: 16 }; // the rings searched for a free spot (as land.js settle)
const SAMPLE = 0.1; // metres between the points checked along a walk
const BODY = 0.3; // metres kept between a body's centre and an edge or anything standing there

export function createRoomBounds({ view, floor, blocked = [] }, turn) {
  const cos = Math.cos(turn),
    sin = Math.sin(turn);
  const toRoom = (x, z) => [x * cos - z * sin, x * sin + z * cos];
  const toLocal = (x, z) => [x * cos + z * sin, -x * sin + z * cos];
  const within = (box, x, z, m) =>
    x >= box.min[0] + m && x <= box.max[0] - m && z >= box.min[1] + m && z <= box.max[1] - m;
  const touches = (box, x, z, m) =>
    x > box.min[0] - m && x < box.max[0] + m && z > box.min[1] - m && z < box.max[1] + m;
  // The camera's plan, a convex outline: each edge with its outward normal, so a point is outside it where
  // side > 0.
  const plan = view.plan,
    turning = Math.sign(
      plan.reduce((sum, [x, z], i) => sum + x * plan[(i + 1) % plan.length][1] - plan[(i + 1) % plan.length][0] * z, 0),
    );
  const edges = plan.map(([x, z], i) => {
    const [nx, nz] = plan[(i + 1) % plan.length],
      length = Math.hypot(nx - x, nz - z),
      normal = [(turning * (nz - z)) / length, (turning * (x - nx)) / length];
    return { from: [x, z], to: [nx, nz], normal, offset: -(normal[0] * x + normal[1] * z) };
  });
  const side = (edge, x, z) => edge.normal[0] * x + edge.normal[1] * z + edge.offset;
  // The nearest point of the outline to (x, z), outside it.
  function nearestOnPlan(x, z) {
    let best = null,
      bestDistance = Infinity;
    for (const { from, to } of edges) {
      const dx = to[0] - from[0],
        dz = to[1] - from[1],
        t = Math.min(1, Math.max(0, ((x - from[0]) * dx + (z - from[1]) * dz) / (dx * dx + dz * dz))),
        px = from[0] + dx * t,
        pz = from[1] + dz * t,
        distance = Math.hypot(x - px, z - pz);
      if (distance < bestDistance) [best, bestDistance] = [[px, pz], distance];
    }
    return best;
  }
  // Whether a body of `margin` can stand at room (x, z).
  const free = (x, z, margin) => within(floor, x, z, margin) && !blocked.some(box => touches(box, x, z, margin));

  return {
    // The nearest local spot to (x, z) where a body stands on the floor ({ x, y, z, dry }: a floater stays
    // dry here).
    settle(x, z, margin = BODY) {
      const [rx, rz] = toRoom(x, z);
      for (let r = 0; r <= SEARCH.reach; r += SEARCH.step) {
        const turns = r ? SEARCH.turns : 1;
        for (let t = 0; t < turns; t++) {
          const a = (t / turns) * Math.PI * 2,
            px = rx + Math.sin(a) * r,
            pz = rz + Math.cos(a) * r;
          if (free(px, pz, margin)) {
            const [lx, lz] = toLocal(px, pz);
            return { x: lx, y: 0, z: lz, dry: true };
          }
        }
      }
      const [lx, lz] = toLocal(
        Math.min(Math.max(rx, floor.min[0]), floor.max[0]),
        Math.min(Math.max(rz, floor.min[1]), floor.max[1]),
      );
      return { x: lx, y: 0, z: lz, dry: true };
    },
    // How far (metres) one can walk from local (x, z) both ways along `yaw`, with a lane `width` metres to its
    // left kept free too (subject.js followTrack); 0 if it can't stand there.
    reach(x, z, yaw, width = 0) {
      const ax = Math.sin(yaw),
        az = Math.cos(yaw),
        lx = Math.cos(yaw),
        lz = -Math.sin(yaw);
      const clear = d =>
        [-d, d].every(along =>
          [0, width / 2, width].every(side => {
            const [rx, rz] = toRoom(x + ax * along + lx * side, z + az * along + lz * side);
            return free(rx, rz, BODY);
          }),
        );
      let d = 0;
      while (clear(d + SAMPLE) && d < SEARCH.reach) d += SAMPLE;
      return clear(d) ? d : 0;
    },
    // Metres from the local origin to the nearest wall, across the floor.
    get aroundOrigin() {
      return Math.max(0, Math.min(...edges.map(edge => -edge.offset)));
    },
    // Moves a local point (a THREE.Vector3) into the space the camera may be in; whether it moved.
    keepInView(point) {
      const [rx, rz] = toRoom(point.x, point.z),
        y = Math.min(Math.max(point.y, view.low), view.high);
      const [cx, cz] = edges.every(edge => side(edge, rx, rz) <= 0) ? [rx, rz] : nearestOnPlan(rx, rz);
      if (cx === rx && y === point.y && cz === rz) return false;
      const [lx, lz] = toLocal(cx, cz);
      point.set(lx, y, lz);
      return true;
    },
  };
}
