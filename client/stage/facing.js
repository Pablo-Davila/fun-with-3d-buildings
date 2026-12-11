import { facingYaw, turnBetween } from '../../shared/facing.js';

// Those facing another turn again once it has moved this far off (radians), not at its every step.
const LET_PASS = 0.35;

// Sitting, riding or moving along with something, whose way they face.
export const carried = s => s.plan.passenger || s.plan.by?.along || (s.plan.on && (s.plan.clips?.sit ?? 0) > 0.5);
const onTrack = s => s.def.travel === 'circle' || (s.def.travel === 'line' && s.plan.travel > 0.5);

// Where a subject stands once it has eased to its place: { x, z, yaw }. One on the move, or carried by what it
// rides, is where it is drawn, facing the way it is turning to.
export function standing(subject) {
  const pivot = subject.instances[0]?.pivot;
  if (pivot && (onTrack(subject) || subject.interaction || subject.passenger))
    return {
      x: subject.middle.x,
      z: subject.middle.z,
      yaw: pivot.rotation.y + (subject.def.travel === 'circle' ? 0 : turnBetween(subject.state.yaw, subject.heading)),
    };
  return { x: subject.home.x, z: subject.home.z, yaw: subject.heading };
}

/*
 * Turns everyone who faces another subject (plan.facing) to it, whoever arrived first and however far off it
 * is. Cheap enough for every frame, so they keep facing one that moves. `skip`: those a fitted rig poses.
 */
export function faceOthers(subjects, { skip = new Set(), slack = 0 } = {}) {
  for (const [id, subject] of subjects) {
    const { target, how } = subject?.plan?.facing ?? {},
      other = target && subjects.get(target);
    if (!other || other === subject || subject.leaving || other.leaving || skip.has(id)) continue;
    if (subject.interaction || onTrack(subject) || carried(subject)) continue;
    const yaw = facingYaw(how, standing(subject), standing(other));
    if (Math.abs(turnBetween(subject.heading, yaw)) > slack) subject.heading = yaw;
  }
}
export const keepFacing = (subjects, skip) => faceOthers(subjects, { skip, slack: LET_PASS });
