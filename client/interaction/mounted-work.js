import * as THREE from 'three/webgpu';
import { placeParticipant, placeObject, releaseTool } from '../app/sentence-loop.js';
import { RIGS } from '../stage/retarget.js';
import { createPropAttachments } from './prop-attachments.js';
import { placeWorkRig, copyBonePose } from './work-placement.js';

/*
 * The fitted interaction rig on stage. While one is mounted it stands in for the catalog models
 * of its participants, which are `hidden`. Also the props characters hold (`holding`).
 */
export function createMountedWork({ scene, subjects, compile }) {
  const hidden = new Set();
  let root = null,
    anchor = null, // the subject whose place the rig takes
    rig = null,
    actorOffset = null,
    placed = false, // placed from its participants' own positions, so it no longer follows the anchor
    holding = {},
    tick = () => {};

  // The node that draws a subject now: its part of the rig, or its own first copy.
  function nodeOf(id) {
    if (hidden.has(id)) {
      if (id === rig?.scenario.actorId) return rig.actor?.pivot;
      if (id === rig?.scenario.targetId) return rig.target;
      if (id === rig?.scenario.destination) return rig.receiver?.instances[0]?.pivot ?? rig.destination;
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

  // Shows either the rig or the models it stands in for, the rig where its anchor (the seat sat on) would be.
  function sync() {
    for (const [id, subject] of subjects) if (subject?.root) subject.root.visible = !hidden.has(id);
    const at = anchor && subjects.get(anchor);
    if (!root || !at?.home || placed) return;
    // Standing fits keep their feet on the ground (the rig raises an object onto its own pedestal). Sitting
    // uses the seat's height, including what the seat itself rests on.
    const seated = rig?.scenario?.profile === 'support';
    root.position.set(at.state.x, (at.root?.position.y ?? 0) + (seated ? at.state.y : 0), at.state.z);
    root.rotation.y = at.state.yaw;
    if (actorOffset) root.position.sub(actorOffset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), root.rotation.y));
    const destination = rig?.scenario?.destination && subjects.get(rig.scenario.destination);
    if (destination?.home && rig.placeDestination) {
      root.updateMatrixWorld(true);
      const local = root.worldToLocal(new THREE.Vector3(destination.state.x, root.position.y, destination.state.z));
      rig.placeDestination(local.x, local.z);
    }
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
    mount(next, { hide = [], anchor: nextAnchor = null } = {}) {
      handBack();
      root?.removeFromParent();
      const own = id => next && subjects.get(id)?.instances[0]?.pivot;
      const actor = own(next?.scenario.actorId),
        target = own(next?.scenario.targetId),
        destination = own(next?.scenario.destination);
      const mounted = (root = next?.root ?? null);
      rig = next ?? null;
      anchor = nextAnchor;
      placed = false;
      const held = Boolean(next) && anchor === next.scenario.actorId;
      actorOffset = held ? next.actor.pivot.position.clone().setY(0) : null;
      hidden.clear();
      sync();
      if (!mounted) return Promise.resolve();
      if (next.actor?.pivot && actor && target) {
        placeWorkRig(next, { actor, target, destination, held });
        placed = true;
        if (next.receiver && destination) {
          copyBonePose(destination.children[0], next.receiver.instances[0].model);
          next.receiver.instances[0].pivot.scale.copy(destination.scale);
        }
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
