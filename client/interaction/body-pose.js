/*
 * Posing a humanoid's body by hand, on top of its clip: where a fingertip is, how far the body sticks out, arms
 * wrapped round someone, leaning in, feet reaching the floor, and a clip mirrored to the other hand.
 */
import * as THREE from 'three';
import { RIGS } from '../stage/retarget.js';
import { bendArm, setWorldQuaternion } from '../stage/posture.js';

const V = () => new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);

// The end of the middle finger: one bone-length past this hand's last finger joint.
export function fingerTip(model, rig, side) {
  const names = RIGS[rig];
  if (!names) return null;
  const node = key => (names[key] ? model.getObjectByName(names[key]) : null);
  const hand = node(side + 'Hand');
  const joints = ['Proximal', 'Intermediate', 'Distal'];
  const chain =
    ['Middle', 'Index']
      .map(finger => joints.map(joint => node(side + finger + joint)).filter(Boolean))
      .find(bones => bones.length) ?? [];
  const tip = chain.at(-1);
  if (!tip) return hand?.getWorldPosition(new THREE.Vector3()) ?? null;
  const at = tip.getWorldPosition(new THREE.Vector3());
  const before = chain.at(-2) ?? hand;
  if (!before || before === tip) return at;
  const from = before.getWorldPosition(new THREE.Vector3());
  const along = at.clone().sub(from);
  if (along.lengthSq() > 1e-6) at.add(along);
  return at;
}

// How far `model` sticks out toward `toward`: the farthest of its chest, waist and toes. Measured on the
// surface, as the chest bone is inside the body.
export function frontReach(model, rigName, toward) {
  const names = RIGS[rigName];
  if (!names) return 0;
  const node = key => (names[key] ? model.getObjectByName(names[key]) : null);
  const place = key => node(key)?.getWorldPosition(new THREE.Vector3());
  const chest = place('upperChest'),
    hips = place('hips');
  const toes = [place('leftToes') ?? place('leftFoot'), place('rightToes') ?? place('rightFoot')].filter(Boolean);
  const origin = chest ?? hips ?? toes[0];
  if (!origin) return 0;
  const side = new THREE.Vector3().crossVectors(UP, toward).normalize();
  const band = { chest: -Infinity, waist: -Infinity, toes: -Infinity };
  const v = new THREE.Vector3();
  model.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) {
      v.fromBufferAttribute(pos, i);
      mesh.applyBoneTransform(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      if (!Number.isFinite(v.y)) continue;
      const d = toward.dot(v),
        lat = Math.abs(v.clone().sub(origin).dot(side));
      if (chest && Math.abs(v.y - chest.y) < 0.1 && lat < 0.18) band.chest = Math.max(band.chest, d);
      if (hips && Math.abs(v.y - hips.y) < 0.1 && lat < 0.2) band.waist = Math.max(band.waist, d);
      if (v.y < 0.1 && lat < 0.3) band.toes = Math.max(band.toes, d);
    }
  });
  const dot = p => (p ? toward.dot(p) : -Infinity);
  if (band.chest === -Infinity) band.chest = dot(chest);
  if (band.waist === -Infinity) band.waist = dot(hips);
  if (band.toes === -Infinity) band.toes = Math.max(...toes.map(dot), -Infinity);
  return Math.max(band.chest, band.waist, band.toes);
}

// Turns `from` toward `toward` by `radians`, and no farther than `toward` itself.
function turn(from, toward, radians) {
  const dir = toward.clone();
  if (dir.lengthSq() < 1e-8) return from.clone();
  dir.normalize();
  const axis = new THREE.Vector3().crossVectors(from, dir);
  if (axis.lengthSq() < 1e-8) return from.clone();
  const max = Math.acos(THREE.MathUtils.clamp(from.dot(dir), -1, 1));
  return from.clone().applyAxisAngle(axis.normalize(), Math.min(radians, max)).normalize();
}

