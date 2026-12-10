// Checks a page as drawn against what it should come to (pages.js). Returns [{ check, pass }].
const likeliest = weights => Object.keys(weights).reduce((a, b) => (weights[b] > weights[a] ? b : a));
const SHOWS = 0.3; // the least precipitation that shows

export function gradePage(expected, { steps, plan, holding, error }) {
  const checks = [],
    check = (text, pass, got) => checks.push({ check: pass ? text : `${text}; got ${got}`, pass: Boolean(pass) });
  const blocked = steps.find(s => s.work.status === 'blocked');
  check('every step can be played', !error && !blocked, error ?? `“${blocked?.sentence}” ${blocked?.work.reason}`);
  if (!plan) return checks;
  const count = Object.fromEntries(plan.subjects.map(p => [p.id, p.count])),
    there = Object.entries(count).map(([id, n]) => `${n} ${id}`);
  for (const [ids, want] of Object.entries(expected.cast ?? {})) {
    const [least, most] = [want].flat().length === 2 ? want : [want, want],
      n = ids.split('|').reduce((sum, id) => sum + (count[id] ?? 0), 0);
    check(
      `${least === most ? least : `${least}–${most}`} ${ids}`,
      n >= least && n <= most,
      there.join(', ') || 'nobody',
    );
  }
  for (const id of expected.not ?? []) if (count[id]) check(`no ${id}`, false, there.join(', '));
  if (expected.place) check(`in ${expected.place.join(' or ')}`, expected.place.includes(plan.setting), plan.setting);
  const sky = likeliest(plan.lighting.sky);
  if (expected.sky) check(`a ${expected.sky.join(' or ')} sky`, expected.sky.includes(sky), sky);
  const { lightning, ...falls } = plan.precipitation,
    falling = Object.keys(falls).filter(kind => falls[kind] >= SHOWS);
  for (const kind of expected.weather ?? []) check(kind, falling.includes(kind), falling.join(', ') || 'dry');
  if (expected.dry) check('dry', !falling.length, falling.join(', '));
  if (expected.does) {
    const [actor, actions, target, destination] = expected.does,
      done = steps.map(s => s.work.intent ?? (s.work.uses && { action: 'use', ...s.work.uses })).filter(Boolean),
      fits = i =>
        (!actor || i.actorId === actor) &&
        actions.includes(i.action) &&
        (!target || i.targetId === target) &&
        (!destination || i.destination === destination);
    check(
      [actor, actions.join(' or '), target, destination && '→ ' + destination].filter(Boolean).join(' '),
      done.some(fits),
      done.map(i => [i.actorId, i.action, i.targetId, i.destination].filter(Boolean).join(' ')).join('; ') ||
        'no action',
    );
  }
  for (const id of expected.lit ?? []) {
    const light = plan.subjects.find(p => p.id === id)?.light;
    check(`${id} gives off light`, light && light.none < 0.5, light ? likeliest(light) : there.join(', '));
  }
  for (const [object, holder] of Object.entries(expected.holds ?? {}))
    check(`${holder} holds ${object}`, holding[object] === holder, JSON.stringify(holding));
  return checks;
}
