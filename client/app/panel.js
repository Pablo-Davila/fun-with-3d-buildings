import { subjects, byId, CATEGORIES } from '/shared/catalog/index.js';
import {
  sceneQuestions,
  samePlaceQuestion,
  categoryQuestions,
  castQuestions,
  CATEGORY_IDS,
  detailQuestions,
  placeQuestions,
  placementQuestions,
  mainQuestion,
} from '/shared/questions.js';

// Every question the server can ask, including the optional work questions, so any answer can be labelled.
const QUESTIONS = {
  ...sceneQuestions(),
  ...samePlaceQuestion(),
  ...categoryQuestions(),
  ...castQuestions(CATEGORY_IDS),
  ...placeQuestions(),
  ...Object.assign({}, ...subjects.map(s => detailQuestions(s, { work: true }))),
};
const PRICE_PER_TOKEN = 0.042 / 1e6; // TypeSafe jev-1.14 input price, USD
const MAX_OPTIONS = 5;

const el = (tag, className, text) =>
  Object.assign(document.createElement(tag), className ? { className } : {}, text != null ? { textContent: text } : {});

// Reuses the child with data-key=key so bar widths animate between updates.
function keyed(parent, key, create) {
  let node = parent.querySelector(`:scope > [data-key="${CSS.escape(key)}"]`);
  if (!node) {
    node = create();
    node.dataset.key = key;
  }
  parent.append(node);
  return node;
}
function prune(parent, keys) {
  for (const child of [...parent.children]) if (child.dataset.key && !keys.has(child.dataset.key)) child.remove();
}

function bar(parent, key, label, value, lead) {
  const row = keyed(parent, key, () => {
    const r = el('div', 'row');
    r.append(el('span', 'label'), Object.assign(el('span', 'bar'), { innerHTML: '<i></i>' }), el('span', 'num'));
    return r;
  });
  row.children[0].textContent = label;
  row.children[1].firstChild.style.width = Math.round(value * 1000) / 10 + '%';
  row.children[2].textContent = value.toFixed(3);
  row.classList.toggle('lead', Boolean(lead));
}

// A collapsible block: a <summary> heading over a body. Keyed reuse keeps its open state across updates.
function collapsible(className, bodyClass, open = true) {
  const block = el('details', className);
  block.open = open;
  block.append(el('summary'), el('div', bodyClass));
  return block;
}

// One block per answer, titled with its result ("time → night"), its probability bars collapsed.
function answerBlock(parent, key, answer) {
  // The main-subject and placement choices' options are the page's cast.
  const cast = Object.keys(answer.probabilities ?? {}).filter(id => byId.has(id)),
    owner = byId.get(key.split('.')[0]);
  const anyone = /\.(by_side|facing_how)$/.test(key) ? subjects.slice(0, 2).map(s => s.id) : cast;
  const question = (owner && placementQuestions(owner, anyone)[key]) ?? QUESTIONS[key] ?? mainQuestion(cast)[key];
  const name = key.split('.').at(-1);
  const block = keyed(parent, key, () => collapsible('answer', 'bars', false));
  const [title, bars] = block.children;
  const shown = new Set();
  if (!question) {
    title.textContent = `${name} → ${answer.number ?? answer.choice ?? (answer.noul >= 0.5 ? 'yes' : 'no')}`;
    block.title = '';
    prune(bars, shown);
    return;
  }
  if (answer.type === 'noul') {
    title.textContent = `${name} → ${answer.noul >= 0.5 ? 'yes' : 'no'} ${answer.noul.toFixed(2)}`;
    bar(bars, 'p', 'yes', answer.noul, answer.noul >= 0.5);
    shown.add('p');
  } else {
    const options =
      answer.type === 'score' ? question.criteria.map((_, i) => String(i)) : Object.keys(question.criteria);
    const probabilities = answer.probabilities ?? { [answer.choice ?? Math.round(answer.score)]: 1 };
    const lead = answer.type === 'score' ? String(Math.round(answer.score)) : answer.choice;
    const list =
      options.length > MAX_OPTIONS
        ? [...options].sort((a, b) => (probabilities[b] ?? 0) - (probabilities[a] ?? 0)).slice(0, MAX_OPTIONS)
        : options;
    title.textContent =
      answer.type === 'score'
        ? `${name} ${answer.score.toFixed(2)} → ${question.criteria[Math.round(answer.score)]}`
        : `${name} → ${answer.choice}`;
    for (const option of list) {
      const label = answer.type === 'score' ? option + ' · ' + question.criteria[option] : option;
      bar(bars, option, label, probabilities[option] ?? 0, option === lead);
      shown.add(option);
    }
  }
  prune(bars, shown);
  block.title = typeof question.instructions === 'string' ? question.instructions : '';
}

