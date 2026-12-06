/*
 * Scene notes. Before Jev is asked, a fast OpenAI model writes what the page's picture shows:
 * the moment, the place, sky and weather, and who and what is in it doing what. Its answer
 * is held to a JSON schema (places are the catalog's settings) and passed to Jev as short
 * labelled lines in the request state (`scene`), next to the page. The notes are a model's
 * inference, as Jev's answers are: code only lays them out, it never reads them to choose
 * anything. Without OPENAI_KEY, or when the call fails or is slow, Jev is asked without notes.
 */
import { settings } from '../shared/catalog/index.js';
import { PAGE_CHARS, storyContext, EMOTIONS } from '../shared/questions.js';

// The fastest OpenAI model tried (docs/HOW-IT-WORKS.md, "Scene notes"), with the least
// reasoning; OPENAI_MODEL and OPENAI_EFFORT (off for a model without reasoning) override them.
export const DESCRIBE_MODEL = 'gpt-5-nano';
export const DESCRIBE_EFFORT = 'minimal';
const TIMEOUT_MS = 6000;
const MAX_TOKENS = 3000;

export const DESCRIBE_TASK = [
  'You write the notes a 3D illustrator follows to draw one page of a children\'s storybook as a single picture.',
  'Use the earlier pages only to know who is who and to keep the place, time and weather the page does not change. Someone or something from earlier pages is in the picture only if this page includes or implies it.',
  'When the page does not state the place, time or weather, infer the most likely from who is there and what they do. Everything must be believable together: no stars through an overcast sky, no sunshine in a storm.',
  'Follow each field\'s description. Keep every text field under 20 words.',
].join('\n');

const text = description => ({ type: 'string', description });
const enumOf = (values, description) => ({ type: 'string', enum: [...new Set(values)], ...(description && { description }) });
const flag = description => ({ type: 'boolean', ...(description && { description }) });
const LEVELS = { clouds: ['clear', 'few', 'partly', 'mostly', 'overcast'], amount: ['none', 'light', 'moderate', 'heavy', 'downpour or blizzard'],
  wind: ['still', 'breeze', 'steady', 'strong', 'gale'] };
const object = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const other = 'Another character or thing listed here, or none.';

// Keys in the order the model fills them in: the moment first, so the rest follows from it.
export const SCENE_SCHEMA = object({
  moment: text('What the picture shows: the page\'s last action, with whatever earlier sentences of the page left there. When the page ends on a journey or moving away, it is under way.'),
  place: enumOf(settings.map(s => s.label + ' (' + s.describe + ')'), 'Where that moment is: as the page names it, else the most likely place.'),
  place_look: text('How the place looks around them: its plants, ground, buildings, water.'),
  sky: enumOf(['day', 'sunset or sunrise', 'night']), clouds: enumOf(LEVELS.clouds), stars: flag(),
  falling: enumOf(['nothing', 'rain', 'snow', 'hail']), amount: enumOf(LEVELS.amount), lightning: flag(), wind: enumOf(LEVELS.wind),
  characters: { type: 'array', description: 'Every person and creature in the picture, each once.', items: object({
    name: text('As the text calls them.'),
    kind: text('man, woman, boy or girl for a person (an adult when nothing tells their age; as earlier pages made them), person when the text gives no gender, else the creature.'),
    looks: text('How they look (age, clothes, hair), so two people of one kind look different.'),
    count: { type: 'integer', description: 'How many of them: one unless the text says more.' },
    doing: text('What they do at that moment.'), moving_through_scene: flag('Walking, running, riding or swimming from place to place.'),
    on: text('What they sit, stand or ride on: ' + other), beside: text(other), acts_on: text('What they hold, give, throw, kick, hug or chop: ' + other),
    feels: enumOf(Object.keys(EMOTIONS)),
  }) },
  things: { type: 'array', description: 'Every object the page names that a character holds, uses, gives, throws, sits, stands or rides on, is beside or makes, and every vehicle, each once. ' +
    'Not what only makes up the place (a forest\'s trees, rocks, the sea, buildings, lying snow), and not weather, light or what is in the air.', items: object({
    name: text('As the text calls it.'), count: { type: 'integer' }, state: text('What it is doing or how it is (burning, sailing, cut in half).'),
    moving_through_scene: flag(), on: text(other), beside: text(other),
  }) },
  main: text('The name of the character or thing the picture features.'),
});

