import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { byId } from '../shared/catalog/index.js';
import { interpret } from '../shared/interpret.js';
import { Subject } from '../client/stage/subject.js';
import { updateInteractions } from '../client/stage/movement.js';
import * as THREE from 'three';
import { continuingParticipants, layoutSubjects, rideAlong } from '../client/stage/layout.js';
import { loadModel } from './helpers/load-model.js';

const models = new Map(),
  choice = value => ({ choice: value, probabilities: { [value]: 1 } });
before(async () => {
  for (const id of ['fox', 'horse', 'oak_tree']) {
    const def = byId.get(id);
    models.set(id, await loadModel(def.file ?? (def.forms.summer ?? Object.values(def.forms)[0]).file));
  }
});
const plan = (tree = false, extra = {}) =>
  interpret({
    'fox.present': { noul: 1 },
    'horse.present': { noul: 1 },
    'fox.interaction': choice('approach'),
    'fox.target': choice('horse'),
    ...(tree ? { 'oak_tree.present': { noul: 1 }, 'oak_tree.depth': choice('back') } : {}),
    ...extra,
  });
function setup(initial = plan()) {
  const subjects = new Map(),
    stage = { pathLength: 6, circleRadius: 4 };
  let anchors;
  function apply(next, { pending = false, room = 16 } = {}) {
    anchors = continuingParticipants(subjects, next);
    for (const p of next.subjects) {
      if (!subjects.has(p.id)) {
        if (pending) continue;
        subjects.set(p.id, new Subject(byId.get(p.id), models.get(p.id)));
      }
      subjects.get(p.id).setPlan(p);
    }
    for (const [id, s] of subjects) s.leaving = !next.subjects.some(p => p.id === id);
    layoutSubjects(
      subjects,
      next.subjects.map(p => p.id),
      stage,
      { anchors, room },
    );
  }
  const tick = (frames = 1) => {
    for (let n = 0; n < frames; n++) {
      updateInteractions(subjects, 1 / 60, stage);
      for (const s of subjects.values()) s.update(1 / 60, n / 60, stage);
    }
  };
  apply(initial);
  tick(1800);
  return {
    subjects,
    stage,
    apply,
    tick,
    get anchors() {
      return anchors;
    },
    dispose() {
      for (const s of subjects.values()) s.dispose();
    },
  };
}
const pos = s => s.instances[0].pivot.position.clone();
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('background arrival, delayed asset load, repeated edits and removal preserve both real participants', () => {
  const world = setup(),
    { subjects } = world,
    fox = subjects.get('fox'),
    horse = subjects.get('horse');
  try {
    assert.ok(fox.interaction.arrived);
    const foxBefore = pos(fox),
      horseBefore = pos(horse),
      gap = horizontalDistance(foxBefore, horseBefore);
    const next = plan(true);
    world.apply(next, { pending: true });
    world.tick(10);
    assert.equal(subjects.has('oak_tree'), false);
    world.apply(next);
    world.tick(600);
    assert.ok(world.anchors.has('fox') && world.anchors.has('horse'));
    assert.ok(horizontalDistance(pos(fox), foxBefore) < 1e-6, 'completed fox stays in place');
    assert.ok(horizontalDistance(pos(horse), horseBefore) < 1e-6, 'tree cannot displace the horse');
    assert.ok(Math.abs(horizontalDistance(pos(fox), pos(horse)) - gap) < 1e-6);
    assert.ok(subjects.get('oak_tree').home.z < Math.min(fox.home.z, horse.home.z), 'tree is behind the pair');
    const arrival = fox.interaction;
    world.apply(next, { room: 5 });
    world.tick(300); // Reflow/room changes cannot split the pair either.
    world.apply(plan());
    world.tick(300);
    assert.equal(fox.interaction, arrival, 'no approach restart');
    assert.ok(horizontalDistance(pos(horse), horseBefore) < 1e-6);
    assert.ok(fox.state.clips['AnimalArmature|Idle'] > 0.99);
  } finally {
    world.dispose();
  }
});

test('an in-progress approach survives a new background object without moving its target', () => {
  const world = setup(),
    { subjects } = world,
    fox = subjects.get('fox'),
    horse = subjects.get('horse');
  try {
    fox.home.x = fox.state.x = -6;
    fox.instances[0].pivot.position.x = -6;
    fox.interaction = null;
    world.tick(1);
    assert.equal(fox.interaction.arrived, false);
    const target = pos(horse);
    world.apply(plan(true));
    world.tick(1800);
    assert.ok(fox.interaction.arrived);
    assert.ok(horizontalDistance(pos(horse), target) < 1e-6);
  } finally {
    world.dispose();
  }
});

