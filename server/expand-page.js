// Splits the words just written on a page into short ordered steps, one action each, with a small LLM (llm.js).
// When Jev judges each sentence a step as it is, or without a key, the page is played as written, a step a sentence.
import {
  PAGE_CHARS,
  recentPages,
  numberedPages,
  draftQuestion,
  SPLIT_TASK,
  splitQuestion,
} from '../shared/questions.js';
import { addedText } from '../shared/sequence-state.js';
import { MAX_STEPS, sentences } from '../shared/sentences.js';
import { askJev } from './jev.js';
import { askLlm, llmKey } from './llm.js';

// What the LLM answers when the words give no step, and how its line of reasoning starts.
const NOTHING = 'NONE',
  WHY = 'Why:';
// How sure Jev must be that the page plays as written, a step a sentence, to skip the LLM. Wrongly skipping drops a
// step the scene needs (standing up first); wrongly asking only costs the LLM's time.
const AS_WRITTEN = 0.7;

export const PROMPT = `\
Task: act out the NEW TEXT of a children's storybook as steps. Each step plays in order as a short animation in a
3D scene, so each step is one action you can see.

Input:
- Story so far: the pages before, and the start of this page, already acted out. Context only: who is who, where
  they are, and who "he", "she" or "it" is.
- World now: who is in the scene, what each holds, and what each sits on or rides. It names everyone by an
  internal model id, which can differ from the story's words: "the cowboy" may be farmer, "the maid"
  casual_woman. Always write the story's words, never an id.
- New text: the words just written. Act out only these.

Output: first one line "${WHY}" that starts "The new text mentions …", listing the characters and things it
mentions, then says in a sentence or two what state they are in and what, if anything, must come first. Then the
steps for the new text, one per line, in order. At most 12 steps and 1500 characters. If the new text shows
nothing, answer ${NOTHING}.

A step is either:
1. An event the new text tells, with its place, time, weather, effects and manner (runs, sneaks, gently). Two
   actions in one sentence are two steps. Words that only describe, like a feeling, give a description, not a
   movement.
2. Something its doer must do first to be ready for the next event, since the animation cannot skip it: be where
   the event needs them and able to do it. Only for a character the new text mentions doing that event, and only
   when World or the story says they are not ready. Often nothing is needed.
   For example: a seated or riding character stands up or gets off before walking or picking something up; a
   character goes to what they act on, while the one acted on stays put; a busy character stops, and puts down a
   tool they no longer need, before another task; a character gets on or into what they ride, drive or sail.

Only the characters the new text mentions do anything (by name, or as he, she, it or they). Everyone else stays
exactly as they are, even when something happens near them. Never repeat anything from the story so far: it has
already been shown. Never add an action, object, tool, place, description or outcome the new text does not give.

Each step plays alone, so it says who, what and where, in the story's words, with a character's name when the
story gives one. Copy simple sentences as they are. A newcomer or a new place gets its own step before anything
uses it. A group is one participant: keep its number. Weather effects share a step. A spell comes before its
result, and the result's step names whose spell it is: "The witch makes a cake appear.", never "A cake appears.".`;

const W = (setting, present, extra = {}) => ({ setting, present, holding: {}, seated: {}, supported: {}, ...extra });

/*
 * Worked examples, sent before the request as earlier turns. Each is a request (story: the earlier pages; source:
 * the start of this page, already played; world; text: the new text) and its answer: the reasoning (why) and the
 * steps.
 */
