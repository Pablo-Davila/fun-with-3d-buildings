import { gaitsOf, idleOf } from '../../shared/catalog/index.js';
import { navigationObstacles, routeWaypoint, bodyRadius, approachGoal, clearOfSpot } from './navigation.js';
/*
 * Targeted ground movement: up to another subject or after it (plan.interaction), or to an exact spot and
 * direction (subject.errand, { x, z, yaw }), as before an action. Jev's gait and pace say how they go. Reads all
 * rendered positions before moving anything, so following does not depend on the order models finished loading.
 */
// How much of a turn is made in `dt`, and how fast one goes: slower at the end, and not before it faces the way.
const turnShare = dt => 1 - Math.exp(-8 * dt);
const paceToward = (maximum, left, turn) =>
  maximum * Math.min(1, Math.max(0.3, left / 0.6)) * Math.max(0, Math.cos(turn));
const angle = delta => Math.atan2(Math.sin(delta), Math.cos(delta));
const position = subject => subject.middle;
const radius = subject => Math.hypot(subject.footprint.width, subject.footprint.depth) / 2;

// How far apart their middles are once one has walked up to the other.
export const meetingDistance = (subject, target) => radius(subject) + radius(target) + 0.25;

// Within this of its spot (metres, radians), an errand is done. One that gets no nearer for STUCK seconds standing
// still (slower than CRAWL, metres a second) is done where it is; walking, perhaps the long way round, counts DETOUR as
// much.
const THERE = 0.03,
  TURNED = 0.05,
  STUCK = 1.5,
  CRAWL = 0.05,
  DETOUR = 0.15;

// Whether a subject can go somewhere by itself: not a thing, one on a loop in the air, or one something carries.
export const canGo = s =>
  s.def.travel === 'line' &&
  !s.def.bob &&
  !s.aboard &&
  !s.passenger &&
  gaitsOf(s.def).length > 0 &&
  Boolean(idleOf(s.def));

// The clip they go with: Jev's gait, or in plans from before it was asked, the motion if it goes anywhere, else the
// model's ordinary one (listed first).
function gaitOf({ def, plan }) {
  const gaits = gaitsOf(def);
  return gaits.find(clip => clip === plan.gait) ?? gaits.find(clip => plan.clips[clip] > 0.5) ?? gaits[0];
}

// How fast it goes to another (m/s): its gait's speed, at its pace and size.
export function goingSpeed(subject) {
  const gait = gaitOf(subject);
  return gait ? subject.def.clips[gait].speed * subject.plan.pace * subject.plan.scale : 0;
}

