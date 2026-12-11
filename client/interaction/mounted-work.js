import * as THREE from 'three/webgpu';
import { describeSubject, gripFrame, RIGS } from '../stage/retarget.js';
import { createPropAttachments } from './prop-attachments.js';
import { createGrip, lyingPose } from './hold.js';
import { standing } from '../stage/facing.js';
import { canGo } from '../stage/movement.js';
import { bodyRadius } from '../stage/navigation.js';
import { placeWorkRig, stanceFor, copyBonePose } from './work-placement.js';

// Hands a prop back from a retired rig to its ordinary model, keeping its height and orientation.
export function placeObject(subject, node) {
  if (!subject || !node) return;
  setLying(subject, null);
  const point = subject.root.worldToLocal(node.getWorldPosition(node.position.clone()));
  const q = subject.root
    .getWorldQuaternion(node.quaternion.clone())
    .invert()
    .multiply(node.getWorldQuaternion(node.quaternion.clone()));
  subject.home.copy(point);
  subject.heading = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
  Object.assign(subject.state, { x: point.x, y: point.y, z: point.z, yaw: subject.heading, travel: 0 });
  subject.travelled = 0;
  subject.interaction = null;
  for (const instance of subject.instances) {
    instance.pivot.position.copy(point);
    instance.pivot.quaternion.copy(q);
  }
}

// Hands an actor back from a retired rig to its ordinary model, at the same place on the ground.
export function placeParticipant(subject, node) {
  if (!subject || !node) return;
  const point = node.getWorldPosition(node.position.clone()),
    direction = node.getWorldDirection(node.position.clone());
  placeOnGround(subject, point.x, point.z, Math.atan2(direction.x, direction.z));
}

function placeOnGround(subject, x, z, yaw) {
  setLying(subject, null);
  subject.home.set(x, 0, z);
  subject.heading = yaw;
  Object.assign(subject.state, { x, y: 0, z, yaw, travel: 0 });
  subject.travelled = 0;
  subject.interaction = null;
  for (const instance of subject.instances) instance.pivot.position.set(x, 0, z);
}

// The gap between a put-down object and whoever let go of it (metres).
const PUT_DOWN_GAP = 0.08;

// Lays each copy of a subject down as `pose` (hold.js lyingPose) has it, or with none, stands it as its model does.
function setLying(subject, pose) {
  for (const { model } of subject.instances) {
    if (!model || !(pose || model.userData.standing)) continue; // never laid down: as it stands
    const standing = (model.userData.standing ??= {
      position: model.position.clone(),
      quaternion: model.quaternion.clone(),
    });
    model.position.copy(standing.position);
    model.quaternion.copy(standing.quaternion);
    if (pose) {
      model.quaternion.premultiply(pose.turn);
      model.position.applyQuaternion(pose.turn).add(pose.shift);
    }
  }
}

/*
 * The fitted interaction rig on stage. It is mounted out of sight: those in it first go, as themselves, to where
 * it starts (`bring`). Then it stands in for the catalog models of its participants, which are `hidden`, and
 * `onBegin` is called. Also the props characters hold (`holding`).
 */