// Arms hang, the shoulder and elbow each bend about 30°, then the forearm folds inward. Solved from the
// standing pose, so it fits any humanoid.
export function embrace(model, rig, other, phase) {
  const names = RIGS[rig];
  if (!names) return;
  const node = key => (names[key] ? model.getObjectByName(names[key]) : null);
  const hips = node('hips');
  const keys = ['leftUpperArm', 'leftLowerArm', 'rightUpperArm', 'rightLowerArm'];
  const bones = keys.map(node);
  if (!hips || bones.some(bone => !bone)) return;
  const hip = hips.getWorldPosition(new THREE.Vector3());
  const forward = other.clone().sub(hip);
  forward.y = 0;
  if (forward.lengthSq() < 1e-6) return;
  forward.normalize();
  const left = new THREE.Vector3().crossVectors(UP, forward).normalize();
  // Start from the pose before any solve: once the idle clip holds one frame the mixer stops writing these
  // bones, and a second solve would snap the arm up.
  for (const key of ['spine', 'neck', 'leftShoulder', 'rightShoulder', ...keys]) {
    const bone = node(key);
    if (!bone) continue;
    if (!bone.userData.hugRest) bone.userData.hugRest = bone.quaternion.clone();
    bone.quaternion.copy(bone.userData.hugRest);
  }
  model.updateMatrixWorld(true);
  const rest = bones.map(bone => bone.quaternion.clone());
  const restore = () => {
    bones.forEach((bone, i) => bone.quaternion.copy(rest[i]));
    model.updateMatrixWorld(true);
  };
  const DEG = Math.PI / 180;
  const solve = mode => {
    restore();
    for (const side of ['left', 'right']) {
      const sign = side === 'left' ? 1 : -1;
      const upper = node(side + 'UpperArm'),
        lower = node(side + 'LowerArm'),
        hand = node(side + 'Hand');
      if (!hand) continue;
      const shoulder = upper.getWorldPosition(new THREE.Vector3());
      const elbowNow = lower.getWorldPosition(new THREE.Vector3());
      const wristNow = hand.getWorldPosition(new THREE.Vector3());
      const a = shoulder.distanceTo(elbowNow),
        b = elbowNow.distanceTo(wristNow);
      // World directions, so the idle clip's own arm pose doesn't matter.
      const downDir = new THREE.Vector3(0, -1, 0);
      const restDir = turn(downDir, left.clone().multiplyScalar(sign), 12 * DEG);
      const upperDir = turn(restDir, forward, 30 * DEG);
      if (mode === 'down') {
        bendArm(
          upper,
          lower,
          hand,
          shoulder.clone().addScaledVector(restDir, (a + b) * 0.98),
          shoulder.clone().addScaledVector(left, sign),
        );
        continue;
      }
      const elbowAt = shoulder.clone().addScaledVector(upperDir, a);
      let forearmDir = upperDir;
      if (mode !== 'lift') forearmDir = turn(upperDir, forward, 30 * DEG);
      if (mode === 'fold') {
        // Across the body, toward the other figure, without dropping the hand.
        const inward = forward
          .clone()
          .addScaledVector(left, -0.9 * sign)
          .normalize();
        forearmDir = turn(forearmDir, inward, 45 * DEG);
      }
      const handAt = elbowAt.clone().addScaledVector(forearmDir, b);
      if (mode === 'fold') {
        const their = other.clone();
        their.y = handAt.y;
        const away = handAt.clone().sub(their);
        away.y = 0;
        if (away.length() < 0.2) {
          const y = handAt.y;
          handAt.copy(their).addScaledVector(away.lengthSq() > 1e-8 ? away.normalize() : forward.clone().negate(), 0.2);
          handAt.y = y;
          const reach = handAt.clone().sub(elbowAt);
          if (reach.length() > b * 0.98) handAt.copy(elbowAt).addScaledVector(reach.normalize(), b * 0.98);
        }
      }
      bendArm(upper, lower, hand, handAt, elbowAt);
    }
  };
  solve('down');
  const lowered = bones.map(bone => bone.quaternion.clone());
  solve('lift');
  const lifted = bones.map(bone => bone.quaternion.clone());
  solve('bend');
  const bent = bones.map(bone => bone.quaternion.clone());
  solve('fold');
  const folded = bones.map(bone => bone.quaternion.clone());
  restore();
  const p = Math.min(1, Math.max(0, phase));
  const step =
    p < 1 / 3
      ? [lowered, lifted, p / (1 / 3)]
      : p < 2 / 3
        ? [lifted, bent, (p - 1 / 3) / (1 / 3)]
        : [bent, folded, Math.min(1, (p - 2 / 3) / (1 / 3))];
  bones.forEach((bone, i) => bone.quaternion.copy(step[0][i]).slerp(step[1][i], step[2]));
  model.updateMatrixWorld(true);
  // The waist folds forward. The legs stay, and the chest tips toward the other figure.
  leanIn(node('spine'), forward, 20 * DEG * p);
}