test('strong target placement edits release the target; cancellation and removal release all anchors', () => {
  const world = setup(),
    horse = world.subjects.get('horse');
  try {
    const start = pos(horse);
    world.apply(plan(true, { 'horse.side': choice('left') }));
    assert.ok(!world.anchors.has('horse'));
    world.tick(300);
    assert.ok(horizontalDistance(pos(horse), start) > 0.1, 'explicit relocation is honored');
    world.apply(plan(true, { 'fox.interaction': choice('none') }));
    assert.equal(world.anchors.size, 0);
    assert.equal(horse.layoutPathLength, undefined);
    world.apply(plan(true, { 'horse.present': { noul: 0 } }));
    assert.equal(world.anchors.size, 0);
  } finally {
    world.dispose();
  }
});

test('low-confidence placement drift does not unlock participants, but rebinding does', () => {
  const world = setup();
  try {
    world.apply(
      plan(true, {
        'horse.side': {
          choice: 'unspecified',
          probabilities: { left: 0.01, center: 0.01, right: 0.04, unspecified: 0.94 },
        },
        'horse.depth': { choice: 'unspecified', probabilities: { front: 0.03, middle: 0.04, unspecified: 0.93 } },
      }),
    );
    assert.ok(world.anchors.has('horse'));
    const next = plan(true, { 'fox.target': choice('oak_tree') });
    world.apply(next);
    assert.equal(world.anchors.size, 0, 'old target is no longer pinned');
  } finally {
    world.dispose();
  }
});

test('background reflow keeps the existing travel loop while a target really walks', () => {
  const moving = plan(false, {
    'fox.interaction': choice('follow'),
    'horse.motion': choice('AnimalArmature|Walk'),
    'horse.travel': { noul: 1 },
    'horse.facing': choice('right'),
  });
  const a = setup(moving),
    b = setup(moving);
  try {
    const loop = a.stage.pathLength;
    a.apply(
      plan(true, {
        'fox.interaction': choice('follow'),
        'horse.motion': choice('AnimalArmature|Walk'),
        'horse.travel': { noul: 1 },
        'horse.facing': choice('right'),
      }),
    );
    assert.equal(a.subjects.get('horse').layoutPathLength, loop);
    assert.notEqual(a.stage.pathLength, loop, 'new tree expands the overall layout');
    a.tick(120);
    b.tick(120);
    assert.ok(
      horizontalDistance(pos(a.subjects.get('horse')), pos(b.subjects.get('horse'))) < 1e-6,
      'background cannot resize the horse path',
    );
  } finally {
    a.dispose();
    b.dispose();
  }
});

test('a subject on top of another rests on its top; one beside it stands at its front, turned toward it', async () => {
  for (const id of ['desk', 'laptop', 'wooden_chair'])
    if (!models.has(id)) models.set(id, await loadModel(byId.get(id).file));
  const pick = value => ({ choice: value, probabilities: { [value]: 1 } });
  const next = interpret({
    'desk.present': { noul: 1 },
    'laptop.present': { noul: 1 },
    'wooden_chair.present': { noul: 1 },
    'laptop.on': pick('desk'),
    'wooden_chair.by': pick('desk'),
    'wooden_chair.by_side': pick('front'),
    'laptop.facing': pick('wooden_chair'),
  });
  const subjects = new Map(
    next.subjects.map(p => {
      const s = new Subject(byId.get(p.id), models.get(p.id));
      s.setPlan(p);
      return [p.id, s];
    }),
  );
  layoutSubjects(
    subjects,
    next.subjects.map(p => p.id),
    { pathLength: 6, circleRadius: 4 },
  );
  const desk = subjects.get('desk'),
    laptop = subjects.get('laptop'),
    chair = subjects.get('wooden_chair');
  assert.ok(Math.abs(laptop.home.y - desk.footprint.height) < 0.02, 'the laptop sits at the desk top');
  assert.ok(horizontalDistance(laptop.home, desk.home) < desk.footprint.width / 2);
  const front = new desk.home.constructor(Math.sin(desk.heading), 0, Math.cos(desk.heading));
  const offset = chair.home.clone().sub(desk.home);
  assert.ok(offset.dot(front) > desk.footprint.depth / 2, 'the chair stands off the desk front');
  assert.ok(Math.cos(chair.heading - Math.atan2(-offset.x, -offset.z)) > 0.99, 'the chair turns toward the desk');
  assert.ok(
    Math.cos(laptop.heading - Math.atan2(chair.home.x - laptop.home.x, chair.home.z - laptop.home.z)) > 0.99,
    'the laptop faces the chair',
  );
  for (const s of subjects.values()) s.dispose();
});

