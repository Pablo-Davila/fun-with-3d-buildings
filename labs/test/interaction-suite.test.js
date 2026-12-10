import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BASE_CASES,
  CHECKS,
  buildInteractionSuite,
  validateScenario,
  evaluateEvidence,
} from '../specs/interaction-suite.js';
import audit from '../results/interaction-assets.js';
import { byId, fileOf } from '../../shared/catalog/index.js';
import { loadModel } from '../../test/helpers/load-model.js';

const cases = buildInteractionSuite(),
  get = (base, variant = 'reference') => cases.find(c => c.id === base + '/' + variant);
test('full set covers eight interaction families with four base cases each and stable, valid instances', () => {
  assert.equal(BASE_CASES.length, 32);
  const counts = Object.values(Object.groupBy(BASE_CASES, c => c.family)).map(c => c.length);
  assert.equal(counts.length, 8);
  assert.ok(counts.every(n => n === 4));
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length);
  for (const c of cases) {
    assert.deepEqual(validateScenario(c), [], c.id);
    assert.ok(c.checks.length >= 4);
  }
});
test('validator detects broken bindings, dependency order and attachment cycles', () => {
  const c = structuredClone(get('carry'));
  c.steps[0].item = 'absent';
  assert.ok(validateScenario(c).some(e => e.includes('Missing role')));
  c.steps[0].item = 'item';
  c.steps[0].after = ['step_1'];
  assert.ok(validateScenario(c).some(e => e.includes('dependency')));
  c.steps[0].after = [];
  c.entities[0].state.heldBy = 'item';
  assert.ok(validateScenario(c).some(e => e.includes('Cyclic')));
});
test('rigid transforms preserve relative distances and transform target trajectories too', () => {
  const a = get('follow'),
    b = get('follow', 'rotated_translated');
  const distance = c => Math.hypot(...c.entities[0].position.map((v, i) => v - c.entities[1].position[i]));
  assert.ok(Math.abs(distance(a) - distance(b)) < 1e-10);
  assert.deepEqual(b.steps[0].targetPath[0], b.entities[1].position);
  assert.notDeepEqual(a.steps[0].targetPath, b.steps[0].targetPath);
  assert.deepEqual(get('carry', 'rotated_translated').entities.find(e => e.id === 'item').position, null);
});
test('duplicates preserve the requested target ID and protect the other instance', () => {
  for (const c of cases.filter(c => c.variant === 'duplicate_target')) {
    assert.equal(c.steps[0].target, 'target');
    assert.deepEqual(c.protectedEntities, ['distractor']);
    const a = c.entities.find(e => e.id === 'target'),
      b = c.entities.find(e => e.id === 'distractor');
    assert.equal(a.asset, b.asset);
    assert.notDeepEqual(a.position, b.position);
    assert.ok(c.requirements.includes('multi_instance_binding'));
  }
});
test('negative cases have explicit state/event constraints and no positive score fallback', () => {
  assert.ok(!get('on_table', 'cancelled'));
  assert.equal(get('pick_up', 'cancelled').events[0].trigger.progress, 0.35);
  assert.equal(get('pick_up', 'target_removed').events[0].entity, 'target');
  assert.equal(get('sit_dining', 'seat_occupied').entities.find(e => e.id === 'target').state.occupiedBy, 'occupant');
  assert.equal(get('open_fridge', 'hands_busy').entities.find(e => e.id === 'held_blocker').state.hand, 'both');
  assert.equal(get('close_fridge', 'already_done').entities[1].state.open, false);
  assert.equal(get('open_fridge', 'already_done').entities[1].state.open, true);
  for (const c of cases.filter(c => ['no_op', 'declined'].includes(c.expected))) {
    assert.deepEqual(c.contactPolicy.activeSteps, []);
    assert.ok(!c.checks.includes('impact'));
  }
  const c = get('approach', 'out_of_reach');
  const minDistance = Math.hypot(...c.entities[0].position.map((v, i) => v - c.entities[1].position[i]));
  assert.ok(minDistance > c.limits.maxDurationS * c.limits.maxEntitySpeedMps + 10);
  assert.equal(c.limits.targetFixed, true);
});
test('stateful stories preserve item identity, dependencies, and ordered joint goals', () => {
  const carry = get('pick_carry_place');
  assert.deepEqual(
    carry.steps.map(s => s.item),
    ['target', 'target', 'target'],
  );
  assert.deepEqual(carry.steps[2].after, ['step_2']);
  assert.equal(carry.steps[2].target, 'destination');
  assert.deepEqual(
    get('fridge_sequence').steps.map(s => s.action),
    ['open', 'insert', 'close'],
  );
  assert.deepEqual(
    get('stop_follow').steps.map(s => s.action),
    ['follow', 'stop'],
  );
});
test('asset variants include multiple human skeletons without changing interaction roles', () => {
  const c = get('chop', 'actor_rig_swap');
  assert.equal(byId.get(c.entities[0].asset).rig, 'mixamo');
  assert.equal(byId.get(get('chop').entities[0].asset).rig, 'biped');
  assert.deepEqual(c.steps, get('chop').steps);
  assert.ok(!get('approach', 'actor_rig_swap'));
});
test('no missing or unmeasured evidence can be scored as a passing interaction', () => {
  const c = get('chop'),
    checks = Object.fromEntries(c.checks.map(id => [id, { status: 'pass', source: 'fixture:trajectory-1' }]));
  assert.equal(evaluateEvidence(c, { supported: false, outcome: 'completed', checks }).status, 'unsupported');
  assert.equal(evaluateEvidence(c, { supported: true }).status, 'unmeasured');
  assert.equal(evaluateEvidence(c, { supported: true, outcome: 'completed', checks }).status, 'pass');
  const noSource = structuredClone(checks);
  delete noSource.impact.source;
  assert.equal(evaluateEvidence(c, { supported: true, outcome: 'completed', checks: noSource }).status, 'unmeasured');
  const fail = structuredClone(checks);
  fail.impact.status = 'fail';
  assert.equal(evaluateEvidence(c, { supported: true, outcome: 'completed', checks: fail }).status, 'fail');
  assert.equal(evaluateEvidence(c, { supported: true, outcome: 'declined', checks }).status, 'fail');
  assert.equal(CHECKS.impact.max, 0.05);
});
test('generated audit matches current cases, models, motions and controller gaps', () => {
  assert.equal(audit.results.length, cases.length);
  assert.equal(audit.summary.measuredFullSuiteCases, 0);
  for (const c of cases) {
    const r = audit.results.find(r => r.id === c.id);
    assert.ok(r, c.id);
    assert.deepEqual(
      r.models.map(m => [m.entity, m.asset]),
      c.entities.map(e => [e.id, e.asset]),
      c.id,
    );
    assert.deepEqual(
      r.motions.map(({ entity, action, native }) => ({ entity, action, native })),
      c.motions.map(({ entity, action, native }) => ({ entity, action, native })),
      c.id,
    );
    assert.equal(r.result, 'unmeasured');
    assert.ok(r.models.every(m => m.loaded));
  }
  assert.equal(audit.results.find(r => r.id === 'approach/reference').runtime, 'controller_available');
  assert.equal(audit.results.find(r => r.id === 'approach/duplicate_target').runtime, 'unsupported');
  assert.equal(audit.results.find(r => r.id === 'chop/reference').runtime, 'unsupported');
  assert.ok(audit.results.find(r => r.id === 'handover/reference').poseGaps.length);
});
test('replacement props expose missing articulation clips and parts instead of claiming usable motion', async () => {
  for (const [asset, id] of [
    ['refrigerator', 'open_fridge/reference'],
    ['cabinet', 'open_cabinet/reference'],
    ['treasure_chest', 'open_chest/reference'],
  ]) {
    const model = await loadModel(fileOf(byId.get(asset))),
      row = audit.results.find(r => r.id === id);
    assert.equal(model.animations.length, 0, asset);
    assert.equal(row.runtime, 'unsupported');
    assert.ok(row.motions.every(m => !m.found && !m.moving));
    for (const part of row.parts) {
      assert.equal(!!model.scene.getObjectByName(part.node), part.found);
      assert.equal(part.found, false);
    }
  }
  assert.equal(audit.summary.missingMotionReferences, 61);
  assert.equal(audit.summary.staticMotionReferences, 0);
});
test('exported full JSON includes the current deterministic definitions and acceptance criteria', async () => {
  const saved = JSON.parse(await readFile(new URL('../results/interaction-suite.json', import.meta.url), 'utf8'));
  assert.deepEqual(saved.cases, cases);
  assert.deepEqual(saved.checks, CHECKS);
});
