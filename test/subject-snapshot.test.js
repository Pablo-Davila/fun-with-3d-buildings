// One subject for each thing Subject.update animates (walking, circling, floating on waves, rocking,
// spinning, wheels, a clock, flapping wings, a patch, firelight, swaying), played for four seconds and recorded. A refactor of subject.js must leave this unchanged. After an
// intended change, write the new record with: UPDATE_SNAPSHOTS=1 node --test test/subject-snapshot.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { byId } from '../shared/catalog/index.js';
import { interpret } from '../shared/interpret.js';
import { Subject } from '../client/stage/subject.js';
import { continuingParticipants, layoutSubjects } from '../client/stage/layout.js';
import { fixed } from './helpers/fixed.js';
import { loadModel } from './helpers/load-model.js';

const FILE = new URL('./fixtures/subject-snapshot.json', import.meta.url);
const IDS = [
  'fox',
  'soldier',
  'butterfly',
  'sailboat',
  'rocking_chair',
  'ceiling_fan',
  'police_car',
  'wall_clock',
  'flowers',
  'campfire',
  'oak_tree',
];
const round = value => Math.round(value * 1e6) / 1e6 + 0;
const choice = value => ({ type: 'choice', choice: value, probabilities: { [value]: 1 } });
const yes = { type: 'noul', noul: 1 };
// Every subject present and doing everything it can: moving, lit by fire, spinning, rocking.
const answers = Object.fromEntries(
  IDS.flatMap(id => [
    [id + '.present', yes],
    [id + '.travel', yes],
    [id + '.pace', { type: 'score', score: 3 }],
    [id + '.light', { type: 'choice', choice: 'fire', probabilities: { fire: 0.7, none: 0.3 } }],
    [id + '.spin', yes],
    [id + '.rock', yes],
    [id + '.afloat', yes],
    ...Object.entries(byId.get(id).clips ?? {})
      .filter(([, spec]) => spec.speed > 0)
      .slice(0, 1)
      .map(([clip]) => [id + '.motion', choice(clip)]),
  ]),
);
const stage = {
  pathLength: 6,
  circleRadius: 4,
  heightAt: (x, z) => 0.03 * x + 0.02 * z,
  waveAt: (x, z) => 0.1 * Math.sin(x * 0.7 + z * 0.3),
};

// Where everything of a subject is: every world matrix summed with weights, and its own values.
function record(subject) {
  subject.root.updateMatrixWorld(true);
  let world = 0,
    n = 0;
  subject.root.traverse(node => node.matrixWorld.elements.forEach((e, i) => (world += e * ((n++ % 97) + i + 1))));
  const state = JSON.parse(JSON.stringify(subject.state, (k, v) => (typeof v === 'number' ? round(v) : v)));
  delete state.color;
  return {
    world: round(world),
    state,
    travelled: round(subject.travelled),
    flicker: round(subject.flicker),
    uniforms: [subject.swayHeight, subject.swayBase, subject.burning].map(u => round(u.value)),
    instances: subject.instances.length,
  };
}

async function snapshot() {
  const subjects = new Map();
  for (const id of IDS) {
    const def = byId.get(id);
    const subject = new Subject(def, await loadModel(def.file ?? Object.values(def.forms)[0].file));
    subject.onSea = true;
    subjects.set(id, subject);
  }
  const plan = interpret(answers);
  const anchors = continuingParticipants(subjects, plan);
  for (const p of plan.subjects) subjects.get(p.id).setPlan(p);
  layoutSubjects(
    subjects,
    plan.subjects.map(p => p.id),
    stage,
    { anchors, room: 16 },
  );
  const out = {};
  for (let frame = 0; frame <= 240; frame++) {
    for (const subject of subjects.values()) subject.update(1 / 60, frame / 60, stage);
    if (frame % 30 === 0) for (const [id, subject] of subjects) out[`${id} @${frame}`] = record(subject);
  }
  return out;
}

test('subjects animate exactly as recorded', async () => {
  const now = await fixed(snapshot);
  if (process.env.UPDATE_SNAPSHOTS) {
    await writeFile(FILE, JSON.stringify(now, null, 1) + '\n');
    return;
  }
  const saved = JSON.parse(await readFile(FILE, 'utf8'));
  assert.deepEqual(Object.keys(now), Object.keys(saved));
  for (const key of Object.keys(saved)) assert.deepEqual(now[key], saved[key], key);
});
