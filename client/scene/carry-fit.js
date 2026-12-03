import * as THREE from 'three';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { createProfileRig, fitProfile } from './profile-fit.js';
import { describeRig, retarget } from './retarget.js';
import { Subject } from './subject.js';

// How far the actor walks, in metres, and how long the hand takes to leave the prop.
const TRAVEL = 2.4;
const SETTLE = 0.45;

// Pickup, then the carry walk, then the prop settles on the destination.
// The walk reuses the fitted grasp so the same hand-relative grip survives the clip change.
export function createCarryRig(assets, intent) {
  const rig = createProfileRig(assets, { ...intent, profile: 'grasp' });
  fitProfile(rig, 'fit');
  if (rig.result?.status !== 'pass') return rig;

  const def = byId.get(intent.actorId);
  const spec = HUMANOID_ACTIONS.carry;
  const source = HUMANOID_SOURCES[spec.from];
  const clip = assets.carryAnimations.animations.find(animation => animation.name === spec.clip);
  if (!clip) throw Error(`Missing carry clip ${spec.clip}.`);
  const walkClip = retarget(
    clip,
    describeRig(assets.carryAnimations, source.rig, source.rest),
    describeRig(assets.actor, def.rig, def.rest),
  );
  const walk = rig.actor.mixer.clipAction(walkClip).setEffectiveWeight(0).play();

  const destination = new Subject(byId.get(intent.destination), assets.destination);
  destination.addInstance();
  rig.root.add(destination.root);
  const destPivot = destination.instances[0].pivot;

  const graspPose = rig.pose;
  const pickupDuration = rig.duration;
  graspPose(Math.max(0, pickupDuration - 1e-4));
  rig.root.updateMatrixWorld(true);
  const heldLocal = rig.bone('rightHand').matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
  const start = rig.actor.pivot.position.clone();
  const away = start.clone().setY(0);
  if (away.lengthSq() < 1e-4) away.set(1, 0, 0);
  else away.normalize();
  const yaw = Math.atan2(away.x, away.z);
  const speed = Math.max(.4, spec.speed * (intent.actorScale ?? 1));
  const walkDuration = TRAVEL / speed;
  const stand = start.clone().addScaledVector(away, TRAVEL);
  stand.y = 0;
  const footprint = Math.max(destination.size.x, destination.size.z) / 2;
  destPivot.position.copy(stand).addScaledVector(away, footprint + .35);
  destPivot.position.y = 0;
  rig.root.updateMatrixWorld(true);
  const surface = new THREE.Box3().setFromObject(destPivot, true);
  const surfaceLocal = rig.target.parent.worldToLocal(new THREE.Vector3(
    (surface.min.x + surface.max.x) / 2, surface.max.y, (surface.min.z + surface.max.z) / 2,
  ));

  const releaseStart = pickupDuration + walkDuration;
  let releaseFrom = null;
  const attach = () => {
    rig.root.updateMatrixWorld(true);
    const local = rig.target.parent.matrixWorld.clone().invert().multiply(rig.bone('rightHand').matrixWorld).multiply(heldLocal);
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

  rig.pose = elapsed => {
    const t = Math.max(0, elapsed);
    if (t < pickupDuration) {
      walk.setEffectiveWeight(0);
      releaseFrom = null;
      graspPose(t);
      return;
    }
    const walked = t - pickupDuration;
    if (walked < walkDuration) {
      showWalk(walked, true);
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

  const dispose = rig.dispose;
  rig.dispose = () => { dispose(); destination.dispose(); };
  rig.scenario = intent;
  rig.once = true;
  rig.duration = releaseStart + SETTLE;
  rig.destination = destPivot;
  rig.pose(0);
  return rig;
}
