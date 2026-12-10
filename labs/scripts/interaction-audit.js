import { writeFile } from 'node:fs/promises';
import { byId, subjects, settings, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { BASE_CASES, CHECKS, buildInteractionSuite, validateScenario } from '../specs/interaction-suite.js';
import { loadModel } from '../../test/helpers/load-model.js';

// Reads the clips actually in each GLB, not only the catalog's names.
const cache = new Map();
async function inspect(file) {
  if (cache.has(file)) return cache.get(file);
  const model = await loadModel(file),
    nodes = [];
  model.scene.traverse(n => nodes.push(n.name));
  const clips = model.animations.map(clip => {
    let maxDelta = 0;
    for (const track of clip.tracks) {
      const size = track.getValueSize();
      for (let i = size; i < track.values.length; i++)
        maxDelta = Math.max(maxDelta, Math.abs(track.values[i] - track.values[i % size]));
    }
    return {
      name: clip.name,
      durationS: clip.duration,
      tracks: clip.tracks.length,
      moving: maxDelta > 1e-6,
      maxComponentDelta: maxDelta,
    };
  });
  model.scene.traverse(n => {
    n.geometry?.dispose();
    if (n.material) for (const m of [].concat(n.material)) m.dispose();
  });
  const info = { file, nodes, clips };
  cache.set(file, info);
  return info;
}
const fileFor = def => def.file ?? Object.values(def.forms ?? {})[0]?.file;
async function auditCase(c) {
  const models = [];
  for (const entity of c.entities) {
    const def = byId.get(entity.asset),
      file = fileFor(def),
      info = await inspect(file);
    models.push({ entity: entity.id, asset: entity.asset, file, loaded: true, nativeClipCount: info.clips.length });
  }
  const motions = [];
  for (const request of c.motions) {
    const entity = c.entities.find(e => e.id === request.entity),
      def = byId.get(entity.asset);
    let file = fileFor(def),
      name = request.native;
    if (request.action) {
      if (def.actions === 'humanoid') {
        const action = HUMANOID_ACTIONS[request.action],
          source = HUMANOID_SOURCES[action.from];
        file = source.file ?? byId.get(source.subject).file;
        name = action.clip;
      } else {
        const match = { walk: /Walk/, idle: /Idle$/, run: /Gallop$|Run$/ }[request.action];
        name = Object.keys(def.clips ?? {}).find(n => match?.test(n));
      }
    }
    const clip = (await inspect(file)).clips.find(a => a.name === name);
    motions.push({
      ...request,
      file,
      clip: name ?? null,
      found: !!clip,
      moving: clip?.moving ?? false,
      durationS: clip?.durationS ?? null,
      note:
        request.action && def.actions === 'humanoid'
          ? 'Source motion verified; this audit does not certify retargeted contact.'
          : null,
    });
  }
  const parts = [];
  for (const request of c.parts ?? []) {
    const def = byId.get(c.entities.find(e => e.id === request.entity).asset);
    parts.push({ ...request, found: (await inspect(fileFor(def))).nodes.includes(request.node) });
  }
  const implemented = c.requirements.filter(r => ['approach', 'follow'].includes(r));
  const missing = c.requirements.filter(r => !['approach', 'follow'].includes(r));
  const labOnly =
    c.baseId === 'chop' && c.variant !== 'negated'
      ? [
          'Root placement fitted against chopping motion in the contact lab; full choreography and grip are not certified.',
        ]
      : [];
  const runtime = missing.length ? 'unsupported' : 'controller_available';
  return {
    id: c.id,
    baseId: c.baseId,
    variant: c.variant,
    models,
    motions,
    parts,
    poseGaps: c.poseGaps,
    implemented,
    missing,
    labOnly,
    runtime,
    result: 'unmeasured',
    note: 'Availability is not a measured interaction success. Full-suite scenarios have not been executed.',
  };
}

const cases = buildInteractionSuite();
for (const c of cases) {
  const errors = validateScenario(c);
  if (errors.length) throw Error(c.id + ': ' + errors.join(', '));
}
const results = [];
for (const c of cases) results.push(await auditCase(c));
const audit = {
  schemaVersion: 1,
  catalog: {
    models: subjects.length,
    settings: settings.length,
    humanoids: subjects.filter(s => s.actions === 'humanoid').length,
    humanActions: Object.keys(HUMANOID_ACTIONS).length,
  },
  summary: {
    baseCases: BASE_CASES.length,
    cases: cases.length,
    families: [...new Set(cases.map(c => c.family))].length,
    splits: Object.fromEntries(
      [...new Set(cases.map(c => c.split))].map(split => [split, cases.filter(c => c.split === split).length]),
    ),
    distinctModelAssets: new Set(results.flatMap(r => r.models.map(m => m.asset))).size,
    missingModels: results.flatMap(r => r.models).filter(m => !m.loaded).length,
    missingMotionReferences: results.flatMap(r => r.motions).filter(m => !m.found).length,
    staticMotionReferences: results.flatMap(r => r.motions).filter(m => m.found && !m.moving).length,
    controllerAvailable: results.filter(r => r.runtime === 'controller_available').length,
    measuredFullSuiteCases: 0,
  },
  limitations: [
    'This is a development/validation specification, not a held-out benchmark.',
    'Motion tracks and model availability are audited from local files. Interaction trajectories are not executed by this exporter.',
    'Shared humanoid clips require retargeting and contact-specific pose adaptation. A matching clip name is not a complete interaction.',
    'Geometry + animation fit chooses a root position and orientation for one contact; multi-contact, grasp, articulation and shared objects require additional controllers.',
    'Numeric tolerances are proposed acceptance criteria, not calibrated perceptual quality thresholds.',
    'The existing chopping lab measures geometric proxies; independent annotations and whole-motion collision/grip checks remain necessary.',
  ],
  results,
};
const csvCell = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
const csv =
  [
    ['id', 'family', 'split', 'expected', 'prompt', 'checks', 'runtime', 'missing_controllers', 'pose_gaps'],
    ...cases.map((c, i) => [
      c.id,
      c.family,
      c.split,
      c.expected,
      c.prompt,
      c.checks.join(';'),
      results[i].runtime,
      results[i].missing.join(';'),
      c.poseGaps.join(';'),
    ]),
  ]
    .map(row => row.map(csvCell).join(','))
    .join('\n') + '\n';
const overview = [
  '# Story interaction test set',
  '',
  `${BASE_CASES.length} base interactions, ${cases.length} expanded cases, eight families. All ${audit.summary.distinctModelAssets} required model assets are local.`,
  '',
  '## How an interaction is built',
  '',
  'Resolve instances → choose target regions and grip/hinge frames → approach → fit existing motion to geometry → adapt additional joints if needed → animate contact/state changes → measure the complete trajectory.',
  '',
  'A contact fit moves/turns the character so an existing animation reaches the target. It does not create new body poses. Handovers, shared carrying and door handles need more than one contact constraint, so they need pose adaptation or IK.',
  '',
  '## Coverage',
  '',
  '| Family | Interaction | Existing motion / part | Remaining work |',
  '|---|---|---|---|',
  ...BASE_CASES.map(b => {
    const r = results.find(r => r.baseId === b.id && r.variant === 'reference');
    return `| ${b.family} | ${b.title} | ${[...r.motions.map(m => (m.action ?? m.native) + (m.moving ? '' : ' (static/missing)')), ...r.parts.map(p => p.node + (p.found ? '' : ' (missing)'))].join(', ') || 'Static models suffice'} | ${r.missing.join(', ') || 'Existing controller; full-suite run still needed'}${b.poseGaps.length ? '; ' + b.poseGaps.join(' ') : ''} |`;
  }),
  '',
  '## Variations and evaluation',
  '',
  'Asset substitutions, size changes, rotation/translation, initial positions, duplicate target instances, compound transformations, negation, cancellation, removed targets, unreachable targets, occupied seats, busy hands and already-satisfied states. Variations apply only where meaningful. The existing contact comparison additionally covers blocked standing positions.',
  '',
  'Checks use independent geometry/contact annotations and time-series evidence. Correct binding, collision safety, temporal continuity, task outcome and protected objects are evaluated separately. Missing evidence is unmeasured; missing controllers are unsupported. No score is inferred from asset availability.',
  '',
  'Use development cases for iteration. Freeze validation cases before comparing methods; they are currently visible and should not be called a held-out benchmark. Review or annotate ambiguous geometry (seat, interior, handle, hinge, tool grip) before a real execution run.',
  '',
  ...audit.limitations.map(s => '- ' + s),
  '',
  'Run `npm run lab:audit` to regenerate JSON, CSV, this overview and browser audit data. Run `npm test` for validators, evidence gating, actual asset audits and existing motion/contact tests.',
];
await Promise.all([
  writeFile(
    new URL('../results/interaction-suite.json', import.meta.url),
    JSON.stringify({ schemaVersion: 1, checks: CHECKS, cases, audit }, null, 2) + '\n',
  ),
  writeFile(new URL('../results/interaction-suite.csv', import.meta.url), csv),
  writeFile(new URL('../results/interaction-suite.md', import.meta.url), overview.join('\n') + '\n'),
  writeFile(
    new URL('../results/interaction-assets.js', import.meta.url),
    '// Generated by npm run lab:audit; availability is not interaction success.\nexport default ' +
      JSON.stringify(audit) +
      ';\n',
  ),
]);
console.log(JSON.stringify({ catalog: audit.catalog, summary: audit.summary }, null, 2));