// The notes as Jev reads them: one line per part of the scene, leaving out what is absent.
const yes = (flag, word) => flag ? word : '';
const join = (...parts) => parts.filter(Boolean).join('; ');
const some = value => value && !['none', 'ground', 'nothing'].includes(value.toLowerCase()) ? value : '';
const NUMBERS = ['none', 'one', 'two', 'three', 'four'];
const entry = (c, ...rest) => `- ${c.name} (${NUMBERS[c.count] ?? c.count}): ` +
  join(...rest, yes(c.moving_through_scene, 'moving through the scene'), some(c.on) && 'on ' + c.on, some(c.beside) && 'beside ' + c.beside);
export function sceneNotes(n) {
  return [
    'Moment: ' + n.moment,
    'Place: ' + n.place + ' — ' + n.place_look,
    'Sky: ' + join(n.sky, n.clouds === 'clear' ? 'clear' : n.clouds + ' clouds', yes(n.stars, 'stars')),
    'Weather: ' + join(n.falling === 'nothing' ? 'nothing falling' : n.amount + ' ' + n.falling, yes(n.lightning, 'lightning'), n.wind === 'still' ? 'still air' : n.wind + ' wind'),
    'Characters:', ...n.characters.map(c => entry(c, c.kind + ', ' + c.looks, c.doing, some(c.acts_on) && 'acting on ' + c.acts_on, c.feels !== 'neutral' && 'feels ' + c.feels)),
    'Things:', ...n.things.map(t => entry(t, t.state)),
    'Main: ' + n.main,
  ].join('\n');
}

// A few recent notes, so a page sent again (added after it was drawn as a draft) costs nothing.
const cache = new Map();
const CACHE_SIZE = 64;

/*
 * Resolves to { text, notes, model, ms } or null. page and story as in decideScene; key is
 * the OpenAI key; request is fetch (tests pass their own).
 */
export async function describeScene({ page, story = [] }, key, request = fetch,
  { model = process.env.OPENAI_MODEL || DESCRIBE_MODEL, effort = process.env.OPENAI_EFFORT || DESCRIBE_EFFORT } = {}) {
  if (!key || typeof page !== 'string' || !page.trim() || page.length > PAGE_CHARS) return null;
  const context = storyContext(story.map(p => p.trim()).filter(Boolean));
  const prompt = (context ? 'Earlier pages:\n' + context + '\n\n' : 'This is the first page.\n\n') + 'Page to draw:\n' + page.trim();
  const id = model + ' ' + effort + '\n' + prompt;
  if (cache.has(id)) return { ...cache.get(id), ms: 0 };
  const started = performance.now();
  try {
    const response = await request('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        model, ...(effort !== 'off' && { reasoning_effort: effort }), max_completion_tokens: MAX_TOKENS,
        response_format: { type: 'json_schema', json_schema: { name: 'scene', strict: true, schema: SCENE_SCHEMA } },
        messages: [{ role: 'system', content: DESCRIBE_TASK }, { role: 'user', content: prompt }],
      }),
    });
    if (!response.ok) return null;
    const body = await response.json();
    const notes = JSON.parse(body.choices?.[0]?.message?.content ?? 'null');
    if (!notes?.moment) return null;
    const result = { text: sceneNotes(notes), notes, model: body.model ?? model, ms: Math.round(performance.now() - started) };
    cache.set(id, result);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value);
    return result;
  } catch {
    return null;
  }
}
