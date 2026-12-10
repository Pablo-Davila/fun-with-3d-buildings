/*
 * What happens to the object once contact is made: where a sent object goes (sendPath), and the motion each
 * action adds to the rig's pose: a shove, a throw, a hand-over, a hug.
 */
import * as THREE from 'three';
import { RIGS } from '../stage/retarget.js';
import { embrace, fingerTip, frontReach } from './body-pose.js';

const V = () => new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);

// Where an object goes when sent: its direction, distance and rise. rig.placeDestination names a place.
export function sendPath(rig, yaw) {
  const c = rig.scenario;
  const reach = Number.isFinite(c.reach) && c.reach > 0 ? c.reach : 1;
  const ordinary = c.profile === 'kick' ? 2.6 : c.profile === 'push' ? 2 : c.profile === 'punch' ? 0.8 : 2.5;
  let aim = null;
  rig.placeDestination = (x, z) => {
    aim = { x, z };
  };
  return {
    aim: () => aim,
    // Metres the object rises on its way.
    rise: ({ low: 0.12, level: 0.55, high: 1.8 }[c.height] ?? 0.55) * Math.max(0.55, Math.sqrt(reach)),
    // Metres from `from` to the named place, if there is one.
    toAim: from => (aim ? Math.hypot(aim.x - from.x, aim.z - from.z) : undefined),
    // Toward the named place, else forward or the way the text gives.
    heading(from) {
      if (aim) {
        const toward = new THREE.Vector3(aim.x - from.x, 0, aim.z - from.z);
        if (toward.lengthSq() > 1e-6) return toward.normalize();
      }
      const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
      const turn =
        c.bearing === 'left' ? Math.PI / 2 : c.bearing === 'right' ? -Math.PI / 2 : c.bearing === 'back' ? Math.PI : 0;
      if (turn) dir.applyAxisAngle(UP, turn);
      return dir;
    },
    // A named place `full` metres off: far goes to it, a short action only starts that way.
    span: full =>
      !Number.isFinite(full)
        ? ordinary * reach
        : reach >= 2
          ? full * 0.92
          : reach >= 0.9
            ? full * 0.75
            : Math.min(full * 0.75, ordinary * reach),
  };
}

// A kick, push or punch slides the object while the limb is out.
export function addShove(rig, phase, path) {
  const c = rig.scenario;
  const base = rig.pose,
    home = rig.target.position.clone(),
    shove = rig.result.gapM <= Math.max(rig.profile.gapLimit, 0.45),
    clipDuration = rig.duration;
  rig.pose = time => {
    base(time);
    rig.target.position.copy(home);
    const u = Math.min(
      1,
      Math.max(
        0,
        (time / clipDuration - (c.profile === 'kick' ? phase : 0.12)) /
          (c.profile === 'kick' ? Math.min(0.5, 1 - phase) : 0.5),
      ),
    );
    if (rig.recoil) {
      rig.recoil.setEffectiveWeight(u > 0 ? 1 : 0);
      rig.recoil.play();
      rig.prop.instances[0].mixer.setTime(
        Math.min(u * rig.recoil.getClip().duration, rig.recoil.getClip().duration - 1e-4),
      );
    }
    if (!shove) return;
    // Travel while the leg or the hands are out, not after the body has stood back up.
    rig.target.position.addScaledVector(path.heading(home), path.span(path.toAim(home)) * u);
    rig.target.position.y = home.y + Math.sin(u * Math.PI) * path.rise;
  };
}

// A throw holds the object in the hand until the release, then sends it along the path.
export function addThrow(rig, phase, path, initial) {
  const hand = rig.bone('rightHand'),
    release = phase * rig.duration;
  rig.rawPose(Math.min(rig.duration * 0.15, Math.max(release, 1e-3)));
  rig.root.updateMatrixWorld(true);
  rig.target.position.copy(rig.target.parent.worldToLocal(hand.getWorldPosition(V())));
  rig.target.quaternion.identity();
  rig.root.updateMatrixWorld(true);
  const heldLocal = hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
  let releaseFrom = null;
  rig.pose = time => {
    rig.rawPose(Math.min(Math.max(time, 0), rig.duration - 1e-4));
    rig.root.updateMatrixWorld(true);
    if (time <= release) {
      const local = rig.target.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(heldLocal);
      local.decompose(rig.target.position, rig.target.quaternion, rig.target.scale);
      releaseFrom = rig.target.position.clone();
      rig.held = true;
      return;
    }
    const from = releaseFrom ?? rig.target.position;
    const u = Math.min(1, (time - release) / 0.6);
    rig.target.position.copy(from).addScaledVector(path.heading(from), path.span(path.toAim(from)) * u);
    rig.target.position.y = THREE.MathUtils.lerp(from.y, initial.p.y, u) + Math.sin(u * Math.PI) * path.rise;
    rig.held = u < 1;
  };
}

