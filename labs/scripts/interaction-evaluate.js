import { writeFile } from 'node:fs/promises';
import { byId } from '../../shared/catalog/index.js';
import { buildInteractionSuite } from '../specs/interaction-suite.js';
import {
  createContactRig,
  placeContactRig,
  contactMetrics,
  placementPasses,
} from '../../client/interaction/contact-fit.js';
import { loadModel } from '../../test/helpers/load-model.js';

// Runs only the cases the chopping fitter can do. It doesn't walk, read language or track state, so cases
// about those don't count as evaluated.
const FIT_VARIANTS = [
  'reference',
  'actor_swap',
  'actor_rig_swap',
  'target_swap',
  'small_actor',
  'large_target',
  'rotated_translated',
  'combined',
];
export function componentSupport(c) {
  if (c.baseId !== 'chop')
    return { supported: false, reason: 'Requires an interaction-specific solver or controller.' };
  if (c.expected !== 'completed')
    return {
      supported: false,
      reason: 'Chopping placement does not implement cancellation, removal or language policies.',
    };
  if (!FIT_VARIANTS.includes(c.variant))
    return {
      supported: false,
      reason: 'Walking start states and duplicate-instance binding are outside final-placement fitting.',
    };
  return { supported: true };
}

async function evaluateSuite() {
  const cases = buildInteractionSuite(),
    loaded = new Map(),
    results = [];
  const get = file => {
    if (!loaded.has(file)) loaded.set(file, loadModel(file));
    return loaded.get(file);
  };
  for (const c of cases) {
    const support = componentSupport(c);
    if (!support.supported) {
      results.push({ id: c.id, fullInteraction: 'unmeasured', component: 'unsupported', reason: support.reason });
      continue;
    }
    const actor = c.entities.find(e => e.id === 'actor'),
      target = c.entities.find(e => e.id === 'target'),
      tool = c.entities.find(e => e.id === 'tool'),
      def = byId.get(target.asset);
    const form = def.forms?.summer ? 'summer' : Object.keys(def.forms ?? {})[0];
    const assets = Object.fromEntries(
      await Promise.all(
        Object.entries({
          farmer: byId.get(actor.asset).file,
          tree: def.forms ? def.forms[form].file : def.file,
          tool: byId.get(tool.asset).file,
          animations: 'animations/humanoid_ual2.glb',
        }).map(async ([key, file]) => [key, await get(file)]),
      ),
    );
    const methods = [];
    for (const method of ['default', 'manual', 'fit']) {
      let rig;
      try {
        rig = createContactRig(assets, { actorId: actor.asset, targetId: target.asset, toolId: tool.asset, form });
        const placement = placeContactRig(rig, method, {
          actorScale: actor.scale,
          treeScale: target.scale,
          treeYaw: target.yaw,
          treeX: target.position[0],
          treeZ: target.position[2],
        });
        const metrics = contactMetrics(rig, placement);
        methods.push({
          method,
          status: placementPasses(metrics) ? 'pass' : 'fail',
          ...metrics,
          clipDurationS: rig.duration,
          strikePhase: metrics.strikeTime / rig.duration,
        });
      } catch (error) {
        methods.push({ method, status: 'error', error: error.message });
      } finally {
        rig?.dispose();
      }
    }
    results.push({
      id: c.id,
      fullInteraction: 'unmeasured',
      component: 'measured',
      scope: 'Chopping final stance and tool-tip contact proxies only.',
      methods,
    });
  }
  const measured = results.filter(r => r.component === 'measured');
  const summary = ['default', 'manual', 'fit'].map(method => {
    const runs = measured.map(r => r.methods.find(m => m.method === method));
    const finite = runs.filter(r => Number.isFinite(r.strikeError));
    return {
      method,
      cases: runs.length,
      passes: runs.filter(r => r.status === 'pass').length,
      errors: runs.filter(r => r.status === 'error').length,
      meanStrikeGapCm: finite.length ? finite.reduce((sum, r) => sum + r.strikeError * 100, 0) / finite.length : null,
    };
  });
  return {
    schemaVersion: 1,
    totalCases: cases.length,
    measuredComponents: measured.length,
    unsupportedComponents: results.length - measured.length,
    measuredFullInteractions: 0,
    summary,
    limitations: [
      'These results execute only final chopping placement. The other interactions need their own contact regions, active phases and controllers.',
      'Impact time is a forward-downswing heuristic sampled at 120 times, not an independently labelled ground-truth impact.',
      'A zero fitted strike gap is expected by construction. It does not independently validate timing or motion realism.',
      'Cycle penetration and body clearance are proxies. Off-hand grip, whole-tool collision, walking paths and visual quality are not measured.',
      'These visible development/validation variations are not a held-out generalisation benchmark.',
    ],
    results,
  };
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const report = await evaluateSuite();
  await Promise.all([
    writeFile(new URL('../results/interaction-results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n'),
    writeFile(
      new URL('../results/interaction-results.js', import.meta.url),
      '// Generated by npm run lab:interactions. Component scores are not whole-interaction scores.\nexport default ' +
        JSON.stringify(report) +
        ';\n',
    ),
  ]);
  console.table(report.summary);
  console.log(
    `${report.measuredComponents} component cases executed; ${report.unsupportedComponents} unsupported; ${report.measuredFullInteractions} complete interactions scored.`,
  );
}