test('things set on a sofa rest on its cushions, side by side, not on its back', async () => {
  for (const id of ['sofa', 'shiba', 'frog']) if (!models.has(id)) models.set(id, await loadModel(byId.get(id).file));
  const pick = value => ({ choice: value, probabilities: { [value]: 1 } });
  const next = interpret({
    'sofa.present': { noul: 1 },
    'shiba.present': { noul: 1 },
    'frog.present': { noul: 1 },
    'shiba.on': pick('sofa'),
    'frog.on': pick('sofa'),
  });
  const subjects = new Map(
    next.subjects.map(p => {
      const s = new Subject(byId.get(p.id), models.get(p.id));
      s.setPlan(p);
      return [p.id, s];
    }),
  );
  layoutSubjects(
    subjects,
    next.subjects.map(p => p.id),
    { pathLength: 6, circleRadius: 4 },
  );
  const sofa = subjects.get('sofa'),
    cat = subjects.get('shiba'),
    dog = subjects.get('frog');
  for (const pet of [cat, dog])
    assert.ok(pet.home.y > 0.25 && pet.home.y < sofa.footprint.height * 0.6, `${pet.def.id} rests on the cushions`);
  assert.ok(horizontalDistance(cat.home, dog.home) > 0.5, 'they share the seat side by side');
  for (const s of subjects.values()) s.dispose();
});

test('several beside the same side of a model stand one after another, not in one spot', async () => {
  for (const id of ['plain_chair', 'farmer', 'witch'])
    if (!models.has(id)) models.set(id, await loadModel(byId.get(id).file));
  const pick = value => ({ choice: value, probabilities: { [value]: 1 } });
  const next = interpret({
    'plain_chair.present': { noul: 1 },
    'farmer.present': { noul: 1 },
    'witch.present': { noul: 1 },
    'farmer.by': pick('plain_chair'),
    'farmer.by_side': pick('right'),
    'witch.by': pick('plain_chair'),
    'witch.by_side': pick('right'),
  });
  const subjects = new Map(
    next.subjects.map(p => {
      const s = new Subject(byId.get(p.id), models.get(p.id));
      s.setPlan(p);
      return [p.id, s];
    }),
  );
  layoutSubjects(
    subjects,
    next.subjects.map(p => p.id),
    { pathLength: 6, circleRadius: 4 },
  );
  const chair = subjects.get('plain_chair'),
    farmer = subjects.get('farmer'),
    witch = subjects.get('witch');
  assert.ok(horizontalDistance(farmer.home, witch.home) > 0.3, 'they do not stand in one spot');
  for (const s of [farmer, witch])
    assert.ok(horizontalDistance(s.home, chair.home) > chair.footprint.width / 2, 'beside the chair, not on it');
  for (const s of subjects.values()) s.dispose();
});

test('a sailor stands on the deck of a sailboat, not up the mast', async () => {
  for (const id of ['sailboat', 'farmer']) if (!models.has(id)) models.set(id, await loadModel(byId.get(id).file));
  const pick = value => ({ choice: value, probabilities: { [value]: 1 } });
  const next = interpret({
    'sailboat.present': { noul: 1 },
    'farmer.present': { noul: 1 },
    'farmer.on': pick('sailboat'),
    'farmer.travel': { noul: 1 },
    'sailboat.travel': { noul: 1 },
  });
  const subjects = new Map(
    next.subjects.map(p => {
      const s = new Subject(byId.get(p.id), models.get(p.id));
      s.setPlan(p);
      return [p.id, s];
    }),
  );
  layoutSubjects(
    subjects,
    next.subjects.map(p => p.id),
    { pathLength: 6, circleRadius: 4 },
  );
  const boat = subjects.get('sailboat'),
    farmer = subjects.get('farmer');
  assert.ok(farmer.home.y > 0.15 && farmer.home.y < 1.2, 'his feet are on the deck');
  const at = farmer.home
    .clone()
    .sub(boat.home)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -boat.heading);
  assert.ok(Math.abs(at.x) < boat.size.x / 2 && Math.abs(at.z) < boat.size.z / 2, 'within the hull');
  assert.ok(farmer.aboard && farmer.aboard.y < 1.2);
  for (const s of subjects.values()) s.dispose();
});

test('a person in a car stands on the roof', async () => {
  for (const id of ['sports_car', 'farmer']) if (!models.has(id)) models.set(id, await loadModel(byId.get(id).file));
  const pick = value => ({ choice: value, probabilities: { [value]: 1 } });
  const next = interpret({
    'sports_car.present': { noul: 1 },
    'farmer.present': { noul: 1 },
    'farmer.on': pick('sports_car'),
    'farmer.travel': { noul: 1 },
    'sports_car.travel': { noul: 1 },
  });
  const subjects = new Map(
    next.subjects.map(p => {
      const s = new Subject(byId.get(p.id), models.get(p.id));
      s.setPlan(p);
      return [p.id, s];
    }),
  );
  layoutSubjects(
    subjects,
    next.subjects.map(p => p.id),
    { pathLength: 6, circleRadius: 4 },
  );
  const car = subjects.get('sports_car'),
    farmer = subjects.get('farmer');
  const top = car.footprint.height;
  assert.ok(farmer.home.y > top * 0.9, `feet at ${farmer.home.y.toFixed(2)} m on a car ${top.toFixed(2)} m tall`);
  assert.ok(
    Math.abs(farmer.home.x - car.home.x) < car.footprint.width / 2 &&
      Math.abs(farmer.home.z - car.home.z) < car.footprint.depth / 2,
  );
  for (const s of subjects.values()) s.dispose();
});