// The giver passes the object onto the open hand of the receiver (rig.receiver), an arm's length ahead, or to a
// spot there. Someone who can turns to the giver.
export function addGive(rig, phase, path) {
  const c = rig.scenario,
    hand = rig.bone('leftHand'),
    giver = rig.actor.pivot,
    clipEnd = rig.duration - 1e-4;
  const release = Math.min(Math.max(phase * rig.duration, 0.2), rig.duration * 0.85);
  const holdAt = () => fingerTip(rig.actor.model, rig.person.def.rig, 'left') ?? hand.getWorldPosition(V());
  const receiver = rig.receiver,
    other = receiver?.instances[0];
  if (other) {
    const facing = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, giver.rotation.y);
    rig.rawPose(release);
    const reached = holdAt().sub(giver.getWorldPosition(V())).setY(0);
    const turn = c.stance?.destinationTurn ?? Math.PI;
    // The extended hand stops short of them: of a person's own hand, or of the near side of anything else.
    const short =
      receiver.def.actions === 'humanoid'
        ? 0.3
        : Math.max(0.3, (Math.abs(receiver.size.x * Math.sin(turn)) + Math.abs(receiver.size.z * Math.cos(turn))) / 2);
    const gap = THREE.MathUtils.clamp(reached.dot(facing), 0.45, 1.2) + short;
    other.pivot.position.copy(giver.position).addScaledVector(facing, gap);
    other.pivot.rotation.y = giver.rotation.y + turn;
  }
  rig.handoff = release;
  const receiveAt = () => {
    if (!other) return null;
    const tip = fingerTip(other.model, receiver.def.rig, 'right');
    if (tip) return tip;
    const name = RIGS[receiver.def.rig]?.rightHand;
    return ((name && other.model.getObjectByName(name)) || other.pivot).getWorldPosition(V());
  };
  let releaseFrom = null;
  rig.pose = time => {
    const shown = Math.min(Math.max(time, 0), clipEnd);
    rig.actor.mixer.setTime(shown);
    // The receiver reaches out too, and plays it through, so the hand lowers after the object arrives.
    if (other?.actions.give) {
      other.actions.give.setEffectiveWeight(1);
      other.actions.idle?.setEffectiveWeight(0);
      other.mixer.setTime(shown);
    }
    rig.root.updateMatrixWorld(true);
    if (time < release) {
      rig.target.position.copy(rig.target.parent.worldToLocal(holdAt()));
      rig.target.quaternion.identity();
      releaseFrom = rig.target.position.clone();
      rig.held = true;
      return;
    }
    const from = releaseFrom ?? rig.target.position,
      u = Math.min(1, (time - release) / 0.28),
      spot = receiveAt();
    rig.held = u < 1;
    // A short pass, then the object stays on the fingertips as the hand lowers.
    if (spot) {
      rig.target.position.lerpVectors(from, rig.target.parent.worldToLocal(spot), u);
      if (u < 1) rig.target.position.y -= Math.sin(u * Math.PI) * 0.08;
      return;
    }
    rig.target.position.copy(from).addScaledVector(path.heading(from), 0.35 * u);
    rig.target.position.y -= Math.sin(u * Math.PI) * 0.12;
  };
}

// The two turn to each other, a small gap apart, and wrap their arms round; anything but a person is simply
// held close, and what can't move doesn't turn.
export function addHug(rig) {
  const base = rig.pose;
  const otherPerson = rig.prop.def.actions === 'humanoid' && RIGS[rig.prop.def.rig] ? rig.prop.instances[0] : null;
  const span = 1.6,
    hold = 3;
  rig.duration = span + hold;
  const look = (who, at) => {
    who.rotation.y = Math.atan2(at.x - who.position.x, at.z - who.position.z);
  };
  // Measured once, while they stand apart: the gap between whichever parts stick out farthest (frontReach).
  let actorPlace = null,
    targetPlace = null;
  if (otherPerson) {
    base(0);
    const actorP = rig.actor.pivot,
      targetP = rig.target;
    const actorHome = actorP.position.clone(),
      targetHome = targetP.position.clone();
    const delta = new THREE.Vector3();
    actorP.position.copy(actorHome);
    targetP.position.copy(targetHome);
    look(actorP, targetP.position);
    look(targetP, actorP.position);
    rig.root.updateMatrixWorld(true);
    const facing = targetHome.clone().sub(actorHome);
    facing.y = 0;
    if (facing.lengthSq() > 1e-6) {
      const u = facing.normalize();
      const actorEdge = frontReach(rig.actor.model, rig.person.def.rig, u);
      const targetEdge = -frontReach(otherPerson.model, rig.prop.def.rig, u.clone().negate());
      const gap = targetEdge - actorEdge;
      const want = 0.1;
      delta.copy(u).multiplyScalar(gap - want);
    }
    actorPlace = actorHome.clone().add(delta);
    targetPlace = targetHome;
  }
  rig.pose = time => {
    base(time);
    const u = Math.min(1, Math.max(0, time) / span);
    const actorP = rig.actor.pivot,
      targetP = rig.target;
    if (otherPerson && actorPlace) {
      actorP.position.copy(actorPlace);
      targetP.position.copy(targetPlace);
    }
    look(actorP, targetP.position);
    if (rig.prop.def.clips) look(targetP, actorP.position);
    rig.root.updateMatrixWorld(true);
    embrace(rig.actor.model, rig.person.def.rig, targetP.getWorldPosition(new THREE.Vector3()), u);
    if (otherPerson) embrace(otherPerson.model, rig.prop.def.rig, actorP.getWorldPosition(new THREE.Vector3()), u);
  };
}
