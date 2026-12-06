/*
 * Humanoid retargeting between skeleton conventions. Every rig is described by
 * its node names for the canonical (VRM humanoid) bones. A clip is converted by
 * expressing each bone's rotation as a world-space change from the source's rest
 * T-pose, turning that change into the target's facing, and re-applying it from
 * the target's own rest pose; hip motion is scaled by hip height. The approach
 * follows the three-vrm humanoidAnimation example (pixiv/three-vrm, MIT),
 * generalised from Mixamo→VRM to any pair of rigs.
 */
import * as THREE from 'three/webgpu';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'];
const JOINTS = finger => finger === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
// Builds left and right entries: map(side, Side, s, L) → { canonical: node name }.
const sided = map => ({ ...map('left', 'Left', 'l', 'L'), ...map('right', 'Right', 'r', 'R') });
const fingers = (side, name) => Object.fromEntries(FINGERS.flatMap(f => JOINTS(f).map((joint, i) => [side + f + joint, name(f, i)]).filter(([, n]) => n)));

// Node names as three.js stores them (PropertyBinding strips '.', ':' and '/').
export const RIGS = {
  mixamo: {
    hips: 'mixamorigHips', spine: 'mixamorigSpine', chest: 'mixamorigSpine1', upperChest: 'mixamorigSpine2', neck: 'mixamorigNeck', head: 'mixamorigHead',
    ...sided((c, S) => ({
      [c + 'Shoulder']: `mixamorig${S}Shoulder`, [c + 'UpperArm']: `mixamorig${S}Arm`, [c + 'LowerArm']: `mixamorig${S}ForeArm`, [c + 'Hand']: `mixamorig${S}Hand`,
      [c + 'UpperLeg']: `mixamorig${S}UpLeg`, [c + 'LowerLeg']: `mixamorig${S}Leg`, [c + 'Foot']: `mixamorig${S}Foot`, [c + 'Toes']: `mixamorig${S}ToeBase`,
      ...fingers(c, (f, i) => `mixamorig${S}Hand${f === 'Little' ? 'Pinky' : f}${i + 1}`),
    })),
  },
  ue: {
    hips: 'pelvis', spine: 'spine_01', chest: 'spine_02', upperChest: 'spine_03', neck: 'neck_01', head: 'Head',
    ...sided((c, S, s) => ({
      [c + 'Shoulder']: `clavicle_${s}`, [c + 'UpperArm']: `upperarm_${s}`, [c + 'LowerArm']: `lowerarm_${s}`, [c + 'Hand']: `hand_${s}`,
      [c + 'UpperLeg']: `thigh_${s}`, [c + 'LowerLeg']: `calf_${s}`, [c + 'Foot']: `foot_${s}`, [c + 'Toes']: `ball_${s}`,
      ...fingers(c, (f, i) => `${f === 'Little' ? 'pinky' : f.toLowerCase()}_0${i + 1}_${s}`),
    })),
  },
  quaternius: {
    hips: 'Hips', spine: 'Abdomen', chest: 'Torso', upperChest: 'Chest', neck: 'Neck', head: 'Head',
    ...sided((c, S, s, L) => ({
      [c + 'Shoulder']: `Shoulder${L}`, [c + 'UpperArm']: `UpperArm${L}`, [c + 'LowerArm']: `LowerArm${L}`, [c + 'Hand']: `Hand${L}`,
      [c + 'UpperLeg']: `UpperLeg${L}`, [c + 'LowerLeg']: `LowerLeg${L}`, [c + 'Foot']: `Foot${L}`,
      ...fingers(c, (f, i) => f === 'Thumb' ? (i ? `Thumb${i + 1}${L}` : null) : `${f === 'Little' ? 'Pinky' : f}${i + 2}${L}`),
    })),
  },
  // 3ds Max Biped (Microsoft Rocketbox), its Bip01/Bip02 prefix shortened to Bip when built.
  biped: {
    hips: 'Bip_Pelvis', spine: 'Bip_Spine', chest: 'Bip_Spine1', upperChest: 'Bip_Spine2', neck: 'Bip_Neck', head: 'Bip_Head',
    ...sided((c, S, s, L) => ({
      [c + 'Shoulder']: `Bip_${L}_Clavicle`, [c + 'UpperArm']: `Bip_${L}_UpperArm`, [c + 'LowerArm']: `Bip_${L}_Forearm`, [c + 'Hand']: `Bip_${L}_Hand`,
      [c + 'UpperLeg']: `Bip_${L}_Thigh`, [c + 'LowerLeg']: `Bip_${L}_Calf`, [c + 'Foot']: `Bip_${L}_Foot`, [c + 'Toes']: `Bip_${L}_Toe0`,
      ...fingers(c, (f, i) => `Bip_${L}_Finger${FINGERS.indexOf(f)}${i ? i : ''}`),
    })),
  },
};

