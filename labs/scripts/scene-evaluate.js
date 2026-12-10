import * as THREE from 'three';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { byId } from '../../shared/catalog/index.js';
import { SCENE_CASES, INTERACTION_CONTRACTS, validateSceneCase } from '../specs/scene-cases.js';
import { goldPlannerInput, missingAdapters } from '../specs/scene-oracle.js';
import { compileWorkPlan } from '../../shared/work-plan.js';
import { createStoryAgent } from '../../client/interaction/story-agent.js';
import { prepareWork } from '../../client/interaction/prepare-work.js';
import { loadModel } from '../../test/helpers/load-model.js';

export async function evaluateScene(c, load = loadModel) {
  const errors = validateSceneCase(c);
  if (errors.length) throw Error(c.id + ': ' + errors.join(', '));
  const graph = new THREE.Scene(),
    history = new Map();
  let mounted = null,
    preparations = 0,
    lastTimes = [],
    replayedFall;
  const observedAssets = rig =>
    rig ? [rig.scenario.actorId, rig.scenario.targetId, rig.scenario.pedestal, rig.scenario.tool].filter(Boolean) : [];
  const agent = createStoryAgent({
    prepare: async intent => {
      preparations++;
      const oldDown = mounted?.fall?.desired === 'fallen' && mounted.fall.done;
      const rig = await prepareWork(intent, load);
      if (oldDown && intent.targetId === mounted.scenario.targetId && rig.fall && !rig.fall.angle) replayedFall = true;
      const pose = rig.pose;
      rig.pose = t => {
        lastTimes.push(t);
        if (lastTimes.length > 2) lastTimes.shift();
        pose(t);
      };
      return rig;
    },
    mount(rig, old) {
      old?.root.removeFromParent();
      if (rig) graph.add(rig.root);
      mounted = rig;
      lastTimes = [];
    },
  });
  const results = [];
  try {
    // As in the app, the stage draws whom the rig does not, and nobody leaves it between steps.
    const onStage = new Map();
    for (const b of c.beats) {
      const input = goldPlannerInput(c, b),
        missing = missingAdapters(b, input.objects),
        plan = compileWorkPlan(input.scene, input.answers, { felled: agent.felled });
      for (const s of input.scene.subjects) onStage.set(s.id, s);
      const revision = agent.invalidate();
      history.set(b.id, { plan, revision });
      replayedFall = false;
      if (missing.length) {
        results.push({
          beatId: b.id,
          text: b.text,
          planner: plan.status,
          resolvedPlan: plan,
          execution: 'unsupported',
          missing,
          checks: b.checks.map(c => ({ ...c, status: 'unmeasured', pass: null, actual: null })),
          goalAchieved: false,
          semantic: 'unmeasured',
        });
        continue;
      }
      if (plan.status === 'none') agent.clear();
      else await agent.apply(plan, revision);
      if (b.lateReplyFrom) {
        const stale = history.get(b.lateReplyFrom);
        await agent.apply(stale.plan, stale.revision);
      }
      for (let n = 0; n < Math.ceil(b.settleS * 10); n++) agent.tick(0.1);
      const rendered = observedAssets(mounted),
        pose =
          mounted?.actor?.actions?.sit?.getEffectiveWeight() > 0.5
            ? 'seated'
            : mounted?.actor?.actions?.chop?.getEffectiveWeight() > 0.5
              ? 'chopping'
              : 'standing';
      const objectState = {};
      for (const o of c.objects) {
        if (!rendered.includes(o.asset)) {
          const { scale, form } = onStage.get(o.asset) ?? {},
            def = byId.get(o.asset);
          if (onStage.has(o.asset))
            objectState[o.id] = {
              rendered: true,
              scale,
              ...(form ? { form } : {}),
              ...(def.category === 'plants/trees' ? { posture: 'standing' } : {}),
              ...(def.actions === 'humanoid' ? { pose: 'standing' } : {}),
            };
          continue;
        }
        const target = mounted?.scenario.targetId === o.asset,
          actor = mounted?.scenario.actorId === o.asset;
        objectState[o.id] = {
          rendered: true,
          ...(target
            ? {
                scale: mounted.target.scale.x,
                form: mounted.scenario.form,
                ...(mounted.fall
                  ? {
                      posture:
                        mounted.fall.angle > Math.PI * 0.49
                          ? 'fallen'
                          : mounted.fall.angle < 1e-6
                            ? 'standing'
                            : 'falling',
                    }
                  : {}),
              }
            : {}),
          ...(actor ? { scale: mounted.actor?.pivot.scale.x ?? mounted.scenario.actorScale, pose } : {}),
        };
      }
      let pace = null;
      if (lastTimes.length === 2 && mounted?.duration) {
        pace = ((lastTimes[1] - lastTimes[0] + mounted.duration) % mounted.duration) / 0.1;
      }
      const actual = {
        phase: agent.state.phase,
        preparations,
        objects: objectState,
        holding: mounted?.held ? { actor: mounted.scenario.actorId, target: mounted.scenario.targetId } : null,
        geometry: agent.state.result ?? mounted?.result ?? null,
        pace,
        replayedFall,
      };
      const checks = [];
      if (b.expectPlanner)
        checks.push({
          kind: 'planner',
          expected: b.expectPlanner,
          actual: plan.status,
          pass: plan.status === b.expectPlanner,
        });
      for (const assertion of b.checks) {
        let value, pass;
        if (assertion.kind === 'field') {
          value = objectState[assertion.entity]?.[assertion.field];
          pass =
            typeof assertion.equals === 'number'
              ? Number.isFinite(value) && Math.abs(value - assertion.equals) < 1e-6
              : value === assertion.equals;
        } else if (assertion.kind === 'phase') {
          value = actual.phase;
          pass = value === assertion.equals;
        } else if (assertion.kind === 'preparations') {
          value = preparations;
          pass = value === assertion.equals;
        } else if (assertion.kind === 'holding') {
          value = actual.holding;
          pass =
            value?.actor === c.objects.find(o => o.id === assertion.actor).asset &&
            value?.target === c.objects.find(o => o.id === assertion.target).asset;
        } else if (assertion.kind === 'rendered') {
          value = assertion.entities.map(id => Boolean(objectState[id]));
          pass = value.every(Boolean);
        } else if (assertion.kind === 'absent') {
          value = Boolean(objectState[assertion.entity]);
          pass = !value;
        } else if (assertion.kind === 'pace') {
          value = pace;
          pass = Number.isFinite(value) && Math.abs(value - assertion.equals) < 1e-6;
        } else if (assertion.kind === 'noFallReplay') {
          value = replayedFall;
          pass = !value;
        } else throw Error('Unknown assertion ' + assertion.kind);
        checks.push({ ...assertion, actual: value ?? null, pass });
      }
      const passed = checks.every(c => c.pass),
        blocked = actual.phase === 'blocked';
      results.push({
        beatId: b.id,
        text: b.text,
        planner: plan.status,
        resolvedPlan: plan,
        execution: passed ? 'pass' : 'fail',
        semantic: 'unmeasured',
        checks,
        actual,
        goalAchieved: passed && !blocked,
        expectedSafetyBlock: Boolean(b.expectedSafetyBlock),
        scope: b.expectedSafetyBlock
          ? 'Safe rejection, not achievement of the requested story action.'
          : 'Gold-input controller/geometry execution, not language accuracy.',
      });
    }
  } finally {
    agent.clear();
  }
  return {
    id: c.id,
    title: c.title,
    mode: c.mode,
    status: results.some(r => r.execution === 'fail')
      ? 'fail'
      : results.some(r => r.execution === 'unsupported')
        ? 'partial'
        : 'pass',
    semantic: 'unmeasured',
    fullScene: 'unmeasured',
    beats: results,
  };
}

