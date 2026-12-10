import { byId } from '../../shared/catalog/index.js';
import { assetStateCapabilities } from '../../shared/asset-state.js';
import { INTERACTION_CONTRACTS } from './scene-cases.js';

// Hand-written expected answers, for testing the controller without Jev. Never sent to Jev as hints.
export function snapshotForBeat(c, b) {
  const active = new Set(b.active ?? c.objects.map(o => o.id));
  return c.objects.filter(o => active.has(o.id)).map(o => ({ ...o, fields: { ...o.fields, ...b.fields[o.id] } }));
}
const choice = choice => ({ choice, probabilities: { [choice]: 1 } });
export function goldPlannerInput(c, b) {
  const objects = snapshotForBeat(c, b),
    answers = {};
  const subjects = objects.map(o => ({
    id: o.asset,
    count: objects.filter(p => p.asset === o.asset).length,
    scale: o.fields.scale,
    pace: 1,
    form: o.fields.form,
  }));
  for (const o of objects) {
    if (byId.get(o.asset).actions === 'humanoid') {
      answers[o.asset + '.work'] = choice('none');
      answers[o.asset + '.work_target'] = choice('none');
      answers[o.asset + '.work_support'] = choice('ground');
    }
    for (const cap of assetStateCapabilities(byId.get(o.asset))) {
      const value = o.fields[cap.field] ?? cap.default;
      answers[`${o.asset}.${cap.suffix}`] = cap.type === 'choice' ? choice(value) : { noul: value ? 1 : 0 };
    }
  }
  for (const i of b.interactions) {
    if (i.type === 'holding' || i.type === 'perched_on') continue;
    const actor = objects.find(o => o.id === i.roles.actor),
      target = objects.find(o => o.id === i.roles.target),
      contract = INTERACTION_CONTRACTS[i.type];
    if (!actor) continue;
    answers[actor.asset + '.work'] = choice(contract.jevChoice ?? 'unsupported');
    answers[actor.asset + '.work_target'] = choice(target?.asset ?? 'none');
    const tool = objects.find(o => o.id === i.roles.tool);
    if (tool)
      Object.assign(answers, {
        [actor.asset + '.work_tool']: choice(tool.asset),
        [actor.asset + '.work_hold']: choice('swing'),
        [actor.asset + '.work_motion']: choice('chop'),
      });
    const support = objects.find(o => o.id === i.roles.support);
    answers[actor.asset + '.work_support'] = choice(support?.asset ?? 'ground');
    for (const p of subjects) if (p.id === actor.asset) p.pace = i.parameters.pace ?? 1;
  }
  // Duplicate ids become a count; the graph above keeps each copy's own id.
  return { scene: { subjects: [...new Map(subjects.map(s => [s.id, s])).values()] }, answers, objects };
}

export function missingAdapters(b, objects = []) {
  const missing = [...(b.requires ?? [])];
  const supported = {
    chop: { repeat: 'loop' },
    pick_up: { hand: 'right' },
    sit: { footSupport: 'ground' },
    holding: { hand: 'right' },
  };
  for (const i of b.interactions) {
    const contract = INTERACTION_CONTRACTS[i.type];
    if (!['agent', 'derived'].includes(contract.adapter)) {
      missing.push(i.type + ':' + contract.adapter);
      continue;
    }
    for (const [field, value] of Object.entries(i.parameters)) {
      if (field === 'pace') continue;
      if (supported[i.type]?.[field] !== value) missing.push(`${i.type}.parameter:${field}=${value}`);
    }
  }
  return [...new Set(missing)];
}

// Separate, opt-in semantic check. Raw text and prior observed IDs go to Jev;
// this gold comparison runs only after the response returns.
export function gradeJevFields(c, b, scene, answers) {
  const input = goldPlannerInput(c, b),
    checks = [];
  const expectedAssets = new Set(input.objects.map(o => o.asset));
  for (const observed of scene.subjects)
    if (!expectedAssets.has(observed.id))
      checks.push({ field: `${observed.id}.unexpected`, status: 'fail', expected: null, actual: observed.id });
  for (const o of input.objects) {
    const observed = scene.subjects.find(p => p.id === o.asset);
    checks.push({
      field: `${o.id}.present`,
      status: observed ? 'pass' : 'fail',
      expected: o.asset,
      actual: observed?.id ?? null,
    });
    if (!observed) continue;
    const count = input.objects.filter(p => p.asset === o.asset).length;
    checks.push({
      field: `${o.id}.count`,
      status: observed.count === count ? 'pass' : 'fail',
      expected: count,
      actual: observed.count,
    });
    if (count > 1)
      checks.push({ field: `${o.id}.instanceBinding`, status: 'unsupported', expected: o.id, actual: null });
    checks.push({
      field: `${o.id}.scale`,
      status: Math.abs(observed.scale - o.fields.scale) < 0.02 ? 'pass' : 'fail',
      expected: o.fields.scale,
      actual: observed.scale,
    });
    for (const cap of assetStateCapabilities(byId.get(o.asset))) {
      if (o.fields[cap.field] === undefined) continue;
      const raw = answers[`${o.asset}.${cap.suffix}`],
        expected = o.fields[cap.field];
      const actual = cap.type === 'choice' ? raw?.choice : Number.isFinite(raw?.noul) ? raw.noul >= 0.5 : undefined;
      checks.push({
        field: `${o.id}.${cap.field}`,
        status: actual === undefined ? 'unmeasured' : actual === expected ? 'pass' : 'fail',
        expected,
        actual: actual ?? null,
      });
    }
  }
  for (const i of b.interactions) {
    const contract = INTERACTION_CONTRACTS[i.type];
    if (!contract.jevChoice) {
      checks.push({ field: `${i.id}.${i.type}`, status: 'unsupported', expected: i.type, actual: null });
      continue;
    }
    const actor = input.objects.find(o => o.id === i.roles.actor),
      target = input.objects.find(o => o.id === i.roles.target);
    for (const [suffix, expected] of [
      ['work', contract.jevChoice],
      ['work_target', target?.asset ?? 'none'],
      ...(i.roles.tool ? [['work_tool', input.objects.find(o => o.id === i.roles.tool)?.asset]] : []),
      ...(i.type === 'pick_up'
        ? [['work_support', input.objects.find(o => o.id === i.roles.support)?.asset ?? 'ground']]
        : []),
    ]) {
      const actual = answers[`${actor.asset}.${suffix}`]?.choice;
      checks.push({
        field: `${i.id}.${suffix}`,
        status: actual === undefined ? 'unmeasured' : actual === expected ? 'pass' : 'fail',
        expected,
        actual: actual ?? null,
      });
    }
  }
  for (const o of input.objects.filter(o => byId.get(o.asset).actions === 'humanoid')) {
    if (b.interactions.some(i => i.roles.actor === o.id && i.type !== 'holding')) continue;
    const actual = answers[`${o.asset}.work`]?.choice;
    checks.push({
      field: `${o.id}.work`,
      status: actual === undefined ? 'unmeasured' : actual === 'none' ? 'pass' : 'fail',
      expected: 'none',
      actual: actual ?? null,
    });
  }
  return {
    status: checks.some(c => c.status === 'fail')
      ? 'fail'
      : checks.some(c => ['unsupported', 'unmeasured'].includes(c.status))
        ? 'partial'
        : 'pass',
    checks,
    scope: 'Available Jev fields only; not full graph extraction or execution success.',
  };
}
