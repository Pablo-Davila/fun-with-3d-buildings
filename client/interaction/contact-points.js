/*
 * Where each kind of contact lands on its target, and at what moment of the clip: a grasp, a reach, a use or a
 * seat (profile-fit.js places the actor there).
 */
import * as THREE from 'three';
import { sectionAt, solidMaterial } from './contact-fit.js';

const V = () => new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);

// The broadest upward patch between 20% and 98% of the seat's height, which leaves out the top of a chair's
// back. If there is none (a stool), the top itself. Its extent is in the target's own frame, or `frame`.
export function inferSeat(target, top = 0.98, floor = 0.2, frame) {
  target.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(target, true),
    height = bounds.max.y - bounds.min.y,
    bins = new Map(),
    toLocal = (frame ?? target.matrixWorld).clone().invert();
  target.traverse(mesh => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      n = g.index?.count ?? g.attributes.position.count;
    const point = i => mesh.getVertexPosition(g.index ? g.index.getX(i) : i, V()).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      const a = point(i),
        b = point(i + 1),
        c = point(i + 2),
        normal = b.clone().sub(a).cross(c.clone().sub(a)),
        area = normal.length() / 2;
      if (area < 1e-10 || normal.normalize().y < 0.8) continue;
      const p = a.clone().add(b).add(c).divideScalar(3);
      if (p.y < bounds.min.y + height * floor || p.y > bounds.min.y + height * top) continue;
      const key = Math.round((p.y - bounds.min.y) / 0.02),
        bin = bins.get(key) ?? {
          area: 0,
          point: V(),
          left: Infinity,
          right: -Infinity,
          back: Infinity,
          front: -Infinity,
        };
      bin.area += area;
      bin.point.addScaledVector(p, area);
      bins.set(key, bin);
      // Its extent across the seat (x) and back to front (z), so several can share it.
      for (const corner of [a, b, c]) {
        const { x, z } = corner.clone().applyMatrix4(toLocal);
        bin.left = Math.min(bin.left, x);
        bin.right = Math.max(bin.right, x);
        bin.back = Math.min(bin.back, z);
        bin.front = Math.max(bin.front, z);
      }
    }
  });
  const best = [...bins.values()].sort((a, b) => b.area - a.area)[0];
  if ((!best || best.area < 0.005) && top < 1) return inferSeat(target, 1.01);
  if (!best || best.area < 0.005) throw Error('No broad upward seat patch found.');
  return {
    point: best.point.divideScalar(best.area),
    area: best.area,
    left: best.left,
    right: best.right,
    back: best.back,
    front: best.front,
  };
}

// How far past an object's near side the palm goes, as posed now: as deep as a hand reaches, less (or short of
// it) where the body leans further forward than the hand.
const BODY = ['hips', 'spine', 'chest', 'neck', 'head', 'leftLowerLeg', 'rightLowerLeg'];
export function gripDepth(rig) {
  const pivot = rig.actor.pivot,
    height = rig.person.size.y;
  const forward = point => pivot.worldToLocal(point).z;
  const front = Math.max(
    ...BODY.map(rig.bone)
      .filter(Boolean)
      .map(bone => forward(bone.getWorldPosition(V()))),
  );
  const clear = forward(rig.palm()) - front - height * rig.profile.bodyDepthRatio;
  return Math.min(height * rig.profile.gripDepthRatio, clear) * pivot.scale.y;
}

// How far an object's centre is behind its near side, seen from an actor facing `yaw`.
function nearDepth(bounds, yaw) {
  const center = bounds.getCenter(V()),
    forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
  let near = Infinity;
  for (const x of [bounds.min.x, bounds.max.x])
    for (const z of [bounds.min.z, bounds.max.z]) near = Math.min(near, forward.x * x + forward.z * z);
  return { center, forward, depth: forward.x * center.x + forward.z * center.z - near };
}

// A grasp: the moment the reaching palm, on its way down, is level with the object's centre. The palm goes to
// the centre, or to the near side of an object too deep for a hand to close round (rig.bulk, for holdObject).
export function graspContact(rig, bounds, yaw, actorScale) {
  const { center: point, forward, depth } = nearDepth(bounds, yaw);
  let best;
  for (let n = 1; n < 120; n++) {
    const phase = n / 120;
    if (phase < rig.profile.phaseRange[0] || phase > rig.profile.phaseRange[1]) continue;
    rig.rawPose((rig.duration * (n - 1)) / 120);
    const previous = rig.palm();
    rig.rawPose(rig.duration * phase);
    const hand = rig.palm();
    if (hand.y >= previous.y || hand.z < 0.08) continue;
    const error = Math.abs(hand.y - point.y);
    if (!best || error < best.error) best = { phase, error };
  }
  if (!best) throw Error('No descending reach phase found.');
  rig.bulk = null;
  if (depth > rig.person.size.y * actorScale * rig.profile.gripDepthRatio) {
    const { position, quaternion, scale } = rig.target,
      unturn = new THREE.Quaternion().setFromAxisAngle(UP, -yaw);
    rig.bulk = {
      depth,
      origin: position.clone().sub(point).applyQuaternion(unturn), // from its centre, as the actor faces it
      turn: unturn.clone().multiply(quaternion),
      size: scale.clone(),
      rest: position.y,
    };
    rig.rawPose(rig.duration * best.phase);
    point.addScaledVector(forward, gripDepth(rig) - depth);
  }
  return { point, phase: best.phase };
}

