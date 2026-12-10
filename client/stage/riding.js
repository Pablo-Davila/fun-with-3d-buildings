import * as THREE from 'three';
import { INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';
import { RIGS } from './retarget.js';
const up = new THREE.Vector3(0, 1, 0);
// Seat `index` of a carrier, on its surface and in its own frame at catalog size; null if it has no such seat.
export function seatOf(carrier, index) {
  const { def, form, template } = carrier,
    seat = (def.forms?.[form]?.seats ?? def.passengers?.seats)?.[index];
  if (!seat) return null;
  const [x, y, z] = seat;
  if (def.passengers.pose !== 'straddle') return { x, y, z };
  template.updateWorldMatrix(true, true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, carrier.size.y * 2, z), new THREE.Vector3(0, -1, 0));
  return { x, y: ray.intersectObject(template, true)[0]?.point.y ?? y, z };
}
// Where a passenger's root goes for it to be on `seat`. The root is at its feet, so a seated pose is lowered by
// its pelvis height.
export function passengerAt(subject, carrier, seat) {
  if (carrier.def.passengers.pose !== 'straddle') return seat;
  const instance = subject.instances[0],
    { scale } = subject.plan,
    name = RIGS[subject.def.rig]?.hips,
    bone = name && instance?.model.getObjectByName(name);
  let hips = 0;
  if (bone) {
    instance.pivot.updateWorldMatrix(true, true);
    hips = instance.pivot.worldToLocal(bone.getWorldPosition(new THREE.Vector3())).y * scale;
  }
  hips -= subject.size.y * scale * INTERACTION_PROFILES.support.pelvisOffsetRatio;
  return { ...seat, y: seat.y - hips / carrier.plan.scale };
}
export function restoreRider(instance) {
  for (const [bone, q] of instance.riderPose ?? []) bone.quaternion.copy(q);
  instance.riderPose = [];
}
// How far out to the sides a rider's thighs point (0–1) to reach round a back of this `width`, for the rider's
// `height`.
export const straddle = (width, height) => THREE.MathUtils.clamp((1.4 * width) / height, 0.2, 0.85);
// A stylized straddle using the existing seated clip. No new rig or animation file. spread: from straddle(), or 0 for
// someone who isn't astride.
export function poseRider(instance, def, spread) {
  if (!spread) return;
  const names = RIGS[def.rig];
  if (!names) return;
  const at = name => instance.model.getObjectByName(names[name]);
  const rotate = (bone, child, direction) => {
    if (!bone || !child) return;
    instance.riderPose.push([bone, bone.quaternion.clone()]);
    const from = child
      .getWorldPosition(new THREE.Vector3())
      .sub(bone.getWorldPosition(new THREE.Vector3()))
      .normalize();
    const desired = direction.applyQuaternion(instance.pivot.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const q = new THREE.Quaternion()
      .setFromUnitVectors(from, desired)
      .multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
    bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
    bone.updateWorldMatrix(false, true);
  };
  const down = Math.sqrt(1 - spread ** 2);
  for (const [side, sign] of [
    ['left', 1],
    ['right', -1],
  ]) {
    rotate(at(side + 'UpperLeg'), at(side + 'LowerLeg'), new THREE.Vector3(sign * spread, -0.9 * down, 0.4 * down));
    rotate(at(side + 'LowerLeg'), at(side + 'Foot'), new THREE.Vector3(0, -1, -0.12));
  }
}
export function movePassenger(subject, point, orientation, dt) {
  const id = subject.plan.on;
  if (subject.passenger?.id !== id) {
    const pivot = subject.instances[0]?.pivot;
    subject.passenger = { id, elapsed: 0, from: pivot?.getWorldPosition(new THREE.Vector3()) ?? point.clone() };
  }
  const mount = subject.passenger;
  mount.elapsed = Math.min(1.2, mount.elapsed + Math.max(0, Math.min(dt, 0.1)));
  const u = THREE.MathUtils.smoothstep(mount.elapsed, 0, 1.2),
    world = mount.from.clone().lerp(point, u);
  world.y += Math.sin(u * Math.PI) * 0.12;
  subject.mounted = mount.elapsed >= 1.2;
  for (const instance of subject.instances) {
    const pivot = instance.pivot,
      parent = pivot.parent;
    if (!parent) continue;
    parent.updateWorldMatrix(true, false);
    pivot.position.copy(parent.worldToLocal(world.clone()));
    pivot.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(orientation));
  }
}
export function dismountPassengers(subjects, dt) {
  for (const s of subjects.values()) {
    if (!s?.passenger || s.plan.on) continue;
    if (!s.alighting) {
      const holder = subjects.get(s.passenger.id),
        pivot = holder?.instances[0]?.pivot,
        at = s.instances[0]?.pivot?.getWorldPosition(new THREE.Vector3());
      if (!at) {
        s.passenger = null;
        continue;
      }
      const away = new THREE.Vector3((holder?.footprint?.width ?? 1) / 2 + 0.6, 0, 0).applyAxisAngle(
        up,
        holder?.heading ?? 0,
      );
      const end = (pivot?.getWorldPosition(new THREE.Vector3()) ?? at.clone()).add(away).setY(0);
      s.alighting = { from: at.clone(), end, elapsed: 0 };
    }
    const a = s.alighting;
    a.elapsed = Math.min(1.2, a.elapsed + Math.max(0, Math.min(dt, 0.1)));
    const at = a.from.clone().lerp(a.end, THREE.MathUtils.smoothstep(a.elapsed, 0, 1.2));
    for (const i of s.instances) i.pivot.position.copy(i.pivot.parent.worldToLocal(at.clone()));
    if (a.elapsed >= 1.2) {
      s.home.copy(a.end);
      Object.assign(s.state, { x: a.end.x, y: 0, z: a.end.z, travel: 0 });
      s.travelled = 0;
      s.passenger = null;
      s.alighting = null;
      s.mounted = false;
    }
  }
}
