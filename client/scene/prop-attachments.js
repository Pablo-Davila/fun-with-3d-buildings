import * as THREE from 'three';

// Preserve the measured hand-relative grip when a fitted rig hands control back
// to the ordinary scene, including when the receiver becomes the next actor.
export function createPropAttachments({ itemNode, handNode, visibleItem = itemNode }) {
  const bindings = new Map();
  return {
    set(holding) {
      for (const id of bindings.keys()) if (!holding[id]) bindings.delete(id);
      for (const [id, owner] of Object.entries(holding)) {
        if (bindings.get(id)?.owner === owner) continue;
        const item = itemNode(id), hand = handNode(owner);
        if (!item || !hand) continue;
        item.updateWorldMatrix(true, false); hand.updateWorldMatrix(true, false);
        const local=hand.matrixWorld.clone().invert().multiply(item.matrixWorld);
        // A newly asserted holding state can start with a loose prop elsewhere in
        // the layout. Preserve measured grips, never a floating world-space gap.
        if(item.getWorldPosition(new THREE.Vector3()).distanceTo(hand.getWorldPosition(new THREE.Vector3()))>.3)
          local.setPosition(0,0,0);
        bindings.set(id, { owner, local });
      }
    },
    sync() {
      for (const [id, { owner, local }] of bindings) {
        const item = visibleItem(id), hand = handNode(owner);
        if (!item?.parent || !hand) continue;
        item.parent.updateWorldMatrix(true, false); hand.updateWorldMatrix(true, false);
        const matrix = item.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(local);
        matrix.decompose(item.position, item.quaternion, item.scale);
        item.updateWorldMatrix(false, true);
      }
    },
    clear() { bindings.clear(); },
  };
}
