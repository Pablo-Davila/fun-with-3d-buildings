import { buildInteractionSuite, CHECKS, VARIANTS } from '../specs/interaction-suite.js';
import audit from '../results/interaction-assets.js';
import evaluation from '../results/interaction-results.js';
const cases = buildInteractionSuite(),
  reports = new Map(audit.results.map(r => [r.id, r]));
const $ = id => document.getElementById(id);
// Render catalog text through textContent; never interpolate it as HTML.
const node = (tag, text, parent) => {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  parent?.append(e);
  return e;
};
const human = s => s.replaceAll('_', ' ');
let selected = 'approach/reference';
$('summary').textContent =
  `${cases.length} cases · ${audit.summary.distinctModelAssets} required model assets verified locally · ${evaluation.measuredComponents} chopping placement cases measured · 0 complete interactions scored`;
for (const family of new Set(cases.map(c => c.family))) {
  const o = node('option', human(family), $('family'));
  o.value = family;
}
for (const v of VARIANTS) {
  const o = node('option', human(v.id), $('variant'));
  o.value = v.id;
}
function table(parent, headers, rows) {
  const t = node('table', null, parent),
    head = node('tr', null, node('thead', null, t));
  headers.forEach(h => node('th', h, head));
  const body = node('tbody', null, t);
  for (const row of rows) {
    const tr = node('tr', null, body);
    row.forEach(cell => node('td', cell, tr));
  }
}
function section(title) {
  node('h3', title, $('detail'));
}
function show(c) {
  selected = c.id;
  const d = $('detail'),
    r = reports.get(c.id);
  d.replaceChildren();
  for (const text of [human(c.family), human(c.variant), `Expected: ${human(c.expected)}`])
    node('span', text, d).className = 'tag';
  node('h2', c.title, d).style.marginTop = '20px';
  node('p', c.prompt, d).className = 'prompt';
  node(
    'p',
    `${r.runtime === 'controller_available' ? 'Approach/follow controller exists' : 'Additional controller work required'} · Full case unmeasured`,
    d,
  ).className = 'pending';
  const result = evaluation.results.find(r => r.id === c.id);
  section('Geometry + animation fitting experiment');
  if (result?.component === 'measured') {
    node(
      'p',
      'Measured component: final chopping placement. Full interaction remains unmeasured. A zero fitted gap is expected by construction.',
      d,
    );
    table(
      d,
      ['Method', 'Placement result', 'Strike gap', 'Cycle tip depth', 'Impact phase'],
      result.methods.map(m => [
        m.method,
        m.status,
        m.strikeError == null ? '—' : (m.strikeError * 100).toFixed(2) + ' cm',
        m.maxCycleTipPenetration == null ? '—' : (m.maxCycleTipPenetration * 100).toFixed(2) + ' cm',
        m.strikePhase == null ? '—' : (m.strikePhase * 100).toFixed(1) + '%',
      ]),
    );
    node('a', 'Open the chopping comparison lab', d).href = './contact.html';
  } else node('p', result?.reason ?? 'No component execution available.', d);
  section('Scene instances');
  table(
    d,
    ['Role / ID', 'Model', 'Start / attachment'],
    c.entities.map(e => [
      e.id,
      human(e.asset),
      e.position ? `[${e.position.map(v => v.toFixed(2)).join(', ')}] · scale ${e.scale}` : JSON.stringify(e.state),
    ]),
  );
  section('Steps');
  const list = node('ol', null, d);
  for (const step of c.steps)
    node(
      'li',
      `${human(step.action)}: ${step.actor}${step.target ? ' → ' + step.target : ''}${step.item ? ' · item ' + step.item : ''}${step.tool ? ' · tool ' + step.tool : ''}${step.durationS ? ' · ' + step.durationS + ' s' : ''}`,
      list,
    );
  if (c.events.length) {
    section('Injected events');
    node('pre', JSON.stringify(c.events, null, 2), d);
  }
  section('Existing motion and movable parts');
  if (r.motions.length || r.parts.length)
    table(
      d,
      ['Role', 'Motion / part', 'Asset finding'],
      [
        ...r.motions.map(m => [
          m.entity,
          m.action ?? m.native,
          m.found
            ? m.moving
              ? 'Moving animation track verified'
              : 'STATIC TRACK: procedural motion needed'
            : 'Missing motion',
        ]),
        ...r.parts.map(p => [
          p.entity,
          p.node,
          p.found ? 'Separate node verified; author hinge and limits' : 'Missing part',
        ]),
      ],
    );
  else
    node(
      'p',
      'Static models suffice for this spatial constraint; placement and collision logic are still required.',
      d,
    );
  if (r.poseGaps.length) {
    const ul = node('ul', null, d);
    r.poseGaps.forEach(g => node('li', g, ul));
  }
  section('Controller requirements');
  node(
    'p',
    r.missing.length
      ? r.missing.map(human).join(', ')
      : 'Existing approach/follow controller; this scenario still needs a full trajectory evaluation.',
    d,
  );
  r.labOnly.forEach(t => node('p', t, d));
  section('Acceptance checks');
  table(
    d,
    ['Check', 'Required evidence', 'Result'],
    c.checks.map(id => [
      CHECKS[id].label,
      CHECKS[id].evidence +
        (CHECKS[id].max != null ? ` Threshold: ${CHECKS[id].max.toFixed(3)} ${CHECKS[id].unit}.` : ''),
      'Unmeasured',
    ]),
  );
  const details = node('details', null, d);
  node('summary', 'Full machine-readable case', details);
  node('pre', JSON.stringify(c, null, 2), details);
  document
    .querySelectorAll('#cases button')
    .forEach(b => b.setAttribute('aria-current', String(b.dataset.id === c.id)));
}
function filter() {
  const q = $('search').value.trim().toLowerCase();
  const visible = cases.filter(
    c =>
      (!$('family').value || c.family === $('family').value) &&
      (!$('split').value || c.split === $('split').value) &&
      (!$('variant').value || c.variant === $('variant').value) &&
      (!q || `${c.id} ${c.title} ${c.prompt}`.toLowerCase().includes(q)),
  );
  $('cases').replaceChildren();
  $('count').textContent = `${visible.length} matching cases`;
  for (const c of visible) {
    const b = node('button', c.title, $('cases'));
    b.dataset.id = c.id;
    node('small', `${human(c.variant)} · ${human(c.split)}`, b);
    b.onclick = () => show(c);
  }
  if (visible.length) show(visible.find(c => c.id === selected) ?? visible[0]);
  else $('detail').replaceChildren(node('p', 'No matching cases.'));
}
for (const id of ['family', 'split', 'variant', 'search']) $(id).addEventListener('input', filter);
$('download').onclick = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify({ schemaVersion: 1, checks: CHECKS, cases, audit, evaluation }, null, 2)], {
      type: 'application/json',
    }),
  );
  const a = node('a');
  a.href = url;
  a.download = 'INTERACTION_SUITE.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
filter();