const EXAMPLE_PAIRS = [
  {
    text: 'A carpenter repairs a cupboard with a hammer.',
    why: 'The new text mentions a carpenter, a cupboard and a hammer. One simple action: copied as it is.',
    steps: ['A carpenter repairs a cupboard with a hammer.'],
  },
  {
    story: ['A fox stands beside a horse in a meadow.'],
    world: W('grassland', ['fox', 'horse']),
    text: 'An oak tree is in the background.',
    why: 'The new text mentions an oak tree. A description, not a movement. The fox and the horse do nothing.',
    steps: ['An oak tree is in the background.'],
  },
  {
    text: 'Four pears lie on a blanket next to a cook.',
    why: 'The new text mentions four pears, a blanket and a cook. The pears come in before the cook goes next to them; the group keeps its number.',
    steps: ['Four pears lie on a blanket.', 'The cook stands next to the blanket.'],
  },
  {
    text: 'A shepherd and her six goats dance on a hill.',
    why: 'The new text mentions a shepherd and her six goats. The goats are one participant: a group of six.',
    steps: ['A shepherd dances on a hill.', 'Six goats dance beside the shepherd.'],
  },
  {
    text: 'A girl sits on a chair in a garden and picks up a pear.',
    why: 'The new text mentions a girl, a chair and a pear. Two actions, two steps. She sits, so she stands up and goes to the pear before picking it up.',
    steps: [
      'The girl sits on the chair in the garden.',
      'The girl stands up from the chair.',
      'The girl walks to the pear.',
      'The girl picks up the pear.',
    ],
  },
  {
    story: ['A farmer is cutting an oak tree.'],
    world: W('deciduousForest', ['farmer', 'oak_tree', 'axe'], { holding: { axe: 'farmer' } }),
    text: 'He picks up an apple.',
    why: 'The new text mentions he (the farmer) and an apple. He is busy cutting with the axe, so he stops, puts the axe down and goes to the apple first.',
    steps: [
      'The farmer stops cutting.',
      'The farmer puts down the axe.',
      'The farmer walks to the apple.',
      'The farmer picks up the apple.',
    ],
  },
  {
    text: 'Mira, the girl, holds a pear beside a pond in a forest. Lena, the noblewoman, sits on the ground beside the pond. Mira gives the pear to Lena. Lena throws the pear and kicks Mira.',
    why: 'The new text mentions Mira, a pear, Lena and a pond. Mira goes to Lena, who stays put, before giving. Lena sits, so she stands up before throwing, then goes to Mira to kick her.',
    steps: [
      'Mira, the girl, holds the pear beside a pond in a forest.',
      'Lena, the noblewoman, sits on the ground beside the pond.',
      'Mira, the girl, approaches Lena, the noblewoman, while holding the pear.',
      'Mira, the girl, gives the pear to Lena, the noblewoman.',
      'Lena, the noblewoman, stands up from the ground.',
      'Lena, the noblewoman, throws the pear.',
      'Lena, the noblewoman, approaches Mira, the girl.',
      'Lena, the noblewoman, kicks Mira, the girl.',
    ],
  },
  {
    text: 'A scout finds a farmer chopping a tree in a forest. They mount a horse and ride away.',
    why: 'The new text mentions a scout, a farmer, a tree and a horse. The farmer stops and puts down his axe to leave. Each goes to the horse and mounts it before they ride.',
    steps: [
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
  },
  {
    story: ['The scout and the farmer ride a horse.'],
    world: W('grassland', ['scout', 'farmer', 'horse'], { seated: { scout: 'horse', farmer: 'horse' } }),
    text: 'The scout walks to a witch on a beach.',
    why: 'The new text mentions the scout and a witch. World says the scout rides, so the scout gets off before walking. The farmer stays on the horse.',
    steps: ['The scout dismounts the horse.', 'The scout walks to the witch on the beach.'],
  },
  {
    story: ['A nun rides a mule up the hill.', 'A shepherd leans on his staff and watches her.'],
    world: W('alpineMeadow', ['nun', 'mule', 'shepherd'], { seated: { nun: 'mule' } }),
    text: 'At dawn, a balloon floats by with its burner roaring.',
    why: 'The new text mentions a balloon. The nun, the mule and the shepherd stay as they are.',
    steps: ['At dawn, a balloon floats by with its burner roaring.'],
  },
  {
    story: ['An old gardener waters the roses.', 'His cat naps on the garden wall.'],
    world: W('grassland', ['farmer', 'watering_can', 'flowers'], { holding: { watering_can: 'farmer' } }),
    text: 'A butterfly lands on a rose.',
    why: 'The new text mentions a butterfly and a rose. The gardener (farmer in World) and the cat stay as they are, even though it happens near them.',
    steps: ['A butterfly lands on a rose.'],
  },
  {
    story: [
      'Sam, a boy, finds a map in the attic.',
      'He runs down the stairs with it.',
      'He shows the map to his grandfather in the kitchen.',
    ],
    world: W('none', ['boy', 'casual_man', 'books'], { holding: { books: 'boy' } }),
    text: 'Grandfather smiles and points at a big red X.',
    why: 'The new text mentions Grandfather (casual_man in World) and a big red X. The earlier pages are already shown: none is repeated. Two actions, two steps.',
    steps: ['Grandfather smiles.', 'Grandfather points at a big red X on the map.'],
  },
  {
    story: ['Ana, a girl, reads in her room.'],
    world: W('none', ['girl', 'books'], { holding: { books: 'girl' } }),
    text: 'Later, she skates to the park.',
    why: 'The new text mentions she (Ana) and the park. Nothing says she sits, so she does not stand up first.',
    steps: ['Ana skates to the park.'],
  },
  {
    story: ['A fisherman sits on the dock.'],
    world: W('coast', ['fisherman'], { seated: { fisherman: 'ground' } }),
    text: 'He waves at a passing boat.',
    why: 'The new text mentions he (the fisherman) and a boat. The boat is new, so it comes in first. Waving needs no feet, so he stays seated.',
    steps: ['A boat passes the dock.', 'The fisherman waves at the boat.'],
  },
  {
    text: 'A nurse stands by the bed. A doctor hands her a cup of water.',
    why: 'The new text mentions a nurse, a bed, a doctor and a cup of water. The doctor brings the cup to the nurse, who stays by the bed.',
    steps: [
      'A nurse stands by the bed.',
      'A doctor holds a cup of water.',
      'The doctor walks to the nurse.',
      'The doctor hands the cup of water to the nurse.',
    ],
  },
  {
    text: 'It was a windy autumn evening in the village. Leaves blew across the square. A worried mother called for her son, then climbed onto the well to look around. Far away, the boy was chasing a goose.',
    why: 'The new text mentions the village, leaves, a mother, her son, the well, the boy and a goose. The time, place and weather are kept. "Worried" describes her. Each action gets its own step.',
    steps: [
      'It is a windy autumn evening in the village square.',
      'Leaves blow across the square.',
      'A worried mother calls for her son.',
      'The mother climbs onto the well.',
      'The mother looks around.',
      'Far away, a boy chases a goose.',
    ],
  },
  {
    story: ['A witch casts a magic spell.'],
    world: W('none', ['witch']),
    text: 'and makes a lantern appear.',
    why: 'The new text mentions a lantern. It goes on from the last sentence: the spell, already shown, makes a lantern appear.',
    steps: ['The witch makes a lantern appear.'],
  },
  {
    source: 'A boy skips beside a well.',
    world: W('grassland', ['boy', 'well']),
    text: 'the goose is near the well as well.',
    why: 'The new text mentions the goose and the well. The boy skipping is already shown. Only the goose is new.',
    steps: ['The goose is near the well.'],
  },
  {
    story: ['A nurse sits on a bench.'],
    source: 'A kite lies on the grass.',
    world: W('grassland', ['nurse', 'bench', 'kite'], { seated: { nurse: 'bench' } }),
    text: 'She picks it up.',
    why: 'The new text mentions she (the nurse) and it (the kite). World says she sits, so she stands up and goes to the kite first.',
    steps: ['The nurse stands up from the bench.', 'The nurse walks to the kite.', 'The nurse picks up the kite.'],
  },
  {
    source: 'A cook holds a melon',
    world: W('grassland', ['chef', 'melon'], { holding: { melon: 'chef' } }),
    text: 'and gives it to a camel',
    why: 'The new text mentions it (the melon) and a camel. The cook (chef in World) goes to the camel, who stays put, before giving.',
    steps: ['The cook walks to the camel.', 'The cook gives the melon to the camel.'],
  },
  {
    story: ['A guard stands at the gate of a castle.'],
    source: 'A maid climbs the tower stairs and opens the window.',
    world: W('grassland', ['casual_woman', 'soldier', 'castle']),
    text: 'She sings to the birds.',
    why: 'The new text mentions she (the maid, casual_woman in World) and the birds. Climbing and opening the window are already shown. The guard stays as he is.',
    steps: ['The maid sings to the birds.'],
  },
  {
    story: ['A nurse sits on a bench.'],
    world: W('grassland', ['nurse', 'bench'], { seated: { nurse: 'bench' } }),
    text: 'And that was that.',
    why: 'The new text mentions nothing to show.',
    steps: [],
  },
  {
    text: 'There once was an owl',
    why: 'The new text mentions an owl, who is brought in.',
    steps: ['There once was an owl.'],
  },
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
    (input.source == null || isText(input.source)) &&
    (input.since == null || strings(input.since, 48)) &&
    (input.story == null || strings(input.story, Infinity)) &&
    (input.number == null || (Number.isInteger(input.number) && input.number >= 1)) &&
    (input.world == null || validWorld(input.world))
  );
}

