import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId } from '../shared/catalog/index.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { interpret } from '../shared/interpret.js';
import { answersFor } from './fixtures/interactions.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { inferStanding } from '../client/interaction/hold.js';
import { Subject } from '../client/stage/subject.js';
import { RIGS } from '../client/stage/retarget.js';
import { loadModel } from './helpers/load-model.js';

const cache = new Map();
const get = file => {
  if (!cache.has(file)) cache.set(file, loadModel(file));
  return cache.get(file);
};
const choice = value => ({ choice: value });
const entity = (id, more = {}) => ({ id, count: 1, scale: 1, pace: 1, ...more });
const scene = (...ids) => ({ subjects: ids.map(id => (typeof id === 'string' ? entity(id) : id)) });
const answers = (action, target) => ({
  'farmer.work': choice(action),
  'farmer.work_target': choice(target),
  'farmer.work_support': choice('ground'),
});

async function play(action, target) {
  const subject = typeof target === 'string' ? entity(target) : target;
  const plan = compileWorkPlan(scene('farmer', subject), answers(action, subject.id));
  assert.equal(plan.status, 'ready', plan.reason);
  return prepareWork(plan.intent, get);
}

test('a kick puts the foot on a crate and then slides the crate', async () => {
  const rig = await play('kick', 'crate');
  try {
    assert.equal(rig.result.status, 'pass', `gap ${rig.result.gapM}`);
    rig.pose(rig.eventPhase * rig.duration);
    assert.ok(rig.foot().distanceTo(rig.contactPoint) <= rig.profile.gapLimit + 0.05);
    const before = rig.target.position.clone();
    rig.pose(rig.duration * 0.95);
    assert.ok(rig.target.position.distanceTo(before) > 0.4);
    assert.equal(rig.actor.pivot.position.y, 0);
  } finally {
    rig.dispose();
  }
});

test('a kick reaches a small object on the ground and declines one far above the foot', async () => {
  const low = await play('kick', 'apple');
  try {
    assert.equal(low.result.status, 'pass', `gap ${low.result.gapM}`);
    low.pose(low.eventPhase * low.duration);
    assert.ok(low.foot().distanceTo(low.contactPoint) <= low.profile.gapLimit);
  } finally {
    low.dispose();
  }

  const plan = compileWorkPlan(scene('farmer', 'apple', 'bookcase'), answers('kick', 'apple'));
  const high = await prepareWork({ ...plan.intent, pedestal: 'bookcase' }, get);
  try {
    assert.equal(high.result.status, 'pass', `gap ${high.result.gapM}`);
    const before = high.target.position.clone();
    high.pose(high.duration);
    assert.ok(
      high.target.position.distanceTo(before) < 0.05,
      'a kick that cannot reach does not send the object flying',
    );
  } finally {
    high.dispose();
  }
});