/*
 * A rig in its rest pose, measured relative to its own root: each canonical
 * bone's node name, rest local and parent world rotations, the hips' parent
 * matrix and rest position, and `facing`, which turns the rig so its left side
 * points along +X (the model faces +Z).
 */
export function describeRig(gltf, rig, restClip) {
  const root = cloneSkinned(gltf.scene);
  const rest = restClip && gltf.animations.find(clip => clip.name === restClip);
  if (rest) { const mixer = new THREE.AnimationMixer(root); mixer.clipAction(rest).play(); mixer.update(0); }
  root.updateMatrixWorld(true);
  if (restClip === 'A-pose') straightenToTPose(root, RIGS[rig]);
  const rootInverse = root.matrixWorld.clone().invert();
  const relative = node => rootInverse.clone().multiply(node.matrixWorld);
  const quaternionOf = matrix => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(matrix));
  const bones = {};
  for (const [canonical, name] of Object.entries(RIGS[rig])) {
    const node = root.getObjectByName(name);
    if (!node) continue;
    bones[canonical] = { name, restLocal: node.quaternion.clone(), parentWorld: quaternionOf(relative(node.parent)) };
  }
  const hips = root.getObjectByName(RIGS[rig].hips);
  const position = name => new THREE.Vector3().setFromMatrixPosition(relative(root.getObjectByName(RIGS[rig][name])));
  return {
    bones, hipsParent: relative(hips.parent), hipsRest: position('hips'),
    facing: facingOf(position('leftUpperArm').sub(position('rightUpperArm'))),
  };
}

// A catalog subject's rig: its rest, `stance`, the share of a clip's standing leg spread it
// keeps, and `stride`, the share of a travelling clip's leg swing.
export function describeSubject(gltf, def) {
  return { ...describeRig(gltf, def.rig, def.rest), stance: def.stance ?? 1, stride: def.stride ?? 1 };
}

// The same description for a VRM, whose normalized bones rest at identity in a T-pose.
export function describeVrm(vrm) {
  const bones = {};
  const position = name => vrm.humanoid.getNormalizedBoneNode(name).getWorldPosition(new THREE.Vector3());
  vrm.scene.updateMatrixWorld(true);
  const sceneInverse = vrm.scene.matrixWorld.clone().invert();
  for (const canonical of Object.keys(RIGS.mixamo)) {
    const node = vrm.humanoid.getNormalizedBoneNode(canonical);
    if (node) bones[canonical] = { name: node.name, restLocal: new THREE.Quaternion(), parentWorld: new THREE.Quaternion() };
  }
  const local = name => position(name).applyMatrix4(sceneInverse);
  return {
    bones, hipsParent: new THREE.Matrix4(), hipsRest: new THREE.Vector3().fromArray(vrm.humanoid.normalizedRestPose.hips.position),
    facing: facingOf(local('leftUpperArm').sub(local('rightUpperArm'))),
  };
}

/*
 * A rig bound in an A-pose (arms hanging down, legs apart): turn each upper and lower
 * arm to point straight out sideways and each leg down, its foot brought most of the way in
 * under the hips: the rest the clips are measured from is a T-pose with the feet close, which
 * keeps a slender, long-legged figure's stance about as wide as other people's.
 */
function straightenToTPose(root, names) {
  const at = name => root.getObjectByName(names[name]).getWorldPosition(new THREE.Vector3());
  const left = at('leftUpperArm').sub(at('rightUpperArm')).setY(0).normalize();
  const q = new THREE.Quaternion(), parent = new THREE.Quaternion();
  for (const [side, out] of [['left', left], ['right', left.clone().negate()]]) {
    const hip = at(side + 'UpperLeg'), foot = at(side + 'Foot'), under = at('hips').setY(foot.y);
    const down = foot.lerp(under, .75).sub(hip).normalize();
    for (const [bone, child, to] of [['UpperArm', 'LowerArm', out], ['LowerArm', 'Hand', out], ['UpperLeg', 'LowerLeg', down], ['LowerLeg', 'Foot', down]]) {
      const node = root.getObjectByName(names[side + bone]);
      const along = at(side + child).sub(at(side + bone)).normalize();
      node.getWorldQuaternion(q).premultiply(new THREE.Quaternion().setFromUnitVectors(along, to));
      node.quaternion.copy(node.parent.getWorldQuaternion(parent).invert().multiply(q));
      node.updateMatrixWorld(true);
    }
  }
}

