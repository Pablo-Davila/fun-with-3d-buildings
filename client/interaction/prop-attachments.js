import * as THREE from 'three';

// From the hand to the nearest part of the object: a long or big one's origin is far from where it is held.
function gapBetween(item, hand) {
  const at = hand.getWorldPosition(new THREE.Vector3()),
    box = new THREE.Box3().setFromObject(item);
  return box.isEmpty() ? item.getWorldPosition(new THREE.Vector3()).distanceTo(at) : box.distanceToPoint(at);
}

/*
 * Keeps held objects in the hand. One that someone uses goes in it the way they use it: `gripOf(item, holder)` gives its
 * matrix in the hand (each frame, if `onGround`) and a key for that way of holding it, or null. Any other stays as it was in the hand when a
 * fitted rig hands back to the ordinary scene.
 */
export function createPropAttachments({ itemNode, handNode, visibleItem = itemNode, gripOf = () => null }) {
  const bindings = new Map();
  return {
    set(holding) {
      for (const id of bindings.keys()) if (!holding[id]) bindings.delete(id);
      for (const [id, owner] of Object.entries(holding)) {
        const grip = gripOf(id, owner),
          bound = bindings.get(id),
          hand = handNode(owner);
        // An object keeps its size in a hand that grows, as when its owner appears.
        const size = grip && hand?.getWorldScale(new THREE.Vector3()).x.toPrecision(4);
        if (bound?.owner === owner && (!grip || (bound.grip === grip.key && bound.size === size))) continue;
        const item = itemNode(id);
        if (!item || !hand) continue;
        item.updateWorldMatrix(true, false);
        hand.updateWorldMatrix(true, false);
        const local = grip ? grip.local(hand) : hand.matrixWorld.clone().invert().multiply(item.matrixWorld);
        // A newly asserted holding state can start with a loose prop elsewhere in
        // the layout. Preserve measured grips, never a floating world-space gap.
        if (!grip && gapBetween(item, hand) > 0.3) local.setPosition(0, 0, 0);
        bindings.set(id, { owner, local, grip: grip?.key, size, now: grip?.onGround && grip.local });
      }
    },
    sync() {
      for (const [id, { owner, local, now }] of bindings) {
        const item = visibleItem(id),
          hand = handNode(owner);
        if (!item?.parent || !hand) continue;
        item.parent.updateWorldMatrix(true, false);
        hand.updateWorldMatrix(true, false);
        const matrix = item.parent.matrixWorld
          .clone()
          .invert()
          .multiply(hand.matrixWorld)
          .multiply(now ? now(hand) : local);
        matrix.decompose(item.position, item.quaternion, item.scale);
        item.updateWorldMatrix(false, true);
      }
    },
    clear() {
      bindings.clear();
    },
  };
}