// Whatever the tool, the way it is held, the movement and the thing: the working end meets it, the tool is in the hand
// at its own size, and the body stays outside.
const USES = [
  ['water_plants', 'watering_can', 'upright', 'fern'],
  ['water_plants', 'teapot', 'upright', 'snake_plant'],
  ['water_plants', 'watering_can', 'upright', 'oak_tree'],
  ['mine', 'hammer', 'swing', 'treasure_chest'],
  ['mine', 'axe', 'swing', 'apple'],
  ['chop', 'frying_pan', 'swing', 'snowman'],
  ['chop', 'broom', 'swing', 'witch'],
  ['fix', 'wrench', 'swing', 'wooden_chair'],
  ['water_plants', 'broom', 'down', 'apple'],
  ['fix', 'drill', 'upright', 'cabinet'],
  ['look_around', 'magnifying_glass', 'upright', 'apple'],
  ['fix', 'none', 'swing', 'television'],
  ['plant_seeds', 'none', 'swing', 'cooking_pot'],
];
test('anything can be used on anything: the working end meets it, and the body stays outside', async () => {
  for (const actor of ['farmer', 'girl', 'ice_queen'])
    for (const [motion, tool, hold, target] of USES) {
      const at = `${actor} · ${motion} · ${tool} → ${target}`,
        form = Object.keys(byId.get(target).forms ?? {})[0];
      const plan = compileWorkPlan(scene(entity(actor, { scale: 0.9 }), entity(target, { form })), {
        [actor + '.work']: choice('use'),
        [actor + '.work_target']: choice(target),
        [actor + '.work_tool']: choice(tool),
        [actor + '.work_hold']: choice(hold),
        [actor + '.work_motion']: choice(motion),
      });
      assert.equal(plan.status, 'ready', at);
      assert.equal(plan.intent.tool, tool === 'none' ? undefined : tool, at);
      const rig = await prepareWork(plan.intent, get);
      try {
        rig.pose(rig.eventPhase * rig.duration);
        rig.root.updateMatrixWorld(true);
        const end = rig.effector(),
          gap = end.clone().sub(rig.contactPoint),
          hips = rig.bone('hips').getWorldPosition(new THREE.Vector3());
        assert.ok(Math.hypot(gap.x, gap.z) < 0.35, `${at}: ${gap.toArray()}`);
        assert.ok(gap.y > -0.1 && (hold === 'upright' || gap.y < 0.26), `${at}: ${gap.y} m over it`);
        assert.ok(hips.y > 0.2 && hips.distanceTo(rig.contactPoint) > 0.25, at + ': the body stays outside');
        if (tool !== 'none') {
          const box = new THREE.Box3().setFromObject(rig.tool, true);
          assert.ok(box.distanceToPoint(rig.palm()) < 0.04, at + ': it is in the hand');
          assert.ok(Math.abs(rig.tool.getWorldScale(new THREE.Vector3()).x - 1) < 1e-6, at + ': it keeps its size');
        }
        assert.equal(rig.prop.root.visible, false, 'the thing itself is drawn by the stage');
      } finally {
        rig.dispose();
      }
    }
});

test('a broom held to the ground stays on it all through the movement, whoever sweeps', async () => {
  for (const actorId of ['farmer', 'girl', 'king']) {
    const rig = await prepareWork(
      { profile: 'use', clip: 'water_plants', tool: 'broom', hold: 'down', actorId, targetId: 'crate' },
      get,
    );
    rig.root.position.set(3, 1.5, 2);
    for (let n = 0; n < 20; n++) {
      rig.pose((rig.duration * n) / 20);
      const low = new THREE.Box3().setFromObject(rig.tool, true).min.y - 1.5;
      assert.ok(low > -0.15 && low < 0.15, `${actorId}: ${low.toFixed(2)} m off the ground at ${n / 20}`);
    }
    rig.dispose();
  }
});

test('an object held as it stands points out what reaches farthest from its foot', async () => {
  for (const id of ['watering_can', 'teapot', 'jug', 'bottle', 'lantern', 'apple']) {
    const { out, tip, depth, near } = inferStanding(new Subject(byId.get(id), await get(byId.get(id).file)).template);
    assert.ok(out.y === 0 && depth > 0 && near <= 0, id);
    assert.ok(tip.dot(out) > 0, id + ': the tip is on the side it points out');
  }
});

test('a raised pickup still plays the kneel, and an object of any size can be picked up', async () => {
  const raised = compileWorkPlan(scene('farmer', 'apple', 'coffee_table'), {
    ...answers('pick_up', 'apple'),
    'farmer.work_support': choice('coffee_table'),
  });
  const kneel = await prepareWork(raised.intent, get);
  try {
    assert.equal(kneel.result.status, 'pass');
    assert.ok(kneel.actor.actions.pick_up.getEffectiveWeight() > 0.5);
    kneel.pose(kneel.eventPhase * kneel.duration);
    assert.equal(kneel.held, true);
  } finally {
    kneel.dispose();
  }

  for (const id of ['axe', 'lantern', 'dining_table']) {
    const work = compileWorkPlan(scene('farmer', id), answers('pick_up', id));
    assert.equal(work.status, 'ready');
    const rig = await prepareWork(work.intent, get);
    try {
      assert.equal(rig.result.status, 'pass', id);
      rig.pose(rig.duration);
      assert.equal(rig.held, true, id);
    } finally {
      rig.dispose();
    }
  }
});

