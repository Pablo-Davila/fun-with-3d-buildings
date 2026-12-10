// Every fitted interaction, recorded: its result and where everything is at six moments of it.
// A refactor of the fitting code must leave this unchanged. After an intended change to a fit,
// write the new record with: UPDATE_SNAPSHOTS=1 node --test test/fit-snapshot.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../shared/catalog/index.js';
import { PROFILE_CASES, profileFiles } from '../shared/interaction-profiles.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { interpret } from '../shared/interpret.js';
import { createProfileRig, fitProfile } from '../client/interaction/profile-fit.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { INTERACTIONS, answersFor } from './fixtures/interactions.js';
import { loadModel } from './helpers/load-model.js';

const FILE = new URL('./fixtures/fit-snapshot.json', import.meta.url);
const cache = new Map();
const get = file => {
  if (!cache.has(file)) cache.set(file, loadModel(file));
  return cache.get(file);
};
const round = value => (typeof value === 'number' ? Math.round(value * 1e6) / 1e6 + 0 : value);
const rounded = value => JSON.parse(JSON.stringify(value ?? null, (key, v) => (typeof v === 'number' ? round(v) : v)));
const vector = v => v && [v.x, v.y, v.z].map(round);

// Where every part of a rig is at one moment: a weighted sum of all world matrices, and the target.
function frame(rig, time) {
  rig.pose(time);
  rig.root.updateMatrixWorld(true);
  let sum = 0,
    n = 0;
  rig.root.traverse(node => node.matrixWorld.elements.forEach((e, i) => (sum += e * ((n++ % 97) + i + 1))));
  return { time: round(time), world: round(sum), target: vector(rig.target?.position), held: Boolean(rig.held) };
}
const record = rig => ({
  result: rounded(rig.result),
  duration: round(rig.duration),
  eventPhase: round(rig.eventPhase),
  contact: vector(rig.contactPoint),
  frames: [0, 0.2, 0.4, 0.6, 0.8, 1].map(at => frame(rig, at * rig.duration)),
});

async function profileRig(c) {
  const files = Object.entries(profileFiles(c, byId, HUMANOID_ACTIONS, HUMANOID_SOURCES));
  return createProfileRig(Object.fromEntries(await Promise.all(files.map(async ([k, f]) => [k, await get(f)]))), c);
}

async function snapshot() {
  const out = {};
  for (const c of PROFILE_CASES)
    for (const method of ['default', 'fit']) {
      const rig = await profileRig(c);
      fitProfile(rig, method);
      out[`profile ${c.id} ${method}`] = record(rig);
      rig.dispose();
    }
  for (const { text } of INTERACTIONS) {
    const answers = answersFor(text);
    const rig = await prepareWork(compileWorkPlan(interpret(answers), answers).intent, get);
    out[`interaction ${text}`] = record(rig);
    rig.dispose();
  }
  return out;
}

test('fitted interactions match the recorded snapshot', async () => {
  const now = await snapshot();
  if (process.env.UPDATE_SNAPSHOTS) {
    await writeFile(FILE, JSON.stringify(now, null, 1) + '\n');
    return;
  }
  const saved = JSON.parse(await readFile(FILE, 'utf8'));
  assert.deepEqual(Object.keys(now), Object.keys(saved));
  for (const key of Object.keys(saved)) assert.deepEqual(now[key], saved[key], key);
});
