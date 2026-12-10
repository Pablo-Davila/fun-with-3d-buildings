// Splits a page into short ordered steps, one action each, with a small LLM (llm.js). Without a key the page is
// played as written, in one step.
import { PAGE_CHARS, recentPages, numberedPages, draftQuestion } from '../shared/questions.js';
import { askJev } from './jev.js';
import { askLlm, llmKey } from './llm.js';

// What the LLM answers when the words give no step.
const NOTHING = 'NONE';

export const PROMPT = `\
Split the new words of a storybook page into the steps that act them out: short sentences, one action per line, in order.

What happens is only what the words say.
- Write every event they tell, with its place, time, effects and manner (runs, sneaks, gently).
- Only those they mention, by name or as he, she or they, do anything.
- Never make up an action, object, tool, place, description or outcome.
- Words that only describe give a description, not a movement. Copy simple words unchanged.
- If they give nothing to show, answer ${NOTHING}.

Between two events, add only what the second cannot happen without. Often that is nothing.
- Someone who is seated stands up, and a rider dismounts, before walking or picking something up.
- Whoever acts first goes to what they act on, keeping what they hold. The other one stays.
- Someone busy stops, and puts down a tool they no longer need, before another task.
- People board before they sail.

How to write a step.
- It makes sense alone: say who, what and where, with the page's own names and descriptions, not the ids in world.
- Bring in someone or something new in its own sentence before another goes to it, and a new place before what happens there.
- A group is one participant: keep its number.
- Keep weather effects together. A spell comes before its result.

The earlier pages, and this page so far with its steps, have already been played: never repeat them. World is how things stand before your first step.
Answer with only the sentences: at most 12 lines and 1500 characters.`;

// Worked examples, sent before the request: [request, steps]. `drawn`: the page so far, which `page` adds words to.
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
  [
    { story: [], page: 'A carpenter repairs a cupboard with a hammer.' },
    ['A carpenter repairs a cupboard with a hammer.'],
  ],
  [
    { story: [], page: 'A sailor runs to a boat and boards it. She sails into the night.' },
    ['The sailor runs to the boat.', 'The sailor boards the boat.', 'The sailor sails the boat into the night.'],
  ],
  // Words added to a drawn page.
  [
    {
      story: [],
      played: ['A boy skips beside a well.'],
      world: { present: ['boy', 'well'] },
      drawn: 'A boy skips beside a well.',
      page: 'the goose is near the well as well.',
    },
    ['The goose is near the well.'],
  ],
  [
    {
      story: ['A nurse sits on a bench.'],
      played: ['A kite lies on the grass.'],
      world: { present: ['nurse', 'bench', 'kite'], seated: { nurse: 'bench' } },
      drawn: 'A kite lies on the grass.',
      page: 'She picks it up.',
    },
    ['The nurse stands up from the bench.', 'The nurse walks to the kite.', 'The nurse picks up the kite.'],
  ],
  [
    {
      story: ['A nurse sits on a bench.'],
      played: ['A kite lies on the grass.'],
      world: { present: ['nurse', 'bench', 'kite'], seated: { nurse: 'bench' } },
      drawn: 'A kite lies on the grass.',
      page: 'Suddenly, it starts to snow.',
    },
    ['It starts to snow.'],
  ],
  [
    {
      story: [],
      played: ['A cook holds a melon.'],
      world: { present: ['cook', 'melon'], holding: { melon: 'cook' }, seated: {} },
      drawn: 'A cook holds a melon',
      page: 'and gives it to a camel',
    },
    ['The cook walks to the camel.', 'The cook gives the melon to the camel.'],
  ],
  [{ story: ['A nurse sits on a bench.'], page: 'And that was that.' }, []],
  [{ story: [], page: 'There once was an owl' }, ['There once was an owl.']],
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
    (input.played == null || strings(input.played, 48)) &&
    (input.number == null || (Number.isInteger(input.number) && input.number >= 1)) &&
    (input.world == null || validWorld(input.world)) &&
    (input.drawn == null || isText(input.drawn))
  );
}

// The user message: the earlier pages, numbered, the world now, then the words to split. Words added to a drawn page
// come with that page and its steps, for what they refer to.
const requestText = ({ page, story, number = story.length + 1, played = [], world, drawn }) => `\
${story.length ? `Earlier pages (already played):\n${numberedPages(story, number)}\n` : ''}\
World:
${JSON.stringify(world ?? {})}
${drawn?.trim() ? `Page ${number} so far (already played):\n${drawn.trim()}\n` : ''}\
${played.length ? `Its steps (already played):\n${played.join('\n')}\n` : ''}\
New words of page ${number}. ONLY those they mention do anything; add no object, tool or place they do not mention:
${page.trim()}`;

// The examples look just like a request.
export const EXAMPLES = EXAMPLE_PAIRS.flatMap(([request, steps]) => [
  { role: 'user', content: requestText(request) },
  { role: 'assistant', content: steps.join('\n') || NOTHING },
]);

const canonical = line =>
  line
    .trim()
    .replace(/[.!?]+$/, '')
    .toLowerCase();

// Whether a page still being typed stops in the middle of a sentence. Jev judges it: the LLM would finish the sentence.
// The earlier pages and this one are sent as one text, as a reader would meet them.
async function breaksOff({ page, drawn = '', story = [] }, key, request = fetch) {
  const text = [...recentPages(story), `${drawn} ${page}`.trim()].join('\n'),
    [status, { answers, error }] = await askJev({ page: text }, draftQuestion(), key, request, 'jev: draft');
  if (status !== 200) throw Error(error);
  return answers['page.unfinished'].noul >= 0.5;
}

/*
 * page        the words to split, added to `drawn`, the page so far, if any
 * draft       the page is still being typed: nothing is made of it while it breaks off
 * story       the earlier pages, oldest first, and `number`, this page's number
 * played      the steps of this page already played
 * world       who is there, and who holds, sits on or rides what
 *
 * Resolves to { input, output, model, ms }: output is the steps, one per line ('' when there is nothing to play).
 */
export async function expandPage(input, { request, key = llmKey(), jevKey = process.env.TYPESAFE_API_KEY } = {}) {
  if (!validInput(input))
    throw Object.assign(Error(`Enter a valid story page of up to ${PAGE_CHARS} characters.`), { status: 400 });
  const { page, story = [], played = [], draft = false } = input;
  if (draft && jevKey && (await breaksOff(input, jevKey, request))) return { input: page, output: '' };
  if (!key) return { input: page, output: page };
  const content = requestText({
    ...input,
    story: recentPages(story),
    number: input.number ?? story.length + 1,
    played,
  });
  const messages = [{ role: 'system', content: PROMPT }, ...EXAMPLES, { role: 'user', content }];
  const { text, model, ms } = await askLlm('expand-page', messages, {
    who: 'Expansion LLM',
    key,
    request,
    maxTokens: 384,
    timeout: 30000,
  });
  if (text.length > PAGE_CHARS) throw Error('Expansion LLM returned incomplete or oversized text.');
  const done = new Set([NOTHING, ...played].map(canonical)),
    output = text
      .split('\n')
      .filter(line => line.trim() && !done.has(canonical(line)))
      .join('\n');
  return { input: page, output, model, ms };
}
