import * as THREE from 'three';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { profileFiles } from '../../shared/interaction-profiles.js';
import {
  createGiveRig,
  createProfileRig,
  fitProfile,
  holdObject,
  meetPalm,
  reachGround,
  restYaw,
} from './profile-fit.js';
import { createCarryRig } from './carry-fit.js';
import { createTreeFall, treeStateFiles, createTreeStateRig } from './tree-state.js';
import { describeRig, describeSubject, retarget } from '../stage/retarget.js';

function addKickReaction(rig, assets) {
  if (!assets.reactionAnimations) return;
  const def = byId.get(rig.scenario.targetId),
    source = HUMANOID_SOURCES[HUMANOID_ACTIONS.hit.from];
  const clips = ['idle', 'hit'].map(name => {
    const spec = HUMANOID_ACTIONS[name],
      clip = retarget(
        assets.reactionAnimations.animations.find(c => c.name === spec.clip),
        describeRig(assets.reactionAnimations, source.rig, source.rest),
        describeSubject(assets.target, def),
      );
    clip.name = name;
    return clip;
  });
  const instance = rig.prop.instances[0],
    actions = Object.fromEntries(clips.map(clip => [clip.name, instance.mixer.clipAction(clip).play()]));
  const pose = rig.pose,
    event = rig.eventPhase * rig.duration,
    hitDuration = clips.find(c => c.name === 'hit').duration;
  const home = rig.target.position.clone();
  rig.duration = Math.max(rig.duration, event + hitDuration);
  rig.eventPhase = event / rig.duration;
  rig.pose = time => {
    pose(time);
    const shove = rig.target.position.clone().sub(home);
    if (shove.length() > 0.45) rig.target.position.copy(home).add(shove.setLength(0.45));
    rig.target.rotation.y = restYaw(rig.scenario);
    const elapsed = time - event,
      reacting = elapsed >= 0 && elapsed < hitDuration;
    for (const [name, action] of Object.entries(actions))
      action
        .reset()
        .setEffectiveWeight(name === (reacting ? 'hit' : 'idle') ? 1 : 0)
        .play();
    instance.mixer.setTime(reacting ? elapsed : 0);
    rig.root.updateMatrixWorld(true);
    rig.reaction.active = reacting;
  };
  rig.reaction = { event, duration: hitDuration };
  rig.pose(0);
}

// Several sitters on one seat, or on several copies of it (`seats`): a fitted rig each, sitter i on seat i
// mod seats, sharing its width. Passes only if every fit does.
async function prepareSitters(intent, load) {
  const sitters = [{ actorId: intent.actorId, actorScale: intent.actorScale }, ...intent.companions];
  const seats = intent.seats ?? 1,
    rigs = [];
  const onSeat = j => sitters.filter((_, i) => i % seats === j).length;
  try {
    for (const [i, sitter] of sitters.entries()) {
      const { companions, seats: _, ...one } = intent,
        seat = i % seats;
      rigs.push(
        await prepareWork({ ...one, ...sitter, seatSlot: { index: Math.floor(i / seats), count: onSeat(seat) } }, load),
      );
    }
  } catch (error) {
    for (const rig of rigs) rig.dispose();
    throw error;
  }
  const root = new THREE.Group(),
    spacing = rigs[0].prop.size.x * (intent.targetScale ?? 1) + 0.4;
  rigs.forEach((rig, i) => {
    const seat = i % seats;
    rig.root.position.x = (seat - (seats - 1) / 2) * spacing;
    rig.prop.root.visible = i < seats;
    root.add(rig.root);
  });
  const failed = rigs.find(rig => rig.result?.status !== 'pass');
  return {
    root,
    rigs,
    scenario: intent,
    profile: rigs[0].profile,
    duration: rigs[0].duration,
    result: failed?.result ?? rigs[0].result,
    held: false,
    lead: rigs.every(rig => rig.lead) ? rigs[0].lead : 0,
    enter(k) {
      for (const rig of rigs) rig.enter(k);
    },
    pose(time) {
      for (const rig of rigs) rig.pose(time);
    },
    dispose() {
      for (const rig of rigs) rig.dispose();
    },
  };
}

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

