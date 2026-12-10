// Walking round standing objects. Not used for passengers or boats; plants keep off travellers'
// lanes by themselves (place.js).
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const MARGIN = 0.12; // kept between a walker and what it passes
export const bodyRadius = s => Math.max(0.1, Math.min(s.footprint.width, s.footprint.depth) / 2);
// Where to stop: a clear place beside the target, not its centre.
export function approachGoal(from, target, stop, obstacles, radius) {
  const angle = Math.atan2(from.x - target.x, from.z - target.z),
    candidates = [];
  for (let i = 0; i < 24; i++) {
    const a = angle + (i * Math.PI) / 12,
      p = { x: target.x + Math.sin(a) * stop, z: target.z + Math.cos(a) * stop };
    if (obstacles.every(o => distance(p, o) >= o.r + radius + 0.15)) candidates.push(p);
  }
  return candidates.sort((a, b) => distance(from, a) - distance(from, b))[0] ?? from;
}
// Whether it stands still, rather than roaming or being on its way to another or after it.
const stands = ({ plan, interaction }) => (plan.interaction ? interaction?.moving === false : !(plan.travel > 0.1));
export function navigationObstacles(subjects, id, target, ignore = new Set()) {
  return [...subjects]
    .filter(
      ([other, s]) =>
        s &&
        other !== id &&
        other !== target &&
        !ignore.has(other) &&
        !s.leaving &&
        !s.plan.on &&
        stands(s) &&
        s.footprint.height > 0.35,
    )
    .flatMap(([other, s]) =>
      s.instances.flatMap(i => bodyCircles(s, i.pivot).map(circle => ({ id: other, ...circle }))),
    );
}
// The ground a body covers: a circle, or a row of them along a long one (a bench, a horse).
function bodyCircles(s, { position: { x, z }, rotation }) {
  const { width, depth } = s.body,
    r = Math.max(0.1, Math.min(width, depth) / 2),
    spare = Math.max(width, depth) / 2 - r,
    n = Math.min(5, Math.ceil(spare / r)),
    yaw = rotation.y + (width > depth ? Math.PI / 2 : 0);
  return Array.from({ length: n + 1 }, (_, i) => {
    const along = n && spare * ((2 * i) / n - 1);
    return { x: x + Math.sin(yaw) * along, z: z + Math.cos(yaw) * along, r };
  });
}
// Obstacles for one going to an exact spot. What it goes to act on stands right by that spot, so each keeps only
// the room that leaves it free.
export const clearOfSpot = (obstacles, to, radius) =>
  obstacles.map(o => ({ ...o, r: Math.min(o.r, Math.max(0, distance(o, to) - 0.01) - radius - MARGIN) }));
