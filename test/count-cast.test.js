import test from 'node:test';
import assert from 'node:assert/strict';
import { askLlm } from '../server/llm.js';
import { countCast } from '../server/count-cast.js';
import { decideScene } from '../server/scene-decision.js';
import { interpret, remember } from '../shared/interpret.js';
import { MAX_COUNT } from '../shared/questions.js';
import { continueScene } from '../client/app/sentence-loop.js';

const reply = content => Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] });
const scene = {
  step: 'The foxes meet Tom.',
  page: 'Eleven foxes meet Tom.',
  story: [],
  ids: ['fox', 'boy'],
  cast: ['fox', 'boy'],
  now: {},
};
const counted = (text, more = {}) =>
  countCast({ ...scene, roles: { boy: 'tom' }, ...more }, { key: 'test', request: async () => reply(text) });

test('any whole number comes back, within what a scene can show', async () => {
  assert.deepEqual(await counted('{"fox": 11, "boy": 1}'), { fox: 11, boy: 1 });
  assert.deepEqual(await counted('```json\n{"fox": 5000, "boy": 0}\n```'), { fox: MAX_COUNT, boy: 1 });
  assert.deepEqual(await counted('{"beagle dog": 3}', { ids: ['beagle'], cast: ['beagle'] }), { beagle: 3 });
  assert.deepEqual(await counted('{"fox": "many", "wolf": 3}'), {}, 'only numbers, and only for models asked about');
});

test('the models are described by what they are, whom they play and how many there are', async () => {
  let sent;
  await countCast(
    { ...scene, roles: { boy: 'tom' }, now: { fox: 2 } },
    {
      key: 'test',
      request: async (url, options) => {
        sent = JSON.parse(JSON.parse(options.body).messages.at(-1).content);
        return reply('{}');
      },
    },
  );
  assert.equal(sent.step, scene.step);
  assert.equal(sent.page, scene.page);
  assert.equal(sent.models.fox.now, 2);
  assert.equal(sent.models.boy.plays, 'tom');
});

test('a failed count, or no key, leaves the numbers as they were', async t => {
  t.mock.method(console, 'warn', () => {});
  assert.deepEqual(await counted('I think there are eleven.'), {});
  const down = async () => new Response('', { status: 500 });
  assert.deepEqual(await countCast({ ...scene, roles: {} }, { key: 'test', request: down }), {});
  const never = () => assert.fail('must not call');
  assert.deepEqual(await countCast({ ...scene, roles: {} }, { key: '', request: never }), {});
});

// Jev, answering yes to the questions in `yes`.
const jev = yes => async (url, options) =>
  Response.json({
    answers: Object.fromEntries(
      Object.entries(JSON.parse(options.body).questions).map(([key, q]) => [
        key,
        q.type === 'noul'
          ? { type: 'noul', noul: yes.includes(key) ? 0.95 : 0.02 }
          : q.type === 'score'
            ? { type: 'score', score: 0 }
            : { type: 'choice', choice: Object.keys(q.criteria)[0] },
      ]),
    ),
  });

test('newcomers are counted, and those on stage only when the step changes their number', async () => {
  const fox = ['cast.animals/mammals.any', 'fox.present'];
  const asked = [];
  const step = async (yes, input, number) => {
    const count = async ({ ids, now }) => {
      asked.push({ ids, now });
      return Object.fromEntries(ids.map(id => [id, number]));
    };
    const [status, body] = await decideScene({ page: 'Foxes.', sequence: true, ...input }, 'key', jev(yes), count);
    assert.equal(status, 200);
    return body.answers;
  };
  const first = await step(fox, {}, 7);
  const plan = interpret(first);
  assert.equal(plan.subjects[0].count, 7);

  const onStage = { active: ['fox'], counts: remember(plan).counts };
  const same = await step(fox, onStage, 3);
  assert.equal(continueScene(plan, interpret(same), same).subjects[0].count, 7, 'nothing changed their number');

  const more = await step([...fox, 'sequence.number.fox'], onStage, 12);
  assert.equal(continueScene(plan, interpret(more), more).subjects[0].count, 12);
  assert.deepEqual(asked, [
    { ids: ['fox'], now: {} },
    { ids: [], now: { fox: 7 } },
    { ids: ['fox'], now: { fox: 7 } },
  ]);
});

test('a busy language model is asked again', async () => {
  let asked = 0;
  const request = async () =>
    ++asked < 3
      ? new Response('', { status: 429 })
      : Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'yes' } }] });
  const options = { who: 'LLM', key: 'k', request, maxTokens: 9, timeout: 1000, waits: [1, 1] };
  assert.equal((await askLlm('test', [], options)).text, 'yes');
  asked = -9;
  await assert.rejects(askLlm('test', [], options), /busy/);
});