// Deepens a valid kneel to the object's height. The fit still decides whether it lands.
function deepenPickup(rig) {
  rig.rawPose(rig.eventPhase * rig.duration);
  const drop = rig.palm().y - rig.contactPoint.y;
  if (drop > 0 && drop < rig.person.size.y * (rig.scenario.actorScale ?? 1) * 0.35) bendDown(rig, drop);
}

// Brings what does the work down to something lower than it goes, if the hips can go down about that far. Otherwise it
// is done over it, as a spell is cast.
const SHORT = 0.25; // metres it may still be off
function bendToUse(rig) {
  rig.rawPose(rig.eventPhase * rig.duration);
  const hips = rig.bone('hips').getWorldPosition(new THREE.Vector3()).y,
    lowest = rig.person.size.y * (rig.scenario.actorScale ?? 1) * rig.profile.lowestHipsRatio;
  const drop = Math.min(rig.low, hips - lowest);
  if (drop > 0.01 && rig.low - drop < SHORT) bendDown(rig, drop);
}

// Lowers the body by `drop` at the contact, bending the legs so the feet stay planted, and fits again.
function bendDown(rig, drop) {
  const event = rig.eventPhase * rig.duration;
  rig.rawPose(event);
  const sole = Math.min(...['leftFoot', 'rightFoot'].map(k => rig.bone(k).getWorldPosition(new THREE.Vector3()).y));
  const raw = rig.rawPose;
  let restore = [];
  rig.rawPose = time => {
    // A mixer need not rewrite unchanged tracks when sampling the same time twice.
    for (const [bone, position, rotation] of restore) {
      bone.position.copy(position);
      bone.quaternion.copy(rotation);
    }
    raw(time);
    restore = ['hips', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'].map(
      k => {
        const bone = rig.bone(k);
        return [bone, bone.position.clone(), bone.quaternion.clone()];
      },
    );
    const weight =
      THREE.MathUtils.smoothstep(time, 0, event) * (1 - THREE.MathUtils.smoothstep(time, event, rig.duration));
    const hips = rig.bone('hips'),
      point = hips.getWorldPosition(new THREE.Vector3());
    point.y -= drop * weight;
    hips.position.copy(hips.parent.worldToLocal(point));
    rig.root.updateMatrixWorld(true);
    reachGround(rig.bone, foot => foot.clone().setY(sole));
    rig.root.updateMatrixWorld(true);
  };
  fitProfile(rig, 'fit');
  rig.pose(0);
}

// Plays a pickup that can't work (a miss, feet on the furniture) anyway: the object meets the
// hand as it comes down, and goes back when the clip restarts.
function holdMissedPickup(rig) {
  const c = rig.scenario;
  const action = rig.actor.actions[rig.profile.action];
  rig.target.position.set(c.x ?? 0, rig.pedestal?.size.y ?? 0, c.z ?? 0);
  rig.target.rotation.set(0, restYaw(c), 0);
  rig.target.scale.setScalar(c.targetScale ?? 1);
  const start = { p: rig.target.position.clone(), q: rig.target.quaternion.clone(), s: rig.target.scale.clone() };
  const phase = rig.eventPhase > 0 ? rig.eventPhase : 0.4;
  rig.eventPhase = phase;
  action.setEffectiveWeight(1);
  rig.actor.actions.idle.setEffectiveWeight(0);
  rig.rawPose(phase * rig.duration);
  const heldLocal = meetPalm(rig, start.p);
  rig.pose = time => {
    action.setEffectiveWeight(1);
    rig.actor.actions.idle.setEffectiveWeight(0);
    rig.rawPose(time);
    rig.held = time + 1e-4 >= phase * rig.duration;
    if (rig.held) holdObject(rig, heldLocal);
    else {
      rig.target.position.copy(start.p);
      rig.target.quaternion.copy(start.q);
      rig.target.scale.copy(start.s);
    }
  };
  rig.once = true;
  rig.result = {
    ...rig.result,
    status: 'pass',
    scope:
      'The kneel could not reach the object, so it meets the hand as the hand comes down, and the pickup plays again.',
  };
  rig.pose(0);
}

