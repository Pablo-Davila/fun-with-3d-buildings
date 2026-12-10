import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { SCENE_CASES, validateSceneCase } from '../specs/scene-cases.js';
import { goldPlannerInput, gradeJevFields, missingAdapters } from '../specs/scene-oracle.js';
import { evaluateJevScene } from '../specs/scene-live-evaluation.js';
import { evaluateAllScenes, evaluateScene } from '../scripts/scene-evaluate.js';

const fixture = id => structuredClone(SCENE_CASES.find(c => c.id === id));
test('scene manifest covers distinct instances, ordered stories and outcomes on every beat', () => {
  assert.equal(new Set(SCENE_CASES.map(c => c.id)).size, SCENE_CASES.length);
  assert.equal(SCENE_CASES.length, 28);
  assert.equal(SCENE_CASES.filter(c => c.beats.length > 1).length, 17);
  for (const c of SCENE_CASES) {
    assert.deepEqual(validateSceneCase(c), [], c.id);
    for (const b of c.beats) assert.ok(b.checks.length, c.id + ':' + b.id);
  }
  const c = fixture('two-oaks');
  assert.equal(c.objects.filter(o => o.asset === 'oak_tree').length, 2);
  const input = goldPlannerInput(c, c.beats[0]);
  assert.equal(input.scene.subjects.find(o => o.id === 'oak_tree').count, 2);
  assert.equal(c.beats[0].interactions[0].roles.target, 'tree_left');
});
test('invalid state values, IDs, inactive bindings and references are rejected', () => {
  for (const mutate of [
    c => {
      c.objects[0].fields.scale = Infinity;
    },
    c => {
      c.beats[0].fields.tree = { posture: 'exploded' };
    },
    c => {
      c.beats[0].fields.tree = { form: 'purple' };
    },
    c => {
      c.beats[0].lateReplyFrom = 'future';
    },
    c => {
      c.beats[0].interactions[0].roles.target = 'missing';
    },
    c => {
      c.beats[0].active = ['tree'];
    },
    c => {
      c.beats[0].checks.push({ kind: 'invented' });
    },
    c => {
      c.beats[0].interactions.push(c.beats[0].interactions[0]);
    },
  ]) {
    const c = fixture('chop-fall-persist');
    mutate(c);
    assert.ok(validateSceneCase(c).length);
  }
});
test('gold bridge distinguishes state, work, support, pace and form inputs', () => {
  const c = fixture('autumn-oak'),
    input = goldPlannerInput(c, c.beats[1]);
  assert.equal(input.answers['oak_tree.state.posture'].choice, 'fallen');
  assert.equal(input.scene.subjects.find(o => o.id === 'oak_tree').form, 'autumn');
  const p = fixture('pickup-persist'),
    grasp = goldPlannerInput(p, p.beats[0]);
  assert.equal(grasp.answers['farmer.work_support'].choice, 'crate');
  const pace = fixture('pace-update');
  assert.equal(goldPlannerInput(pace, pace.beats[1]).scene.subjects.find(o => o.id === 'farmer').pace, 1.6);
  const removal = fixture('remove-tree');
  assert.deepEqual(
    goldPlannerInput(removal, removal.beats[1]).objects.map(o => o.id),
    ['person'],
  );
});
test('a valid action name cannot silently ignore an unsupported hand parameter, and the tool is whatever the case names', () => {
  const c = fixture('pickup-persist');
  c.beats[0].interactions[0].parameters.hand = 'left';
  assert.ok(missingAdapters(c.beats[0]).some(s => s.includes('hand=left')));
  const strike = fixture('chop-fall-persist');
  strike.objects.find(o => o.id === 'axe').asset = 'hammer';
  assert.deepEqual(missingAdapters(strike.beats[0], strike.objects), []);
});
test('missing adapters do not load assets or receive fabricated success checks', async () => {
  const c = fixture('fridge-story');
  let loads = 0;
  const result = await evaluateScene(c, () => {
    loads++;
    throw Error('must not load');
  });
  assert.equal(loads, 0);
  assert.equal(result.status, 'partial');
  assert.ok(
    result.beats.every(b => b.execution === 'unsupported' && !b.goalAchieved && b.checks.every(c => c.pass === null)),
  );
});
test('semantic grading catches wrong targets, unexpected entities, missing fields and negated work', () => {
  const c = fixture('chop-fall-persist'),
    b = c.beats[0],
    input = goldPlannerInput(c, b);
  assert.equal(gradeJevFields(c, b, input.scene, input.answers).status, 'pass');
  input.answers['farmer.work_target'] = { choice: 'apple' };
  assert.equal(gradeJevFields(c, b, input.scene, input.answers).status, 'fail');
  delete input.answers['farmer.work_target'];
  assert.ok(gradeJevFields(c, b, input.scene, input.answers).checks.some(c => c.status === 'unmeasured'));
  input.scene.subjects.push({ id: 'wolf', count: 1, scale: 1 });
  assert.ok(
    gradeJevFields(c, b, input.scene, input.answers).checks.some(
      c => c.field === 'wolf.unexpected' && c.status === 'fail',
    ),
  );
  const negative = fixture('negated-action'),
    n = goldPlannerInput(negative, negative.beats[0]);
  n.answers['farmer.work'] = { choice: 'chop' };
  assert.equal(gradeJevFields(negative, negative.beats[0], n.scene, n.answers).status, 'fail');
  const dup = fixture('two-oaks'),
    d = goldPlannerInput(dup, dup.beats[0]);
  assert.equal(gradeJevFields(dup, dup.beats[0], d.scene, d.answers).status, 'partial');
});
test('live evaluation sends only growing text and observed IDs, with no gold hints', async () => {
  const c = fixture('tree-alone'),
    calls = [],
    request = async (url, options) => {
      const body = JSON.parse(options.body);
      calls.push({ url, ...body });
      assert.deepEqual(Object.keys(body).sort(), ['active', 'draft', 'work']);
      return Response.json({
        answers: {
          'oak_tree.present': { noul: 1 },
          'oak_tree.state.posture': { choice: 'fallen' },
          'oak_tree.form': { choice: 'summer' },
        },
      });
    };
  const result = await evaluateJevScene(c, { request });
  assert.equal(result.status, 'pass');
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].active, []);
  assert.deepEqual(calls[1].active, ['oak_tree']);
  assert.equal(calls[1].draft, c.beats.map(b => b.text).join(' '));
  assert.ok(result.scope.includes('No scene was executed'));
});
test('changing the selected scene stops further live requests and discards stale results', async () => {
  let active = true,
    calls = 0,
    notifications = 0;
  const result = await evaluateJevScene(fixture('tree-alone'), {
    isCurrent: () => active,
    onBeat: () => {
      notifications++;
    },
    request: async () => {
      calls++;
      active = false;
      return Response.json({ answers: {} });
    },
  });
  assert.equal(result.status, 'cancelled');
  assert.equal(calls, 1);
  assert.equal(notifications, 0);
  assert.equal(result.results.length, 0);
});
test('real asset sequence run exposes continuity gaps and separates safe rejection from goal achievement', async () => {
  const report = await evaluateAllScenes(),
    find = id => report.results.find(r => r.id === id);
  assert.deepEqual(report.summary, {
    scenes: 28,
    sequentialScenes: 17,
    beats: 48,
    executed: 33,
    passedBeats: 31,
    failedBeats: 2,
    unsupported: 15,
    achievedGoals: 31,
    safeRejections: 0,
    measuredJevScenes: 0,
    measuredFullScenes: 0,
  });
  assert.ok(find('chop-fall-persist').beats.every(b => b.execution === 'pass'));
  assert.equal(find('late-response').beats[1].actual.objects.tree.posture, 'fallen');
  // The Rocketbox farmer reaches the apple on the crate, so the pickup holds across the beat.
  assert.equal(find('pickup-persist').beats[1].execution, 'pass');
  assert.equal(find('pickup-persist').beats[1].actual.phase, 'completed');
  assert.ok(Math.abs(find('pace-update').beats[1].actual.pace - 1.6) < 1e-6);
  assert.equal(find('negated-action').beats[0].actual.objects.person.pose, 'standing');
  assert.equal(find('ground-pickup').beats[0].execution, 'pass');
  assert.equal(find('ground-pickup').beats[0].goalAchieved, true);
  assert.equal(find('ground-pickup').beats[0].actual.holding.target, 'apple');
  // The latest reach fallback plays the pickup before attaching the raised object.
  for (const id of ['rig-pickup', 'small-pickup']) {
    assert.equal(find(id).beats[0].execution, 'pass');
    assert.equal(find(id).beats[0].actual.holding.target, 'apple');
  }
  assert.equal(find('fallen-form-change').beats[1].execution, 'fail');
  assert.equal(find('fallen-form-change').beats[1].actual.replayedFall, true);
  assert.equal(find('remove-tree').beats[1].execution, 'fail');
  assert.ok(find('remove-tree').beats[1].actual.objects.tree);
  const saved = JSON.parse(await readFile(new URL('../results/scene-evaluation.json', import.meta.url), 'utf8'));
  assert.deepEqual(saved.summary, report.summary);
  assert.deepEqual(saved.results, JSON.parse(JSON.stringify(report.results)));
});
