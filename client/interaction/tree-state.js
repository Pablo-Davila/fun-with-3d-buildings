import * as THREE from 'three';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { Subject } from '../stage/subject.js';
import { describeRig, describeSubject, retarget } from '../stage/retarget.js';
import { inferTrunk } from './contact-fit.js';

// A tree tipping over as one rigid piece, posed from its standing matrix each frame so repeats never add up.
export function createTreeFall(target, { actorPosition, duration = 1.4 } = {}) {
  if (!Number.isFinite(duration) || duration <= 0) throw Error('Fall duration must be positive.');
  target.updateWorldMatrix(true, true);
  const standing = target.matrixWorld.clone(),
    trunk = inferTrunk(target);
  const base = new THREE.Vector3(trunk.center.x, trunk.bottom, trunk.center.z);
  const direction = actorPosition ? base.clone().sub(actorPosition) : new THREE.Vector3(1, 0, 0);
  direction.y = 0;
  if (direction.lengthSq() < 1e-8) direction.set(1, 0, 0);
  direction.normalize();
  const axis = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
  let angle = 0,
    start = 0,
    goal = 0,
    elapsed = 0;
  function set(state) {
    if (!['standing', 'fallen'].includes(state)) throw Error('Unknown tree posture.');
    const next = state === 'fallen' ? Math.PI / 2 : 0;
    if (next === goal) return;
    start = angle;
    goal = next;
    elapsed = 0;
  }
  function tick(dt) {
    if (!Number.isFinite(dt) || dt < 0) return;
    elapsed = Math.min(duration, elapsed + dt);
    const t = elapsed / duration,
      ease = t * t * (3 - 2 * t);
    angle = start + (goal - start) * ease;
    const world = new THREE.Matrix4()
      .makeTranslation(...base.toArray())
      .multiply(new THREE.Matrix4().makeRotationAxis(axis, angle))
      .multiply(new THREE.Matrix4().makeTranslation(-base.x, -base.y, -base.z))
      .multiply(standing);
    const apply = () => {
      target.parent?.updateWorldMatrix(true, false);
      const local = target.parent ? target.parent.matrixWorld.clone().invert().multiply(world) : world;
      local.decompose(target.position, target.quaternion, target.scale);
      target.updateWorldMatrix(true, true);
    };
    apply();
    // Raised so the canopy lies on the ground (flat in the rig), not through it.
    const low = new THREE.Box3().setFromObject(target, true).min.y;
    if (low < 0) {
      world.elements[13] -= low;
      apply();
    }
  }
  return {
    set,
    tick,
    get angle() {
      return angle;
    },
    get done() {
      return Math.abs(angle - goal) < 1e-8;
    },
    get desired() {
      return goal ? 'fallen' : 'standing';
    },
    base,
    direction,
  };
}

export function treeStateFiles(intent) {
  const def = byId.get(intent.targetId),
    idle = HUMANOID_SOURCES[HUMANOID_ACTIONS.idle.from];
  return {
    target: def.forms ? def.forms[intent.form].file : def.file,
    ...(intent.actorId ? { actor: byId.get(intent.actorId).file, animations: idle.file } : {}),
  };
}

export function createTreeStateRig(assets, intent) {
  const tree = new Subject(byId.get(intent.targetId), assets.target, [], intent.form),
    root = new THREE.Group();
  tree.addInstance();
  root.add(tree.root);
  const target = tree.instances[0].pivot;
  target.scale.setScalar(intent.targetScale);
  target.rotation.y = intent.stance?.turn ?? 0;
  root.updateMatrixWorld(true);
  let person,
    actor,
    duration = 1;
  if (intent.actorId) {
    const def = byId.get(intent.actorId),
      spec = HUMANOID_ACTIONS.idle,
      source = HUMANOID_SOURCES[spec.from];
    const idle = retarget(
      assets.animations.animations.find(c => c.name === spec.clip),
      describeRig(assets.animations, source.rig, source.rest),
      describeSubject(assets.actor, def),
    );
    idle.name = 'idle';
    person = new Subject(def, assets.actor, [idle]);
    person.addInstance();
    actor = person.instances[0];
    actor.actions.idle.setEffectiveWeight(1);
    actor.pivot.scale.setScalar(intent.actorScale);
    const trunk = inferTrunk(target);
    actor.pivot.position.set(trunk.center.x, 0, trunk.center.z - trunk.radius - person.size.y * 0.4 - 0.5);
    root.add(person.root);
    duration = idle.duration;
  }
  root.updateMatrixWorld(true);
  const fall = createTreeFall(target, { actorPosition: actor?.pivot.getWorldPosition(new THREE.Vector3()) });
  return {
    root,
    target,
    targetId: intent.targetId,
    actor,
    scenario: intent,
    duration,
    fall,
    result: { status: 'pass', scope: 'Procedural tree posture, not contact, fracture or physics validation.' },
    pose(time) {
      actor?.mixer.setTime(time % duration);
      root.updateMatrixWorld(true);
    },
    dispose() {
      tree.dispose();
      person?.dispose();
    },
  };
}
