import * as THREE from 'three';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { createProfileRig, fitProfile } from './profile-fit.js';
import { describeRig, describeSubject, retarget } from '../stage/retarget.js';
import { Subject } from '../stage/subject.js';

// How far the actor walks when the page names no place, before the distance answer scales it,
// and how long the hand takes to let go.
const TRAVEL = 2.4;
const SETTLE = 0.45;

function feetOnFurniture(rig) {
  const pivot = rig.pedestal?.instances?.[0]?.pivot;
  if (!pivot) return false;
  rig.root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(pivot, true);
  return ['leftFoot', 'rightFoot'].some(name => {
    const foot = rig.bone(name).getWorldPosition(new THREE.Vector3());
    return (
      foot.x > box.min.x + 0.08 && foot.x < box.max.x - 0.08 && foot.z > box.min.z + 0.08 && foot.z < box.max.z - 0.08
    );
  });
}

// Pickup, then the carry walk, setting the object down if there is a place for it. If the pickup can't work
// (a miss, a large object, a kneel on the furniture), the walk starts with the object in the hand.
export function createCarryRig(assets, intent) {
  const rig = createProfileRig(assets, { ...intent, profile: 'grasp' });
  fitProfile(rig, 'fit');
  if (rig.result?.status === 'declined' && rig.result.reason !== 'object_too_large') return rig;
  const reached = rig.result?.status === 'pass' && !feetOnFurniture(rig);

  const def = byId.get(intent.actorId);
  const spec = HUMANOID_ACTIONS.carry;
  const source = HUMANOID_SOURCES[spec.from];
  const clip = assets.carryAnimations.animations.find(animation => animation.name === spec.clip);
  if (!clip) throw Error(`Missing carry clip ${spec.clip}.`);
  const walkClip = retarget(
    clip,
    describeRig(assets.carryAnimations, source.rig, source.rest),
    describeSubject(assets.actor, def),
  );
  const walk = rig.actor.mixer.clipAction(walkClip).setEffectiveWeight(0).play();

  let destination = null;
  let destPivot = null;
  if (assets.destination && intent.destination) {
    destination = new Subject(byId.get(intent.destination), assets.destination);
    destination.addInstance();
    rig.root.add(destination.root);
    destPivot = destination.instances[0].pivot;
  }

  const graspPose = rig.pose;
  let pickupDuration = rig.duration;
  let heldLocal;
  const takeInHand = () => {
    pickupDuration = 0;
    rig.actor.actions.pick_up.setEffectiveWeight(0);
    walk.setEffectiveWeight(1);
    walk.time = 0;
    rig.actor.mixer.update(0);
    rig.root.updateMatrixWorld(true);
    const hand = rig.bone('rightHand');
    rig.target.position.copy(rig.target.parent.worldToLocal(hand.getWorldPosition(new THREE.Vector3())));
    rig.target.quaternion.identity();
    rig.root.updateMatrixWorld(true);
    heldLocal = hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
    rig.result = { ...rig.result, status: 'pass', scope: 'The object starts in the hand.' };
  };
  if (reached) {
    graspPose(Math.max(0, pickupDuration - 1e-4));
    rig.root.updateMatrixWorld(true);
    heldLocal = rig.bone('rightHand').matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
  } else takeInHand();

  const start = rig.actor.pivot.position.clone();
  const away = start.clone().setY(0);
  if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
  else away.normalize();
  const turn =
    intent.bearing === 'left'
      ? Math.PI / 2
      : intent.bearing === 'right'
        ? -Math.PI / 2
        : intent.bearing === 'back'
          ? Math.PI
          : 0;
  if (turn) away.applyAxisAngle(new THREE.Vector3(0, 1, 0), turn);
  const reach = Number.isFinite(intent.reach) && intent.reach > 0 ? intent.reach : 1;
  const speed = Math.max(0.4, spec.speed * (intent.actorScale ?? 1));
  let yaw = Math.atan2(away.x, away.z);
  let stand = start.clone().addScaledVector(away, TRAVEL * reach);
  stand.y = 0;
  let walkDuration = (TRAVEL * reach) / speed;
  let surfaceLocal = null;
  let releaseStart = pickupDuration + walkDuration;
  let releaseFrom = null;
  let parked = null;

  const attach = () => {
    rig.root.updateMatrixWorld(true);
    const local = rig.target.parent.matrixWorld
      .clone()
      .invert()
      .multiply(rig.bone('rightHand').matrixWorld)
      .multiply(heldLocal);
    local.decompose(rig.target.position, rig.target.quaternion, rig.target.scale);
    rig.held = true;
  };
  const showWalk = (walked, moving) => {
    rig.actor.pivot.position.copy(start).lerp(stand, walkDuration ? Math.min(1, walked / walkDuration) : 1);
    rig.actor.pivot.rotation.y = yaw;
    rig.actor.actions.pick_up.setEffectiveWeight(0);
    rig.actor.actions.idle.setEffectiveWeight(moving ? 0 : 1);
    walk.setEffectiveWeight(moving ? 1 : 0);
    if (moving) walk.time = walked % walkClip.duration;
    rig.actor.mixer.update(0);
  };
  const finish = () => {
    rig.duration = destPivot ? releaseStart + SETTLE : pickupDuration + walkDuration;
  };

  // Puts the surface at a point in the rig and walks the holder to its near side. The stage passes where the
  // surface stands in the story.
  const parkDestination = point => {
    if (!destPivot) return;
    const toward = point.clone().sub(start);
    toward.y = 0;
    if (toward.lengthSq() < 1e-4) toward.copy(away);
    const distance = toward.length();
    toward.normalize();
    yaw = Math.atan2(toward.x, toward.z);
    const footprint = Math.max(destination.size.x, destination.size.z) / 2;
    const travel = Math.max(0.3, distance - footprint - 0.35);
    stand = start.clone().addScaledVector(toward, travel);
    stand.y = 0;
    walkDuration = travel / speed;
    releaseStart = pickupDuration + walkDuration;
    destPivot.position.set(point.x, 0, point.z);
    rig.root.updateMatrixWorld(true);
    const surface = new THREE.Box3().setFromObject(destPivot, true);
    surfaceLocal = rig.target.parent.worldToLocal(
      new THREE.Vector3((surface.min.x + surface.max.x) / 2, surface.max.y, (surface.min.z + surface.max.z) / 2),
    );
    releaseFrom = null;
    finish();
  };
  if (destPivot)
    parkDestination(stand.clone().addScaledVector(away, Math.max(destination.size.x, destination.size.z) / 2 + 0.35));
  else finish();

  rig.pose = elapsed => {
    const t = Math.max(0, elapsed);
    if (t < pickupDuration) {
      walk.setEffectiveWeight(0);
      releaseFrom = null;
      graspPose(t);
      return;
    }
    const walked = t - pickupDuration;
    if (!destPivot || walked < walkDuration) {
      showWalk(Math.min(walked, walkDuration), walked < walkDuration);
      attach();
      return;
    }
    if (!releaseFrom) {
      showWalk(walkDuration, true);
      attach();
      releaseFrom = { p: rig.target.position.clone(), q: rig.target.quaternion.clone() };
    }
    showWalk(walkDuration, false);
    const u = Math.min(1, (t - releaseStart) / SETTLE);
    rig.target.position.lerpVectors(releaseFrom.p, surfaceLocal, u);
    rig.target.quaternion.slerpQuaternions(releaseFrom.q, new THREE.Quaternion(), u);
    rig.held = u < 1;
  };
  rig.placeDestination = (x, z) => {
    if (parked && Math.hypot(parked.x - x, parked.z - z) < 0.05) return;
    parked = { x, z };
    parkDestination(new THREE.Vector3(x, 0, z));
  };

  const dispose = rig.dispose;
  rig.dispose = () => {
    dispose();
    destination?.dispose();
  };
  rig.scenario = intent;
  rig.once = true;
  rig.destination = destPivot;
  finish();
  rig.pose(0);
  return rig;
}
