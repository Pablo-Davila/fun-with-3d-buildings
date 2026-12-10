// How many of each model a scene shows, counted by the language model: any whole number, where Jev could only
// pick from a list.
import { byId } from '../shared/catalog/index.js';
import { MAX_COUNT } from '../shared/questions.js';
import { oneLine } from '../shared/one-line.js';
import { askLlm, llmKey } from './llm.js';

export const PROMPT = oneLine`
  You count what a children's storybook picture shows. You get the earlier story, the new page, the one step of it
  to picture, and the 3D models cast for the picture. For each model, give how many of it the picture shows once
  the step has happened.
  A model may be one kind of what the text names (a robin for "birds"): it stands for all of them. Count only what
  that model stands for: someone or something shown by another model is not counted again.
  A number in the text is exact (a pair: 2, a dozen: 12). For an unnumbered group (some, a few, a flock, a crowd,
  a field of), choose the number an illustrator would draw.
  When the step names a group without its number, take it from the page. What the page brings only after the step
  is not there yet.
  One thing, a named character, or no number given: 1.
  "now" is how many there are before the step, with all the story has brought: never add the story again. Keep it
  unless more arrive or some leave the picture, then give the new total. One that is picked up, held, moved or
  used is still there.
  Give whole numbers from 1 to ${MAX_COUNT}. Reply with only a JSON object from model id to number.
`;

const ask = (story, page, step, models) => JSON.stringify({ story, page, step, models });
const EXAMPLES = [
  [
    ask([], 'A maid feeds her seven hens. Two more come.', 'The maid walks to the hens.', {
      maid: { is: 'maid' },
      hen: { is: 'hen' },
    }),
    { maid: 1, hen: 7 },
  ],
  [
    ask(['Two ducks swim on the pond.', 'The ducks splash.'], 'Three ducks land.', 'Three ducks land.', {
      duck: { is: 'duck', now: 2 },
    }),
    { duck: 5 },
  ],
  [
    ask(['Ben sees four pears.'], 'He picks one up.', 'Ben picks up a pear.', {
      boy: { is: 'boy', now: 1 },
      pear: { is: 'pear', now: 4 },
    }),
    { boy: 1, pear: 4 },
  ],
  [
    ask(
      [],
      'A flock of birds flies over Tom and his two sisters.',
      'A flock of birds flies over Tom and his two sisters.',
      {
        goose: { is: 'goose' },
        boy: { is: 'boy', plays: 'tom' },
        girl: { is: 'girl', plays: 'sisters' },
      },
    ),
    { goose: 9, boy: 1, girl: 2 },
  ],
].flatMap(([content, counts]) => [
  { role: 'user', content },
  { role: 'assistant', content: JSON.stringify(counts) },
]);

// The whole numbers in a reply for `ids`, kept within 1 … MAX_COUNT. It may name a model by its label.
function readCounts(text, ids) {
  const found = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)),
    counts = ids.map(id => [id, found[id] ?? found[byId.get(id).label]]);
  return Object.fromEntries(
    counts
      .filter(([, n]) => Number.isFinite(n))
      .map(([id, n]) => [id, Math.min(MAX_COUNT, Math.max(1, Math.round(n)))]),
  );
}

/*
 * step     the text to count in, the `page` it is a step of, and `story`, what came before
 * ids      the models to count
 * cast     every model in the scene, so none is counted under another
 * roles    who each character model plays
 * now      how many of each there are before the step
 *
 * Resolves to { id: number }, without those it could not count: a failed count never stops a scene.
 */
export async function countCast({ step, page = step, story, ids, cast, roles, now }, { key = llmKey(), request } = {}) {
  if (!key || !ids.length) return {};
  const models = Object.fromEntries(
    cast.map(id => {
      const { label, patch } = byId.get(id);
      return [
        id,
        {
          is: patch ? `a patch of ${label}` : label,
          ...(roles[id] && { plays: roles[id] }),
          ...(now[id] && { now: now[id] }),
        },
      ];
    }),
  );
  const messages = [
    { role: 'system', content: PROMPT },
    ...EXAMPLES,
    { role: 'user', content: ask([...new Set(story)], page, step, models) },
  ];
  try {
    const { text } = await askLlm('count the cast', messages, {
      who: 'Counting LLM',
      key,
      request,
      maxTokens: 30 + 20 * cast.length,
      timeout: 8000,
    });
    return readCounts(text, ids);
  } catch (error) {
    console.warn('Could not count the cast:', error.message);
    return {};
  }
}