const facingOf = left => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(left.z, left.x));

// Turns every key of a leg's track by one rotation, so the leg's average direction (how far
// it stands out sideways, forward or back) is `keep` of its angle from straight down. The
// swing about that average (a walk's stride) is kept `swing` of. Only a standing leg narrows: a
// thigh that sits, kneels or kicks points well away from down on average and is left alone.
const DOWN = new THREE.Vector3(0, -1, 0), STANDING = Math.PI / 6;
function shapeLeg(values, keep, swing) {
  const q = new THREE.Quaternion(), mean = new THREE.Vector3();
  for (let i = 0; i < values.length; i += 4) mean.add(DOWN.clone().applyQuaternion(q.fromArray(values, i)));
  mean.normalize();
  if (mean.angleTo(DOWN) > STANDING) return;
  const kept = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(DOWN, mean), keep);
  const centre = DOWN.clone().applyQuaternion(kept), correction = new THREE.Quaternion().setFromUnitVectors(mean, centre);
  const d = new THREE.Vector3(), toward = new THREE.Quaternion();
  for (let i = 0; i < values.length; i += 4) {
    q.fromArray(values, i).premultiply(correction);
    // `swing` of the leg's turn away from its average direction (a shorter stride).
    if (swing < 1) {
      d.copy(DOWN).applyQuaternion(q);
      toward.setFromUnitVectors(d, centre).slerp(new THREE.Quaternion(), swing);
      q.premultiply(toward);
    }
    q.toArray(values, i);
  }
}

// `travelling`: the clip moves the subject along (a walk or run), so its stride is shortened.
export function retarget(clip, source, target, travelling = false) {
  const restWorld = {}, tracks = [];
  // Source facing → canonical → target facing.
  const turn = target.facing.clone().invert().multiply(source.facing), turnInverse = turn.clone().invert();
  const q = new THREE.Quaternion(), v = new THREE.Vector3();
  const hipsScale = target.hipsRest.y / source.hipsRest.y, hipsParentInverse = target.hipsParent.clone().invert();
  const byName = Object.fromEntries(Object.entries(source.bones).map(([canonical, bone]) => [bone.name, canonical]));
  for (const track of clip.tracks) {
    const [name, property] = track.name.split('.');
    const canonical = byName[name], from = source.bones[canonical], to = target.bones[canonical];
    if (!from || !to) continue;
    if (property === 'quaternion') {
      restWorld[canonical] ??= from.parentWorld.clone().multiply(from.restLocal).invert();
      const parentInverse = to.parentWorld.clone().invert();
      const swing = travelling ? target.stride ?? 1 : 1;
      const narrow = (target.stance < 1 || swing < 1) && (canonical === 'leftUpperLeg' || canonical === 'rightUpperLeg');
      const values = track.values.slice();
      // Change from rest in source world space, turned into the target's frame…
      for (let i = 0; i < values.length; i += 4) q.fromArray(values, i).premultiply(from.parentWorld).multiply(restWorld[canonical]).premultiply(turn).multiply(turnInverse).toArray(values, i);
      if (narrow) shapeLeg(values, target.stance ?? 1, swing);
      // …applied from the target bone's rest pose in its parent's space.
      for (let i = 0; i < values.length; i += 4) q.fromArray(values, i).premultiply(parentInverse).multiply(to.parentWorld).multiply(to.restLocal).toArray(values, i);
      tracks.push(new THREE.QuaternionKeyframeTrack(`${to.name}.quaternion`, track.times, values));
    } else if (property === 'position' && canonical === 'hips') {
      const values = track.values.slice();
      for (let i = 0; i < values.length; i += 3) {
        v.fromArray(values, i).applyMatrix4(source.hipsParent).sub(source.hipsRest).applyQuaternion(turn).multiplyScalar(hipsScale)
          .add(target.hipsRest).applyMatrix4(hipsParentInverse).toArray(values, i);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${to.name}.position`, track.times, values));
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}
