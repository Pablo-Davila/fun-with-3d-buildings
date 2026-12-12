import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { byId, fileOf } from '../shared/catalog/index.js';
import { detailQuestions } from '../shared/questions.js';
import { interpret } from '../shared/interpret.js';
import { continueScene } from '../shared/continue-scene.js';
import { decideScene } from '../server/scene-decision.js';
import { Subject } from '../client/stage/subject.js';
import { updateInteractions } from '../client/stage/movement.js';
import { navigationObstacles } from '../client/stage/navigation.js';

const choice = value => ({ type: 'choice', choice: value, probabilities: { [value]: 1 } });
const present = (...ids) => Object.fromEntries(ids.map(id => [id + '.present', { type: 'noul', noul: 0.99 }]));
const relation = (kind = 'approach', target = 'horse') => ({
  'fox.interaction': choice(kind),
  'fox.target': choice(target),
});
const base = () => ({ ...present('fox', 'horse'), ...relation() });

test('interaction plans accept valid links and reject missing, elevated and cyclic targets', () => {
  assert.deepEqual(interpret(base()).subjects.find(s => s.id === 'fox').interaction, {
    kind: 'approach',
    target: 'horse',
  });
  assert.equal(
    interpret({ ...base(), ...relation('follow') }).subjects.find(s => s.id === 'fox').interaction.kind,
    'follow',
  );
  const invalid = [
    relation('none'),
    relation('attack'),
    relation('approach', 'fox'),
    relation('follow', 'dragon'),
    { 'horse.present': { noul: 0 } },
    { ...present('parrot'), ...relation('follow', 'parrot') },
    { 'horse.interaction': choice('follow'), 'horse.target': choice('fox') },
  ];
  for (const patch of invalid)
    assert.equal(
      interpret({ ...base(), ...patch }).subjects.find(s => s.id === 'fox').interaction,
      undefined,
      JSON.stringify(patch),
    );
  for (const id of ['fox', 'horse'])
    assert.ok(
      interpret({ ...base(), [id + '.count']: { type: 'number', number: 12 } }).subjects.find(s => s.id === 'fox')
        .interaction,
      'a group goes, or is gone to, as one',
    );
  const ordinary = interpret(present('fox', 'horse'));
  assert.ok(ordinary.subjects.every(s => !s.interaction));
});

test('one is never kept beside, or on, someone who is on their way to it', () => {
  const answer = (value, p) => ({ type: 'choice', choice: value, probabilities: { [value]: p } });
  const plan = interpret({
    ...present('fox', 'horse'),
    ...relation('follow', 'horse'),
    'fox.travel': { type: 'noul', noul: 0.95 },
    'horse.travel': { type: 'noul', noul: 0.8 },
    'horse.by': answer('fox', 0.72),
    'horse.by_side': answer('front', 0.64),
  });
  const [fox, horse] = ['fox', 'horse'].map(id => plan.subjects.find(s => s.id === id));
  assert.deepEqual(fox.interaction, { kind: 'follow', target: 'horse' });
  assert.equal(horse.by, undefined, 'the chased one is not carried along by its chaser');
  assert.ok(horse.travel > 0.5, 'and runs on its own');
});

test('newcomers who join travellers go beside them, even when Jev also puts those already there beside them', () => {
  // "Two horses run in the field." then "Two goats join them."
  const answer = (value, p) => ({ type: 'choice', choice: value, probabilities: { [value]: p } });
  const plan = interpret(
    {
      ...present('horse', 'goat'),
      'horse.travel': { type: 'noul', noul: 0.97 },
      'goat.travel': { type: 'noul', noul: 0.61 },
      'goat.by': answer('horse', 0.79),
      'horse.by': answer('goat', 0.85),
    },
    { active: new Set(['horse']) },
  );
  const [horse, goat] = ['horse', 'goat'].map(id => plan.subjects.find(s => s.id === id));
  assert.equal(goat.by?.target, 'horse', 'the goats come beside the horses');
  assert.ok(goat.by.along, 'and go where they go');
  assert.equal(horse.by, undefined, 'the horses keep their own way');
});

test('a way there carried from an earlier step gives way to the step that turns it into a circle', () => {
  // "A fox walks to a horse." then "The horse follows the fox."
  const first = interpret(base());
  const answers = {
    ...present('fox', 'horse'),
    'horse.interaction': choice('follow'),
    'horse.target': choice('fox'),
    'horse.travel': { type: 'noul', noul: 0.9 },
    'sequence.change.horse': { type: 'noul', noul: 0.95 },
    'sequence.change.fox': { type: 'noul', noul: 0.1 },
  };
  const plan = continueScene(first, interpret(answers, first), answers);
  const [fox, horse] = ['fox', 'horse'].map(id => plan.subjects.find(s => s.id === id));
  assert.deepEqual(horse.interaction, { kind: 'follow', target: 'fox' });
  assert.equal(fox.interaction, undefined, 'the fox, already there, no longer walks to the horse');
});