test('whatever is picked up, the feet end on the ground and the object stays out of the body', async () => {
  for (const [actorId, targetId] of [
    ['farmer', 'axe'],
    ['princess', 'books'],
    ['king', 'treasure_chest'],
    ['explorer', 'ladder'],
    ['girl', 'refrigerator'],
  ]) {
    const name = `${actorId} and ${targetId}`;
    const rig = await prepareWork({ profile: 'grasp', actorId, targetId }, get);
    try {
      assert.equal(rig.result.status, 'pass', name);
      const at = bone => rig.bone(bone).getWorldPosition(new THREE.Vector3());
      for (const phase of [rig.eventPhase, 0.7, 0.999]) {
        rig.pose(phase * rig.duration);
        rig.root.updateMatrixWorld(true);
        assert.ok(Math.min(at('leftFoot').y, at('rightFoot').y) < 0.15, `${name}: a foot is on the ground`);
        // Seen by the object, whose box turns with it.
        const toObject = rig.target.matrixWorld.clone().invert(),
          box = new THREE.Box3();
        rig.target.traverse(mesh => {
          if (!mesh.isMesh) return;
          mesh.geometry.computeBoundingBox();
          box.union(mesh.geometry.boundingBox.clone().applyMatrix4(toObject.clone().multiply(mesh.matrixWorld)));
        });
        for (const bone of ['hips', 'spine', 'chest', 'neck', 'head'])
          assert.ok(!box.containsPoint(at(bone).applyMatrix4(toObject)), `${name}: the ${bone} is inside it`);
      }
    } finally {
      rig.dispose();
    }
  }
});

test('a push slides the object and a throw lets it leave the hand', async () => {
  const push = await play('push', 'crate');
  try {
    assert.equal(push.result.status, 'pass', `gap ${push.result.gapM}`);
    const before = push.target.position.clone();
    push.pose(push.duration * 0.95);
    assert.ok(push.target.position.distanceTo(before) > 0.2);
  } finally {
    push.dispose();
  }
  const thrown = await play('throw', 'apple');
  try {
    assert.equal(thrown.result.status, 'pass');
    thrown.pose(thrown.duration * 0.05);
    assert.equal(thrown.held, true);
    const hand = thrown.bone('rightHand').getWorldPosition(new THREE.Vector3());
    thrown.pose(thrown.duration);
    assert.ok(thrown.target.getWorldPosition(new THREE.Vector3()).distanceTo(hand) > 0.5);
  } finally {
    thrown.dispose();
  }
});

test('distance, height and direction change where the same action sends the object', async () => {
  const score = n => ({ type: 'score', score: n });
  const kick = extra => compileWorkPlan(scene('farmer', 'crate'), { ...answers('kick', 'crate'), ...extra });
  const near = await prepareWork(kick({ 'farmer.work_distance': score(0) }).intent, get);
  const far = await prepareWork(
    kick({ 'farmer.work_distance': score(3), 'farmer.work_bearing': choice('left') }).intent,
    get,
  );
  try {
    near.pose(0);
    const start = near.target.position.clone();
    near.pose(near.duration);
    const nearMoved = near.target.position.distanceTo(start);
    near.pose(near.duration);
    assert.ok(
      Math.abs(near.target.position.distanceTo(start) - nearMoved) < 0.02,
      'playing the same moment twice does not slide the crate again',
    );
    far.pose(0);
    const from = far.target.position.clone();
    far.pose(far.duration);
    const slide = far.target.position.clone().sub(from);
    assert.ok(slide.length() > nearMoved * 2, `far ${slide.length()} near ${nearMoved}`);
    assert.ok(Math.abs(slide.x) > Math.abs(slide.z), 'a leftward kick does not go forward');
  } finally {
    near.dispose();
    far.dispose();
  }
  const levelKick = await prepareWork(kick({}).intent, get);
  const highKick = await prepareWork(kick({ 'farmer.work_height': choice('high') }).intent, get);
  try {
    levelKick.pose(0);
    const ground = levelKick.target.position.y;
    const crest = rig => {
      rig.pose(rig.duration * (rig.eventPhase + 0.25));
      return rig.target.position.y;
    };
    const levelRise = crest(levelKick);
    assert.ok(levelRise > ground + 0.2, 'a normal kick rises');
    assert.ok(crest(highKick) > levelRise + 0.4, 'a high kick rises further');
    levelKick.pose(levelKick.duration);
    assert.ok(Math.abs(levelKick.target.position.y - ground) < 0.05, 'the kick comes back down');
  } finally {
    levelKick.dispose();
    highKick.dispose();
  }
  const fly = async height =>
    prepareWork(
      compileWorkPlan(scene('farmer', 'apple'), {
        ...answers('throw', 'apple'),
        ...(height ? { 'farmer.work_height': choice(height) } : {}),
      }).intent,
      get,
    );
  const level = await fly();
  const high = await fly('high');
  try {
    const crest = rig => {
      rig.pose(rig.eventPhase * rig.duration + 0.3);
      return rig.target.position.y;
    };
    assert.ok(crest(high) > crest(level) + 0.4);
  } finally {
    level.dispose();
    high.dispose();
  }
});

