import * as THREE from 'three';
import { facingYaw } from '../../shared/facing.js';
import { INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';

const V = () => new THREE.Vector3();

/*
 * How an actor takes up an action among what is already on stage, so that nothing else has to move for it. The
 * profile says how the actor faces the target; without a word on it, they face it from where they are. With no
 * actor (a tree that falls by itself), the rig simply faces as the target does.
 * `at(id)` gives where a subject stands ({ x, z, yaw }).
 *   yaw            the way the actor faces
 *   turn           the target's own direction, relative to that; the fit meets the side turned to the actor
 *   pedestalTurn   the same for what the target rests on
 *   inHand         the actor already has the object, and stays where they are
 */
export function stanceFor(intent, at, { held = false } = {}) {
  const profile = INTERACTION_PROFILES[intent.profile] ?? {},
    actor = at(intent.actorId),
    target = at(intent.targetId),
    destination = at(intent.destination),
    pedestal = at(intent.pedestal);
  if (!target) return null;
  if (!actor) return { yaw: target.yaw, turn: 0, pedestalTurn: 0, inHand: false };
  const inHand = held || Boolean(profile.inHand);
  const yaw =
    destination && (profile.sends || inHand)
      ? facingYaw('toward', inHand ? actor : { ...target, yaw: actor.yaw }, destination)
      : inHand
        ? actor.yaw
        : facingYaw(profile.facing ?? 'toward', actor, target);
  return { yaw, turn: inHand ? 0 : target.yaw - yaw, pedestalTurn: pedestal ? pedestal.yaw - yaw : 0, inHand };
}

// Puts a rig fitted for `stance` on stage: turned to it, at the target, or at the actor who holds the object.
// actor, target, destination: the world positions they have now.
export function placeWorkRig(rig, stance, { actor, target, destination }) {
  const { root, scenario } = rig,
    local = stance.inHand ? rig.actor.pivot : (rig.target ?? root); // several on one seat share the rig's own origin
  root.position.set(0, 0, 0);
  root.rotation.set(0, stance.yaw - (scenario.yaw ?? 0), 0);
  root.updateMatrixWorld(true);
  const offset = local.getWorldPosition(V());
  root.position.copy(stance.inHand ? actor : target).sub(offset);
  root.updateMatrixWorld(true);
  if (destination && rig.placeDestination) {
    const spot = root.worldToLocal(destination.clone());
    rig.placeDestination(spot.x, spot.z);
    if (rig.placeActor) {
      const start = root.worldToLocal(actor.clone());
      rig.placeActor(start.x, start.z);
    }
  }
  if (rig.profile?.stepIn && !stance.inHand) stepIn(rig, root.worldToLocal(actor.clone()));
}

// The actor moves from `start` to the fitted spot as the clip winds up.
function stepIn(rig, start) {
  const end = rig.actor.pivot.position.clone(),
    pose = rig.pose,
    settle = rig.eventPhase * rig.duration * 0.8;
  rig.pose = time => {
    rig.actor.pivot.position.copy(end);
    pose(time);
    rig.actor.pivot.position.lerpVectors(start, end, THREE.MathUtils.smoothstep(time, 0, settle));
    rig.root.updateMatrixWorld(true);
  };
  rig.pose(0);
}

// A seated receiver keeps the achieved pose when the giver's rig replaces its copy.
export function copyBonePose(source, target) {
  if (!source || !target) return;
  source.traverse(bone => {
    if (!bone.isBone) return;
    const other = target.getObjectByName(bone.name);
    if (other) {
      other.position.copy(bone.position);
      other.quaternion.copy(bone.quaternion);
      other.scale.copy(bone.scale);
    }
  });
  target.updateWorldMatrix(true, true);
}