// Leans the chest toward `forward` by `radians`, from the kept upright rotation: a later pose doesn't always
// reset the spine.
function leanIn(spine, forward, radians) {
  if (!spine) return;
  if (!spine.userData.waistRest) spine.userData.waistRest = spine.quaternion.clone();
  spine.quaternion.copy(spine.userData.waistRest);
  spine.updateWorldMatrix(true, false);
  if (radians <= 0) {
    spine.updateWorldMatrix(false, true);
    return;
  }
  const axis = new THREE.Vector3().crossVectors(UP, forward);
  if (axis.lengthSq() < 1e-8) return;
  const world = spine.getWorldQuaternion(new THREE.Quaternion());
  world.premultiply(new THREE.Quaternion().setFromAxisAngle(axis.normalize(), radians));
  setWorldQuaternion(spine, world);
}

// Two-bone leg IK: moves each ankle to `targetOf(ankle)`, keeping the knee's bend plane and the foot's
// rotation. A foot out of reach stays where the stretched leg ends, so a seat too high still fails its check.
export function reachGround(bone, targetOf) {
  for (const side of ['left', 'right']) {
    const upper = bone(side + 'UpperLeg'),
      lower = bone(side + 'LowerLeg'),
      foot = bone(side + 'Foot');
    // Only a plain chain: some rigs hang the foot off the root, where the mesh doesn't follow it.
    if (!upper || !lower || !foot || lower.parent !== upper || foot.parent !== lower) continue;
    const H = upper.getWorldPosition(V()),
      K = lower.getWorldPosition(V()),
      F = foot.getWorldPosition(V()),
      footRotation = foot.getWorldQuaternion(new THREE.Quaternion());
    const a = K.distanceTo(H),
      b = F.distanceTo(K),
      target = targetOf(F),
      toTarget = target.clone().sub(H);
    const d = THREE.MathUtils.clamp(toTarget.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.999),
      dir = toTarget.normalize();
    // The knee stays on the side it bends to in the clip.
    const bend = K.clone().sub(H),
      side_ = bend.clone().addScaledVector(dir, -bend.dot(dir));
    if (side_.lengthSq() < 1e-10) continue;
    side_.normalize();
    const cosA = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1),
      knee = H.clone()
        .addScaledVector(dir, a * cosA)
        .addScaledVector(side_, a * Math.sqrt(1 - cosA * cosA));
    const ankle = H.clone().addScaledVector(dir, d);
    const turn = (from, to, b_) =>
      setWorldQuaternion(
        b_,
        new THREE.Quaternion()
          .setFromUnitVectors(from.normalize(), to.normalize())
          .multiply(b_.getWorldQuaternion(new THREE.Quaternion())),
      );
    turn(K.clone().sub(H), knee.clone().sub(H), upper);
    const K2 = lower.getWorldPosition(V());
    turn(foot.getWorldPosition(V()).sub(K2), ankle.clone().sub(K2), lower);
    setWorldQuaternion(foot, footRotation);
  }
}