function clear(a, b, circles) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    length = dx * dx + dz * dz;
  return circles.every(o => {
    const t = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / (length || 1)));
    return Math.hypot(a.x + t * dx - o.x, a.z + t * dz - o.z) >= o.r - 1e-6;
  });
}
// The next point of a route round obstacles (a visibility graph of octagons), cached until something moves. A
// clear path goes straight.
export function routeWaypoint(from, goal, obstacles, radius, cache = {}) {
  const circles = obstacles.map(o => ({ ...o, r: o.r + radius + MARGIN }));
  let end = { ...goal };
  for (const o of circles)
    if (distance(end, o) < o.r) {
      let dx = end.x - o.x,
        dz = end.z - o.z,
        d = Math.hypot(dx, dz);
      if (!d) {
        dx = from.x - o.x;
        dz = from.z - o.z;
        d = Math.hypot(dx, dz) || 1;
      }
      end = { x: o.x + (dx / d) * (o.r + 0.03), z: o.z + (dz / d) * (o.r + 0.03) };
    }
  // Recover gently from an already-overlapping spawn rather than teleporting it.
  const enclosing = circles.find(o => distance(from, o) < o.r + 1e-6);
  if (enclosing) {
    const dx = from.x - enclosing.x || 0.001,
      dz = from.z - enclosing.z,
      d = Math.hypot(dx, dz);
    return { x: enclosing.x + (dx / d) * (enclosing.r + 0.05), z: enclosing.z + (dz / d) * (enclosing.r + 0.05) };
  }
  if (clear(from, end, circles)) {
    cache.path = null;
    return end;
  }
  const key = JSON.stringify([
    Math.round(end.x * 2),
    Math.round(end.z * 2),
    ...circles.map(o => [o.id, o.x.toFixed(2), o.z.toFixed(2), o.r.toFixed(2)]),
  ]);
  if (cache.key === key && cache.path?.length) {
    while (cache.path.length > 1 && distance(from, cache.path[0]) < 0.12) cache.path.shift();
    if (clear(from, cache.path[0], circles)) return cache.path[0];
  }
  const nodes = [from, end];
  for (const o of circles)
    for (let n = 0; n < 12; n++) {
      const a = (n * Math.PI) / 6,
        r = (o.r + 0.04) / Math.cos(Math.PI / 12);
      nodes.push({ x: o.x + Math.sin(a) * r, z: o.z + Math.cos(a) * r });
    }
  const cost = nodes.map(() => Infinity),
    previous = [],
    visited = new Set();
  cost[0] = 0;
  for (let n = 0; n < nodes.length; n++) {
    let at = -1;
    for (let i = 0; i < nodes.length; i++) if (!visited.has(i) && (at < 0 || cost[i] < cost[at])) at = i;
    if (at < 0 || !Number.isFinite(cost[at]) || at === 1) break;
    visited.add(at);
    for (let i = 1; i < nodes.length; i++)
      if (!visited.has(i) && clear(nodes[at], nodes[i], circles)) {
        const next = cost[at] + distance(nodes[at], nodes[i]);
        if (next < cost[i]) {
          cost[i] = next;
          previous[i] = at;
        }
      }
  }
  const path = [];
  if (Number.isFinite(cost[1])) for (let at = 1; at !== 0; at = previous[at]) path.unshift(nodes[at]);
  cache.key = key;
  cache.path = path;
  return path[0] ?? from; // an unreachable route stops safely instead of crossing an obstacle
}

// Walkers on their usual loops make a short detour round a standing object, then rejoin.
export function avoidFreeTravel(subjects, dt, ignore = new Set()) {
  if (!(dt > 0)) return;
  for (const [id, s] of subjects) {
    if (
      !s ||
      s.leaving ||
      ignore.has(id) ||
      s.def.bob ||
      s.def.travel !== 'line' ||
      s.plan.on ||
      s.interaction ||
      !(s.plan.travel > 0.1)
    ) {
      if (s) s.navigation = null;
      continue;
    }
    const pivot = s.instances[0]?.pivot;
    if (!pivot || s.instances.length !== 1) continue;
    const nominal = { x: pivot.position.x, z: pivot.position.z },
      nav = (s.navigation ??= { nominal: { ...nominal }, position: { ...nominal }, active: false, cache: {} });
    const dx = nominal.x - nav.nominal.x,
      dz = nominal.z - nav.nominal.z,
      length = Math.hypot(dx, dz);
    nav.nominal = nominal;
    if (length < 1e-7) continue;
    const obstacles = navigationObstacles(subjects, id, null, ignore),
      goal = { x: nominal.x + (dx / length) * 3, z: nominal.z + (dz / length) * 3 };
    if (!nav.active) {
      nav.position = { ...nominal };
      const direct = routeWaypoint(nominal, goal, obstacles, bodyRadius(s), nav.cache);
      if (distance(direct, goal) < 0.01) continue;
      nav.active = true;
    }
    const at = nav.position,
      to = routeWaypoint(at, goal, obstacles, bodyRadius(s), nav.cache),
      way = distance(at, to),
      step = Math.min(way, length);
    if (way > 1e-6) {
      at.x += ((to.x - at.x) / way) * step;
      at.z += ((to.z - at.z) / way) * step;
      pivot.rotation.y = Math.atan2(to.x - at.x, to.z - at.z);
    }
    pivot.position.x = at.x;
    pivot.position.z = at.z;
  }
}
