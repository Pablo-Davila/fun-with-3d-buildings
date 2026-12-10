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
 *   destinationTurn  the same for someone the object goes to; they turn to the actor if they can (`turns(id)`)
 *   meets          whose place the rig is put at: the 'target', the 'destination', or the 'actor' who stays put
 */
export function stanceFor(intent, at, { held = false, turns = () => true } = {}) {
  const profile = INTERACTION_PROFILES[intent.profile] ?? {},
    actor = at(intent.actorId),
    target = at(intent.targetId),
    destination = at(intent.destination),
    pedestal = at(intent.pedestal);
  if (!target) return null;
  if (!actor) return { yaw: target.yaw, turn: 0, pedestalTurn: 0, meets: 'target' };
  const inHand = held || Boolean(profile.inHand);
  const yaw =
    destination && (profile.sends || inHand)
      ? facingYaw('toward', inHand ? actor : { ...target, yaw: actor.yaw }, destination)
      : inHand
        ? actor.yaw
        : facingYaw(profile.facing ?? 'toward', actor, target);
  return {
    yaw,
    turn: inHand ? 0 : target.yaw - yaw,
    pedestalTurn: pedestal ? pedestal.yaw - yaw : 0,
    ...(destination && !turns(intent.destination) && { destinationTurn: destination.yaw - yaw }),
    meets: !inHand ? 'target' : destination && profile.meets === 'destination' ? 'destination' : 'actor',
  };
}

// Puts a rig fitted for `stance` on stage: turned to it, at the place of whom the actor meets.
// spots: the world positions { actor, target, destination } have now.
export function placeWorkRig(rig, stance, spots) {
  const { root, scenario } = rig,
    part = {
      actor: rig.actor?.pivot,
      target: rig.target ?? root, // several on one seat share the rig's own origin
      destination: rig.receiver?.instances[0].pivot,
    }[stance.meets];
  root.position.set(0, 0, 0);
  root.rotation.set(0, stance.yaw - (scenario.yaw ?? 0), 0);
  root.updateMatrixWorld(true);
  const offset = part.getWorldPosition(V());
  root.position.copy(spots[stance.meets]).sub(offset);
  root.updateMatrixWorld(true);
  if (spots.destination && stance.meets !== 'destination' && rig.placeDestination) {
    const { x, z } = root.worldToLocal(spots.destination.clone());
    rig.placeDestination(x, z);
  }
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
