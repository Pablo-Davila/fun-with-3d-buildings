// Adjusts a humanoid's posed limbs and back.
import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { RIGS } from './retarget.js';

const UP = new THREE.Vector3(0, 1, 0);
// Turns a bone so the joint at `tip` points toward `aim`.
function swing(bone, tip, aim) {
  const origin = bone.getWorldPosition(new THREE.Vector3());
  const from = tip.clone().sub(origin),
    to = aim.clone().sub(origin);
  if (from.lengthSq() < 1e-8 || to.lengthSq() < 1e-8) return;
  const delta = new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize());
  const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.premultiply(parentQ.clone().invert().multiply(delta).multiply(parentQ));
  bone.updateWorldMatrix(true, true);
}
// Two-bone arm: the hand goes to `target` and the elbow bends toward `pole`.
export function bendArm(upper, lower, hand, target, pole) {
  const shoulder = upper.getWorldPosition(new THREE.Vector3());
  const elbow = lower.getWorldPosition(new THREE.Vector3());
  const wrist = hand.getWorldPosition(new THREE.Vector3());
  const a = shoulder.distanceTo(elbow),
    b = elbow.distanceTo(wrist);
  if (a < 1e-4 || b < 1e-4) return;
  const to = target.clone().sub(shoulder);
  const dist = THREE.MathUtils.clamp(to.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.999);
  const dir = to.normalize();
  const bend = pole.clone().sub(shoulder);
  bend.addScaledVector(dir, -bend.dot(dir));
  if (bend.lengthSq() < 1e-8) bend.crossVectors(dir, UP);
  bend.normalize();
  const cosA = THREE.MathUtils.clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1);
  const elbowAt = shoulder
    .clone()
    .addScaledVector(dir, a * cosA)
    .addScaledVector(bend, a * Math.sqrt(Math.max(0, 1 - cosA * cosA)));
  const wristAt = shoulder.clone().addScaledVector(dir, dist);
  swing(upper, elbow, elbowAt);
  swing(lower, hand.getWorldPosition(new THREE.Vector3()), wristAt);
}
// Turns a bone so its world rotation becomes `world`, keeping its parent as is.
export function setWorldQuaternion(bone, world) {
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
  bone.updateWorldMatrix(false, true);
}

/*
 * A retargeted clip with a straighter back: it keeps `keep` (0–1) of the back's bend away from how the clip
 * starts. The arms keep their directions, and the right hand (the one the library reaches with) still goes as
 * low: its arm reaches further down, and less far forward.
 */
export function easeBack(clip, scene, rig, keep) {
  const root = cloneSkinned(scene),
    mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  const bones = names => names.map(name => root.getObjectByName(RIGS[rig][name])).filter(Boolean),
    at = node => node.getWorldPosition(new THREE.Vector3());
  const back = bones(['spine', 'chest', 'upperChest']),
    arms = bones(['leftUpperArm', 'rightUpperArm']),
    [upper, lower, hand] = bones(['rightUpperArm', 'rightLowerArm', 'rightHand']);
  const changed = [...back, ...arms, lower],
    values = changed.map(() => []),
    times = [...new Set(clip.tracks.flatMap(track => [...track.times]))].sort((a, b) => a - b);
  let first, posed;
  for (const time of times) {
    // The mixer rewrites only what changed since the last frame, so the clip's own pose goes back first.
    posed?.forEach((rotation, i) => changed[i].quaternion.copy(rotation));
    mixer.setTime(Math.min(time, clip.duration - 1e-6));
    root.updateMatrixWorld(true);
    posed = changed.map(node => node.quaternion.clone());
    first ??= posed;
    const directions = arms.map(arm => arm.getWorldQuaternion(new THREE.Quaternion())),
      height = at(hand).y;
    back.forEach((node, i) => node.quaternion.slerpQuaternions(first[i], posed[i], keep));
    root.updateMatrixWorld(true);
    arms.forEach((arm, i) => setWorldQuaternion(arm, directions[i]));

    const shoulder = at(upper),
      elbow = at(lower),
      length = shoulder.distanceTo(elbow) + elbow.distanceTo(at(hand)),
      drop = Math.min(length, Math.abs(height - shoulder.y));
    const forward = at(hand)
      .sub(shoulder)
      .setY(0)
      .clampLength(0, Math.sqrt(length ** 2 - drop ** 2));
    bendArm(upper, lower, hand, shoulder.clone().add(forward).setY(height), elbow);
    changed.forEach((node, i) => values[i].push(...node.quaternion.normalize().toArray()));
  }
  const tracks = changed.map(
      (node, i) => new THREE.QuaternionKeyframeTrack(node.name + '.quaternion', times, values[i]),
    ),
    replaced = new Set(tracks.map(track => track.name));
  return new THREE.AnimationClip(clip.name, clip.duration, [
    ...clip.tracks.filter(track => !replaced.has(track.name)),
    ...tracks,
  ]);
}
