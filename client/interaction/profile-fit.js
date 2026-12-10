/*
 * Fits an action to the objects it touches (the profiles in shared/interaction-profiles.js): builds the rig of
 * actor, target and tool (createProfileRig), places the actor so the contact lands (fitProfile), and measures how
 * well it does. Where each contact lands is in contact-points.js, what the object does next in after-contact.js,
 * and the hand-posing of the body in body-pose.js. A chop has its own fitter (contact-fit.js).
 */
import * as THREE from 'three';
import { byId, CONTACT_RIGS, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { actionOf, INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';
import { Subject } from '../stage/subject.js';
import { describeRig, describeSubject, gripFrame, retarget, RIGS } from '../stage/retarget.js';
import { easeBack } from '../stage/posture.js';
import { createContactRig, placeContactRig, contactMetrics, placementPasses } from './contact-fit.js';
import { holdInRig } from './hold.js';
import { fingerTip, mirrorReach, reachGround } from './body-pose.js';
import { inferSeat, gripDepth, graspContact, reachContact, useContact, seatContact } from './contact-points.js';
import { sendPath, addShove, addThrow, addGive, addHug } from './after-contact.js';

const V = () => new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);

export function createProfileRig(assets, c) {
  if (!INTERACTION_PROFILES[c.profile]) throw Error('Unsupported interaction profile.');
  const profile = { ...INTERACTION_PROFILES[c.profile], action: actionOf(c) };
  if (c.profile === 'strike') {
    const contactRig = createContactRig(
      { farmer: assets.actor, tree: assets.target, tool: assets.tool, animations: assets.animations },
      {
        actorId: c.actorId,
        targetId: c.targetId,
        toolId: c.tool,
        toolScale: c.toolScale,
        form: c.form ?? 'summer',
      },
    );
    if (assets.idleAnimations) {
      const def = byId.get(c.actorId),
        spec = HUMANOID_ACTIONS.idle,
        source = HUMANOID_SOURCES[spec.from];
      const idle = retarget(
        assets.idleAnimations.animations.find(a => a.name === spec.clip),
        describeRig(assets.idleAnimations, source.rig, source.rest),
        describeSubject(assets.actor, def),
      );
      contactRig.actor.actions.idle = contactRig.actor.mixer.clipAction(idle).setEffectiveWeight(0).play();
    }
    return { ...contactRig, scenario: c, profile, contactRig };
  }
  const def = byId.get(c.actorId),
    spec = HUMANOID_ACTIONS[profile.action],
    source = HUMANOID_SOURCES[spec.from];
  let clip = retarget(
    assets.animations.animations.find(a => a.name === spec.clip),
    describeRig(assets.animations, source.rig, source.rest),
    describeSubject(assets.actor, def),
  );
  if (spec.bend) clip = easeBack(clip, assets.actor.scene, def.rig, spec.bend);
  clip.name = profile.action;
  // The second library has no standing idle, so that comes from the first.
  const idleFile = assets.idleAnimations ?? assets.animations;
  const idleSource = assets.idleAnimations ? HUMANOID_SOURCES[HUMANOID_ACTIONS.idle.from] : source;
  const idleClip = idleFile.animations.find(a => a.name === HUMANOID_ACTIONS.idle.clip);
  if (!idleClip) throw Error('The idle clip is missing for ' + c.profile + '.');
  const idle = retarget(
    idleClip,
    describeRig(idleFile, idleSource.rig, idleSource.rest),
    describeSubject(assets.actor, def),
  );
  idle.name = 'idle';
  const targetDef = byId.get(c.targetId);
  const personTarget = targetDef.actions === 'humanoid' && CONTACT_RIGS.includes(targetDef.rig);
  let borrowed = [];
  if ((c.profile === 'kick' || c.profile === 'punch') && personTarget) {
    const spec = HUMANOID_ACTIONS.hit,
      animSource = HUMANOID_SOURCES[spec.from];
    const sourceClip = assets.animations.animations.find(a => a.name === spec.clip);
    const hit = retarget(
      sourceClip,
      describeRig(assets.animations, animSource.rig, animSource.rest),
      describeSubject(assets.target, targetDef),
    );
    hit.name = 'hit';
    borrowed = [hit];
  }
  const person = new Subject(def, assets.actor, [clip, idle]),
    prop = new Subject(targetDef, assets.target, borrowed);
  person.addInstance();
  prop.addInstance();
  const actor = person.instances[0],
    target = prop.instances[0].pivot,
    root = new THREE.Group();
  actor.actions[profile.action].setEffectiveWeight(1);
  root.add(person.root, prop.root);
  if (profile.apart) prop.root.visible = false;
  let pedestal;
  if (c.pedestal) {
    pedestal = new Subject(byId.get(c.pedestal), assets.pedestal);
    pedestal.addInstance();
    root.add(pedestal.root);
  }
  const bone = k => actor.model.getObjectByName(RIGS[def.rig][k]);
  // Interact reaches with the left hand. The other reaches use the right.
  const offer = c.profile === 'give' ? 'left' : 'right';
  const palm = (side = rig.side ?? offer) => {
    if (c.profile === 'give') {
      const tip = fingerTip(actor.model, def.rig, 'left');
      if (tip) return tip;
    }
    return bone(side + 'Hand')
      .getWorldPosition(V())
      .lerp((bone(side + 'MiddleProximal') ?? bone(side + 'Hand')).getWorldPosition(V()), profile.palmBlend ?? 0.5);
  };
  const foot = () => bone('rightFoot').getWorldPosition(V());
  const hips = () =>
    bone('hips')
      .getWorldPosition(V())
      .addScaledVector(UP, -person.size.y * (c.actorScale ?? 1) * (profile.pelvisOffsetRatio ?? 0.06));
  // Seated feet reach the floor, or the seat's footrest (`footrest` in the catalog), whatever its height.
  const sole = () => person.size.y * actor.pivot.scale.y * (profile.soleOffsetRatio ?? 0),
    footrest = byId.get(c.targetId)?.footrest;
  const footTarget = foot => {
    const ground = root.getWorldPosition(V()).y;
    if (!footrest) return foot.clone().setY(ground + sole());
    const centre = target.getWorldPosition(V()),
      forward = new THREE.Vector3(0, 0, 1)
        .applyQuaternion(target.getWorldQuaternion(new THREE.Quaternion()))
        .setY(0)
        .normalize();
    const side = new THREE.Vector3().crossVectors(UP, forward),
      lateral = foot.clone().sub(centre).dot(side),
      s = target.scale.y;
    return centre
      .addScaledVector(forward, footrest.reach * s)
      .addScaledVector(side, lateral)
      .setY(ground + footrest.height * s + sole());
  };
  let beforeIK = [];
  const rawPose = time => {
    // Undo the last IK solve first: constant tracks may not rewrite a bone, and the leg would bend twice.
    for (const [joint, rotation] of beforeIK) joint.quaternion.copy(rotation);
    actor.mixer.setTime(Math.max(0, Math.min(clip.duration - 1e-6, time)));
    root.updateMatrixWorld(true);
    if (rig.onGround) rig.take(person.size.y * actor.pivot.scale.y, actor.pivot.getWorldPosition(V()).y);
    if (c.profile === 'support' && profile.footSupport === 'ground') {
      beforeIK = ['leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot']
        .map(name => bone(name))
        .filter(Boolean)
        .map(joint => [joint, joint.quaternion.clone()]);
      reachGround(bone, footTarget);
      root.updateMatrixWorld(true);
    }
  };
  const tool = assets.tool && new Subject(byId.get(c.tool), assets.tool);
  const inHand =
    tool &&
    holdInRig(tool, {
      hand: bone('rightHand'),
      frame: gripFrame(describeSubject(assets.actor, def)),
      how: c.hold,
      scale: c.toolScale,
    });
  const recoil = prop.instances[0].actions.hit;
  if (recoil) {
    recoil.setLoop(THREE.LoopOnce, 1);
    recoil.clampWhenFinished = true;
    recoil.setEffectiveWeight(0);
  }
  const rig = {
    root,
    actor,
    target,
    person,
    prop,
    pedestal,
    scenario: c,
    profile,
    duration: clip.duration,
    rawPose,
    palm,
    foot,
    hips,
    bone,
    pose: rawPose,
    footTarget,
    recoil,
    // A use plays its clip through, unless it is one made to repeat.
    once:
      ['kick', 'push', 'throw', 'give', 'punch', 'hug'].includes(c.profile) ||
      (c.profile === 'use' && !/_Loop$/.test(spec.clip)),
    ...inHand,
  };
  rig.effector = () =>
    inHand
      ? inHand.tip.getWorldPosition(V())
      : c.profile === 'kick'
        ? foot()
        : c.profile === 'support'
          ? hips()
          : palm();
  rig.dispose = () => {
    inHand?.tool.removeFromParent();
    tool?.dispose();
    person.dispose();
    prop.dispose();
    pedestal?.dispose();
  };
  return rig;
}

// Profiles that aim a limb at the object rather than grasp it or sit on it. Their fit always passes: the limb
// goes as near as the motion allows.
const REACHES = ['kick', 'use', 'push', 'throw', 'hug', 'open', 'give', 'punch'];

// The target's direction in the rig before anything moves it. The actor faces `yaw`; without a stance
// (work-placement.js), so does the target.
export const restYaw = c => (c.yaw ?? 0) + (c.stance?.turn ?? 0);

/*
 * Places the actor so its contact lands on the target (method 'fit') or beside it ('default', for
 * comparison), measures how well it lands (rig.result), and sets rig.pose(time), which plays the action and
 * moves the object with it.
 */
export function fitProfile(rig, method) {
  if (!['default', 'fit'].includes(method)) throw Error('Unknown profile placement method.');
  if (rig.contactRig) return fitStrike(rig, method);
  const c = rig.scenario;
  const actorScale = c.actorScale ?? 1,
    targetScale = c.targetScale ?? 1,
    yaw = c.yaw ?? 0;
  if (![actorScale, targetScale, yaw, c.x ?? 0, c.z ?? 0].every(Number.isFinite) || actorScale <= 0 || targetScale <= 0)
    throw Error('Transforms must be finite and scales positive.');
  rig.actor.pivot.position.set(0, 0, 0);
  rig.actor.pivot.rotation.set(0, 0, 0);
  rig.actor.pivot.scale.setScalar(actorScale);
  rig.actor.actions[rig.profile.action].setEffectiveWeight(1);
  rig.actor.actions.idle.setEffectiveWeight(0);
  rig.root.updateMatrixWorld(true);
  rig.take?.(rig.person.size.y * actorScale);
  rig.target.position.set(c.x ?? 0, rig.pedestal?.size.y ?? 0, c.z ?? 0);
  rig.target.rotation.set(0, restYaw(c), 0);
  rig.target.scale.setScalar(targetScale);
  if (rig.pedestal) {
    rig.pedestal.instances[0].pivot.position.set(c.x ?? 0, 0, c.z ?? 0);
    rig.pedestal.instances[0].pivot.rotation.y = yaw + (c.stance?.pedestalTurn ?? 0);
  }
  rig.rawPose(0);
  const initial = { p: rig.target.position.clone(), q: rig.target.quaternion.clone(), s: rig.target.scale.clone() };
  const resetProp = () => {
    rig.target.position.copy(initial.p);
    rig.target.quaternion.copy(initial.q);
    rig.target.scale.copy(initial.s);
  };
  rig.pose = time => {
    resetProp();
    rig.rawPose(time);
    rig.held = false;
  };
  const bounds = new THREE.Box3().setFromObject(rig.target, true);
  if (c.blocked) return decline(rig, bounds, c.blocked, resetProp);

  const contact =
    c.profile === 'grasp'
      ? graspContact(rig, bounds, yaw, actorScale)
      : c.profile === 'use'
        ? useContact(rig, bounds, yaw, actorScale)
        : REACHES.includes(c.profile)
          ? reachContact(rig, bounds, yaw)
          : seatContact(rig, actorScale, targetScale);
  if (contact.declined) return contact.declined;
  const { point, phase, back = 0 } = contact;
  const placed = placeActor(rig, method, { point, phase, yaw, back, resetProp });
  rig.result = measureFit(rig, { ...placed, point, phase, yaw, actorScale });

  const path = sendPath(rig, yaw);
  if (c.profile === 'kick' || c.profile === 'push' || c.profile === 'punch') addShove(rig, phase, path);
  if (c.profile === 'throw') addThrow(rig, phase, path, initial);
  if (c.profile === 'give') addGive(rig, phase, path);
  if (c.profile === 'hug') addHug(rig);
  rig.pose(phase * rig.duration);
  return rig.result;
}

// A chop's rig (contact-fit.js): placed and measured by its own strike fitting.
function fitStrike(rig, method) {
  const c = rig.scenario;
  const placement = placeContactRig(rig.contactRig, method, {
    actorScale: c.actorScale ?? 1,
    treeScale: c.targetScale ?? 1,
    treeYaw: restYaw(c),
    ...(c.stance && { approach: c.yaw ?? 0 }),
    treeX: c.x ?? 0,
    treeZ: c.z ?? 0,
  });
  rig.pose = rig.contactRig.pose;
  rig.effector = () => rig.tip.getWorldPosition(V());
  rig.contactPoint = placement.contact;
  rig.eventPhase = placement.strike.time / rig.duration;
  rig.placement = placement;
  const m = contactMetrics(rig.contactRig, placement);
  return (rig.result = {
    status: placementPasses(m) ? 'pass' : 'fail',
    gapM: m.strikeError,
    cycleDepthM: m.maxCycleTipPenetration,
    groundErrorM: null,
    attachmentDriftM: null,
    eventPhase: rig.eventPhase,
    scope: 'Strike placement and penetration proxies only.',
  });
}

// An action that can't be done (c.blocked): the actor idles apart.
function decline(rig, bounds, reason, resetProp) {
  const c = rig.scenario;
  rig.actor.pivot.position.set((c.x ?? 0) - 2.5, 0, c.z ?? 0);
  rig.actor.actions[rig.profile.action].setEffectiveWeight(0);
  rig.actor.actions.idle.setEffectiveWeight(1);
  rig.pose = () => {
    resetProp();
    rig.rawPose(0);
    rig.held = false;
  };
  rig.pose();
  rig.contactPoint = c.profile === 'support' ? inferSeat(rig.target).point : bounds.getCenter(V());
  rig.eventPhase = 0;
  return (rig.result = {
    status: 'declined',
    reason,
    gapM: null,
    groundErrorM: null,
    attachmentDriftM: null,
    cycleDepthM: null,
    eventPhase: 0,
    scope: 'Explicit fixture-state feasibility policy; no target or ownership change.',
  });
}

// Whether a pickup's fit stands a foot on the furniture its object rests on (a kneel on the table).
export function feetOnFurniture(rig) {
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

/*
 * Moves the held object with the body, as posed now. One a hand closes round turns with the hand (`heldLocal`,
 * its place relative to it). One too deep for that (rig.bulk) stays upright at the palm's height, its near side
 * in front of the body, and never below where it rested.
 */
export function holdObject(rig, heldLocal) {
  const { target, bulk } = rig,
    pivot = rig.actor.pivot;
  rig.root.updateMatrixWorld(true);
  const world = new THREE.Matrix4();
  if (bulk) {
    const scale = pivot.scale.y,
      palm = pivot.worldToLocal(rig.palm());
    const at = new THREE.Vector3(palm.x, palm.y, palm.z + (bulk.depth - gripDepth(rig)) / scale).addScaledVector(
      bulk.origin,
      1 / scale,
    );
    at.y = Math.max(at.y, bulk.rest / scale);
    world.compose(at, bulk.turn, bulk.size.clone().divideScalar(scale)).premultiply(pivot.matrixWorld);
  } else world.multiplyMatrices(rig.bone('rightHand').matrixWorld, heldLocal);
  world
    .premultiply(target.parent.matrixWorld.clone().invert())
    .decompose(target.position, target.quaternion, target.scale);
  rig.root.updateMatrixWorld(true);
}

// The place relative to the hand of a loose object whose held point (rig.contactPoint, set while it rested at
// `rest`) meets the palm as posed now.
export function meetPalm(rig, rest) {
  rig.root.updateMatrixWorld(true);
  rig.target.position.copy(rig.target.parent.worldToLocal(rig.palm().sub(rig.contactPoint).add(rest)));
  rig.target.rotation.set(0, restYaw(rig.scenario), 0);
  rig.root.updateMatrixWorld(true);
  return rig.bone('rightHand').matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
}

// Turns the actor along `yaw` and moves it so the effector meets the contact point at the contact moment
// ('fit'; `back` metres short of it), or stands it 2.5 m off ('default'). A grasp that lands then holds the object.
function placeActor(rig, method, { point, phase, yaw, back, resetProp }) {
  const c = rig.scenario;
  rig.rawPose(rig.duration * phase);
  const rotated = rig.effector().clone().applyAxisAngle(UP, yaw);
  rig.actor.pivot.rotation.y = yaw;
  if (method === 'fit') {
    const position = point.clone().sub(rotated);
    position.addScaledVector(new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw), -back);
    if (c.profile !== 'support') position.y = 0;
    rig.actor.pivot.position.copy(position);
  } else rig.actor.pivot.position.set((c.x ?? 0) - 2.5, 0, c.z ?? 0);
  rig.rawPose(rig.duration * phase);
  const gap = rig.effector().distanceTo(point),
    hand = rig.bone('rightHand');
  const allowed = gap <= rig.profile.gapLimit;
  let heldLocal;
  if (c.profile === 'grasp' && allowed) {
    heldLocal = hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
    rig.pose = time => {
      resetProp();
      rig.rawPose(time);
      rig.held = time >= phase * rig.duration;
      if (rig.held) holdObject(rig, heldLocal);
    };
  }
  rig.contactPoint = point;
  rig.eventPhase = phase;
  return { gap, hand, heldLocal, allowed };
}

// How well the action lands over the whole clip: the largest contact gap, the feet's distance from the ground
// or their rest, a held object's slip, and whether a sitter's thighs run forward.
function measureFit(rig, { gap, hand, heldLocal, allowed, point, phase, yaw, actorScale }) {
  const c = rig.scenario;
  let maxGap = gap,
    groundError = 0,
    drift = 0,
    thighForward = 1,
    thighDown = 0;
  const facing = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
  const footOffset = rig.person.size.y * actorScale * rig.profile.soleOffsetRatio;
  for (let n = 0; n < 120; n++) {
    const time = (rig.duration * n) / 120;
    rig.pose(time);
    // Seated feet are measured against where they rest (the floor or the seat's footrest).
    const feet = ['leftFoot', 'rightFoot'].map(k => {
      const f = rig.bone(k).getWorldPosition(V());
      return c.profile === 'support' && rig.footTarget ? f.y - rig.footTarget(f).y : f.y - footOffset;
    });
    groundError = Math.max(
      groundError,
      c.profile === 'support' ? Math.max(...feet.map(Math.abs)) : Math.abs(Math.min(...feet)),
    );
    if (c.profile === 'support') {
      maxGap = Math.max(maxGap, rig.effector().distanceTo(point));
      // A thigh hanging straight down is a standing leg (a broken retarget), however well the rest lines up.
      for (const side of ['left', 'right']) {
        const thigh = rig
          .bone(side + 'LowerLeg')
          .getWorldPosition(V())
          .sub(rig.bone(side + 'UpperLeg').getWorldPosition(V()))
          .normalize();
        thighForward = Math.min(thighForward, thigh.dot(facing));
        thighDown = Math.max(thighDown, -thigh.y);
      }
    }
    if (rig.held && !rig.bulk) {
      const actual = hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
      drift = Math.max(
        drift,
        new THREE.Vector3()
          .setFromMatrixPosition(actual)
          .distanceTo(new THREE.Vector3().setFromMatrixPosition(heldLocal)),
      );
    }
  }
  // With a foot hung off the root, the bone checks above say nothing about what is drawn.
  const chained =
    c.profile !== 'support' ||
    ['left', 'right'].every(
      s =>
        rig.bone(s + 'Foot')?.parent === rig.bone(s + 'LowerLeg') &&
        rig.bone(s + 'LowerLeg')?.parent === rig.bone(s + 'UpperLeg'),
    );
  const legPose =
    c.profile !== 'support' ||
    (chained && thighForward >= (rig.profile.thighForwardMin ?? -1) && thighDown <= (rig.profile.thighDownMax ?? 1));
  const met = maxGap <= rig.profile.gapLimit && groundError <= rig.profile.groundLimit && drift <= 0.03 && legPose;
  return {
    status: met || REACHES.includes(c.profile) ? 'pass' : 'fail',
    reason: legPose ? null : chained ? 'leg_pose' : 'leg_rig',
    gapM: maxGap,
    groundErrorM: groundError,
    attachmentDriftM: c.profile === 'grasp' && allowed && !rig.bulk ? drift : null,
    cycleDepthM: null,
    eventPhase: phase,
    scope: 'Contact/attachment and ground proxies only. No full-interaction score.',
  };
}

// Any model can receive; a person takes it in the hand.
export function createGiveRig(assets, intent) {
  const rig = createProfileRig(assets, { ...intent, profile: 'give' });
  if (assets.receiver && intent.destination) {
    const def = byId.get(intent.destination);
    const borrowed = [];
    const idleClip = assets.animations?.animations.find(a => a.name === HUMANOID_ACTIONS.idle.clip);
    const reachClip = assets.animations?.animations.find(a => a.name === HUMANOID_ACTIONS.give.clip);
    if (def.actions === 'humanoid' && def.rig && idleClip) {
      const source = HUMANOID_SOURCES[HUMANOID_ACTIONS.idle.from];
      const described = describeRig(assets.animations, source.rig, source.rest),
        target = describeSubject(assets.receiver, def);
      const idle = retarget(idleClip, described, target);
      idle.name = 'idle';
      borrowed.push(idle);
      if (reachClip) {
        const reach = mirrorReach(retarget(reachClip, described, target), def.rig, assets.receiver.scene);
        reach.name = 'give';
        borrowed.push(reach);
      }
    }
    const receiver = new Subject(def, assets.receiver, borrowed);
    receiver.addInstance();
    const standing = receiver.instances[0];
    standing.actions.idle?.setEffectiveWeight(1);
    standing.mixer.setTime(0);
    rig.root.add(receiver.root);
    rig.receiver = receiver;
    const dispose = rig.dispose;
    rig.dispose = () => {
      dispose();
      receiver.dispose();
    };
  }
  try {
    fitProfile(rig, 'fit');
    return rig;
  } catch (error) {
    rig.dispose();
    throw error;
  }
}
