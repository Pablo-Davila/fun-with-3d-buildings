import * as THREE from 'three';
import { byId } from '../../shared/catalog/index.js';
import { Subject } from '../stage/subject.js';
import { inferTrunk } from './contact-fit.js';

// A tree tipping over as one rigid piece, posed from its standing matrix each frame so repeats never add up. Worked out
// where it is now (its `frame`), and true wherever what holds it is moved to later.
export function createTreeFall(target, { actorPosition, duration = 1.4 } = {}) {
  if (!Number.isFinite(duration) || duration <= 0) throw Error('Fall duration must be positive.');
  target.updateWorldMatrix(true, true);
  const standing = target.matrixWorld.clone(),
    frame = target.parent?.matrixWorld.clone() ?? new THREE.Matrix4(),
    toOwn = frame.clone().invert(),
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
      toOwn.clone().multiply(world).decompose(target.position, target.quaternion, target.scale);
      target.updateWorldMatrix(true, true);
    };
    apply();
    // Raised so the canopy lies on the ground (flat in the rig), not through it.
    const raised = target.parent ? target.parent.matrixWorld.elements[13] - frame.elements[13] : 0,
      low = new THREE.Box3().setFromObject(target, true).min.y - raised;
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
  const def = byId.get(intent.targetId);
  return { target: def.forms ? def.forms[intent.form].file : def.file };
}

// Draws only the tree. Anyone it has to do with (`actorId`) stays on stage as they are; it falls away from them,
// as the rig is turned the way they face it.
export function createTreeStateRig(assets, intent) {
  const tree = new Subject(byId.get(intent.targetId), assets.target, [], intent.form),
    root = new THREE.Group();
  tree.addInstance();
  root.add(tree.root);
  const target = tree.instances[0].pivot;
  target.scale.setScalar(intent.targetScale);
  target.rotation.y = intent.stance?.turn ?? 0;
  root.updateMatrixWorld(true);
  const { center } = inferTrunk(target);
  const fall = createTreeFall(target, intent.actorId ? { actorPosition: center.clone().setZ(center.z - 1) } : {});
  return {
    root,
    target,
    targetId: intent.targetId,
    scenario: intent,
    duration: 1,
    fall,
    result: { status: 'pass', scope: 'Procedural tree posture, not contact, fracture or physics validation.' },
    pose() {
      root.updateMatrixWorld(true);
    },
    dispose() {
      tree.dispose();
    },
  };
}
