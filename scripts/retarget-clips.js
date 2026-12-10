/*
 * Gives a rigged model another model's clips, baked onto its own bones (for models published without any,
 * such as the Rocketbox animals). Both must rest facing +Z, Y up. Each mapped bone turns as its source turns
 * away from rest; the rest keep their pose. The root also moves as the source's does, scaled by height.
 *
 * A bone mapped to [source bone, the bone it points at] is first aimed the same way, for parts whose rest
 * poses differ (a tail).
 */
import * as THREE from 'three';

const FPS = 30;

const worldQuaternion = node => node.getWorldQuaternion(new THREE.Quaternion());
const worldPosition = node => node.getWorldPosition(new THREE.Vector3());

/*
 * target, source: the models' root objects. bones: { targetBone: sourceBone or [sourceBone, the bone it
 * points at] }, the root first. Returns the baked clips.
 */
export function bakeClips(target, { scene: source, animations }, bones) {
  const find = (model, name) =>
    model.getObjectByName(name) ??
    (() => {
      throw new Error('retarget: no bone ' + name);
    })();
  const pairs = Object.entries(bones).map(([to, from]) => {
    const [name, toward] = [from].flat();
    return { t: find(target, to), s: find(source, name), toward: toward && find(source, toward) };
  });
  // Parents before children, so each bone's parent is posed before the bone is.
  const depth = node => (node.parent ? 1 + depth(node.parent) : 0);
  pairs.sort((a, b) => depth(a.t) - depth(b.t));
  const root = pairs.find(p => p.t.name === Object.keys(bones)[0]);

  target.updateMatrixWorld(true);
  source.updateMatrixWorld(true);
  // Aims those bones along their source before the rest pose is taken.
  for (const p of pairs) {
    const child = p.toward && p.t.children.find(c => c.isBone);
    if (!child) continue;
    const from = worldPosition(child).sub(worldPosition(p.t)).normalize(),
      to = worldPosition(p.toward).sub(worldPosition(p.s)).normalize();
    const world = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(worldQuaternion(p.t));
    p.t.quaternion.copy(p.t.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    p.t.updateMatrixWorld(true);
  }
  const rest = new Map();
  target.traverse(node => rest.set(node, { position: node.position.clone(), quaternion: node.quaternion.clone() }));
  for (const p of pairs) {
    p.from = worldQuaternion(p.s).invert(); // undoes the source's rest turn
    p.to = worldQuaternion(p.t); // the target's rest turn
  }
  const rootRest = { source: worldPosition(root.s), target: worldPosition(root.t) };
  const scale = rootRest.target.y / rootRest.source.y;

  const mixer = new THREE.AnimationMixer(source);
  const turn = new THREE.Quaternion(),
    parent = new THREE.Quaternion(),
    at = new THREE.Vector3();
  const baked = animations.map(clip => {
    mixer.stopAllAction();
    const action = mixer.clipAction(clip).play();
    const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
    const times = Float32Array.from({ length: frames }, (_, i) => (clip.duration * i) / (frames - 1));
    const rotations = pairs.map(() => new Float32Array(frames * 4)),
      positions = new Float32Array(frames * 3);
    times.forEach((time, i) => {
      action.time = time;
      mixer.update(0);
      source.updateMatrixWorld(true);
      for (const [node, { position, quaternion }] of rest) {
        node.position.copy(position);
        node.quaternion.copy(quaternion);
      }
      target.updateMatrixWorld(true);
      // The root first: it moves as the source's root does, scaled to the target's size.
      at.copy(worldPosition(root.s)).sub(rootRest.source).multiplyScalar(scale).add(rootRest.target);
      root.t.position.copy(root.t.parent.worldToLocal(at.clone()));
      pairs.forEach((p, k) => {
        turn.copy(worldQuaternion(p.s)).multiply(p.from).multiply(p.to);
        p.t.parent.getWorldQuaternion(parent);
        p.t.quaternion.copy(parent.invert().multiply(turn));
        p.t.updateMatrixWorld(true);
        p.t.quaternion.toArray(rotations[k], i * 4);
      });
      root.t.position.toArray(positions, i * 3);
    });
    mixer.uncacheClip(clip);
    return new THREE.AnimationClip(clip.name, clip.duration, [
      new THREE.VectorKeyframeTrack(root.t.name + '.position', times, positions),
      ...pairs.map((p, k) => new THREE.QuaternionKeyframeTrack(p.t.name + '.quaternion', times, rotations[k])),
    ]);
  });
  for (const [node, { position, quaternion }] of rest) {
    node.position.copy(position);
    node.quaternion.copy(quaternion);
  }
  target.updateMatrixWorld(true);
  return baked;
}