// Plays a ground pickup that falls short: the object rises the rest of the way into the hand as the palm
// comes lowest, then stays held.
const RISE = 0.15; // the share of the clip over which the object rises to the hand
function reachMissedPickup(rig) {
  const at = rig.eventPhase * rig.duration,
    from = Math.max(0, at - RISE * rig.duration);
  const rest = { p: rig.target.position.clone(), q: rig.target.quaternion.clone(), s: rig.target.scale.clone() };
  rig.rawPose(at);
  const heldLocal = meetPalm(rig, rest.p);
  rig.pose = time => {
    rig.rawPose(time);
    const k = time >= at ? 1 : time <= from ? 0 : THREE.MathUtils.smoothstep(time, from, at);
    holdObject(rig, heldLocal);
    rig.target.position.lerpVectors(rest.p, rig.target.position, k);
    rig.target.quaternion.slerpQuaternions(rest.q, rig.target.quaternion.clone(), k);
    rig.target.scale.lerpVectors(rest.s, rig.target.scale, k);
    rig.root.updateMatrixWorld(true);
    rig.held = k >= 1;
  };
  rig.once = true;
  rig.result = {
    ...rig.result,
    status: 'pass',
    scope: 'The kneel falls short of the object, so it rises to the hand as the hand reaches down.',
  };
  rig.pose(0);
}

// The library has only a seated loop, so a sit first eases over LEAD seconds from standing in front of the
// seat into the seated pose. The agent plays rig.enter(0…1) for rig.lead seconds before rig.pose.
const LEAD = 1.2,
  STEP = 0.25; // seconds; the step in front of the seat, as a share of the sitter's height
function sitDown(rig) {
  const pivot = rig.actor.pivot,
    seated = pivot.position.clone(),
    yaw = pivot.rotation.y;
  const sit = rig.actor.actions[rig.profile.action],
    idle = rig.actor.actions.idle,
    pose = rig.pose;
  const standing = seated
    .clone()
    .addScaledVector(new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), rig.person.size.y * pivot.scale.y * STEP)
    .setY(0);
  const blend = k => {
    sit.setEffectiveWeight(k);
    idle.setEffectiveWeight(1 - k);
    pivot.position.lerpVectors(standing, seated, k);
  };
  rig.lead = LEAD;
  rig.enter = k => {
    blend(THREE.MathUtils.smoothstep(k, 0, 1));
    pose(0);
  };
  rig.pose = time => {
    blend(1);
    pose(time);
  };
}

// Builds and fits the rig for an intent. `load` fetches a model: with textures in the browser, geometry only in tests.
export async function prepareWork(intent, load) {
  if (intent.profile === 'support' && intent.companions?.length) return prepareSitters(intent, load);
  const files =
    intent.profile === 'world'
      ? treeStateFiles(intent)
      : profileFiles(intent, byId, HUMANOID_ACTIONS, HUMANOID_SOURCES);
  const assets = Object.fromEntries(
    await Promise.all(Object.entries(files).map(async ([key, file]) => [key, await load(file)])),
  );
  if (intent.profile === 'world') return createTreeStateRig(assets, intent);
  if (intent.profile === 'carry') return createCarryRig(assets, intent);
  if (intent.profile === 'give') return createGiveRig(assets, intent);
  const rig = createProfileRig(assets, intent);
  try {
    fitProfile(rig, 'fit');
    if (intent.profile === 'grasp' && rig.result?.status === 'fail') deepenPickup(rig);
    if (intent.profile === 'use') {
      const { lower } = HUMANOID_ACTIONS[intent.clip];
      if (lower && rig.low > 0.1) {
        rig.dispose();
        return await prepareWork({ ...intent, clip: lower }, load);
      }
      bendToUse(rig);
    }
    if (intent.profile === 'grasp' && rig.result?.status === 'pass' && feetOnFurniture(rig))
      rig.result = { ...rig.result, status: 'fail', reason: 'feet_on_furniture' };
    const short = rig.result?.status === 'fail' && !rig.pedestal;
    const missed = rig.result?.status === 'fail' || (rig.result?.status === 'pass' && feetOnFurniture(rig));
    if (intent.profile === 'grasp' && short) reachMissedPickup(rig);
    else if (intent.profile === 'grasp' && missed && rig.result?.status !== 'declined') holdMissedPickup(rig);
    if (intent.profile === 'support' && rig.result?.status === 'pass') sitDown(rig);
    if (intent.profile === 'strike')
      rig.fall = createTreeFall(rig.target, { actorPosition: rig.actor.pivot.getWorldPosition(new THREE.Vector3()) });
    if (intent.profile === 'kick') addKickReaction(rig, assets);
    return rig;
  } catch (error) {
    rig.dispose();
    throw error;
  }
}
