// Splits a page into short ordered steps, one action each, with a small LLM (llm.js). Without a key the page is
// played as written, in one step.
import { PAGE_CHARS, recentPages } from '../shared/questions.js';
import { askLlm, llmKey } from './llm.js';

export const PROMPT =
  "Expand ONLY page into short ordered sentences, one action per line. Earlier story and completed steps ALREADY PLAYED: never repeat them. World is only INITIAL state; track changes after every generated step, including sitting within this page. Preserve every requested event, location, time and effect, and how each is done (runs, sneaks, gently). Split compound actions, even in the same page: sit, stand, approach, pick up. Insert standing before a seated actor moves or picks up. Introduce a new participant in its own sentence before another approaches it. A group is ONE participant: keep its number. Establish a new location before its actions. Preserve names; repeat descriptions ONLY if the user explicitly supplied them. Catalog IDs in world are not descriptions. Keep held items in hand during approaches; release only when requested. Put down unrelated tools before switching tasks. Board before sailing together; keep passengers aboard. Mounted actors dismount before walking independently. Move only the next action's actor, not the recipient. Preserve unrelated objects and backgrounds within a place; leave old scenery behind on a location change. Keep weather effects together. Play a spell before introducing its result. Do not invent actions, descriptions, objects or outcomes. Return only sentences, at most 12 lines and 1500 characters. Copy simple requests unchanged. Words added to a drawn page continue it (see the request).";

// Worked examples, sent before the request: [request, steps].
const EXAMPLE_PAIRS = [
  [
    { story: ['A fox stands beside a horse in a meadow.'], page: 'An oak tree is in the background.' },
    ['An oak tree is in the background.'],
  ],
  [
    { story: [], page: 'Four pears lie on a blanket next to a cook.' },
    ['Four pears lie on a blanket.', 'The cook stands next to the blanket.'],
  ],
  [
    { story: [], page: 'A shepherd and her six goats dance on a hill.' },
    ['A shepherd dances on a hill.', 'Six goats dance beside the shepherd.'],
  ],
  [
    { story: ['A farmer is cutting an oak tree.'], page: 'He picks up an apple.' },
    [
      'The farmer stops cutting.',
      'The farmer puts down the axe.',
      'The farmer walks to the apple.',
      'The farmer picks up the apple.',
    ],
  ],
  [
    {
      story: ['A witch casts a magic spell.'],
      completed: ['The witch casts a magic spell.'],
      world: { holding: {}, seated: {} },
      page: 'and makes a lantern appear.',
    },
    ['A lantern appears in front of the witch.'],
  ],
  [
    { story: [], page: 'A girl sits on a chair in a garden and picks up a pear.' },
    [
      'The girl sits on the chair in the garden.',
      'The girl stands up from the chair.',
      'The girl walks to the pear.',
      'The girl picks up the pear.',
    ],
  ],
  [
    {
      story: [],
      world: { holding: {}, seated: {} },
      page: 'Mira, the girl, holds a pear beside a pond in a forest. Lena, the noblewoman, sits on the ground beside the pond. Mira gives the pear to Lena. Lena throws the pear and kicks Mira.',
    },
    [
      'Mira, the girl, holds the pear beside a pond in a forest.',
      'Lena, the noblewoman, sits on the ground beside the pond.',
      'Mira, the girl, approaches Lena, the noblewoman, while holding the pear.',
      'Mira, the girl, gives the pear to Lena, the noblewoman.',
      'Lena, the noblewoman, stands up from the ground.',
      'Lena, the noblewoman, throws the pear.',
      'Lena, the noblewoman, approaches Mira, the girl.',
      'Lena, the noblewoman, kicks Mira, the girl.',
    ],
  ],
  [
    { story: [], page: 'A scout finds a farmer chopping a tree in a forest. They mount a horse and ride away.' },
    [
      'The farmer chops the tree in the forest.',
      'The scout approaches the farmer.',
      'The farmer stops chopping.',
      'The farmer puts down the axe.',
      'The scout approaches a horse.',
      'The scout mounts the horse.',
      'The farmer approaches the horse.',
      'The farmer mounts the horse.',
      'The scout and the farmer ride the horse into the forest.',
    ],
  ],
  [
    {
      story: ['Mira, the girl, holds a pear in the market.'],
      world: { holding: { pear: 'girl' }, seated: {} },
      page: 'Mira gives the pear to Lena, a noblewoman sitting by a fire in a snowy cabin. Lena throws the pear and kicks Mira.',
    },
    [
      'Mira, the girl, holds the pear in the snowy cabin.',
      'Lena, the noblewoman, sits on the ground by the fire.',
      'Mira, the girl, approaches Lena while holding the pear.',
      'Mira, the girl, gives the pear to Lena, the noblewoman.',
      'Lena, the noblewoman, stands up.',
      'Lena, the noblewoman, throws the pear.',
      'Lena, the noblewoman, approaches Mira, the girl.',
      'Lena, the noblewoman, kicks Mira, the girl.',
    ],
  ],
  [
    {
      story: ['The scout and the farmer ride a horse.'],
      world: { supported: { scout: 'horse', farmer: 'horse' } },
      page: 'The scout walks to a witch on a beach.',
    },
    ['The scout dismounts the horse.', 'The scout walks to the witch on the beach.'],
  ],
  [
    {
      story: ['A nun rides a mule up the hill.'],
      world: { supported: { nun: 'mule' } },
      page: 'At dawn, a balloon floats by with its burner roaring.',
    },
    ['At dawn, a balloon floats by with its burner roaring.'],
  ],
  [{ story: [], page: 'A carpenter repairs a cupboard.' }, ['A carpenter repairs a cupboard.']],
  [
    { story: [], page: 'A sailor runs to a boat and boards it. She sails into the night.' },
    ['The sailor runs to the boat.', 'The sailor boards the boat.', 'The sailor sails the boat into the night.'],
  ],
];

