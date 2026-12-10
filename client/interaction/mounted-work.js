import * as THREE from 'three/webgpu';
import { placeParticipant, placeObject, releaseTool } from '../app/sentence-loop.js';
import { RIGS } from '../stage/retarget.js';
import { createPropAttachments } from './prop-attachments.js';
import { standing } from '../stage/facing.js';
import { placeWorkRig, stanceFor, copyBonePose } from './work-placement.js';

/*
 * The fitted interaction rig on stage. While one is mounted it stands in for the catalog models
 * of its participants, which are `hidden`. Also the props characters hold (`holding`).
 */
export function createMountedWork({ scene, subjects, compile }) {
  const hidden = new Set();
  let root = null,
    rig = null,
    anchor = null, // the subject whose place the rig took, and where that was
    anchoredAt = null,
    holding = {},
    tick = () => {};

  // The node that draws a subject now: its part of the rig, or its own first copy.
  function nodeOf(id) {
    if (hidden.has(id)) {
      if (id === rig?.scenario.actorId && rig.actor) return rig.actor.pivot;
      if (id === rig?.scenario.targetId && rig.target) return rig.target;
      if (id === rig?.scenario.destination) return rig.receiver?.instances[0]?.pivot ?? rig.destination;
      const sharing = rig?.rigs?.find(r => r.scenario.actorId === id); // several on one seat
      if (sharing) return sharing.actor.pivot;
    }
    return subjects.get(id)?.instances[0]?.pivot;
  }
  // The copy whose hand holds things.
  function holderOf(id) {
    if (hidden.has(id) && id === rig?.scenario.actorId) return rig.actor;
    if (hidden.has(id) && id === rig?.scenario.destination && rig.receiver) return rig.receiver.instances[0];
    return subjects.get(id)?.instances[0];
  }
  const attachments = createPropAttachments({
    itemNode: nodeOf,
    visibleItem: id => (hidden.has(id) ? null : subjects.get(id)?.instances[0]?.pivot),
    handNode: id => {
      const instance = holderOf(id),
        name = RIGS[subjects.get(id)?.def.rig]?.rightHand;
      return name ? instance?.model.getObjectByName(name) : instance?.pivot;
    },
  });
  function syncHeld() {
    attachments.set(holding);
    attachments.sync();
  }

  // Where a subject stands ({ x, z, yaw }): in the rig, or at its own place.
  function at(id) {
    const subject = subjects.get(id);
    if (!subject) return null;
    const node = (hidden.has(id) || subject.aboard) && nodeOf(id);
    if (!node) return standing(subject);
    const { x, z } = node.getWorldPosition(new THREE.Vector3()),
      direction = node.getWorldDirection(new THREE.Vector3());
    return { x, z, yaw: Math.atan2(direction.x, direction.z) };
  }
  // Its own place in the world, and the height it rests at there.
  function spot(id) {
    const subject = subjects.get(id);
    if (!subject) return null;
    const { x, z } = subject.aboard ? at(id) : standing(subject);
    return new THREE.Vector3(x, subject.root.position.y + subject.elevation + subject.home.y, z);
  }
  // How an intent's actor takes it up here (work-placement.js); prepareWork fits the rig for it.
  const stanceOf = intent => stanceFor(intent, at, { held: holding[intent.targetId] === intent.actorId });

  // Shows either the rig or the models it stands in for. The rig moves with its anchor's place, as when the land
  // under it is built.
  function sync() {
    for (const [id, subject] of subjects) if (subject?.root) subject.root.visible = !hidden.has(id);
    const now = root && anchor && spot(anchor);
    if (!now) return;
    root.position.add(now).sub(anchoredAt);
    anchoredAt = now;
  }

  // Leaves the rig's participants standing where it brought them.
  function handBack() {
    if (!rig) return;
    const { actorId, targetId, destination } = rig.scenario;
    placeParticipant(subjects.get(actorId), rig.actor?.pivot);
    const target = subjects.get(targetId);
    if (target?.def.actions === 'humanoid') placeParticipant(target, rig.target);
    else placeObject(target, rig.target);
    if (rig.receiver) placeParticipant(subjects.get(destination), rig.receiver.instances[0]?.pivot);
  }

  return {
    hidden,
    nodeOf,
    at,
    stanceOf,
    sync,
    syncHeld,
    get rig() {
      return rig;
    },
    get holding() {
      return holding;
    },
    get visible() {
      return !root || root.visible;
    },
    // Runs each frame, before the rig is placed.
    setTick(fn) {
      tick = fn;
    },
    tick: dt => tick(dt),
    // Shows a fitted rig (null removes it) and hides the models it stands in for. Resolves once it is
    // compiled and shown; until then those models stay in view.
    mount(next, { hide = [] } = {}) {
      handBack();
      root?.removeFromParent();
      const mounted = (root = next?.root ?? null);
      rig = next ?? null;
      anchor = null;
      hidden.clear();
      sync();
      if (!mounted) return Promise.resolve();
      const { actorId, targetId, destination } = next.scenario,
        stance = next.scenario.stance ?? stanceOf(next.scenario);
      if (stance) {
        placeWorkRig(next, stance, { actor: spot(actorId), target: spot(targetId), destination: spot(destination) });
        anchor = stance.inHand ? actorId : targetId;
        anchoredAt = spot(anchor);
      }
      const receiver = next.receiver && subjects.get(destination)?.instances[0]?.pivot;
      if (receiver) {
        copyBonePose(receiver.children[0], next.receiver.instances[0].model);
        next.receiver.instances[0].pivot.scale.copy(receiver.scale);
      }
      const show = () => {
        if (root !== mounted) return;
        mounted.visible = true;
        for (const id of hide) hidden.add(id);
        sync();
      };
      mounted.visible = false;
      scene.add(mounted);
      return compile(mounted).then(show, show);
    },
    // Who holds what.
    hold(next) {
      holding = { ...next };
      syncHeld();
    },
    // Puts a held object down where it is now.
    release(id) {
      const subject = subjects.get(id);
      if (!subject) throw Error('The released object is not in the scene.');
      if (rig?.grip && id === 'axe') releaseTool(rig, subject);
      else {
        placeParticipant(subject, nodeOf(id) ?? subject.instances[0]?.pivot);
        if (rig?.scenario.targetId === id) rig.target.visible = false;
      }
      delete holding[id];
      attachments.set(holding);
      hidden.delete(id);
      subject.root.visible = true;
    },
    // A subject's box as drawn now, inside the rig when the rig stands in for it. Null when the
    // rig draws it as part of another (a held tool).
    boundsOf(subject) {
      // A give is framed where everyone stands: following the walking rig makes the camera chase it.
      if (rig?.scenario?.profile === 'give' || !hidden.has(subject.def.id)) {
        const box = subject.bounds();
        return box.isEmpty() ? null : box;
      }
      let part = null;
      root?.traverse(node => {
        if (!part && node.userData.subjectId === subject.def.id) part = node;
      });
      const box = part && new THREE.Box3().setFromObject(part);
      return box && !box.isEmpty() && Number.isFinite(box.min.x) ? box : null;
    },
  };
}