// The receiver's reach: the giver's left-handed clip, mirrored to the right hand. Each bone's turn from rest
// is reflected across the body (x → -x) before its twin takes it, so the spine and hips lean the mirrored way
// too. `scene`: the receiver's model at rest, which must be symmetric.
export function mirrorReach(clip, rig, scene) {
  const names = RIGS[rig],
    twin = new Map();
  for (const [canonical, name] of Object.entries(names)) {
    if (canonical.startsWith('left')) twin.set(name, names['right' + canonical.slice(4)]);
    if (canonical.startsWith('right')) twin.set(name, names['left' + canonical.slice(5)]);
  }
  scene.updateMatrixWorld(true);
  const nodes = [];
  scene.traverse(node => {
    if (node !== scene) nodes.push(node);
  });
  const byName = new Map(nodes.map(node => [node.name, node]));
  const other = node =>
    byName.get(twin.get(node.name) ?? node.name.replace(/Left|Right/, side => (side === 'Left' ? 'Right' : 'Left'))) ??
    node;
  const Q = () => new THREE.Quaternion();
  const world = (local, into) => {
    for (const node of nodes)
      into.set(node, (node.parent === scene ? Q() : into.get(node.parent).clone()).multiply(local.get(node)));
    return into;
  };
  const restLocal = new Map(nodes.map(node => [node, node.quaternion.clone()])),
    rest = world(restLocal, new Map());
  const turns = new Map(),
    moves = new Map();
  for (const track of clip.tracks) {
    const dot = track.name.indexOf('.'),
      node = byName.get(track.name.slice(0, dot)),
      property = track.name.slice(dot + 1);
    if (node && property === 'quaternion') turns.set(node, track.createInterpolant());
    else if (node && property === 'position') moves.set(node, track);
  }
  const times = [...new Set(clip.tracks.flatMap(track => [...track.times]))].sort((a, b) => a - b);
  const turned = [...turns.keys()].map(other),
    values = new Map(turned.map(node => [node, []]));
  for (const t of times) {
    const local = new Map(
      nodes.map(node => [node, turns.has(node) ? Q().fromArray(turns.get(node).evaluate(t)) : restLocal.get(node)]),
    );
    const posed = world(local, new Map()),
      mirrored = new Map();
    for (const node of nodes) {
      const from = other(node),
        turn = posed.get(from).clone().multiply(rest.get(from).clone().invert());
      turn.y = -turn.y;
      turn.z = -turn.z;
      mirrored.set(node, turn.multiply(rest.get(node)));
    }
    for (const node of turned) {
      const q = (node.parent === scene ? Q() : mirrored.get(node.parent).clone().invert()).multiply(mirrored.get(node)),
        list = values.get(node);
      if (list.length && q.dot(Q().fromArray(list, list.length - 4)) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      list.push(q.x, q.y, q.z, q.w);
    }
  }
  const tracks = turned.map(
    node => new THREE.QuaternionKeyframeTrack(node.name + '.quaternion', times, values.get(node)),
  );
  // Moves (the hips) are reflected across the body in the model's space.
  for (const [node, track] of moves) {
    const parent = node.parent.matrixWorld,
      back = parent.clone().invert(),
      out = [];
    for (let i = 0; i < track.values.length; i += 3) {
      const p = V().fromArray(track.values, i).applyMatrix4(parent);
      p.x = -p.x;
      out.push(...p.applyMatrix4(back).toArray());
    }
    tracks.push(new THREE.VectorKeyframeTrack(other(node).name + '.position', track.times.slice(), out));
  }
  return new THREE.AnimationClip('give', clip.duration, tracks);
}
