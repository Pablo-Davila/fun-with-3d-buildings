import * as THREE from 'three';

// From the hand to the nearest part of the object: a long or big one's origin is far from where it is held.
function gapBetween(item, hand) {
  const at = hand.getWorldPosition(new THREE.Vector3()),
    box = new THREE.Box3().setFromObject(item);
  return box.isEmpty() ? item.getWorldPosition(new THREE.Vector3()).distanceTo(at) : box.distanceToPoint(at);
}

// Keeps a held object where it was in the hand when a fitted rig hands back to the ordinary scene.
export function createPropAttachments({ itemNode, handNode, visibleItem = itemNode }) {
  const bindings = new Map();
  return {
    set(holding) {
      for (const id of bindings.keys()) if (!holding[id]) bindings.delete(id);
      for (const [id, owner] of Object.entries(holding)) {
        if (bindings.get(id)?.owner === owner) continue;
        const item = itemNode(id),
          hand = handNode(owner);
        if (!item || !hand) continue;
        item.updateWorldMatrix(true, false);
        hand.updateWorldMatrix(true, false);
        const local = hand.matrixWorld.clone().invert().multiply(item.matrixWorld);
        // A newly asserted holding state can start with a loose prop elsewhere in
        // the layout. Preserve measured grips, never a floating world-space gap.
        if (gapBetween(item, hand) > 0.3) local.setPosition(0, 0, 0);
        bindings.set(id, { owner, local });
      }
    },
    sync() {
      for (const [id, { owner, local }] of bindings) {
        const item = visibleItem(id),
          hand = handNode(owner);
        if (!item?.parent || !hand) continue;
        item.parent.updateWorldMatrix(true, false);
        hand.updateWorldMatrix(true, false);
        const matrix = item.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(local);
        matrix.decompose(item.position, item.quaternion, item.scale);
        item.updateWorldMatrix(false, true);
      }
    },
    clear() {
      bindings.clear();
    },
  };
}
