import { SCENE_CASES, INTERACTION_CONTRACTS } from '../specs/scene-cases.js';
import { snapshotForBeat } from '../specs/scene-oracle.js';
import { evaluateJevScene } from '../specs/scene-live-evaluation.js';
import report from '../results/scene-results.js';

const $ = id => document.getElementById(id),
  node = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
const json = value => JSON.stringify(value, null, 2),
  s = report.summary;
let current = SCENE_CASES[0],
  beatIndex = 0,
  revision = 0,
  busy = false,
  enabled = false;
$('summary').textContent =
  `${s.scenes} scenes · ${s.sequentialScenes} sequential · ${s.beats} beats · ${s.passedBeats} beats pass checks · ${s.failedBeats} beats fail checks · ${s.unsupported} unsupported`;
function table(headers, rows) {
  const t = node('table'),
    head = node('tr');
  for (const h of headers) head.append(node('th', h));
  t.append(head);
  for (const row of rows) {
    const tr = node('tr');
    for (const v of row) tr.append(node('td', typeof v === 'string' ? v : json(v)));
    t.append(tr);
  }
  return t;
}
function section(parent, title) {
  parent.append(node('h2', title));
  const e = node('div');
  parent.append(e);
  return e;
}
for (const c of SCENE_CASES) {
  const option = node('option', c.title);
  option.value = c.id;
  $('scene').append(option);
}
function render() {
  const result = report.results.find(r => r.id === current.id),
    b = current.beats[beatIndex],
    r = result.beats[beatIndex];
  $('timeline').replaceChildren();
  current.beats.forEach((b, n) => {
    const button = node('button', `${n + 1}. ${b.id} · ${result.beats[n].execution}`, result.beats[n].execution);
    button.setAttribute('aria-current', String(n === beatIndex));
    button.onclick = () => {
      beatIndex = n;
      render();
    };
    $('timeline').append(button);
  });
  const detail = $('detail');
  detail.replaceChildren(node('p', b.text, 'story'));
  detail.append(
    node(
      'p',
      `Controller check: ${r.execution}. Story goal achieved: ${r.execution === 'unsupported' ? 'unmeasured' : r.goalAchieved ? 'yes within these component checks' : 'no'}. Jev interpretation: unmeasured in this offline run.`,
      r.execution,
    ),
  );
  if (current.note) detail.append(node('p', current.note, 'scope'));
  if (r.missing) detail.append(node('p', 'Missing: ' + r.missing.join(', '), 'unsupported'));
  const columns = node('div', undefined, 'columns');
  detail.append(columns);
  const objects = section(columns, 'Participants and desired fields');
  objects.append(
    table(
      ['Instance', 'Asset', 'Fields'],
      snapshotForBeat(current, b).map(o => [o.id, o.asset, o.fields]),
    ),
  );
  const interactions = section(columns, 'Interactions and execution rules');
  if (!b.interactions.length)
    interactions.append(node('p', 'No active action. Desired object states above may still require a transition.'));
  for (const i of b.interactions) {
    const contract = INTERACTION_CONTRACTS[i.type],
      card = node('div', undefined, 'contract');
    card.append(
      node('h3', i.type),
      node(
        'pre',
        json({
          roles: i.roles,
          selectedParameters: i.parameters,
          parameterRules: contract.parameters,
          profile: contract.profile ?? null,
          adapter: contract.adapter,
          execution: contract.execution,
          effects: contract.effects,
        }),
      ),
    );
    interactions.append(card);
  }
  const resolved = section(detail, 'Resolved execution plan');
  resolved.append(node('pre', json(r.resolvedPlan)));
  resolved.append(
    node(
      'p',
      'This is the planner output from authored fields. For an unsupported beat it is shown for diagnosis and is not executed.',
    ),
  );
  const checks = section(detail, 'Expected outcomes and observed checks');
  checks.append(
    table(
      ['Check', 'Expected', 'Observed', 'Result'],
      r.checks.map(c => [
        c.kind + (c.entity ? ': ' + c.entity + '.' + (c.field ?? 'present') : ''),
        c.equals ??
          c.expected ??
          c.roles ??
          c.entities ??
          (c.kind === 'noFallReplay' ? false : c.actor ? { actor: c.actor, target: c.target } : null),
        c.actual ?? null,
        c.pass === null ? 'unmeasured' : c.pass ? 'pass' : 'fail',
      ]),
    ),
  );
  const actual = section(detail, 'Observed controller state');
  actual.append(node('pre', r.actual ? json(r.actual) : 'Not executed: no registered adapter for this beat.'));
}
$('scene').onchange = () => {
  revision++;
  current = SCENE_CASES.find(c => c.id === $('scene').value);
  beatIndex = 0;
  $('live-results').textContent = busy
    ? 'Scene changed; the current request will finish and remaining requests will be skipped.'
    : 'No live semantic checks have run for this selection.';
  render();
};
$('download').onclick = () => {
  const blob = new Blob([json({ cases: SCENE_CASES, contracts: INTERACTION_CONTRACTS, ...report })], {
      type: 'application/json',
    }),
    url = URL.createObjectURL(blob),
    a = node('a');
  a.href = url;
  a.download = 'scene-evaluation.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('live').onclick = async () => {
  if (busy || !enabled) return;
  busy = true;
  $('live').disabled = true;
  const run = ++revision,
    c = current;
  const results = [];
  $('live-results').textContent = 'Testing ' + c.title + '…';
  try {
    const result = await evaluateJevScene(c, {
      isCurrent: () => run === revision,
      onBeat: r => {
        results.push(r);
        $('live-results').textContent = json({ status: 'running', results });
      },
    });
    if (run === revision) $('live-results').textContent = json(result);
  } catch (error) {
    if (run === revision) $('live-results').textContent = json({ status: 'error', message: error.message, results });
  } finally {
    busy = false;
    $('live').disabled = !enabled;
  }
};
render();
try {
  const response = await fetch('/api/status');
  if (!response.ok) throw Error('Backend unavailable');
  const status = await response.json();
  enabled = status.configured;
  $('live').disabled = !enabled;
  $('backend').textContent = status.configured
    ? 'Ready. Live checks run only when you click the button.'
    : 'Configure TYPESAFE_API_KEY on the server to enable live checks.';
} catch {
  $('backend').textContent = 'Local backend unavailable. Offline results remain available.';
}