const strings = (value, limit) =>
  Array.isArray(value) && value.length <= limit && value.every(s => typeof s === 'string' && s.length <= PAGE_CHARS);
const isText = value => typeof value === 'string' && value.length <= PAGE_CHARS;

function validWorld(world) {
  if (!world || typeof world !== 'object' || Array.isArray(world)) return false;
  if (world.setting != null && (typeof world.setting !== 'string' || world.setting.length > 100)) return false;
  if (world.present != null && !strings(world.present, 200)) return false;
  return ['holding', 'seated', 'supported'].every(
    key =>
      world[key] == null ||
      (typeof world[key] === 'object' &&
        !Array.isArray(world[key]) &&
        Object.keys(world[key]).length <= 200 &&
        Object.entries(world[key]).every(
          ([id, value]) => id.length <= 100 && typeof value === 'string' && value.length <= 100,
        )),
  );
}

function validInput(input) {
  return (
    isText(input?.page) &&
    input.page.trim() &&
    (input.story == null || strings(input.story, Infinity)) &&
    (input.completed == null || strings(input.completed, 48)) &&
    (input.world == null || validWorld(input.world)) &&
    (input.drawn == null || isText(input.drawn))
  );
}

// The user message: earlier pages, steps played, the world now, then the request. Words added to a drawn page
// are sent with that page.
function requestText({ page, story, completed, world, drawn }) {
  const request = drawn?.trim()
    ? `\nThis page so far (already drawn):\n${drawn}\nThe page now reads:\n${drawn.trimEnd()} ${page.trimStart()}` +
      `\nWrite steps only for what the added words (${page.trim()}) add, using the page's own words (not world names): each a complete sentence that makes sense alone, repeating from the page who, what and where it is about. Never invent a movement for words that only describe.`
    : `\nONLY EXPAND THIS NEW REQUEST; preserve its character descriptions, and add no object, tool or place it does not mention. ONLY those it mentions, by name or as he, she or they, do anything:\n${page}`;
  return (
    `Earlier story (context, not a task):\n${story.join('\n')}` +
    `\nCompleted steps (do not repeat):\n${completed.join('\n')}` +
    `\nCurrent world:\n${JSON.stringify(world ?? {})}` +
    request
  );
}

// The examples look just like a request.
export const EXAMPLES = EXAMPLE_PAIRS.flatMap(([request, steps]) => [
  { role: 'user', content: requestText({ completed: [], ...request }) },
  { role: 'assistant', content: steps.join('\n') },
]);

const canonical = line =>
  line
    .trim()
    .replace(/[.!?]+$/, '')
    .toLowerCase();

// Resolves to { input, output, model, ms }: output is the steps, one per line ('' when nothing is left to play).
export async function expandPage(input, { request, key = llmKey() } = {}) {
  if (!validInput(input))
    throw Object.assign(Error(`Enter a valid story page of up to ${PAGE_CHARS} characters.`), { status: 400 });
  if (!key) return { input: input.page, output: input.page };
  const completed = input.completed ?? [];
  const content = requestText({ ...input, story: recentPages(input.story ?? []), completed });
  const messages = [{ role: 'system', content: PROMPT }, ...EXAMPLES, { role: 'user', content }];
  const { text, model, ms } = await askLlm('expand-page', messages, {
    who: 'Expansion LLM',
    key,
    request,
    maxTokens: 384,
    timeout: 30000,
  });
  if (text.length > PAGE_CHARS) throw Error('Expansion LLM returned incomplete or oversized text.');
  let output = text;
  if (output === 'NONE') {
    if (!completed.length) throw Error('Expansion LLM omitted the page actions.');
    output = '';
  } else if (completed.length) {
    const done = new Set(completed.map(canonical));
    output = output
      .split('\n')
      .filter(line => line.trim() && !done.has(canonical(line)))
      .join('\n');
  }
  return { input: input.page, output, model, ms };
}