test('questions expose actions and catalog targets only for animated walkers', () => {
  const questions = detailQuestions(byId.get('fox'));
  assert.deepEqual(Object.keys(questions['fox.interaction'].criteria), ['none', 'approach', 'follow']);
  assert.ok(questions['fox.target'].criteria.horse);
  assert.ok(!questions['fox.target'].criteria.fox);
  assert.ok(questions['fox.target'].criteria.none);
  assert.ok(!detailQuestions(byId.get('parrot'))['parrot.interaction']);
});

test('Jev pipeline carries relations, including newly arriving targets', async () => {
  for (const active of [[], ['fox'], ['fox', 'horse']]) {
    const calls = [];
    const mock = async (url, options) => {
      const { questions } = JSON.parse(options.body);
      calls.push(questions);
      const answers = Object.fromEntries(
        Object.entries(questions).map(([key, q]) => {
          if (q.type === 'noul')
            return [
              key,
              {
                type: q.type,
                noul: ['fox.present', 'horse.present', 'cast.animals/mammals.any'].includes(key) ? 0.99 : 0,
              },
            ];
          if (q.type === 'score') return [key, { type: q.type, score: 2 }];
          const value =
            key === 'fox.interaction'
              ? 'follow'
              : key === 'fox.target'
                ? q.criteria.horse
                  ? 'horse'
                  : 'none'
                : Object.keys(q.criteria)[0];
          assert.ok(Object.hasOwn(q.criteria, value));
          return [key, choice(value)];
        }),
      );
      return Response.json({ answers, usage: { input_tokens: 10 } });
    };
    const [status, body] = await decideScene(
      { page: 'A fox follows a horse.', active, setting: 'grassland' },
      'test-key',
      mock,
    );
    assert.equal(status, 200);
    // The mammals' models, then who each of the two animals plays, then the arrivals' details;
    // details ride along in the first request once on stage (the roles, answered none here, are asked again).
    assert.equal(calls.length, [4, 3, 2][active.length]);
    if (active.length === 1) {
      assert.ok(!calls[0]['fox.target'].criteria.horse);
      assert.ok(calls.at(-1)['fox.target'].criteria.horse);
    }
    assert.ok(calls.some(questions => 'fox.character' in questions && 'horse.character' in questions));
    assert.deepEqual(interpret(body.answers).subjects.find(s => s.id === 'fox').interaction, {
      kind: 'follow',
      target: 'horse',
    });
  }
});

// Load the real meshes, skeletons and animation tracks offline. Only materials
// are omitted: Node has no image decoder, and textures do not affect movement.
const models = new Map();
before(async () => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  for (const id of ['fox', 'horse']) {
    const original = await readFile(new URL('../assets/models/' + fileOf(byId.get(id)), import.meta.url));
    const jsonLength = original.readUInt32LE(12);
    const json = JSON.parse(original.subarray(20, 20 + jsonLength));
    delete json.materials;
    for (const mesh of json.meshes) for (const primitive of mesh.primitives) delete primitive.material;
    const content = Buffer.from(JSON.stringify(json));
    const padded = Buffer.concat([content, Buffer.alloc((4 - (content.length % 4)) % 4, 32)]);
    const bytes = Buffer.concat([original.subarray(0, 20), padded, original.subarray(20 + jsonLength)]);
    bytes.writeUInt32LE(bytes.length, 8);
    bytes.writeUInt32LE(padded.length, 12);
    models.set(
      id,
      await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), ''),
    );
  }
});

function actors(kind = 'approach', reverse = false) {
  const plans = interpret({ ...present('fox', 'horse'), ...relation(kind) }).subjects;
  const entries = plans.map(plan => {
    const s = new Subject(byId.get(plan.id), models.get(plan.id));
    s.setPlan(plan);
    s.home.set(plan.id === 'fox' ? -5 : 3, 0, 0);
    Object.assign(s.state, { scale: 1, x: s.home.x, z: s.home.z });
    s.update(0, 0, stage);
    return [plan.id, s];
  });
  return new Map(reverse ? entries.reverse() : entries);
}
const stage = { pathLength: 50, circleRadius: 4 };
const pos = s => s.instances[0].pivot.position;
const gap = map => pos(map.get('fox')).distanceTo(pos(map.get('horse')));
const safe = map =>
  [...map.values()].reduce((sum, s) => sum + Math.hypot(s.footprint.width, s.footprint.depth) / 2, 0.25);