test('two travellers put together keep their places while one moves', () => {
  const pick = value => ({ choice: value, probabilities: { [value]: 1 } });
  const world = setup(
    interpret({
      'fox.present': { noul: 1 },
      'horse.present': { noul: 1 },
      'fox.travel': { noul: 1 },
      'horse.travel': { noul: 1 },
      'fox.motion': pick('AnimalArmature|Gallop'),
      'horse.by': pick('fox'),
      'horse.by_side': pick('left'),
    }),
  );
  try {
    const fox = world.subjects.get('fox'),
      horse = world.subjects.get('horse');
    assert.equal(horse.plan.by.along, true);
    assert.ok(horse.aboard);
    const gap = () => {
      rideAlong(world.subjects);
      return pos(horse).distanceTo(pos(fox));
    };
    world.tick(30);
    const first = gap(),
      start = pos(fox);
    world.tick(180);
    assert.ok(Math.abs(gap() - first) < 0.05);
    assert.ok(pos(fox).distanceTo(start) > 0.2);
  } finally {
    world.dispose();
  }
});

test('a rider stays on a holder after the holder moves', () => {
  const boatRoot = new THREE.Group(),
    boatPivot = new THREE.Group(),
    manRoot = new THREE.Group(),
    manPivot = new THREE.Group();
  boatRoot.add(boatPivot);
  manRoot.add(manPivot);
  boatPivot.position.set(4, 0.5, -2);
  boatPivot.rotation.y = Math.PI / 2;
  const subjects = new Map([
    ['sailboat', { plan: {}, leaving: false, instances: [{ pivot: boatPivot }] }],
    [
      'casual_man',
      { plan: { on: 'sailboat' }, aboard: { x: 0, y: 1, z: 1 }, leaving: false, instances: [{ pivot: manPivot }] },
    ],
  ]);
  rideAlong(subjects);
  assert.ok(
    Math.abs(manPivot.position.x - 5) < 1e-6 &&
      Math.abs(manPivot.position.y - 1.5) < 1e-6 &&
      Math.abs(manPivot.position.z + 2) < 1e-6,
  );
  boatPivot.position.set(10, 0.2, 1);
  rideAlong(subjects);
  assert.ok(
    Math.abs(manPivot.position.x - 11) < 1e-6 &&
      Math.abs(manPivot.position.y - 1.2) < 1e-6 &&
      Math.abs(manPivot.position.z - 1) < 1e-6,
  );
});

test('something new joining a laid-out scene keeps clear of what stays put', () => {
  const world = setup(plan()),
    { subjects } = world;
  try {
    const fox = subjects.get('fox'),
      horse = subjects.get('horse');
    // The new tree's own slot would be the middle of the row; the fox and horse stay where they are.
    world.apply(plan(true, { 'oak_tree.depth': choice('middle'), 'oak_tree.side': choice('center') }));
    const tree = subjects.get('oak_tree');
    for (const other of [fox, horse]) {
      const apart =
        Math.abs(tree.home.x - other.home.x) >= (tree.footprint.width + other.footprint.width) / 2 + 0.29 ||
        Math.abs(tree.home.z - other.home.z) >= (tree.footprint.depth + other.footprint.depth) / 2 + 0.29;
      assert.ok(apart, `the tree stands clear of the ${other.def.id}`);
    }
  } finally {
    world.dispose();
  }
});

test('one who goes to another starts far enough off to be seen getting there, at any gait', () => {
  for (const gait of ['AnimalArmature|Walk', 'AnimalArmature|Gallop']) {
    const subjects = new Map(),
      next = plan(false, { 'fox.gait': choice(gait) });
    for (const p of next.subjects) {
      subjects.set(p.id, new Subject(byId.get(p.id), models.get(p.id)));
      subjects.get(p.id).setPlan(p);
    }
    layoutSubjects(
      subjects,
      next.subjects.map(p => p.id),
      { pathLength: 6, circleRadius: 4 },
    );
    const fox = subjects.get('fox'),
      horse = subjects.get('horse'),
      speed = fox.def.clips[gait].speed * fox.plan.pace * fox.plan.scale;
    assert.ok(horizontalDistance(fox.home, horse.home) >= 1.5 * speed, gait);
    for (const s of subjects.values()) s.dispose();
  }
});
