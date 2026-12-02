import { subjects } from '/shared/catalog/index.js';
import { interpret, activeIds } from '/shared/interpret.js';
import { createStage } from './stage.js';
import { createPanel } from './panel.js';

const DEBOUNCE_MS = 250;
const EXAMPLES = [
  'A fox walks up to a horse and stops beside it',
  'A horse walks very slowly to the right. A fox follows the horse quickly',
  'A farmer chops wood under an autumn oak tree while two dogs play nearby',
  'A T-rex chases a running horse across the mountain plateau',
  'A red sports car drives down a city street at night in the rain',
  'In a cozy cafe, a king sits eating chocolate cake while a witch casts a spell',
  'A pirate ship sails past a dolphin on choppy open water at sunset',
  'I can\'t believe you forgot my birthday again.',
]
const EMPTY_PLAN = interpret({});

const input = document.querySelector('#input');
const status = document.querySelector('#status');
const panelElement = document.querySelector('#panel');
const toggle = document.querySelector('#panel-toggle');
const stage = createStage(document.querySelector('#stage'));
const panel = createPanel(panelElement);

function setStatus(state, text) {
  status.className = state;
  status.querySelector('#status-text').textContent = text;
}
// The scene centres in the space left by the readings panel and the composer.
function updateInsets() {
  const open = !panelElement.classList.contains('hidden');
  stage.setInsets(open ? panelElement.getBoundingClientRect().width : 0, innerHeight - document.querySelector('#composer').getBoundingClientRect().top);
}
function setPanel(open) {
  panelElement.classList.toggle('hidden', !open);
  document.body.classList.toggle('panel-open', open);
  toggle.setAttribute('aria-expanded', open);
  updateInsets();
}
toggle.addEventListener('click', () => setPanel(panelElement.classList.contains('hidden')));
addEventListener('resize', updateInsets);
setPanel(innerWidth > 800);

// The previous plan feeds hysteresis (who stays on stage, which setting holds).
let previous = { active: new Set(), setting: null };
let inFlight = false, queued = null, debounce, prefetch;

async function evaluate(text) {
  if (inFlight) { queued = text; return; }
  inFlight = true;
  const started = performance.now();
  setStatus('pending', 'Jev is deciding…');
  try {
    const response = await fetch('/api/scene', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft: text, active: [...previous.active] }),
    });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error ?? response.statusText);
    if (!input.value.trim()) return;
    const plan = interpret(body.answers, previous);
    previous = { active: activeIds(plan), setting: plan.setting };
    stage.apply(plan);
    panel.render(body, plan, performance.now() - started);
    prefetch ??= stage.prefetch(subjects);
    const missing = plan.unlisted > .8 ? ' · part of that isn\'t in the catalog' : '';
    setStatus('done', `responded ${Math.round(performance.now() - started)} ms${missing}`);
  } catch (error) {
    panel.fail(String(error.message));
    setStatus('error', error.message);
  } finally {
    inFlight = false;
    const next = queued;
    queued = null;
    if (next) evaluate(next);
  }
}

function onInput() {
  clearTimeout(debounce);
  const text = input.value.trim();
  document.querySelector('#examples').hidden = Boolean(text);
  updateInsets();
  if (!text) {
    queued = null;
    previous = { active: new Set(), setting: null };
    stage.apply(EMPTY_PLAN);
    panel.clear();
    setStatus('', 'waiting for input');
    return;
  }
  setStatus('pending', 'Jev is deciding…');
  debounce = setTimeout(() => evaluate(text), DEBOUNCE_MS);
}
input.addEventListener('input', onInput);

for (const example of EXAMPLES) {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: example });
  button.addEventListener('click', () => { input.value = example; onInput(); input.focus(); });
  document.querySelector('#examples').append(button);
}

stage.apply(EMPTY_PLAN);
try {
  const { configured } = await (await fetch('/api/status')).json();
  setStatus('', configured ? 'waiting for input' : 'add TYPESAFE_API_KEY to .env for live scenes');
} catch { setStatus('error', 'server unavailable, reload to reconnect'); }
input.disabled = false;
input.focus();