export function createPanel(root) {
  const sections = {
    scene: root.querySelector('#scene-answers'),
    cast: root.querySelector('#cast'),
    subjects: root.querySelector('#subject-answers'),
  };
  const meta = id => root.querySelector('#' + id);
  const counters = { requests: 0, failures: 0, tokens: 0 };

  return {
    render(body, plan, latency) {
      const answers = body.answers;
      // Scenery grouped by section: scene.lighting.sky → "lighting" › "sky".
      const sceneKeys = Object.keys(answers).filter(k => k.startsWith('scene.'));
      const sceneSections = new Set(sceneKeys.map(k => k.split('.')[1]));
      for (const section of sceneSections) {
        const group = keyed(sections.scene, section, () => collapsible('group', 'answers'));
        group.firstChild.textContent = section;
        const keys = new Set(sceneKeys.filter(k => k.split('.')[1] === section));
        for (const key of keys) answerBlock(group.lastChild, key, answers[key]);
        prune(group.lastChild, keys);
      }
      prune(sections.scene, sceneSections);

      // Presence of every subject that got any support, strongest first; on-stage ones lead.
      const active = new Set(plan.subjects.map(s => s.id));
      const present = subjects
        .map(s => [s.id, answers[s.id + '.present']?.noul ?? 0])
        .filter(([id, p]) => p >= 0.1 || active.has(id))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8);
      const groups = Object.keys(answers)
        .filter(k => k.startsWith('cast.') && k.endsWith('.any'))
        .map(k => [k, answers[k].noul])
        .filter(([, p]) => p >= 0.1);
      for (const [key, p] of groups) bar(sections.cast, key, 'any ' + CATEGORIES[key.slice(5, -4)], p, p >= 0.5);
      for (const [id, p] of present) bar(sections.cast, id, byId.get(id).label, p, active.has(id));
      const unlisted = answers['cast.unlisted']?.noul ?? 0;
      bar(sections.cast, 'cast.unlisted', 'not in catalog', unlisted, unlisted >= 0.5);
      prune(sections.cast, new Set([...groups.map(([k]) => k), ...present.map(([id]) => id), 'cast.unlisted']));

      for (const s of plan.subjects) {
        const group = keyed(sections.subjects, s.id, () => collapsible('group', 'answers'));
        group.firstChild.textContent = byId.get(s.id).label;
        const keys = new Set(Object.keys(answers).filter(k => k.startsWith(s.id + '.') && !k.endsWith('.present')));
        for (const key of keys) answerBlock(group.lastChild, key, answers[key]);
        prune(group.lastChild, keys);
      }
      prune(sections.subjects, active);

      counters.requests += body.calls.length;
      counters.tokens += body.inputTokens;
      meta('m-latency').textContent =
        `${Math.round(latency)} ms (${body.calls.map(c => c.ms + ' ms').join(' + ')} Jev)`;
      meta('m-calls').textContent = body.calls.map(c => c.questions + ' questions').join(' + ');
      meta('m-tokens').textContent =
        `${body.inputTokens} · session ${counters.tokens} ≈ $${(counters.tokens * PRICE_PER_TOKEN).toFixed(4)}`;
      meta('m-requests').textContent = counters.requests;
      meta('m-model').textContent = body.model ?? '—';
      meta('raw-json').textContent = JSON.stringify(body, null, 1);
    },
    fail(message) {
      meta('m-failures').textContent = ++counters.failures;
      const raw = meta('raw-json');
      try {
        raw.textContent = JSON.stringify({ ...JSON.parse(raw.textContent), error: message }, null, 1);
      } catch {
        raw.textContent = message;
      }
    },
    clear() {
      for (const section of Object.values(sections)) section.replaceChildren();
    },
  };
}