export async function evaluateAllScenes() {
  const cache = new Map(),
    load = file => {
      if (!cache.has(file)) cache.set(file, loadModel(file));
      return cache.get(file);
    };
  const results = [];
  for (const c of SCENE_CASES) results.push(await evaluateScene(c, load));
  const beats = results.flatMap(r => r.beats);
  return {
    schemaVersion: 1,
    description:
      'Authored gold scene fields drive the actual agent executor. Jev semantic extraction is not measured by this offline run.',
    summary: {
      scenes: results.length,
      sequentialScenes: SCENE_CASES.filter(c => c.beats.length > 1).length,
      beats: beats.length,
      executed: beats.filter(b => b.execution !== 'unsupported').length,
      passedBeats: beats.filter(b => b.execution === 'pass').length,
      failedBeats: beats.filter(b => b.execution === 'fail').length,
      unsupported: beats.filter(b => b.execution === 'unsupported').length,
      achievedGoals: beats.filter(b => b.goalAchieved).length,
      safeRejections: beats.filter(b => b.expectedSafetyBlock && b.execution === 'pass').length,
      measuredJevScenes: 0,
      measuredFullScenes: 0,
    },
    limitations: [
      'These are visible development scenarios, not a held-out benchmark.',
      'Gold planner inputs bypass language interpretation; optional live Jev field checks are separate.',
      'Execution uses the same asset preparer, contact profiles and agent controller as the live planner page. Textures are omitted offline.',
      'Unsupported relations and parameters are reported, not simulated into passing outcomes.',
      'Contact, support and tree-ground tests use existing proxies; visual realism and full physical safety are not certified.',
    ],
    results,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await evaluateAllScenes();
  await Promise.all([
    writeFile(
      new URL('../results/scene-evaluation.json', import.meta.url),
      JSON.stringify({ contracts: INTERACTION_CONTRACTS, cases: SCENE_CASES, ...report }, null, 2) + '\n',
    ),
    writeFile(
      new URL('../results/scene-results.js', import.meta.url),
      '// Generated by npm run lab:scenes. Gold-input execution is not Jev accuracy.\nexport default ' +
        JSON.stringify(report) +
        ';\n',
    ),
  ]);
  console.log(JSON.stringify(report.summary, null, 2));
  console.log(
    JSON.stringify(
      report.results.flatMap(r =>
        r.beats
          .filter(b => b.execution === 'fail')
          .map(b => ({
            scene: r.id,
            beat: b.beatId,
            failed: b.checks.filter(c => !c.pass),
            geometry: b.actual.geometry,
          })),
      ),
      null,
      2,
    ),
  );
}