// The story so far: the earlier pages, numbered, the start of this page already played, and any steps played since,
// by a run cut short.
const storySoFar = ({ story = [], source = '', since = [], number = story.length + 1 }) =>
  [
    numberedPages(story, number),
    source.trim() && `Page ${number}, so far: ${source.trim()}`,
    since.length && `Then, already acted out: ${since.join(' ')}`,
  ]
    .filter(Boolean)
    .join('\n');

// The user message: the story so far, the world now, then the new text.
const requestText = ({ world, text, ...input }) => {
  const number = input.number ?? (input.story ?? []).length + 1;
  return `\
Story so far (already acted out):
${storySoFar(input) || 'Nothing yet.'}

World now:
${JSON.stringify(world ?? {})}

New text, on page ${number}:
${text.trim()}`;
};

// The examples look just like a request and its answer.
export const EXAMPLES = EXAMPLE_PAIRS.flatMap(example => [
  { role: 'user', content: requestText(example) },
  {
    role: 'assistant',
    content: [`${WHY} ${example.why}`, ...(example.steps.length ? example.steps : [NOTHING])].join('\n'),
  },
]);

// Whether a page still being typed stops in the middle of a sentence. Jev judges it: the LLM would finish the sentence.
// The earlier pages and this one are sent as one text, as a reader would meet them. Resolves to { unfinished, ms }.
async function breaksOff({ page, story = [] }, key, request = fetch) {
  const text = [...recentPages(story), page.trim()].join('\n'),
    [status, { answers, error, ms }] = await askJev({ page: text }, draftQuestion(), key, request, 'jev: draft');
  if (status !== 200) throw Error(error);
  return { unfinished: answers['page.unfinished'].noul >= 0.5, ms };
}