test('the kick and watering fixtures are ready plans', () => {
  for (const text of ['A farmer kicks a wooden crate.', 'A farmer waters a snake plant.']) {
    const answers = answersFor(text);
    const work = compileWorkPlan(interpret(answers), answers);
    assert.equal(work.status, 'ready', `${text} ${work.reason ?? ''}`);
  }
});

test('give, hug and open work on a person and on something that is not one', async () => {
  const given = await prepareWork(
    compileWorkPlan(scene('farmer', 'apple', 'witch'), {
      ...answers('give', 'apple'),
      'farmer.work_destination': choice('witch'),
    }).intent,
    get,
  );
  const boxed = await prepareWork(
    compileWorkPlan(scene('farmer', 'apple', 'crate'), {
      ...answers('give', 'apple'),
      'farmer.work_destination': choice('crate'),
    }).intent,
    get,
  );
  const hugged = await play('hug', 'casual_woman');
  const held = await play('hug', 'crate');
  const opened = await play('open', 'crate');
  const other = await play('open', 'dining_table');
  try {
    assert.equal(given.result.status, 'pass');
    given.pose(given.duration * 0.05);
    assert.equal(given.held, true);
    const start = given.target.getWorldPosition(new THREE.Vector3());
    const left = given.bone('leftHand').getWorldPosition(new THREE.Vector3());
    const right = given.bone('rightHand').getWorldPosition(new THREE.Vector3());
    assert.ok(start.distanceTo(left) < 0.25, 'the apple starts in the reaching hand');
    assert.ok(start.distanceTo(left) < start.distanceTo(right));
    const fingertip = given.bone('leftMiddleDistal');
    if (fingertip)
      assert.ok(
        start.distanceTo(fingertip.getWorldPosition(new THREE.Vector3())) < start.distanceTo(left),
        'the apple sits at the fingertips',
      );
    const towardGiver = () => {
      const who = given.receiver.instances[0],
        rigName = given.receiver.def.rig;
      const hip = who.model.getObjectByName(RIGS[rigName].hips).getWorldPosition(new THREE.Vector3());
      const hand = who.model.getObjectByName(RIGS[rigName].rightHand).getWorldPosition(new THREE.Vector3());
      const toward = given.actor.pivot
        .getWorldPosition(new THREE.Vector3())
        .sub(who.pivot.getWorldPosition(new THREE.Vector3()));
      toward.y = 0;
      return hand.sub(hip).dot(toward.normalize());
    };
    given.pose(0);
    const idleReach = towardGiver();
    given.pose(given.handoff);
    assert.ok(towardGiver() > idleReach + 0.15, 'the receiver sticks a hand out');
    const offered = given.receiver.instances[0].model
      .getObjectByName(RIGS[given.receiver.def.rig].rightHand)
      .getWorldPosition(new THREE.Vector3()).y;
    const leaving = given.target.getWorldPosition(new THREE.Vector3()).y;
    given.pose(given.duration);
    const landed = given.target.getWorldPosition(new THREE.Vector3()).y;
    given.pose((given.handoff + given.duration) / 2);
    const mid = given.target.getWorldPosition(new THREE.Vector3()).y;
    assert.ok(mid < Math.max(leaving, landed) + 0.05, 'the apple drops into the hand instead of rising');
    const apart = given.actor.pivot.position.distanceTo(given.receiver.instances[0].pivot.position);
    assert.ok(apart > 0.7 && apart < 1.5, "they are an arm's length apart");
    given.pose(given.duration);
    const bone = given.receiver.instances[0].model.getObjectByName(RIGS[given.receiver.def.rig].rightHand);
    const end = given.target.getWorldPosition(new THREE.Vector3());
    const wrist = bone.getWorldPosition(new THREE.Vector3());
    assert.ok(end.distanceTo(wrist) < 0.35);
    assert.ok(wrist.y < offered - 0.12, 'the receiver lowers the hand');
    assert.ok(
      end.distanceTo(wrist) < end.distanceTo(given.bone('leftHand').getWorldPosition(new THREE.Vector3())),
      'the apple stays with the receiver',
    );
    const receiverNames = RIGS[given.receiver.def.rig];
    const receiverFinger = ['rightMiddleDistal', 'rightMiddleIntermediate', 'rightMiddleProximal']
      .map(key => given.receiver.instances[0].model.getObjectByName(receiverNames[key]))
      .find(Boolean);
    assert.ok(
      end.distanceTo(receiverFinger.getWorldPosition(new THREE.Vector3())) < 0.1,
      "the apple sits on the receiver's fingertips",
    );
    assert.ok(end.distanceTo(start) > 0.25);
    assert.equal(given.actor.pivot.position.y, 0);
    boxed.pose(boxed.duration);
    const middle = boxed.receiver.instances[0].pivot.getWorldPosition(new THREE.Vector3());
    assert.ok(boxed.target.getWorldPosition(new THREE.Vector3()).distanceTo(middle) < 0.4);
    assert.equal(boxed.held, false);
    for (const rig of [hugged, held]) {
      assert.equal(rig.result.status, 'pass');
      assert.equal(rig.actor.pivot.position.y, 0);
      const arm = () => {
        const shoulder = rig.bone('rightUpperArm').getWorldPosition(new THREE.Vector3());
        const elbow = rig.bone('rightLowerArm').getWorldPosition(new THREE.Vector3());
        const hand = rig.bone('rightHand').getWorldPosition(new THREE.Vector3());
        const hip = rig.bone('hips').getWorldPosition(new THREE.Vector3());
        const upper = elbow.clone().sub(shoulder);
        const forearm = hand.clone().sub(elbow);
        const bend = THREE.MathUtils.radToDeg(
          Math.acos(THREE.MathUtils.clamp(upper.clone().normalize().dot(forearm.normalize()), -1, 1)),
        );
        return { shoulder, upper, bend, hand, hip };
      };
      const motion = rig.duration - 3;
      const leanOf = () => {
        const names = RIGS[rig.person.def.rig];
        const hip = rig.actor.model.getObjectByName(names.hips).getWorldPosition(new THREE.Vector3());
        const chest = rig.actor.model.getObjectByName(names.upperChest).getWorldPosition(new THREE.Vector3());
        const dir = chest.sub(hip);
        const to = rig.target.position.clone().sub(rig.actor.pivot.position);
        to.y = 0;
        return THREE.MathUtils.radToDeg(Math.atan2(dir.dot(to.normalize()), dir.y));
      };
      rig.pose(0);
      const hung = arm();
      const stood = leanOf();
      rig.pose(motion / 3);
      const lifted = arm();
      const shoulderTurn = THREE.MathUtils.radToDeg(hung.upper.angleTo(lifted.upper));
      assert.ok(shoulderTurn > 20 && shoulderTurn < 42, `the arm turns about 30° (${shoulderTurn.toFixed(0)}°)`);
      assert.ok(lifted.bend < 15, `the elbow stays straight while the arm turns (${lifted.bend.toFixed(0)}°)`);
      rig.pose((motion * 2) / 3);
      const bent = arm();
      assert.ok(bent.bend > 18 && bent.bend < 45, `the elbow bends about 30° (${bent.bend.toFixed(0)}°)`);
      rig.pose(motion);
      const folded = arm();
      const leaned = leanOf();
      const side = new THREE.Vector3().crossVectors(
        new THREE.Vector3(0, 1, 0),
        rig.target.position.clone().sub(rig.actor.pivot.position).setY(0).normalize(),
      );
      const inward = armPose => armPose.hand.clone().sub(armPose.shoulder).dot(side);
      assert.ok(folded.bend > bent.bend + 8, `the forearms fold inward (${folded.bend.toFixed(0)}°)`);
      assert.ok(inward(folded) > inward(bent) + 0.04, 'the hands come inward');
      assert.ok(folded.hand.y > folded.hip.y, 'the hands stay up');
      assert.ok(leaned - stood > 14 && leaned - stood < 28, `they lean in about 20° (${(leaned - stood).toFixed(0)}°)`);
      rig.pose(rig.duration * 0.5);
      const yaw = rig.target.rotation.y;
      const facing = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      const toward = rig.actor.pivot.position.clone().sub(rig.target.position);
      toward.y = 0;
      if (rig.prop.def.clips) assert.ok(facing.dot(toward.normalize()) > 0.8, 'one that can move turns to the hug');
      else assert.equal(yaw, 0, 'one that cannot stays as it stood');
      rig.pose(rig.duration - 0.05);
      const stayed = arm();
      assert.ok(Math.abs(stayed.bend - folded.bend) < 2, 'the arms stay folded before the replay');
      assert.ok(stayed.hand.y > stayed.hip.y, 'the hands stay up');
      assert.ok(Math.abs(leanOf() - leaned) < 4, 'they stay leaned in');
      if (RIGS[rig.prop.def.rig]?.hips && RIGS[rig.person.def.rig]?.upperChest) {
        rig.pose(0);
        const point = (model, rigName, key) =>
          model.getObjectByName(RIGS[rigName][key]).getWorldPosition(new THREE.Vector3());
        const flat = (a, b) => a.clone().setY(0).distanceTo(b.clone().setY(0));
        const chest = flat(
          point(rig.actor.model, rig.person.def.rig, 'upperChest'),
          point(rig.prop.instances[0].model, rig.prop.def.rig, 'upperChest'),
        );
        const toeKey = RIGS[rig.person.def.rig].leftToes ? 'leftToes' : 'leftFoot';
        const theirToe = RIGS[rig.prop.def.rig].leftToes ? 'leftToes' : 'leftFoot';
        const toes = flat(
          point(rig.actor.model, rig.person.def.rig, toeKey),
          point(rig.prop.instances[0].model, rig.prop.def.rig, theirToe),
        );
        const feet = rig.actor.pivot.position.distanceTo(rig.target.position);
        rig.pose(rig.duration);
        assert.ok(
          Math.abs(rig.actor.pivot.position.distanceTo(rig.target.position) - feet) < 0.02,
          'they stay where they are standing',
        );
        assert.ok(toes < chest, `the toes stick out past the chest (${toes.toFixed(2)} vs ${chest.toFixed(2)})`);
      }
    }
    for (const rig of [opened, other]) {
      assert.equal(rig.result.status, 'pass');
      const before = rig.target.position.clone();
      rig.pose(0);
      rig.pose(rig.duration);
      assert.ok(rig.target.position.distanceTo(before) < 0.02);
    }
  } finally {
    for (const rig of [given, boxed, hugged, held, opened, other]) rig.dispose();
  }
});