// A reach aims the limb at the object's near face, at the moment the foot or palm is level with it and
// reaches farthest.
export function reachContact(rig, bounds, yaw) {
  const c = rig.scenario;
  const sample = () => (c.profile === 'kick' ? rig.foot() : rig.palm());
  let best;
  for (let n = 1; n < 120; n++) {
    const phase = n / 120;
    rig.rawPose(rig.duration * phase);
    const reached = sample();
    const y = THREE.MathUtils.clamp(reached.y, bounds.min.y, bounds.max.y);
    const miss = Math.abs(reached.y - y);
    const hits = miss <= rig.profile.gapLimit;
    const better =
      !best ||
      (hits && (!best.hits || reached.z > best.z)) ||
      (!hits && !best.hits && (miss < best.miss || (miss === best.miss && reached.z > best.z)));
    if (better) best = { phase, y: reached.y, z: reached.z, miss, hits };
  }
  if (!best) best = { phase: 0.4, y: 1, z: 0.2, miss: 1, hits: false };
  const y = THREE.MathUtils.clamp(best.y, bounds.min.y, bounds.max.y);
  const { center, forward, depth } = nearDepth(bounds, yaw);
  return { point: center.setY(y).addScaledVector(forward, -depth), phase: best.phase };
}

// Where a use meets its target: what does the work (the tool's tip, or the palm) is level with it and as far out as it
// goes. Something held upright works from above too (pouring, shining), then over the middle. The body stays clear
// of the target (`back`, metres). `low`: how far it has yet to come down to touch.
export function useContact(rig, bounds, yaw, actorScale) {
  const height = rig.person.size.y * actorScale,
    fromAbove = rig.scenario.hold === 'upright';
  const missAt = y => (y < bounds.min.y ? bounds.min.y - y : fromAbove ? 0 : Math.max(0, y - bounds.max.y));
  let best;
  for (let n = 1; n < 120; n++) {
    rig.rawPose((rig.duration * n) / 120);
    // Without a tool, whichever hand the movement reaches out with.
    for (const side of rig.tool ? ['right'] : ['right', 'left']) {
      const { y, z } = rig.tool ? rig.effector() : rig.palm(side),
        miss = missAt(y) <= rig.profile.gapLimit ? 0 : missAt(y);
      // Reaching out comes first: a hand by the hip is lower, but does nothing.
      const rank = [z > height * 0.15 ? 0 : 1, miss, -z],
        k = best ? rank.findIndex((value, i) => value !== best.rank[i]) : 0;
      if (!best || (k >= 0 && rank[k] < best.rank[k])) best = { phase: n / 120, y, z, side, rank };
    }
  }
  rig.side = best.side;
  const y = THREE.MathUtils.clamp(best.y, bounds.min.y, bounds.max.y),
    { near, point } = nearSurface(rig.target, bounds, yaw, y);
  const over = fromAbove && best.y > bounds.max.y;
  if (over) bounds.getCenter(point).setY(y);
  // The body leans and kneels with the clip: whatever of it is farthest forward must stay outside.
  rig.rawPose(rig.duration * best.phase);
  const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
  const front = Math.max(
    ...BODY.map(rig.bone)
      .filter(Boolean)
      .map(bone => bone.getWorldPosition(V()).z),
  );
  const toNear = best.z - (forward.dot(point) - near);
  rig.low = fromAbove ? 0 : Math.max(0, best.y - bounds.max.y);
  return { point, phase: best.phase, back: Math.max(0, front + height * rig.profile.bodyDepthRatio - toNear) };
}

// The target's surface toward an actor facing `yaw`, at height `y`: the point in front of them, and how far along
// `yaw` its nearest part is. Foliage is not surface: they go up to the trunk.
function nearSurface(target, bounds, yaw, y) {
  const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw),
    inset = (bounds.max.y - bounds.min.y) * 0.02,
    level = THREE.MathUtils.clamp(y, bounds.min.y + inset, bounds.max.y - inset);
  let section;
  try {
    section = sectionAt(target, level);
  } catch {
    const { center, depth } = nearDepth(bounds, yaw);
    return { near: forward.dot(center) - depth, point: center.addScaledVector(forward, -depth).setY(y) };
  }
  const near = Math.min(...section.points.map(p => forward.dot(p))),
    center = section.center.clone().setY(level),
    reach = section.radius + 1;
  const ray = new THREE.Raycaster(center.clone().addScaledVector(forward, -reach), forward, 0, reach);
  const hit = ray
    .intersectObject(target, true)
    .find(({ object, face }) => solidMaterial(object, face?.materialIndex))?.point;
  const point = hit ?? center.addScaledVector(forward, near - forward.dot(center));
  return { near, point: point.setY(y) };
}

// The point sat on. Several sitters each take an equal share of the width; a share too narrow declines.
export function seatContact(rig, actorScale, targetScale) {
  const c = rig.scenario;
  const seat = inferSeat(rig.target);
  let point = seat.point;
  if (c.seatSlot?.count > 1) {
    const { index, count } = c.seatSlot,
      width = (seat.right - seat.left) * targetScale,
      share = width / count;
    if (share < rig.person.size.y * actorScale * rig.profile.sitterWidthRatio) {
      rig.contactPoint = point;
      rig.eventPhase = 0;
      rig.result = {
        status: 'declined',
        reason: 'seat_too_narrow',
        gapM: null,
        groundErrorM: null,
        attachmentDriftM: null,
        cycleDepthM: null,
        eventPhase: 0,
        scope: `${count} sitters need ${count} shares of the seat width; each share is narrower than a sitter.`,
      };
      return { declined: rig.result };
    }
    const across = new THREE.Vector3(1, 0, 0)
      .applyQuaternion(rig.target.getWorldQuaternion(new THREE.Quaternion()))
      .setY(0)
      .normalize();
    const from = rig.target.worldToLocal(point.clone()).x,
      to = seat.left + ((index + 0.5) * (seat.right - seat.left)) / count;
    point = point.clone().addScaledVector(across, (to - from) * targetScale);
  }
  return { point, phase: 0 };
}