function tick(map, frames = 1, dt = 1 / 60) {
  for (let i = 0; i < frames; i++) {
    updateInteractions(map, dt, stage);
    for (const s of map.values()) if (s) s.update(Math.min(Math.max(dt, 0), 0.1), i * dt, stage);
  }
}
const dispose = map => {
  for (const s of map.values()) s?.dispose();
};

test('real fox approaches real horse, turns, stops safely and blends to idle', () => {
  const map = actors(),
    fox = map.get('fox'),
    horse = map.get('horse');
  tick(map, 180);
  assert.ok(fox.state.clips['AnimalArmature|Walk'] > 0.8, 'uses the installed walking clip');
  tick(map, 1200);
  assert.ok(gap(map) >= safe(map) - 0.001 && gap(map) < safe(map) + 0.04);
  assert.ok(fox.interaction.arrived);
  assert.ok(fox.state.clips['AnimalArmature|Idle'] > 0.99);
  assert.ok(fox.state.clips['AnimalArmature|Walk'] < 0.01);
  const delta = pos(horse).clone().sub(pos(fox));
  assert.ok(Math.abs(fox.state.yaw - Math.atan2(delta.x, delta.z)) < 0.01);
  const stopped = pos(fox).clone();
  horse.home.x += 3;
  fox.setPlan({ ...fox.plan, interaction: { ...fox.plan.interaction } });
  tick(map, 300);
  assert.ok(
    pos(fox).distanceTo(stopped) < 1e-6,
    'approach stays finished across repeated plan updates and a moving target',
  );
  dispose(map);
});

test('follow resumes when a real walking target moves and idles when it stops', () => {
  const map = actors('follow'),
    fox = map.get('fox'),
    horse = map.get('horse');
  fox.plan.pace = 1.6;
  tick(map, 1200);
  assert.ok(Math.abs(gap(map) - (safe(map) + 0.5)) < 0.04);
  const start = pos(fox).clone();
  horse.plan.travel = 1;
  horse.plan.pace = 0.4;
  horse.plan.clips = { 'AnimalArmature|Walk': 1 };
  horse.heading = horse.state.yaw = Math.PI / 2;
  horse.travelled = 0;
  tick(map, 600);
  assert.ok(pos(fox).x > start.x + 3, 'follows the target rather than its old layout position');
  assert.ok(gap(map) >= safe(map) - 0.01, 'keeps clearance');
  horse.plan.travel = 0;
  // The existing free-movement loop eases the horse back to its home on stop;
  // allow time for the follower's safe detour around that returning target.
  tick(map, 1200);
  assert.ok(gap(map) <= safe(map) + 0.55);
  assert.ok(
    fox.state.clips['AnimalArmature|Idle'] > 0.98,
    JSON.stringify({ control: fox.interaction, fox: pos(fox), horse: pos(horse) }),
  );
  const facingError = fox.state.yaw - Math.atan2(pos(horse).x - pos(fox).x, pos(horse).z - pos(fox).z);
  assert.ok(
    Math.abs(Math.atan2(Math.sin(facingError), Math.cos(facingError))) < 0.03,
    'faces the target after stopping behind it',
  );
  dispose(map);
});

test('switching between free movement, approach and follow does not teleport or reset arrival', () => {
  const map = actors(),
    fox = map.get('fox');
  const start = pos(fox).clone();
  fox.travelled = 43; // old loop phase must not displace a targeted actor
  tick(map);
  assert.ok(pos(fox).distanceTo(start) < 0.03);
  tick(map, 1600);
  assert.ok(fox.interaction.arrived);
  fox.plan.interaction = { kind: 'follow', target: 'horse' };
  tick(map);
  assert.equal(fox.interaction.arrived, false);
  const before = pos(fox).clone();
  delete fox.plan.interaction;
  fox.plan.travel = 1;
  fox.plan.clips = { 'AnimalArmature|Walk': 1 };
  tick(map);
  assert.ok(pos(fox).distanceTo(before) < 0.03, 'does not jump to the start of its old free-movement loop');
  assert.equal(fox.interaction, null);
  dispose(map);
});

