import { writeFile } from 'node:fs/promises';
import { byId } from '../../shared/catalog/index.js';
import { CONTACT_CASES } from '../specs/contact-cases.js';
import {
  createContactRig,
  placeContactRig,
  contactMetrics,
  placementPasses,
} from '../../client/interaction/contact-fit.js';
import { loadModel } from '../../test/helpers/load-model.js';

const loaded = new Map();
const get = file => {
  if (!loaded.has(file)) loaded.set(file, loadModel(file));
  return loaded.get(file);
};
const results = [];
for (const scenario of CONTACT_CASES) {
  const actorId = scenario.actorId ?? 'farmer',
    targetId = scenario.targetId ?? 'oak_tree',
    form = scenario.form ?? 'summer';
  const def = byId.get(targetId);
  const assets = Object.fromEntries(
    await Promise.all(
      Object.entries({
        farmer: byId.get(actorId).file,
        tree: def.forms ? def.forms[form].file : def.file,
        tool: byId.get('axe').file,
        animations: 'animations/humanoid_ual2.glb',
      }).map(async ([key, file]) => [key, await get(file)]),
    ),
  );
  for (const method of ['default', 'manual', 'fit']) {
    let rig;
    try {
      rig = createContactRig(assets, { actorId, targetId, toolId: 'axe', form });
      const placement = placeContactRig(rig, method, scenario),
        metrics = contactMetrics(rig, placement);
      results.push({
        scenario: scenario.id,
        method,
        actorId,
        targetId,
        form,
        expectedFailure: Boolean(scenario.expectedFailure),
        passed: placementPasses(metrics),
        ...metrics,
      });
    } catch (error) {
      results.push({
        scenario: scenario.id,
        method,
        passed: false,
        expectedFailure: Boolean(scenario.expectedFailure),
        error: error.message,
      });
    } finally {
      rig?.dispose();
    }
  }
}
const summary = ['default', 'manual', 'fit'].map(method => {
  const valid = results.filter(r => r.method === method && !r.expectedFailure);
  const finite = valid.filter(r => Number.isFinite(r.strikeError));
  return {
    method,
    passes: valid.filter(r => r.passed).length,
    cases: valid.length,
    meanStrikeGapCm: finite.length ? finite.reduce((sum, r) => sum + r.strikeError * 100, 0) / finite.length : null,
    expectedFailureRejected: results.filter(r => r.method === method && r.expectedFailure).every(r => !r.passed),
  };
});
const report = {
  description:
    'Geometry/animation placement development stress suite; 1 reference pair plus diverse assets/transforms. All methods share a fixed axe grip and chopping clip.',
  thresholds: { strikeErrorMetres: 0.05, maxCycleTipPenetrationMetres: 0.03, minimumBodyClearanceMetres: 0.04 },
  limitations: [
    'The manual oak work point is reused unchanged on other assets; it is not a separately annotated optimum for each asset.',
    'Fitted strike gap is zero by construction; it is not a generalisation metric on its own.',
    'The ±40 ms window is descriptive because a chopping axe should withdraw from contact.',
    'Cycle penetration is a radial point-depth proxy in the lower quarter of the tree; it is not full tool-volume collision.',
    'Body/obstacle checks use conservative proxies; no walking-path or hand-grip evaluation.',
    'Material names are used to exclude labelled foliage.',
    'This is a development stress suite, not a held-out statistical generalisation benchmark.',
  ],
  summary,
  results,
};
console.table(summary);
console.log(
  JSON.stringify(
    results.filter(r => r.method === 'fit' && !r.expectedFailure && !r.passed),
    null,
    2,
  ),
);
if (process.argv.includes('--write')) {
  await writeFile(
    new URL('../results/contact-comparison.json', import.meta.url),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log('Wrote labs/results/contact-comparison.json');
}