// Whether the new text plays as written, each sentence one step, so it needs no LLM: Jev judges it, from the same
// story and world the LLM would get. Resolves to { asWritten, ms }; when Jev fails, the LLM is asked.
export async function playsAsWritten({ text, world, ...context }, key, request = fetch) {
  const story = storySoFar(context),
    state = { task: SPLIT_TASK, ...(story && { story }), world: world ?? {}, page: text.trim() };
  try {
    const [status, { answers, ms }] = await askJev(state, splitQuestion(), key, request, 'jev: split');
    return { asWritten: status === 200 && answers['page.split'].probabilities?.as_written >= AS_WRITTEN, ms };
  } catch {
    return { asWritten: false };
  }
}

/*
 * page        the page as written so far
 * source      the start of the page already played, if any: only the words after it are split
 * since       steps played after it, by a run cut short
 * draft       the page is still being typed: nothing is made of it while it breaks off
 * story       the earlier pages, oldest first, and `number`, this page's number
 * world       who is there, and who holds, sits on or rides what
 *
 * Resolves to { input, output, reason, model, ms, tokens, checkMs, splitMs }: output is the steps, one per sentence
 * or line ('' when there is nothing to play); reason, the LLM's line of reasoning; ms and tokens, the LLM's (absent
 * when the page plays as written); checkMs, Jev's draft check's; splitMs, Jev's check that the page needs no LLM.
 */
export async function expandPage(input, { request, key = llmKey(), jevKey = process.env.TYPESAFE_API_KEY } = {}) {
  if (!validInput(input))
    throw Object.assign(Error(`Enter a valid story page of up to ${PAGE_CHARS} characters.`), { status: 400 });
  const { page, story = [], source = '', since = [], draft = false } = input;
  const text = addedText(source, page),
    toSplit = {
      story: recentPages(story),
      source,
      since,
      world: input.world,
      text,
      number: input.number ?? story.length + 1,
    };
  // Steps played since `source` are known only to the LLM, which leaves them out; more sentences than steps can't
  // each be one.
  const splits = key && jevKey && text && !since.length && sentences(text).length <= MAX_STEPS;
  const [check, split] = await Promise.all([
    draft && jevKey ? breaksOff(input, jevKey, request) : null,
    splits ? playsAsWritten(toSplit, jevKey, request) : null,
  ]);
  const checked = { ...(check && { checkMs: check.ms }), ...(split?.ms != null && { splitMs: split.ms }) };
  if (check?.unfinished) return { input: page, output: '', ...checked };
  if (!text || !key || split?.asWritten) return { input: page, output: text, ...checked };
  const content = requestText(toSplit);
  const messages = [{ role: 'system', content: PROMPT }, ...EXAMPLES, { role: 'user', content }];
  const {
    text: reply,
    model,
    ms,
    tokens,
  } = await askLlm('expand-page', messages, {
    who: 'Expansion LLM',
    key,
    request,
    maxTokens: 512,
    timeout: 30000,
  });
  if (reply.length > PAGE_CHARS + 500) throw Error('Expansion LLM returned incomplete or oversized text.');
  const lines = reply
    .split('\n')
    .map(line => line.trim())
    .filter(Boolean);
  const reason = lines
    .filter(line => line.startsWith(WHY))
    .map(line => line.slice(WHY.length).trim())
    .join(' ');
  const output = lines.filter(line => !line.startsWith(WHY) && line !== NOTHING).join('\n');
  return { input: page, output, reason, model, ms, tokens, ...checked };
}