test('a follower spawned ahead steers around the target and settles behind it', () => {
  const map = actors('follow'),
    fox = map.get('fox'),
    horse = map.get('horse');
  horse.state.yaw = horse.heading = Math.PI / 2;
  fox.state.x = horse.state.x + 5;
  pos(fox).set(fox.state.x, 0, horse.state.z);
  fox.plan.pace = 1.6;
  for (let i = 0; i < 2400; i++) {
    tick(map);
    assert.ok(gap(map) >= safe(map) - 0.01, 'does not walk through the horse');
  }
  assert.ok(pos(fox).x < pos(horse).x, 'ends behind a horse facing right');
  assert.ok(Math.abs(pos(fox).z - pos(horse).z) < 0.04);
  assert.ok(Math.abs(gap(map) - (safe(map) + 0.5)) < 0.04);
  dispose(map);
});

test('missing or loading targets park the actor safely and can resume after loading', () => {
  const map = actors('follow'),
    fox = map.get('fox'),
    horse = map.get('horse');
  tick(map, 60);
  map.set('horse', null);
  const waiting = pos(fox).clone();
  tick(map, 120);
  assert.ok(pos(fox).distanceTo(waiting) < 1e-6);
  assert.ok(fox.state.clips['AnimalArmature|Idle'] > 0.98);
  map.set('horse', horse);
  tick(map, 120);
  assert.ok(pos(fox).distanceTo(waiting) > 0.1);
  horse.leaving = true;
  const stopped = pos(fox).clone();
  tick(map, 30);
  assert.ok(pos(fox).distanceTo(stopped) < 1e-6);
  dispose(map);
});

test('snapshotting makes movement independent of asset load/update order', () => {
  const a = actors('follow'),
    b = actors('follow', true);
  for (const map of [a, b]) {
    const horse = map.get('horse');
    horse.heading = horse.state.yaw = Math.PI / 2;
    horse.plan.travel = 1;
    horse.plan.clips = { 'AnimalArmature|Walk': 1 };
    horse.travelled = 0;
  }
  tick(a, 120);
  tick(b, 120);
  assert.ok(pos(a.get('fox')).distanceTo(pos(b.get('fox'))) < 1e-9);
  dispose(a);
  dispose(b);
});

test('scaled actors, coincident positions and long/zero frames stay finite and do not overshoot', () => {
  const map = actors(),
    fox = map.get('fox'),
    horse = map.get('horse');
  horse.plan.scale = horse.state.scale = 2;
  tick(map, 1600);
  assert.ok(gap(map) >= safe(map) - 0.001 && gap(map) < safe(map) + 0.04);
  const stopped = pos(fox).clone();
  tick(map, 1, 0);
  assert.ok(pos(fox).distanceTo(stopped) < 1e-9);
  fox.interaction = null;
  fox.state.x = horse.state.x;
  fox.state.z = horse.state.z;
  pos(fox).copy(pos(horse));
  tick(map, 600, 1);
  assert.ok(Number.isFinite(fox.state.x) && Number.isFinite(fox.state.z));
  assert.ok(gap(map) >= safe(map) - 0.04, 'backs out if the initial poses overlap');
  dispose(map);
});

test('ordinary movement is unchanged when there is no interaction', () => {
  const a = actors(),
    b = actors();
  for (const map of [a, b])
    for (const s of map.values()) {
      delete s.plan.interaction;
      s.plan.travel = 0.8;
      s.travelled = 0;
    }
  tick(a, 120);
  for (let i = 0; i < 120; i++) for (const s of b.values()) s.update(1 / 60, i / 60, stage);
  assert.ok(pos(a.get('fox')).distanceTo(pos(b.get('fox'))) < 1e-9);
  dispose(a);
  dispose(b);
});

test('an approach follows the visible fitted target rather than its hidden catalog copy', () => {
  const map = actors(),
    fox = map.get('fox'),
    horse = map.get('horse');
  const visible = { x: 3, z: 0 };
  const fittedStage = { ...stage, positionOf: id => (id === 'horse' ? visible : undefined) };
  for (let i = 0; i < 1600; i++) {
    // A hidden copy still has an obsolete free-travel animation.
    pos(horse).set(50 + i * 0.02, 0, 50);
    updateInteractions(map, 1 / 60, fittedStage);
    fox.update(1 / 60, i / 60, stage);
  }
  assert.equal(fox.interaction.arrived, true);
  assert.ok(Math.abs(Math.hypot(pos(fox).x - visible.x, pos(fox).z - visible.z) - safe(map)) < 0.04);
  dispose(map);
});

test('one who has walked up to something is walked round; one on the way is not', () => {
  const map = actors(),
    fox = map.get('fox'),
    blocked = () => navigationObstacles(map, 'other', 'horse').some(o => o.id === 'fox');
  assert.equal(blocked(), false);
  tick(map, 60);
  assert.equal(blocked(), false, 'on its way');
  tick(map, 1600);
  assert.ok(fox.interaction.arrived);
  assert.equal(blocked(), true);
  dispose(map);
});