export function createMountedWork({ scene, subjects, compile, onBegin = () => {} }) {
  const hidden = new Set();
  let root = null,
    rig = null,
    anchor = null, // the subject whose place the rig took, and where that was
    anchoredAt = null,
    hide = [], // whom the rig will stand in for
    ready = false, // compiled
    holding = {},
    along = {}, // what the action needs in hand, carried on the way to it
    tick = () => {};
  const lying = new WeakMap(); // how each subject lies down (hold.js lyingPose), measured once
  const lieDown = subject =>
    lying.get(subject) ?? lying.set(subject, lyingPose(subject.instances[0].pivot)).get(subject);

  // The node that draws a subject now: its part of the rig, or its own first copy.
  function nodeOf(id) {
    if (hidden.has(id)) {
      if (id === rig?.scenario.actorId && rig.actor) return rig.actor.pivot;
      if (id === rig?.scenario.targetId && rig.target) return rig.target;
      if (id === rig?.scenario.tool) return rig.tool;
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
    gripOf,
  });
  // How someone holds what they use (its plan's `hold`), measured once for each way of holding a model.
  const grips = new Map(),
    frames = new Map();
  function gripOf(itemId, holderId) {
    const item = subjects.get(itemId),
      holder = subjects.get(holderId),
      how = item?.plan.hold;
    if (!how || !item.instances.length || !holder?.def.actions) return null;
    const key = itemId + ' ' + how;
    if (!grips.has(key)) grips.set(key, createGrip(item.instances[0].pivot, how));
    if (!frames.has(holderId)) frames.set(holderId, gripFrame(describeSubject(holder.gltf, holder.def)));
    const grip = grips.get(key);
    return {
      key,
      onGround: grip.onGround,
      local: hand =>
        grip.local(
          hand,
          frames.get(holderId),
          holder.size.y * (holder.plan.scale ?? 1),
          item.plan.scale ?? 1,
          holderOf(holderId).pivot.getWorldPosition(new THREE.Vector3()).y,
        ),
    };
  }
  function syncHeld() {
    attachments.set({ ...holding, ...along });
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
  const stanceOf = intent =>
    stanceFor(intent, at, {
      held: holding[intent.targetId] === intent.actorId,
      turns: id => subjects.has(id) && canGo(subjects.get(id)),
    });

  // The people and animals in the mounted rig, each with its parts there (several copies of one share a seat).
  function players() {
    if (!rig) return [];
    const { actorId, targetId, destination } = rig.scenario,
      parts = new Map();
    const add = (id, node) => {
      if (node && hide.includes(id) && subjects.get(id)?.def.clips) parts.set(id, [...(parts.get(id) ?? []), node]);
    };
    for (const one of rig.rigs ?? [rig]) add(one.scenario.actorId ?? actorId, one.actor?.pivot);
    if (!rig.rigs) add(targetId, rig.target);
    add(destination, rig.receiver?.instances[0].pivot);
    return [...parts];
  }
  // Where the rig has one of them ({ x, z, yaw }): the middle of its copies.
  function spotIn(nodes) {
    const sum = new THREE.Vector3(),
      at = new THREE.Vector3();
    for (const node of nodes) sum.add(node.getWorldPosition(at));
    const { x, z } = sum.divideScalar(nodes.length),
      direction = nodes[0].getWorldDirection(at);
    return { x, z, yaw: Math.atan2(direction.x, direction.z) };
  }
  // The rig takes over from the models it stands in for.
  function begin() {
    for (const [id] of players()) {
      const subject = subjects.get(id);
      if (subject.errand) placeParticipant(subject, subject.instances[0].pivot);
      subject.errand = null;
    }
    root.visible = true;
    for (const id of hide) hidden.add(id);
    along = {};
    onBegin();
    if (anchor) anchoredAt = spot(anchor); // its place may have changed with its plan; the rig stays
    sync();
  }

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
    for (const subject of subjects.values()) if (subject) subject.errand = null;
    if (!rig || !root.visible) return; // they never got to it
    const { actorId, targetId, destination } = rig.scenario;
    placeParticipant(subjects.get(actorId), rig.actor?.pivot);
    const target = hide.includes(targetId) ? subjects.get(targetId) : null;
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
    // Held, and carried along to the action.
    get carried() {
      return { ...holding, ...along };
    },
    // Compiled, or none is mounted.
    get ready() {
      return !root || ready;
    },
    // Runs each frame, before the rig is placed.
    setTick(fn) {
      tick = fn;
    },
    tick: dt => tick(dt),
    // Whether the mounted action has a part for a subject.
    plays: id => players().some(([other]) => other === id),
    // Where the mounted action has a subject, on its way there or not, or else where it stands.
    settledAt(id) {
      const [, nodes] = players().find(([other]) => other === id) ?? [];
      return nodes ? spotIn(nodes) : at(id);
    },
    // Mounts a fitted rig (null removes it) that will stand in for the models in `hide`. Resolves once it is
    // compiled; those models stay in view until `bring` has them there.
    mount(next, options = {}) {
      handBack();
      root?.removeFromParent();
      const mounted = (root = next?.root ?? null);
      rig = next ?? null;
      anchor = null;
      along = {};
      hide = options.hide ?? [];
      ready = false;
      hidden.clear();
      sync();
      if (!mounted) return Promise.resolve();
      const { actorId, targetId, destination } = next.scenario,
        stance = next.scenario.stance ?? stanceOf(next.scenario);
      if (stance) {
        placeWorkRig(next, stance, { actor: spot(actorId), target: spot(targetId), destination: spot(destination) });
        anchor = { actor: actorId, target: targetId, destination }[stance.meets];
        anchoredAt = spot(anchor);
      }
      const receiver = next.receiver && subjects.get(destination)?.instances[0]?.pivot;
      if (receiver) {
        copyBonePose(receiver.children[0], next.receiver.instances[0].model);
        next.receiver.instances[0].pivot.scale.copy(receiver.scale);
      }
      for (const id of [next.profile?.inHand && targetId, next.scenario.tool])
        if (id && hide.includes(id) && !holding[id]) along[id] = actorId;
      const compiled = () => {
        if (root === mounted) ready = true;
      };
      mounted.visible = false;
      scene.add(mounted);
      return compile(mounted).then(compiled, compiled);
    },
    // Sends everyone in the rig to where it starts, as they walk anywhere else (movement.js), and lets it take over
    // once they are there. Called each frame; returns whether it has.
    bring() {
      if (!root || root.visible) return true;
      if (!ready) return false;
      const going = players().filter(([id]) => canGo(subjects.get(id)));
      for (const [id, nodes] of going) subjects.get(id).errand = spotIn(nodes);
      const there = ([id]) => subjects.get(id).interaction?.kind === 'errand' && subjects.get(id).interaction.arrived;
      if (!going.every(there)) return false;
      begin();
      return true;
    },
    // Who holds what.
    hold(next) {
      for (const id of Object.keys(next)) if (subjects.get(id)) setLying(subjects.get(id), null);
      holding = { ...next };
      syncHeld();
    },
    // Puts a held object down at its holder's right side, along them: under the hand it could be inside what
    // they worked on. One held by one end lies on its side. Held by no one, it is put down where it is now.
    release(id) {
      const subject = subjects.get(id);
      if (!subject) throw Error('The released object is not in the scene.');
      const holderId = holding[id] ?? (id === rig?.scenario.tool ? rig.scenario.actorId : null),
        holder = subjects.get(holderId),
        by = holder && at(holderId),
        how = subject.plan.hold ?? (id === rig?.scenario.tool ? rig.scenario.hold : null);
      if (by) {
        setLying(subject, null);
        const pose = ['swing', 'down'].includes(how) && subject.instances.length ? lieDown(subject) : null,
          width = pose ? pose.width * (subject.plan.scale ?? 1) : subject.body.width,
          side = bodyRadius(holder) + width / 2 + PUT_DOWN_GAP;
        placeOnGround(subject, by.x - Math.cos(by.yaw) * side, by.z + Math.sin(by.yaw) * side, by.yaw);
        setLying(subject, pose);
      } else placeParticipant(subject, nodeOf(id) ?? subject.instances[0]?.pivot);
      if (rig?.scenario.targetId === id) rig.target.visible = false;
      if (rig?.scenario.tool === id) rig.tool.visible = false;
      delete holding[id];
      attachments.set(holding);
      hidden.delete(id);
      subject.root.visible = true;
    },
    // A subject's box as drawn now, inside the rig when the rig stands in for it. Null when the
    // rig draws it as part of another (a held tool).
    boundsOf(subject) {
      if (!hidden.has(subject.def.id)) {
        const box = subject.bounds();
        return box.isEmpty() ? null : box;
      }
      // Someone living is measured as they are outside it (subject.js), so the picture holds when it takes over.
      const [, nodes] = players().find(([id]) => id === subject.def.id) ?? [];
      if (nodes)
        return nodes.reduce((box, pivot) => box.union(subject.instanceBox({ pivot, grow: 1 })), new THREE.Box3());
      let part = null;
      root?.traverse(node => {
        if (!part && node.userData.subjectId === subject.def.id) part = node;
      });
      const box = part && new THREE.Box3().setFromObject(part);
      return box && !box.isEmpty() && Number.isFinite(box.min.x) ? box : null;
    },
  };
}