test('a person who is kicked or punched recoils; a crate does not', async () => {
  for (const action of ['kick', 'punch']) {
    const rig = await prepareWork(compileWorkPlan(scene('farmer', 'witch'), answers(action, 'witch')).intent, get);
    try {
      assert.equal(rig.result.status, 'pass', `${action} ${rig.result.reason ?? ''}`);
      const hit = rig.prop.instances[0].actions.hit;
      assert.ok(hit, action);
      rig.pose(0);
      assert.equal(hit.getEffectiveWeight(), 0);
      rig.pose(rig.duration * 0.5);
      assert.ok(hit.getEffectiveWeight() > 0.5);
      assert.ok(hit.time > 0);
    } finally {
      rig.dispose();
    }
  }
  const crate = await play('kick', 'crate');
  try {
    assert.equal(crate.prop.instances[0].actions.hit, undefined);
  } finally {
    crate.dispose();
  }
});

test('a kick of another loose prop meets it the same way', async () => {
  const rig = await play('kick', 'cabinet');
  try {
    assert.equal(rig.result.status, 'pass', `gap ${rig.result.gapM}`);
    rig.pose(rig.eventPhase * rig.duration);
    assert.ok(rig.foot().distanceTo(rig.contactPoint) <= rig.profile.gapLimit);
  } finally {
    rig.dispose();
  }
});
