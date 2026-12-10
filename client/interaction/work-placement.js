import * as THREE from 'three';

// Places a fitted rig where its participants already are: at the actor if it holds the item, else at the
// target.
export function placeWorkRig(rig, { actor, target, destination, held = false }) {
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.root.updateMatrixWorld(true);
  const anchor = held ? actor : target,
    local = held ? rig.actor?.pivot : rig.target;
  if (!anchor || !local) return;
  const at = anchor.getWorldPosition(new THREE.Vector3());
  const other = rig.scenario.profile === 'give' ? destination : !held ? target : null;
  const from = actor?.getWorldPosition(new THREE.Vector3()),
    to = other?.getWorldPosition(new THREE.Vector3());
  const direction = actor?.getWorldDirection(new THREE.Vector3());
  const worldYaw =
    from && to && from.distanceTo(to) > 0.01
      ? Math.atan2(to.x - from.x, to.z - from.z)
      : direction
        ? Math.atan2(direction.x, direction.z)
        : 0;
  const facing = rig.actor?.pivot.getWorldDirection(new THREE.Vector3());
  const yaw = worldYaw - (facing ? Math.atan2(facing.x, facing.z) : 0);
  const offset = local.getWorldPosition(new THREE.Vector3()).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  rig.root.rotation.y = yaw;
  rig.root.position.copy(at).sub(offset);
  rig.root.updateMatrixWorld(true);
  if (destination && rig.placeDestination) {
    const spot = rig.root.worldToLocal(destination.getWorldPosition(new THREE.Vector3()));
    rig.placeDestination(spot.x, spot.z);
    if (rig.placeActor && from) {
      const start = rig.root.worldToLocal(from.clone());
      rig.placeActor(start.x, start.z);
    }
  }
  if (!held && rig.scenario.profile === 'kick' && from) {
    const start = rig.root.worldToLocal(from.clone()),
      end = rig.actor.pivot.position.clone();
    const pose = rig.pose,
      settle = rig.eventPhase * rig.duration * 0.8;
    rig.pose = time => {
      rig.actor.pivot.position.copy(end);
      pose(time);
      rig.actor.pivot.position.lerpVectors(start, end, THREE.MathUtils.smoothstep(time, 0, settle));
      rig.root.updateMatrixWorld(true);
    };
    rig.pose(0);
  }
}

// A seated receiver keeps the achieved pose when the giver's rig replaces its copy.
export function copyBonePose(source, target) {
  if (!source || !target) return;
  source.traverse(bone => {
    if (!bone.isBone) return;
    const other = target.getObjectByName(bone.name);
    if (other) {
      other.position.copy(bone.position);
      other.quaternion.copy(bone.quaternion);
      other.scale.copy(bone.scale);
    }
  });
  target.updateWorldMatrix(true, true);
}

// Turns a view along a pair's shared line, where one hides the other, to the nearest side view.
export function pairView(preferred, a, b) {
  const axis = Math.atan2(b.x - a.x, b.z - a.z);
  if (Math.abs(Math.sin(preferred - axis)) >= Math.SQRT1_2) return preferred;
  const angle = x => Math.atan2(Math.sin(x), Math.cos(x));
  const left = axis + Math.PI / 2,
    right = axis - Math.PI / 2;
  return preferred + [left, right].map(x => angle(x - preferred)).sort((x, y) => Math.abs(x) - Math.abs(y))[0];
}