export function updateInteractions(subjects, dt, stage) {
  const live = new Map([...subjects].filter(([, s]) => s && !s.leaving));
  // Contact rigs replace the ordinary catalog copies. Approach the participant
  // the reader can see, not a hidden copy with an old travel pose.
  const positions = new Map(
    [...live].map(([id, s]) => {
      const p = stage.positionOf?.(id) ?? position(s);
      return [id, { x: p.x, z: p.z }];
    }),
  );
  dt = Math.max(0, Math.min(dt, 0.1));
  for (const [id, subject] of live) {
    const { errand } = subject,
      relation = errand ? { kind: 'errand' } : subject.plan.interaction,
      p = positions.get(id);
    if (!relation) {
      if (subject.interaction) {
        // Resume ordinary movement from the current location, not the old loop.
        subject.home.set(p.x, 0, p.z);
        Object.assign(subject.state, { x: p.x, z: p.z, travel: 0 });
        subject.travelled = 0; // the loop starts where it stands
        subject.interaction = null;
      }
      continue;
    }
    if (!errand && !subject.interaction && !live.has(relation.target)) continue; // it starts once the other has loaded
    if (subject.interaction?.kind !== relation.kind || subject.interaction?.target !== relation.target)
      subject.interaction = { ...relation, arrived: false, moving: false };
    const control = subject.interaction,
      target = live.get(relation.target),
      q = positions.get(relation.target);
    const gait = gaitOf(subject),
      idle = idleOf(subject.def),
      maximum = goingSpeed(subject);
    let yaw = subject.state.yaw,
      speed = 0,
      x = p.x,
      z = p.z;
    if (errand && gait && idle) {
      const radius = bodyRadius(subject),
        error = Math.hypot(errand.x - p.x, errand.z - p.z);
      control.moving = error > THERE;
      let heading = errand.yaw;
      if (control.moving) {
        // One in the middle of others may squeeze out, as it may squeeze in to its spot.
        const around = navigationObstacles(live, id, null, stage.navigationIgnore),
          obstacles = [errand, p].reduce((left, spot) => clearOfSpot(left, spot, radius), around),
          to = routeWaypoint(p, errand, obstacles, radius, (control.route ??= {})),
          way = Math.hypot(to.x - p.x, to.z - p.z);
        if (way > 1e-6) heading = Math.atan2(to.x - p.x, to.z - p.z);
        speed = paceToward(maximum, error, angle(heading - yaw));
        const step = Math.min(way, speed * dt) / (way || 1);
        x += (to.x - p.x) * step;
        z += (to.z - p.z) * step;
      }
      const left = Math.abs(angle(heading - yaw));
      yaw += angle(heading - yaw) * turnShare(dt);
      const still = speed < CRAWL && left < TURNED,
        nearer = !(error > (control.nearest ?? Infinity) - THERE);
      if (nearer) control.nearest = error;
      control.stuck = control.moving && !nearer ? (control.stuck ?? 0) + (still ? 1 : DETOUR) * dt : 0;
      control.arrived = control.stuck > STUCK || (!control.moving && left < TURNED);
    } else if (q && target && gait && idle) {
      const dx = q.x - p.x,
        dz = q.z - p.z,
        distance = Math.hypot(dx, dz);
      const safe = meetingDistance(subject, target);
      const stop = safe + (relation.kind === 'follow' ? 0.5 : 0);
      const remaining = distance - stop;
      const tooClose = distance < safe - 0.03;
      const obstacles = navigationObstacles(live, id, relation.target, stage.navigationIgnore);
      let mx = dx,
        mz = dz,
        error = remaining;
      if (relation.kind === 'follow') {
        // Follow a point behind the target, rather than staying on whichever
        // side the follower happened to spawn. Steer around the target's body.
        mx -= Math.sin(target.state.yaw) * stop;
        mz -= Math.cos(target.state.yaw) * stop;
        error = Math.hypot(mx, mz);
        const t = Math.max(0, Math.min(1, (dx * mx + dz * mz) / (error * error || 1)));
        if (Math.hypot(t * mx - dx, t * mz - dz) < safe && distance >= safe) {
          const from = Math.atan2(-dx, -dz),
            turn = Math.max(-0.35, Math.min(0.35, angle(target.state.yaw + Math.PI - from)));
          const ring = distance / Math.cos(turn) + 0.02;
          mx = dx + Math.sin(from + turn) * ring;
          mz = dz + Math.cos(from + turn) * ring;
        }
      }
      // Approach finishes once. Follow starts again only after its target opens a gap.
      if (relation.kind === 'approach' && Math.abs(remaining) <= 0.03) control.arrived = true;
      control.moving =
        tooClose ||
        (relation.kind === 'approach' ? !control.arrived && remaining > 0.03 : error > (control.moving ? 0.03 : 0.18));
      if (tooClose) {
        mx = -dx;
        mz = -dz;
        error = safe - distance;
        if (Math.hypot(mx, mz) < 1e-8) {
          mx = Math.sin(yaw) * error;
          mz = Math.cos(yaw) * error;
        }
      }
      if (relation.kind === 'approach' && control.moving) {
        const goal = approachGoal(p, q, stop, obstacles, bodyRadius(subject));
        mx = goal.x - p.x;
        mz = goal.z - p.z;
        error = Math.hypot(mx, mz);
      }
      if (control.moving) {
        const to = routeWaypoint(
          p,
          { x: p.x + mx, z: p.z + mz },
          obstacles,
          bodyRadius(subject),
          (control.route ??= {}),
        );
        mx = to.x - p.x;
        mz = to.z - p.z;
      }
      const length = Math.hypot(mx, mz);
      const desiredYaw =
        !control.moving && distance > 1e-6 ? Math.atan2(dx, dz) : length > 1e-6 ? Math.atan2(mx, mz) : yaw;
      yaw += angle(desiredYaw - yaw) * turnShare(dt);
      if (control.moving) {
        speed = paceToward(maximum, error, angle(desiredYaw - yaw));
        const step = Math.min(error, speed * dt, length);
        x += (length > 1e-6 ? mx / length : Math.sin(yaw)) * step;
        z += (length > 1e-6 ? mz / length : Math.cos(yaw)) * step;
      }
    }
    const weight = maximum > 0 ? speed / maximum : 0;
    Object.assign(control, { x, z, yaw, clips: idle && gait ? { [idle]: 1 - weight, [gait]: weight } : {} });
    subject.home.set(x, 0, z);
    subject.heading = yaw;
  }
}
