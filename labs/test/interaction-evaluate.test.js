import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildInteractionSuite } from '../specs/interaction-suite.js';
import results from '../results/interaction-results.js';
import { componentSupport } from '../scripts/interaction-evaluate.js';
import { byId } from '../../shared/catalog/index.js';
import {
  createContactRig,
  placeContactRig,
  contactMetrics,
  placementPasses,
} from '../../client/interaction/contact-fit.js';
import { loadModel } from '../../test/helpers/load-model.js';

test('component coverage excludes start paths, identity, negative policies and other contact types', () => {
  const cases = buildInteractionSuite();
  for (const id of ['chop/reference', 'chop/actor_rig_swap', 'chop/combined'])
    assert.equal(componentSupport(cases.find(c => c.id === id)).supported, true, id);
  for (const id of [
    'chop/start_behind',
    'chop/duplicate_target',
    'chop/negated',
    'chop/cancelled',
    'pick_up/reference',
    'walk_chop/reference',
    'sit_sofa/reference',
  ])
    assert.equal(componentSupport(cases.find(c => c.id === id)).supported, false, id);
  assert.deepEqual(
    results.results.map(r => r.id),
    cases.map(c => c.id),
  );
  assert.equal(results.measuredComponents, cases.filter(c => componentSupport(c).supported).length);
  for (const r of results.results) {
    assert.equal(r.fullInteraction, 'unmeasured');
    assert.equal(r.component === 'measured', componentSupport(cases.find(c => c.id === r.id)).supported);
  }
  for (const method of results.summary) {
    const runs = results.results.flatMap(r => r.methods ?? []).filter(r => r.method === method.method);
    assert.equal(runs.filter(r => r.status === 'pass').length, method.passes);
    assert.equal(runs.length, method.cases);
  }
});

test('combined actual assets match the measured report and cycle-depth rejection remains enforced', async () => {
  const c = buildInteractionSuite().find(c => c.id === 'chop/combined');
  const actor = c.entities[0],
    target = c.entities[1],
    tool = c.entities.find(e => e.id === 'tool'),
    def = byId.get(target.asset),
    form = 'summer';
  const assets = Object.fromEntries(
    await Promise.all(
      Object.entries({
        farmer: byId.get(actor.asset).file,
        tree: def.forms ? def.forms[form].file : def.file,
        tool: byId.get(tool.asset).file,
        animations: 'animations/humanoid_ual2.glb',
      }).map(async ([key, file]) => [key, await loadModel(file)]),
    ),
  );
  const rig = createContactRig(assets, { actorId: actor.asset, targetId: target.asset, toolId: tool.asset, form });
  try {
    const placement = placeContactRig(rig, 'fit', {
      actorScale: actor.scale,
      treeScale: target.scale,
      treeYaw: target.yaw,
      treeX: target.position[0],
      treeZ: target.position[2],
    });
    const measured = contactMetrics(rig, placement);
    assert.ok(measured.strikeError < 1e-6);
    assert.equal(placementPasses(measured), true);
    assert.equal(
      placementPasses({ ...measured, maxCycleTipPenetration: 0.031 }),
      false,
      'cycle depth is still checked independently of strike gap',
    );
    const saved = results.results.find(r => r.id === c.id).methods.find(r => r.method === 'fit');
    assert.equal(saved.status, 'pass');
    assert.ok(Math.abs(saved.maxCycleTipPenetration - measured.maxCycleTipPenetration) < 1e-8);
  } finally {
    rig.dispose();
  }
});

test('JSON and browser component reports contain the same measured results', async () => {
  const json = JSON.parse(await readFile(new URL('../results/interaction-results.json', import.meta.url), 'utf8'));
  assert.deepEqual(json, results);
  assert.equal(json.measuredFullInteractions, 0);
  assert.ok(json.limitations.some(s => s.includes('by construction')));
});
