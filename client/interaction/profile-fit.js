import * as THREE from 'three';
import { byId, CONTACT_RIGS, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { actionOf, INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';
import { Subject } from '../stage/subject.js';
import { describeRig, describeSubject, gripFrame, retarget, RIGS } from '../stage/retarget.js';
import { bendArm, easeBack, setWorldQuaternion } from '../stage/posture.js';
import {
  createContactRig,
  placeContactRig,
  contactMetrics,
  placementPasses,
  sectionAt,
  solidMaterial,
} from './contact-fit.js';
import { holdInRig } from './hold.js';

const V = () => new THREE.Vector3(),
  UP = new THREE.Vector3(0, 1, 0);
// The end of the middle finger: one bone-length past this hand's last finger joint.
function fingerTip(model, rig, side) {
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
function frontReach(model, rigName, toward) {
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
function embrace(model, rig, other, phase) {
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
// The receiver's reach: the giver's left-handed clip, mirrored to the right hand. Each bone's turn from rest
// is reflected across the body (x → -x) before its twin takes it, so the spine and hips lean the mirrored way
// too. `scene`: the receiver's model at rest, which must be symmetric.
function mirrorReach(clip, rig, scene) {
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
// The broadest upward patch between 20% and 98% of the seat's height, which leaves out the top of a chair's
// back. If there is none (a stool), the top itself.
export function inferSeat(target, top = 0.98, floor = 0.2) {
  target.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(target, true),
    height = bounds.max.y - bounds.min.y,
    bins = new Map(),
    toLocal = target.matrixWorld.clone().invert();
  target.traverse(mesh => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      n = g.index?.count ?? g.attributes.position.count;
    const point = i => mesh.getVertexPosition(g.index ? g.index.getX(i) : i, V()).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      const a = point(i),
        b = point(i + 1),
        c = point(i + 2),
        normal = b.clone().sub(a).cross(c.clone().sub(a)),
        area = normal.length() / 2;
      if (area < 1e-10 || normal.normalize().y < 0.8) continue;
      const p = a.clone().add(b).add(c).divideScalar(3);
      if (p.y < bounds.min.y + height * floor || p.y > bounds.min.y + height * top) continue;
      const key = Math.round((p.y - bounds.min.y) / 0.02),
        bin = bins.get(key) ?? {
          area: 0,
          point: V(),
          left: Infinity,
          right: -Infinity,
          back: Infinity,
          front: -Infinity,
        };
      bin.area += area;
      bin.point.addScaledVector(p, area);
      bins.set(key, bin);
      // Its extent across the seat (x) and back to front (z), so several can share it.
      for (const corner of [a, b, c]) {
        const { x, z } = corner.clone().applyMatrix4(toLocal);
        bin.left = Math.min(bin.left, x);
        bin.right = Math.max(bin.right, x);
        bin.back = Math.min(bin.back, z);
        bin.front = Math.max(bin.front, z);
      }
    }
  });
  const best = [...bins.values()].sort((a, b) => b.area - a.area)[0];
  if ((!best || best.area < 0.005) && top < 1) return inferSeat(target, 1.01);
  if (!best || best.area < 0.005) throw Error('No broad upward seat patch found.');
  return {
    point: best.point.divideScalar(best.area),
    area: best.area,
    left: best.left,
    right: best.right,
    back: best.back,
    front: best.front,
  };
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

export function createProfileRig(assets, c) {
  if (!INTERACTION_PROFILES[c.profile]) throw Error('Unsupported interaction profile.');
  const profile = { ...INTERACTION_PROFILES[c.profile], action: actionOf(c) };
  if (c.profile === 'strike') {
    const contactRig = createContactRig(
      { farmer: assets.actor, tree: assets.target, tool: assets.tool, animations: assets.animations },
      {
        actorId: c.actorId,
        targetId: c.targetId,
        toolId: c.tool,
        toolScale: c.toolScale,
        form: c.form ?? 'summer',
      },
    );
    if (assets.idleAnimations) {
      const def = byId.get(c.actorId),
        spec = HUMANOID_ACTIONS.idle,
        source = HUMANOID_SOURCES[spec.from];
      const idle = retarget(
        assets.idleAnimations.animations.find(a => a.name === spec.clip),
        describeRig(assets.idleAnimations, source.rig, source.rest),
        describeSubject(assets.actor, def),
      );
      contactRig.actor.actions.idle = contactRig.actor.mixer.clipAction(idle).setEffectiveWeight(0).play();
    }
    return { ...contactRig, scenario: c, profile, contactRig };
  }
  const def = byId.get(c.actorId),
    spec = HUMANOID_ACTIONS[profile.action],
    source = HUMANOID_SOURCES[spec.from];
  let clip = retarget(
    assets.animations.animations.find(a => a.name === spec.clip),
    describeRig(assets.animations, source.rig, source.rest),
    describeSubject(assets.actor, def),
  );
  if (spec.bend) clip = easeBack(clip, assets.actor.scene, def.rig, spec.bend);
  clip.name = profile.action;
  // The second library has no standing idle, so that comes from the first.
  const idleFile = assets.idleAnimations ?? assets.animations;
  const idleSource = assets.idleAnimations ? HUMANOID_SOURCES[HUMANOID_ACTIONS.idle.from] : source;
  const idleClip = idleFile.animations.find(a => a.name === HUMANOID_ACTIONS.idle.clip);
  if (!idleClip) throw Error('The idle clip is missing for ' + c.profile + '.');
  const idle = retarget(
    idleClip,
    describeRig(idleFile, idleSource.rig, idleSource.rest),
    describeSubject(assets.actor, def),
  );
  idle.name = 'idle';
  const targetDef = byId.get(c.targetId);
  const personTarget = targetDef.actions === 'humanoid' && CONTACT_RIGS.includes(targetDef.rig);
  let borrowed = [];
  if ((c.profile === 'kick' || c.profile === 'punch') && personTarget) {
    const spec = HUMANOID_ACTIONS.hit,
      animSource = HUMANOID_SOURCES[spec.from];
    const sourceClip = assets.animations.animations.find(a => a.name === spec.clip);
    const hit = retarget(
      sourceClip,
      describeRig(assets.animations, animSource.rig, animSource.rest),
      describeSubject(assets.target, targetDef),
    );
    hit.name = 'hit';
    borrowed = [hit];
  }
  const person = new Subject(def, assets.actor, [clip, idle]),
    prop = new Subject(targetDef, assets.target, borrowed);
  person.addInstance();
  prop.addInstance();
  const actor = person.instances[0],
    target = prop.instances[0].pivot,
    root = new THREE.Group();
  actor.actions[profile.action].setEffectiveWeight(1);
  root.add(person.root, prop.root);
  if (profile.apart) prop.root.visible = false;
  let pedestal;
  if (c.pedestal) {
    pedestal = new Subject(byId.get(c.pedestal), assets.pedestal);
    pedestal.addInstance();
    root.add(pedestal.root);
  }
  const bone = k => actor.model.getObjectByName(RIGS[def.rig][k]);
  // Interact reaches with the left hand. The other reaches use the right.
  const offer = c.profile === 'give' ? 'left' : 'right';
  const palm = (side = rig.side ?? offer) => {
    if (c.profile === 'give') {
      const tip = fingerTip(actor.model, def.rig, 'left');
      if (tip) return tip;
    }
    return bone(side + 'Hand')
      .getWorldPosition(V())
      .lerp((bone(side + 'MiddleProximal') ?? bone(side + 'Hand')).getWorldPosition(V()), profile.palmBlend ?? 0.5);
  };
  const foot = () => bone('rightFoot').getWorldPosition(V());
  const hips = () =>
    bone('hips')
      .getWorldPosition(V())
      .addScaledVector(UP, -person.size.y * (c.actorScale ?? 1) * (profile.pelvisOffsetRatio ?? 0.06));
  // Seated feet reach the floor, or the seat's footrest (`footrest` in the catalog), whatever its height.
  const sole = () => person.size.y * actor.pivot.scale.y * (profile.soleOffsetRatio ?? 0),
    footrest = byId.get(c.targetId)?.footrest;
  const footTarget = foot => {
    const ground = root.getWorldPosition(V()).y;
    if (!footrest) return foot.clone().setY(ground + sole());
    const centre = target.getWorldPosition(V()),
      forward = new THREE.Vector3(0, 0, 1)
        .applyQuaternion(target.getWorldQuaternion(new THREE.Quaternion()))
        .setY(0)
        .normalize();
    const side = new THREE.Vector3().crossVectors(UP, forward),
      lateral = foot.clone().sub(centre).dot(side),
      s = target.scale.y;
    return centre
      .addScaledVector(forward, footrest.reach * s)
      .addScaledVector(side, lateral)
      .setY(ground + footrest.height * s + sole());
  };
  let beforeIK = [];
  const rawPose = time => {
    // Undo the last IK solve first: constant tracks may not rewrite a bone, and the leg would bend twice.
    for (const [joint, rotation] of beforeIK) joint.quaternion.copy(rotation);
    actor.mixer.setTime(Math.max(0, Math.min(clip.duration - 1e-6, time)));
    root.updateMatrixWorld(true);
    if (rig.onGround) rig.take(person.size.y * actor.pivot.scale.y, actor.pivot.getWorldPosition(V()).y);
    if (c.profile === 'support' && profile.footSupport === 'ground') {
      beforeIK = ['leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot']
        .map(name => bone(name))
        .filter(Boolean)
        .map(joint => [joint, joint.quaternion.clone()]);
      reachGround(bone, footTarget);
      root.updateMatrixWorld(true);
    }
  };
  const tool = assets.tool && new Subject(byId.get(c.tool), assets.tool);
  const inHand =
    tool &&
    holdInRig(tool, {
      hand: bone('rightHand'),
      frame: gripFrame(describeSubject(assets.actor, def)),
      how: c.hold,
      scale: c.toolScale,
    });
  const recoil = prop.instances[0].actions.hit;
  if (recoil) {
    recoil.setLoop(THREE.LoopOnce, 1);
    recoil.clampWhenFinished = true;
    recoil.setEffectiveWeight(0);
  }
  const rig = {
    root,
    actor,
    target,
    person,
    prop,
    pedestal,
    scenario: c,
    profile,
    duration: clip.duration,
    rawPose,
    palm,
    foot,
    hips,
    bone,
    pose: rawPose,
    footTarget,
    recoil,
    // A use plays its clip through, unless it is one made to repeat.
    once:
      ['kick', 'push', 'throw', 'give', 'punch', 'hug'].includes(c.profile) ||
      (c.profile === 'use' && !/_Loop$/.test(spec.clip)),
    ...inHand,
  };
  rig.effector = () =>
    inHand
      ? inHand.tip.getWorldPosition(V())
      : c.profile === 'kick'
        ? foot()
        : c.profile === 'support'
          ? hips()
          : palm();
  rig.dispose = () => {
    inHand?.tool.removeFromParent();
    tool?.dispose();
    person.dispose();
    prop.dispose();
    pedestal?.dispose();
  };
  return rig;
}

// Profiles that aim a limb at the object rather than grasp it or sit on it. Their fit always passes: the limb
// goes as near as the motion allows.
const REACHES = ['kick', 'use', 'push', 'throw', 'hug', 'open', 'give', 'punch'];

// The target's direction in the rig before anything moves it. The actor faces `yaw`; without a stance
// (work-placement.js), so does the target.
export const restYaw = c => (c.yaw ?? 0) + (c.stance?.turn ?? 0);

/*
 * Places the actor so its contact lands on the target (method 'fit') or beside it ('default', for
 * comparison), measures how well it lands (rig.result), and sets rig.pose(time), which plays the action and
 * moves the object with it.
 */
export function fitProfile(rig, method) {
  if (!['default', 'fit'].includes(method)) throw Error('Unknown profile placement method.');
  if (rig.contactRig) return fitStrike(rig, method);
  const c = rig.scenario;
  const actorScale = c.actorScale ?? 1,
    targetScale = c.targetScale ?? 1,
    yaw = c.yaw ?? 0;
  if (![actorScale, targetScale, yaw, c.x ?? 0, c.z ?? 0].every(Number.isFinite) || actorScale <= 0 || targetScale <= 0)
    throw Error('Transforms must be finite and scales positive.');
  rig.actor.pivot.position.set(0, 0, 0);
  rig.actor.pivot.rotation.set(0, 0, 0);
  rig.actor.pivot.scale.setScalar(actorScale);
  rig.actor.actions[rig.profile.action].setEffectiveWeight(1);
  rig.actor.actions.idle.setEffectiveWeight(0);
  rig.root.updateMatrixWorld(true);
  rig.take?.(rig.person.size.y * actorScale);
  rig.target.position.set(c.x ?? 0, rig.pedestal?.size.y ?? 0, c.z ?? 0);
  rig.target.rotation.set(0, restYaw(c), 0);
  rig.target.scale.setScalar(targetScale);
  if (rig.pedestal) {
    rig.pedestal.instances[0].pivot.position.set(c.x ?? 0, 0, c.z ?? 0);
    rig.pedestal.instances[0].pivot.rotation.y = yaw + (c.stance?.pedestalTurn ?? 0);
  }
  rig.rawPose(0);
  const initial = { p: rig.target.position.clone(), q: rig.target.quaternion.clone(), s: rig.target.scale.clone() };
  const resetProp = () => {
    rig.target.position.copy(initial.p);
    rig.target.quaternion.copy(initial.q);
    rig.target.scale.copy(initial.s);
  };
  rig.pose = time => {
    resetProp();
    rig.rawPose(time);
    rig.held = false;
  };
  const bounds = new THREE.Box3().setFromObject(rig.target, true);
  if (c.blocked) return decline(rig, bounds, c.blocked, resetProp);

  const contact =
    c.profile === 'grasp'
      ? graspContact(rig, bounds, yaw, actorScale)
      : c.profile === 'use'
        ? useContact(rig, bounds, yaw, actorScale)
        : REACHES.includes(c.profile)
          ? reachContact(rig, bounds, yaw)
          : seatContact(rig, actorScale, targetScale);
  if (contact.declined) return contact.declined;
  const { point, phase, back = 0 } = contact;
  const placed = placeActor(rig, method, { point, phase, yaw, back, resetProp });
  rig.result = measureFit(rig, { ...placed, point, phase, yaw, actorScale });

  const path = sendPath(rig, yaw);
  if (c.profile === 'kick' || c.profile === 'push' || c.profile === 'punch') addShove(rig, phase, path);
  if (c.profile === 'throw') addThrow(rig, phase, path, initial);
  if (c.profile === 'give') addGive(rig, phase, path);
  if (c.profile === 'open') addOpen(rig);
  if (c.profile === 'hug') addHug(rig);
  rig.pose(phase * rig.duration);
  return rig.result;
}

// A chop's rig (contact-fit.js): placed and measured by its own strike fitting.
function fitStrike(rig, method) {
  const c = rig.scenario;
  const placement = placeContactRig(rig.contactRig, method, {
    actorScale: c.actorScale ?? 1,
    treeScale: c.targetScale ?? 1,
    treeYaw: restYaw(c),
    ...(c.stance && { approach: c.yaw ?? 0 }),
    treeX: c.x ?? 0,
    treeZ: c.z ?? 0,
  });
  rig.pose = rig.contactRig.pose;
  rig.effector = () => rig.tip.getWorldPosition(V());
  rig.contactPoint = placement.contact;
  rig.eventPhase = placement.strike.time / rig.duration;
  rig.placement = placement;
  const m = contactMetrics(rig.contactRig, placement);
  return (rig.result = {
    status: placementPasses(m) ? 'pass' : 'fail',
    gapM: m.strikeError,
    cycleDepthM: m.maxCycleTipPenetration,
    groundErrorM: null,
    attachmentDriftM: null,
    eventPhase: rig.eventPhase,
    scope: 'Strike placement and penetration proxies only.',
  });
}

// An action that can't be done (c.blocked): the actor idles apart.
function decline(rig, bounds, reason, resetProp) {
  const c = rig.scenario;
  rig.actor.pivot.position.set((c.x ?? 0) - 2.5, 0, c.z ?? 0);
  rig.actor.actions[rig.profile.action].setEffectiveWeight(0);
  rig.actor.actions.idle.setEffectiveWeight(1);
  rig.pose = () => {
    resetProp();
    rig.rawPose(0);
    rig.held = false;
  };
  rig.pose();
  rig.contactPoint = c.profile === 'support' ? inferSeat(rig.target).point : bounds.getCenter(V());
  rig.eventPhase = 0;
  return (rig.result = {
    status: 'declined',
    reason,
    gapM: null,
    groundErrorM: null,
    attachmentDriftM: null,
    cycleDepthM: null,
    eventPhase: 0,
    scope: 'Explicit fixture-state feasibility policy; no target or ownership change.',
  });
}

/*
 * Moves the held object with the body, as posed now. One a hand closes round turns with the hand (`heldLocal`,
 * its place relative to it). One too deep for that (rig.bulk) stays upright at the palm's height, its near side
 * in front of the body, and never below where it rested.
 */
export function holdObject(rig, heldLocal) {
  const { target, bulk } = rig,
    pivot = rig.actor.pivot;
  rig.root.updateMatrixWorld(true);
  const world = new THREE.Matrix4();
  if (bulk) {
    const scale = pivot.scale.y,
      palm = pivot.worldToLocal(rig.palm());
    const at = new THREE.Vector3(palm.x, palm.y, palm.z + (bulk.depth - gripDepth(rig)) / scale).addScaledVector(
      bulk.origin,
      1 / scale,
    );
    at.y = Math.max(at.y, bulk.rest / scale);
    world.compose(at, bulk.turn, bulk.size.clone().divideScalar(scale)).premultiply(pivot.matrixWorld);
  } else world.multiplyMatrices(rig.bone('rightHand').matrixWorld, heldLocal);
  world
    .premultiply(target.parent.matrixWorld.clone().invert())
    .decompose(target.position, target.quaternion, target.scale);
  rig.root.updateMatrixWorld(true);
}

// The place relative to the hand of a loose object whose held point (rig.contactPoint, set while it rested at
// `rest`) meets the palm as posed now.
export function meetPalm(rig, rest) {
  rig.root.updateMatrixWorld(true);
  rig.target.position.copy(rig.target.parent.worldToLocal(rig.palm().sub(rig.contactPoint).add(rest)));
  rig.target.rotation.set(0, restYaw(rig.scenario), 0);
  rig.root.updateMatrixWorld(true);
  return rig.bone('rightHand').matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
}

// How far past an object's near side the palm goes, as posed now: as deep as a hand reaches, less (or short of
// it) where the body leans further forward than the hand.
const BODY = ['hips', 'spine', 'chest', 'neck', 'head', 'leftLowerLeg', 'rightLowerLeg'];
function gripDepth(rig) {
  const pivot = rig.actor.pivot,
    height = rig.person.size.y;
  const forward = point => pivot.worldToLocal(point).z;
  const front = Math.max(
    ...BODY.map(rig.bone)
      .filter(Boolean)
      .map(bone => forward(bone.getWorldPosition(V()))),
  );
  const clear = forward(rig.palm()) - front - height * rig.profile.bodyDepthRatio;
  return Math.min(height * rig.profile.gripDepthRatio, clear) * pivot.scale.y;
}

// How far an object's centre is behind its near side, seen from an actor facing `yaw`.
function nearDepth(bounds, yaw) {
  const center = bounds.getCenter(V()),
    forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
  let near = Infinity;
  for (const x of [bounds.min.x, bounds.max.x])
    for (const z of [bounds.min.z, bounds.max.z]) near = Math.min(near, forward.x * x + forward.z * z);
  return { center, forward, depth: forward.x * center.x + forward.z * center.z - near };
}

// A grasp: the moment the reaching palm, on its way down, is level with the object's centre. The palm goes to
// the centre, or to the near side of an object too deep for a hand to close round (rig.bulk, for holdObject).
function graspContact(rig, bounds, yaw, actorScale) {
  const { center: point, forward, depth } = nearDepth(bounds, yaw);
  let best;
  for (let n = 1; n < 120; n++) {
    const phase = n / 120;
    if (phase < rig.profile.phaseRange[0] || phase > rig.profile.phaseRange[1]) continue;
    rig.rawPose((rig.duration * (n - 1)) / 120);
    const previous = rig.palm();
    rig.rawPose(rig.duration * phase);
    const hand = rig.palm();
    if (hand.y >= previous.y || hand.z < 0.08) continue;
    const error = Math.abs(hand.y - point.y);
    if (!best || error < best.error) best = { phase, error };
  }
  if (!best) throw Error('No descending reach phase found.');
  rig.bulk = null;
  if (depth > rig.person.size.y * actorScale * rig.profile.gripDepthRatio) {
    const { position, quaternion, scale } = rig.target,
      unturn = new THREE.Quaternion().setFromAxisAngle(UP, -yaw);
    rig.bulk = {
      depth,
      origin: position.clone().sub(point).applyQuaternion(unturn), // from its centre, as the actor faces it
      turn: unturn.clone().multiply(quaternion),
      size: scale.clone(),
      rest: position.y,
    };
    rig.rawPose(rig.duration * best.phase);
    point.addScaledVector(forward, gripDepth(rig) - depth);
  }
  return { point, phase: best.phase };
}

// A reach aims the limb at the object's near face, at the moment the foot or palm is level with it and
// reaches farthest.
function reachContact(rig, bounds, yaw) {
  const c = rig.scenario;
  const sample = () => (c.profile === 'kick' ? rig.foot() : rig.palm());
  let best;
  for (let n = 1; n < 120; n++) {
    const phase = n / 120;
    rig.rawPose(rig.duration * phase);
    const reached = sample();
    const y = THREE.MathUtils.clamp(reached.y, bounds.min.y, bounds.max.y);
    const miss = Math.abs(reached.y - y);
    const hits = miss <= rig.profile.gapLimit;
    const better =
      !best ||
      (hits && (!best.hits || reached.z > best.z)) ||
      (!hits && !best.hits && (miss < best.miss || (miss === best.miss && reached.z > best.z)));
    if (better) best = { phase, y: reached.y, z: reached.z, miss, hits };
  }
  if (!best) best = { phase: 0.4, y: 1, z: 0.2, miss: 1, hits: false };
  const y = THREE.MathUtils.clamp(best.y, bounds.min.y, bounds.max.y);
  const { center, forward, depth } = nearDepth(bounds, yaw);
  return { point: center.setY(y).addScaledVector(forward, -depth), phase: best.phase };
}

// Where a use meets its target: what does the work (the tool's tip, or the palm) is level with it and as far out as it
// goes. Something held upright works from above too (pouring, shining), then over the middle. The body stays clear
// of the target (`back`, metres). `low`: how far it has yet to come down to touch.
function useContact(rig, bounds, yaw, actorScale) {
  const height = rig.person.size.y * actorScale,
    fromAbove = rig.scenario.hold === 'upright';
  const missAt = y => (y < bounds.min.y ? bounds.min.y - y : fromAbove ? 0 : Math.max(0, y - bounds.max.y));
  let best;
  for (let n = 1; n < 120; n++) {
    rig.rawPose((rig.duration * n) / 120);
    // Without a tool, whichever hand the movement reaches out with.
    for (const side of rig.tool ? ['right'] : ['right', 'left']) {
      const { y, z } = rig.tool ? rig.effector() : rig.palm(side),
        miss = missAt(y) <= rig.profile.gapLimit ? 0 : missAt(y);
      // Reaching out comes first: a hand by the hip is lower, but does nothing.
      const rank = [z > height * 0.15 ? 0 : 1, miss, -z],
        k = best ? rank.findIndex((value, i) => value !== best.rank[i]) : 0;
      if (!best || (k >= 0 && rank[k] < best.rank[k])) best = { phase: n / 120, y, z, side, rank };
    }
  }
  rig.side = best.side;
  const y = THREE.MathUtils.clamp(best.y, bounds.min.y, bounds.max.y),
    { near, point } = nearSurface(rig.target, bounds, yaw, y);
  const over = fromAbove && best.y > bounds.max.y;
  if (over) bounds.getCenter(point).setY(y);
  // The body leans and kneels with the clip: whatever of it is farthest forward must stay outside.
  rig.rawPose(rig.duration * best.phase);
  const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
  const front = Math.max(
    ...BODY.map(rig.bone)
      .filter(Boolean)
      .map(bone => bone.getWorldPosition(V()).z),
  );
  const toNear = best.z - (forward.dot(point) - near);
  rig.low = fromAbove ? 0 : Math.max(0, best.y - bounds.max.y);
  return { point, phase: best.phase, back: Math.max(0, front + height * rig.profile.bodyDepthRatio - toNear) };
}

// The target's surface toward an actor facing `yaw`, at height `y`: the point in front of them, and how far along
// `yaw` its nearest part is. Foliage is not surface: they go up to the trunk.
function nearSurface(target, bounds, yaw, y) {
  const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw),
    inset = (bounds.max.y - bounds.min.y) * 0.02,
    level = THREE.MathUtils.clamp(y, bounds.min.y + inset, bounds.max.y - inset);
  let section;
  try {
    section = sectionAt(target, level);
  } catch {
    const { center, depth } = nearDepth(bounds, yaw);
    return { near: forward.dot(center) - depth, point: center.addScaledVector(forward, -depth).setY(y) };
  }
  const near = Math.min(...section.points.map(p => forward.dot(p))),
    center = section.center.clone().setY(level),
    reach = section.radius + 1;
  const ray = new THREE.Raycaster(center.clone().addScaledVector(forward, -reach), forward, 0, reach);
  const hit = ray
    .intersectObject(target, true)
    .find(({ object, face }) => solidMaterial(object, face?.materialIndex))?.point;
  const point = hit ?? center.addScaledVector(forward, near - forward.dot(center));
  return { near, point: point.setY(y) };
}

// The point sat on. Several sitters each take an equal share of the width; a share too narrow declines.
function seatContact(rig, actorScale, targetScale) {
  const c = rig.scenario;
  const seat = inferSeat(rig.target);
  let point = seat.point;
  if (c.seatSlot?.count > 1) {
    const { index, count } = c.seatSlot,
      width = (seat.right - seat.left) * targetScale,
      share = width / count;
    if (share < rig.person.size.y * actorScale * rig.profile.sitterWidthRatio) {
      rig.contactPoint = point;
      rig.eventPhase = 0;
      rig.result = {
        status: 'declined',
        reason: 'seat_too_narrow',
        gapM: null,
        groundErrorM: null,
        attachmentDriftM: null,
        cycleDepthM: null,
        eventPhase: 0,
        scope: `${count} sitters need ${count} shares of the seat width; each share is narrower than a sitter.`,
      };
      return { declined: rig.result };
    }
    const across = new THREE.Vector3(1, 0, 0)
      .applyQuaternion(rig.target.getWorldQuaternion(new THREE.Quaternion()))
      .setY(0)
      .normalize();
    const from = rig.target.worldToLocal(point.clone()).x,
      to = seat.left + ((index + 0.5) * (seat.right - seat.left)) / count;
    point = point.clone().addScaledVector(across, (to - from) * targetScale);
  }
  return { point, phase: 0 };
}

// Turns the actor along `yaw` and moves it so the effector meets the contact point at the contact moment
// ('fit'; `back` metres short of it), or stands it 2.5 m off ('default'). A grasp that lands then holds the object.
function placeActor(rig, method, { point, phase, yaw, back, resetProp }) {
  const c = rig.scenario;
  rig.rawPose(rig.duration * phase);
  const rotated = rig.effector().clone().applyAxisAngle(UP, yaw);
  rig.actor.pivot.rotation.y = yaw;
  if (method === 'fit') {
    const position = point.clone().sub(rotated);
    position.addScaledVector(new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw), -back);
    if (c.profile !== 'support') position.y = 0;
    rig.actor.pivot.position.copy(position);
  } else rig.actor.pivot.position.set((c.x ?? 0) - 2.5, 0, c.z ?? 0);
  rig.rawPose(rig.duration * phase);
  const gap = rig.effector().distanceTo(point),
    hand = rig.bone('rightHand');
  const allowed = gap <= rig.profile.gapLimit;
  let heldLocal;
  if (c.profile === 'grasp' && allowed) {
    heldLocal = hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
    rig.pose = time => {
      resetProp();
      rig.rawPose(time);
      rig.held = time >= phase * rig.duration;
      if (rig.held) holdObject(rig, heldLocal);
    };
  }
  rig.contactPoint = point;
  rig.eventPhase = phase;
  return { gap, hand, heldLocal, allowed };
}

// How well the action lands over the whole clip: the largest contact gap, the feet's distance from the ground
// or their rest, a held object's slip, and whether a sitter's thighs run forward.
function measureFit(rig, { gap, hand, heldLocal, allowed, point, phase, yaw, actorScale }) {
  const c = rig.scenario;
  let maxGap = gap,
    groundError = 0,
    drift = 0,
    thighForward = 1,
    thighDown = 0;
  const facing = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
  const footOffset = rig.person.size.y * actorScale * rig.profile.soleOffsetRatio;
  for (let n = 0; n < 120; n++) {
    const time = (rig.duration * n) / 120;
    rig.pose(time);
    // Seated feet are measured against where they rest (the floor or the seat's footrest).
    const feet = ['leftFoot', 'rightFoot'].map(k => {
      const f = rig.bone(k).getWorldPosition(V());
      return c.profile === 'support' && rig.footTarget ? f.y - rig.footTarget(f).y : f.y - footOffset;
    });
    groundError = Math.max(
      groundError,
      c.profile === 'support' ? Math.max(...feet.map(Math.abs)) : Math.abs(Math.min(...feet)),
    );
    if (c.profile === 'support') {
      maxGap = Math.max(maxGap, rig.effector().distanceTo(point));
      // A thigh hanging straight down is a standing leg (a broken retarget), however well the rest lines up.
      for (const side of ['left', 'right']) {
        const thigh = rig
          .bone(side + 'LowerLeg')
          .getWorldPosition(V())
          .sub(rig.bone(side + 'UpperLeg').getWorldPosition(V()))
          .normalize();
        thighForward = Math.min(thighForward, thigh.dot(facing));
        thighDown = Math.max(thighDown, -thigh.y);
      }
    }
    if (rig.held && !rig.bulk) {
      const actual = hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
      drift = Math.max(
        drift,
        new THREE.Vector3()
          .setFromMatrixPosition(actual)
          .distanceTo(new THREE.Vector3().setFromMatrixPosition(heldLocal)),
      );
    }
  }
  // With a foot hung off the root, the bone checks above say nothing about what is drawn.
  const chained =
    c.profile !== 'support' ||
    ['left', 'right'].every(
      s =>
        rig.bone(s + 'Foot')?.parent === rig.bone(s + 'LowerLeg') &&
        rig.bone(s + 'LowerLeg')?.parent === rig.bone(s + 'UpperLeg'),
    );
  const legPose =
    c.profile !== 'support' ||
    (chained && thighForward >= (rig.profile.thighForwardMin ?? -1) && thighDown <= (rig.profile.thighDownMax ?? 1));
  const met = maxGap <= rig.profile.gapLimit && groundError <= rig.profile.groundLimit && drift <= 0.03 && legPose;
  return {
    status: met || REACHES.includes(c.profile) ? 'pass' : 'fail',
    reason: legPose ? null : chained ? 'leg_pose' : 'leg_rig',
    gapM: maxGap,
    groundErrorM: groundError,
    attachmentDriftM: c.profile === 'grasp' && allowed && !rig.bulk ? drift : null,
    cycleDepthM: null,
    eventPhase: phase,
    scope: 'Contact/attachment and ground proxies only. No full-interaction score.',
  };
}

// Where an object goes when sent: its direction, distance and rise. rig.placeDestination names a place.
function sendPath(rig, yaw) {
  const c = rig.scenario;
  const reach = Number.isFinite(c.reach) && c.reach > 0 ? c.reach : 1;
  const ordinary = c.profile === 'kick' ? 2.6 : c.profile === 'push' ? 2 : c.profile === 'punch' ? 0.8 : 2.5;
  let aim = null;
  rig.placeDestination = (x, z) => {
    aim = { x, z };
  };
  return {
    aim: () => aim,
    // Metres the object rises on its way.
    rise: ({ low: 0.12, level: 0.55, high: 1.8 }[c.height] ?? 0.55) * Math.max(0.55, Math.sqrt(reach)),
    // Metres from `from` to the named place, if there is one.
    toAim: from => (aim ? Math.hypot(aim.x - from.x, aim.z - from.z) : undefined),
    // Toward the named place, else forward or the way the text gives.
    heading(from) {
      if (aim) {
        const toward = new THREE.Vector3(aim.x - from.x, 0, aim.z - from.z);
        if (toward.lengthSq() > 1e-6) return toward.normalize();
      }
      const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, yaw);
      const turn =
        c.bearing === 'left' ? Math.PI / 2 : c.bearing === 'right' ? -Math.PI / 2 : c.bearing === 'back' ? Math.PI : 0;
      if (turn) dir.applyAxisAngle(UP, turn);
      return dir;
    },
    // A named place `full` metres off: far goes to it, a short action only starts that way.
    span: full =>
      !Number.isFinite(full)
        ? ordinary * reach
        : reach >= 2
          ? full * 0.92
          : reach >= 0.9
            ? full * 0.75
            : Math.min(full * 0.75, ordinary * reach),
  };
}

// A kick, push or punch slides the object while the limb is out.
function addShove(rig, phase, path) {
  const c = rig.scenario;
  const base = rig.pose,
    home = rig.target.position.clone(),
    shove = rig.result.gapM <= Math.max(rig.profile.gapLimit, 0.45),
    clipDuration = rig.duration;
  rig.pose = time => {
    base(time);
    rig.target.position.copy(home);
    const u = Math.min(
      1,
      Math.max(
        0,
        (time / clipDuration - (c.profile === 'kick' ? phase : 0.12)) /
          (c.profile === 'kick' ? Math.min(0.5, 1 - phase) : 0.5),
      ),
    );
    if (rig.recoil) {
      rig.recoil.setEffectiveWeight(u > 0 ? 1 : 0);
      rig.recoil.play();
      rig.prop.instances[0].mixer.setTime(
        Math.min(u * rig.recoil.getClip().duration, rig.recoil.getClip().duration - 1e-4),
      );
    }
    if (!shove) return;
    // Travel while the leg or the hands are out, not after the body has stood back up.
    rig.target.position.addScaledVector(path.heading(home), path.span(path.toAim(home)) * u);
    rig.target.position.y = home.y + Math.sin(u * Math.PI) * path.rise;
  };
}

// A throw holds the object in the hand until the release, then sends it along the path.
function addThrow(rig, phase, path, initial) {
  const hand = rig.bone('rightHand'),
    release = phase * rig.duration;
  rig.rawPose(Math.min(rig.duration * 0.15, Math.max(release, 1e-3)));
  rig.root.updateMatrixWorld(true);
  rig.target.position.copy(rig.target.parent.worldToLocal(hand.getWorldPosition(V())));
  rig.target.quaternion.identity();
  rig.root.updateMatrixWorld(true);
  const heldLocal = hand.matrixWorld.clone().invert().multiply(rig.target.matrixWorld);
  let releaseFrom = null;
  rig.pose = time => {
    rig.rawPose(Math.min(Math.max(time, 0), rig.duration - 1e-4));
    rig.root.updateMatrixWorld(true);
    if (time <= release) {
      const local = rig.target.parent.matrixWorld.clone().invert().multiply(hand.matrixWorld).multiply(heldLocal);
      local.decompose(rig.target.position, rig.target.quaternion, rig.target.scale);
      releaseFrom = rig.target.position.clone();
      rig.held = true;
      return;
    }
    const from = releaseFrom ?? rig.target.position;
    const u = Math.min(1, (time - release) / 0.6);
    rig.target.position.copy(from).addScaledVector(path.heading(from), path.span(path.toAim(from)) * u);
    rig.target.position.y = THREE.MathUtils.lerp(from.y, initial.p.y, u) + Math.sin(u * Math.PI) * path.rise;
    rig.held = u < 1;
  };
}

// The giver passes the object onto the open hand of the receiver (rig.receiver), an arm's length ahead, or to a
// spot there. Someone who can turns to the giver.
function addGive(rig, phase, path) {
  const c = rig.scenario,
    hand = rig.bone('leftHand'),
    giver = rig.actor.pivot,
    clipEnd = rig.duration - 1e-4;
  const release = Math.min(Math.max(phase * rig.duration, 0.2), rig.duration * 0.85);
  const holdAt = () => fingerTip(rig.actor.model, rig.person.def.rig, 'left') ?? hand.getWorldPosition(V());
  const receiver = rig.receiver,
    other = receiver?.instances[0];
  if (other) {
    const facing = new THREE.Vector3(0, 0, 1).applyAxisAngle(UP, giver.rotation.y);
    rig.rawPose(release);
    const reached = holdAt().sub(giver.getWorldPosition(V())).setY(0);
    const turn = c.stance?.destinationTurn ?? Math.PI;
    // The extended hand stops short of them: of a person's own hand, or of the near side of anything else.
    const short =
      receiver.def.actions === 'humanoid'
        ? 0.3
        : Math.max(0.3, (Math.abs(receiver.size.x * Math.sin(turn)) + Math.abs(receiver.size.z * Math.cos(turn))) / 2);
    const gap = THREE.MathUtils.clamp(reached.dot(facing), 0.45, 1.2) + short;
    other.pivot.position.copy(giver.position).addScaledVector(facing, gap);
    other.pivot.rotation.y = giver.rotation.y + turn;
  }
  rig.handoff = release;
  const receiveAt = () => {
    if (!other) return null;
    const tip = fingerTip(other.model, receiver.def.rig, 'right');
    if (tip) return tip;
    const name = RIGS[receiver.def.rig]?.rightHand;
    return ((name && other.model.getObjectByName(name)) || other.pivot).getWorldPosition(V());
  };
  let releaseFrom = null;
  rig.pose = time => {
    const shown = Math.min(Math.max(time, 0), clipEnd);
    rig.actor.mixer.setTime(shown);
    // The receiver reaches out too, and plays it through, so the hand lowers after the object arrives.
    if (other?.actions.give) {
      other.actions.give.setEffectiveWeight(1);
      other.actions.idle?.setEffectiveWeight(0);
      other.mixer.setTime(shown);
    }
    rig.root.updateMatrixWorld(true);
    if (time < release) {
      rig.target.position.copy(rig.target.parent.worldToLocal(holdAt()));
      rig.target.quaternion.identity();
      releaseFrom = rig.target.position.clone();
      rig.held = true;
      return;
    }
    const from = releaseFrom ?? rig.target.position,
      u = Math.min(1, (time - release) / 0.28),
      spot = receiveAt();
    rig.held = u < 1;
    // A short pass, then the object stays on the fingertips as the hand lowers.
    if (spot) {
      rig.target.position.lerpVectors(from, rig.target.parent.worldToLocal(spot), u);
      if (u < 1) rig.target.position.y -= Math.sin(u * Math.PI) * 0.08;
      return;
    }
    rig.target.position.copy(from).addScaledVector(path.heading(from), 0.35 * u);
    rig.target.position.y -= Math.sin(u * Math.PI) * 0.12;
  };
}

// An open plays the object's own toggle (a door or lid) over the action.
function addOpen(rig) {
  const toggle = rig.prop.instances[0]?.toggle,
    base = rig.pose;
  if (toggle)
    rig.pose = time => {
      base(time);
      toggle.time = Math.min(1, Math.max(0, time / rig.duration)) * toggle.openTime;
    };
}

// The two turn to each other, a small gap apart, and wrap their arms round; anything but a person is simply
// held close, and what can't move doesn't turn.
function addHug(rig) {
  const base = rig.pose;
  const otherPerson = rig.prop.def.actions === 'humanoid' && RIGS[rig.prop.def.rig] ? rig.prop.instances[0] : null;
  const span = 1.6,
    hold = 3;
  rig.duration = span + hold;
  const look = (who, at) => {
    who.rotation.y = Math.atan2(at.x - who.position.x, at.z - who.position.z);
  };
  // Measured once, while they stand apart: the gap between whichever parts stick out farthest (frontReach).
  let actorPlace = null,
    targetPlace = null;
  if (otherPerson) {
    base(0);
    const actorP = rig.actor.pivot,
      targetP = rig.target;
    const actorHome = actorP.position.clone(),
      targetHome = targetP.position.clone();
    const delta = new THREE.Vector3();
    actorP.position.copy(actorHome);
    targetP.position.copy(targetHome);
    look(actorP, targetP.position);
    look(targetP, actorP.position);
    rig.root.updateMatrixWorld(true);
    const facing = targetHome.clone().sub(actorHome);
    facing.y = 0;
    if (facing.lengthSq() > 1e-6) {
      const u = facing.normalize();
      const actorEdge = frontReach(rig.actor.model, rig.person.def.rig, u);
      const targetEdge = -frontReach(otherPerson.model, rig.prop.def.rig, u.clone().negate());
      const gap = targetEdge - actorEdge;
      const want = 0.1;
      delta.copy(u).multiplyScalar(gap - want);
    }
    actorPlace = actorHome.clone().add(delta);
    targetPlace = targetHome;
  }
  rig.pose = time => {
    base(time);
    const u = Math.min(1, Math.max(0, time) / span);
    const actorP = rig.actor.pivot,
      targetP = rig.target;
    if (otherPerson && actorPlace) {
      actorP.position.copy(actorPlace);
      targetP.position.copy(targetPlace);
    }
    look(actorP, targetP.position);
    if (rig.prop.def.clips) look(targetP, actorP.position);
    rig.root.updateMatrixWorld(true);
    embrace(rig.actor.model, rig.person.def.rig, targetP.getWorldPosition(new THREE.Vector3()), u);
    if (otherPerson) embrace(otherPerson.model, rig.prop.def.rig, actorP.getWorldPosition(new THREE.Vector3()), u);
  };
}

// Any model can receive; a person takes it in the hand.
export function createGiveRig(assets, intent) {
  const rig = createProfileRig(assets, { ...intent, profile: 'give' });
  if (assets.receiver && intent.destination) {
    const def = byId.get(intent.destination);
    const borrowed = [];
    const idleClip = assets.animations?.animations.find(a => a.name === HUMANOID_ACTIONS.idle.clip);
    const reachClip = assets.animations?.animations.find(a => a.name === HUMANOID_ACTIONS.give.clip);
    if (def.actions === 'humanoid' && def.rig && idleClip) {
      const source = HUMANOID_SOURCES[HUMANOID_ACTIONS.idle.from];
      const described = describeRig(assets.animations, source.rig, source.rest),
        target = describeSubject(assets.receiver, def);
      const idle = retarget(idleClip, described, target);
      idle.name = 'idle';
      borrowed.push(idle);
      if (reachClip) {
        const reach = mirrorReach(retarget(reachClip, described, target), def.rig, assets.receiver.scene);
        reach.name = 'give';
        borrowed.push(reach);
      }
    }
    const receiver = new Subject(def, assets.receiver, borrowed);
    receiver.addInstance();
    const standing = receiver.instances[0];
    standing.actions.idle?.setEffectiveWeight(1);
    standing.mixer.setTime(0);
    rig.root.add(receiver.root);
    rig.receiver = receiver;
    const dispose = rig.dispose;
    rig.dispose = () => {
      dispose();
      receiver.dispose();
    };
  }
  try {
    fitProfile(rig, 'fit');
    return rig;
  } catch (error) {
    rig.dispose();
    throw error;
  }
}
