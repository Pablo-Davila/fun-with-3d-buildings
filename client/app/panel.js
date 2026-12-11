import { byId, settings } from '../../shared/catalog/index.js';
import { sceneQuestions, placeQuestions } from '../../shared/questions.js';
import { sentences } from '../../shared/sentences.js';
import { el } from './dom.js';

/*
 * The readings panel (the bug button), for readers: what is happening on the page, in words. The steps the page was
 * split into, what the step on stage does, who is in the picture and what each is doing, the setting as it is
 * drawn, and how long it all took.
 */

const QUESTIONS = { ...sceneQuestions(), ...placeQuestions(settings[0].id) };
const PRICE_PER_TOKEN = 0.042 / 1e6; // TypeSafe jev-1.14 input price, USD
const MARKS = { completed: '✓', playing: '▸', failed: '✗', blocked: '✗' };
const UNLISTED = 0.75; // as sure as this that the page names something no model can show
const FACING = { toward: 'faces', with: 'faces the same way as', away: 'turns away from' };

const seconds = ms => (ms == null ? '—' : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`);
const words = id =>
  id
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase();
const capital = text => text.charAt(0).toUpperCase() + text.slice(1);
// The words before a criterion's colon: "Light: a daytime sky" → "Light".
const short = text => (text ?? '').split(':')[0];
// A 0–1 level of a score question, named by its criterion ("A few clouds"); `some`: '' for its lowest ("None").
const levelName = (key, level, some = false) =>
  (some && Math.round(level * 4) < 1 ? '' : QUESTIONS[key]?.criteria[Math.round(level * 4)]) ?? '';
// The likeliest of a 0–1 weighting ({ light: .8, dark: .2 }).
const likeliest = weights => Object.entries(weights ?? {}).reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])[0];

// How the story calls one on stage: "Anna", "the girl", or the model's own name.
function nameOf(plan, id) {
  const role = plan.roles?.[id];
  if (role) return /^\p{Lu}/u.test(role) ? role : 'the ' + role;
  return 'the ' + (byId.get(id)?.label ?? words(id));
}
// "pick_up" → "picks up".
function verb(action) {
  const [first, ...rest] = action.split('_');
  const third = /(s|sh|ch|x|z)$/.test(first)
    ? first + 'es'
    : /[^aeiou]y$/.test(first)
      ? first.slice(0, -1) + 'ies'
      : first + 's';
  return [third, ...rest].join(' ');
}

// The step's action as a sentence: "The girl picks up the pear", "The farmer chops the oak with the axe".
function actionText(work, plan) {
  const i = work?.intent;
  if (!i?.action || !i.actorId) return null;
  const actors = (i.actors ?? [i.actorId]).map(id => nameOf(plan, id)).join(' and ');
  const target =
    i.targetId && !['stand', 'stop'].includes(i.action)
      ? ` ${i.profile === 'support' ? 'on ' : ''}${nameOf(plan, i.targetId)}`
      : '';
  const tool = i.tool ? ` with ${nameOf(plan, i.tool)}` : '';
  const to = i.destination ? ` to ${nameOf(plan, i.destination)}` : '';
  return capital(`${actors} ${verb(i.action)}${target}${tool}${to}`);
}

// What one on stage is doing, in a few words: "running · follows the man · holds the axe".
function doing(plan, s, holding) {
  const def = byId.get(s.id),
    clip = likeliest(s.clips);
  const parts = [];
  // One on another is said to be on it, rather than how its clip describes them (a seat's "sitting on a chair").
  if (clip && !s.on && def.clips?.[clip]?.describe) parts.push(def.clips[clip].describe);
  if (s.interaction)
    parts.push(`${s.interaction.kind === 'follow' ? 'follows' : 'goes to'} ${nameOf(plan, s.interaction.target)}`);
  if (s.on) parts.push(`on ${nameOf(plan, s.on)}`);
  else if (s.by?.target) parts.push(`${s.by.along ? 'with' : 'beside'} ${nameOf(plan, s.by.target)}`);
  const { facing } = s;
  if (facing?.target && facing.target !== s.interaction?.target && (facing.weight ?? 1) >= 0.5)
    parts.push(`${FACING[facing.how] ?? 'faces'} ${nameOf(plan, facing.target)}`);
  const held = Object.entries(holding ?? {})
    .filter(([, holder]) => holder === s.id)
    .map(([item]) => nameOf(plan, item));
  if (held.length) parts.push('holds ' + held.join(' and '));
  return parts.join(' · ');
}

// The setting as drawn: [label, value] rows, leaving out what isn't there.
function settingRows(plan) {
  const place = settings.find(s => s.id === plan.setting);
  if (!place || place.id === 'none') return [['Place', 'blank paper']];
  const rows = [['Place', place.label]];
  const { build } = plan;
  if (build) {
    const water = likeliest(build.water);
    if (water && water !== 'none') rows.push(['Water', short(QUESTIONS['scene.place.water'].criteria[water])]);
    const land = [levelName('scene.place.hills', build.hills), build.mountains >= 0.5 && 'mountains']
      .filter(Boolean)
      .join(', ');
    if (land) rows.push(['Land', land]);
  }
  const sky = short(QUESTIONS['scene.lighting.sky'].criteria[likeliest(plan.lighting.sky)]);
  const lights = [plan.sky.stars > 0 && 'stars', plan.sky.shootingStars > 0 && 'shooting stars'];
  rows.push(['Sky', [sky, ...lights].filter(Boolean).join(', ')]);
  rows.push(['Light', short(QUESTIONS['scene.lighting.direction'].criteria[likeliest(plan.lighting.direction)])]);
  rows.push(['Clouds', levelName('scene.sky.clouds', plan.sky.clouds)]);
  const falling = Object.entries(plan.precipitation ?? {})
    .filter(([, v]) => v > 0)
    .map(([k]) => words(k));
  rows.push(['Weather', falling.length ? falling.join(', ') : 'dry']);
  rows.push(['Wind', levelName('scene.wind.strength', plan.wind)]);
  const fog = [levelName('scene.fog.density', plan.fog.density, true), plan.fog.ground > 0 && 'low mist'];
  if (fog.some(Boolean)) rows.push(['Fog', fog.filter(Boolean).join(', ')]);
  const air = Object.entries(plan.particles ?? {})
    .filter(([, v]) => v > 0)
    .map(([k]) => words(k));
  if (air.length) rows.push(['In the air', air.join(', ')]);
  const ground = [
    levelName('scene.ground.snow', plan.ground?.snow ?? 0, true).toLowerCase(),
    levelName('scene.ground.puddles', plan.ground?.puddles ?? 0, true).toLowerCase(),
  ].filter(Boolean);
  if (ground.length) rows.push(['Ground', ground.join(', ')]);
  return rows;
}

// Label → value rows; `about` is shown on hover.
function facts(parent, rows) {
  parent.replaceChildren(
    ...rows.filter(Boolean).map(([label, value, about]) => {
      const row = el('div', 'fact');
      row.append(el('span', 'label', label), el('span', 'value', value));
      if (about) row.title = about;
      return row;
    }),
  );
}

export function createPanel(root) {
  const part = id => root.querySelector('#' + id);
  const session = { tokens: 0, counted: new WeakSet() }; // each step counted once, by its answers

  // The page's steps, each marked as it plays, who split them (the LLM, with its line of reasoning, or none needed).
  function renderPage({ expansion, sequence = [] }) {
    const steps = sentences(expansion?.output ?? '');
    const list = el('ol', 'steps');
    steps.forEach((text, i) => {
      const status = sequence[i]?.status ?? 'waiting',
        item = el('li', status);
      item.append(el('span', 'mark', MARKS[status] ?? '·'), el('span', 'text', text));
      if (sequence[i]?.error) item.append(el('span', 'error', sequence[i].error));
      list.append(item);
    });
    const how = !expansion?.output
        ? ''
        : expansion.ms != null
          ? `Split into steps by the LLM${expansion.reason ? ': ' + expansion.reason : '.'}`
          : 'One step per sentence: Jev found no split needed, so the LLM was skipped.',
      why = how && el('p', 'why', how);
    part('page-steps').replaceChildren(...[why, list].filter(Boolean));
    const at = sequence.length;
    part('step-title').textContent = at && steps.length > 1 ? `now · step ${at} of ${steps.length}` : 'now';
  }

  // Who acts, what they do, and what the step changes.
  function renderNow({ answers, work }, plan) {
    const chosen = answers['sequence.actor']?.choice,
      actor = plan.subjects.some(s => s.id === chosen) ? chosen : null;
    // Who else the step changes, besides whoever acts.
    const changed = plan.subjects
      .filter(s => s.id !== actor && (answers['sequence.change.' + s.id]?.noul ?? 0) >= 0.5)
      .map(s => nameOf(plan, s.id));
    const moved = (answers['sequence.location']?.noul ?? 0) >= 0.5,
      action = actionText(work, plan);
    const rows = [
      action ? ['Action', action] : actor && ['Who acts', capital(nameOf(plan, actor))],
      work?.status === 'blocked' && ['Can’t play', work.reason],
      changed.length && [action || actor ? 'Also changes' : 'Changes', changed.join(', ')],
      moved && ['New place', settings.find(s => s.id === plan.setting)?.label ?? 'blank paper'],
    ].filter(Boolean);
    facts(part('step-answers'), rows);
    part('step-answers').closest('details').hidden = !rows.length;
  }

  // Each one in the picture: their name, how sure Jev is they are there, and what they are doing.
  function renderCast({ answers }, plan, holding) {
    const cast = part('cast');
    cast.replaceChildren(
      ...plan.subjects.map(s => {
        const sure = answers[s.id + '.present']?.noul,
          who = el('div', 'who'),
          head = el('div', 'name');
        const role = plan.roles?.[s.id],
          label = byId.get(s.id)?.label ?? words(s.id),
          named = role && role !== label;
        head.append(el('span', 'called', capital(named ? role : label) + (s.count > 1 ? ` ×${s.count}` : '')));
        if (named) head.append(el('span', 'model', label));
        if (sure != null) {
          const meter = Object.assign(el('span', 'bar'), { innerHTML: '<i></i>', title: `${Math.round(sure * 100)}%` });
          meter.firstChild.style.width = Math.round(sure * 100) + '%';
          head.append(meter);
        }
        who.append(head);
        const now = doing(plan, s, holding);
        if (now) who.append(el('div', 'doing', now));
        return who;
      }),
    );
    if (!plan.subjects.length) cast.append(el('p', 'note', 'No one yet'));
    if ((answers['cast.unlisted']?.noul ?? 0) >= UNLISTED)
      cast.append(el('p', 'note', 'The page names something there is no model for.'));
  }

  // How long each part took, and what Jev cost.
  function renderTime(body, deciding) {
    const { expansion, calls = [], count } = body;
    if (!session.counted.has(body.answers)) {
      session.counted.add(body.answers);
      session.tokens += body.inputTokens ?? 0;
    }
    const questions = calls.reduce((sum, c) => sum + c.questions, 0),
      jevMs = calls.reduce((sum, c) => sum + c.ms, 0),
      cost = tokens => `$${(tokens * PRICE_PER_TOKEN).toFixed(4)}`;
    facts(part('timing'), [
      expansion?.checkMs != null && [
        'Draft check · Jev',
        seconds(expansion.checkMs),
        'Jev checks the page doesn’t stop mid-sentence',
      ],
      expansion?.splitMs != null && [
        'Step check · Jev',
        seconds(expansion.splitMs),
        expansion.ms == null
          ? 'Jev finds each sentence is one step as written'
          : 'Jev finds the page needs splitting into steps',
      ],
      expansion?.ms != null && [
        'Splitting · LLM',
        seconds(expansion.ms),
        'A language model splits the page into steps',
      ],
      calls.length && [
        'Scene · Jev',
        `${seconds(jevMs)} · ${questions} questions`,
        `${calls.length} rounds, each building on the last`,
      ],
      count && ['Counting · LLM', seconds(count.ms), 'A language model counts how many of each, while Jev answers'],
      body.roundTripMs != null && ['This step', seconds(body.roundTripMs)],
      ['This page', seconds(deciding), 'Deciding only: not loading or playing'],
      [
        'Cost',
        `${cost(body.inputTokens ?? 0)} this step · ${cost(session.tokens)} so far`,
        `${(body.inputTokens ?? 0).toLocaleString('en')} Jev tokens this step`,
      ],
    ]);
  }

  return {
    /*
     * report   the step's /api/scene reply, with `expansion` (the page's split), `sequence` (the steps played so far),
     *          `work` (its action) and `holding` (who holds what)
     * plan     the plan after the step
     * about    { deciding: the models' time for the page so far }
     */
    render(report, plan, { deciding }) {
      renderPage(report);
      renderNow(report, plan);
      renderCast(report, plan, report.holding);
      facts(part('scene-answers'), settingRows(plan));
      renderTime(report, deciding);
    },
    clear() {
      for (const id of ['page-steps', 'step-answers', 'cast', 'scene-answers', 'timing']) part(id).replaceChildren();
      part('step-title').textContent = 'now';
    },
  };
}
