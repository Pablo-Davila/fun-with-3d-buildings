import test from 'node:test';
import assert from 'node:assert/strict';
import { expandPage, PROMPT, EXAMPLES } from '../server/expand-page.js';

const reply = (content, finish_reason = 'stop') =>
  Response.json({ choices: [{ message: { content }, finish_reason }] });

test('an expansion sends the prompt, examples and context, and returns the steps without the reasoning', async () => {
  const input = { page: 'He picks up an apple.', story: ['A farmer is chopping a tree.'], active: ['farmer'] };
  let sent;
  const result = await expandPage(input, {
    key: 'secret-test-key',
    request: async (url, options) => {
      sent = JSON.parse(options.body);
      return reply('Why: The new text mentions he (the farmer) and an apple.\nThe farmer picks up the apple.');
    },
  });
  assert.equal(sent.messages.length, EXAMPLES.length + 2);
  assert.equal(sent.messages[0].content, PROMPT);
  const context = sent.messages.at(-1).content;
  assert.ok(context.startsWith('Story so far (already acted out):\nPage 1: ' + input.story[0] + '\n\nWorld now:\n'));
  assert.ok(context.endsWith('\nNew text, on page 2:\n' + input.page));
  assert.ok(
    EXAMPLES.filter(m => m.role === 'user').every(m => /^Story so far \(already acted out\):\n/.test(m.content)),
    'the examples look like the request',
  );
  assert.ok(
    EXAMPLES.filter(m => m.role === 'assistant').every(m => m.content.startsWith('Why: The new text mentions')),
  );
  assert.equal(result.input, input.page);
  assert.equal(result.output, 'The farmer picks up the apple.');
  assert.equal(result.reason, 'The new text mentions he (the farmer) and an apple.');
  assert.deepEqual(input.active, ['farmer']);
});

test('without a key the page plays as written', async () => {
  const result = await expandPage(
    { page: 'A fox arrives.' },
    {
      key: '',
      request: () => {
        throw Error('must not call');
      },
    },
  );
  assert.deepEqual(result, { input: 'A fox arrives.', output: 'A fox arrives.' });
});

test('failed and truncated expansions are never forwarded as story text', async () => {
  for (const response of [new Response('', { status: 429 }), reply('Partial', 'length')])
    await assert.rejects(
      expandPage({ page: 'A fox arrives.' }, { key: 'test', request: async () => response }),
      /Expansion LLM/,
    );
});

test('invalid pages never contact the LLM', async () => {
  for (const input of [
    null,
    {},
    { page: 'x'.repeat(1501) },
    { page: 'fox', story: [{}] },
    { page: 'fox', source: {} },
    { page: 'fox', number: 0 },
    { page: 'fox', world: { holding: { apple: { actor: 'farmer' } } } },
    { page: 'fox', world: [] },
  ])
    await assert.rejects(
      expandPage(input, {
        key: 'test',
        request: () => {
          throw Error('must not call');
        },
      }),
      { status: 400 },
    );
});

test('words added to a page are sent on their own, after the start already played and the state it left', async () => {
  const input = {
    page: 'A witch casts a spell and makes a lantern appear.',
    source: 'A witch casts a spell',
    story: ['Night falls.'],
    number: 4,
    world: { setting: 'taiga', present: ['witch'], holding: {}, seated: {} },
  };
  const result = await expandPage(input, {
    key: 'test',
    request: async (url, options) => {
      const context = JSON.parse(options.body).messages.at(-1).content;
      assert.ok(
        context.startsWith(
          'Story so far (already acted out):\nPage 3: Night falls.\nPage 4, so far: A witch casts a spell\n',
        ),
      );
      assert.ok(context.includes('World now:\n' + JSON.stringify(input.world)));
      assert.ok(context.endsWith('New text, on page 4:\nand makes a lantern appear.'));
      return reply('A lantern appears in front of the witch.');
    },
  });
  assert.equal(result.output, 'A lantern appears in front of the witch.');
  // What the page says twice is played twice.
  let sent;
  await expandPage(
    { page: 'The bird sings. The bird sings.', source: 'The bird sings.' },
    {
      key: 'test',
      request: async (url, options) => {
        sent = JSON.parse(options.body).messages.at(-1).content;
        return reply('The bird sings.');
      },
    },
  );
  assert.ok(sent.endsWith('New text, on page 1:\nThe bird sings.'));
});

test('a page that shows nothing has no steps', async () => {
  for (const source of ['', 'A witch casts a spell.'])
    assert.equal(
      (
        await expandPage(
          { page: 'A witch casts a spell. The end.', source },
          { key: 'test', request: async () => reply('Why: The new text mentions nothing to show.\nNONE') },
        )
      ).output,
      '',
    );
});

test('a draft that breaks off waits; one that does not, or an added page, is split', async () => {
  const input = { page: 'An owl sings and the fox runs to', story: ['Night falls.'] };
  const expand = async (more, noul) => {
    const asked = [];
    const { output } = await expandPage(
      { ...input, ...more },
      {
        key: 'test',
        jevKey: 'test',
        request: async (url, options) => {
          const body = JSON.parse(options.body);
          if (!body.questions) return (asked.push('LLM'), reply('A fox runs.'));
          if (body.questions['page.split']) return (asked.push('split'), Response.json(split(0.1)));
          asked.push(body.state.page);
          return Response.json({ answers: { 'page.unfinished': { noul } } });
        },
      },
    );
    return { output, asked: asked.sort() };
  };
  const text = 'Night falls.\nAn owl sings and the fox runs to';
  assert.deepEqual(await expand({ draft: true }, 0.9), { output: '', asked: [text, 'split'] });
  assert.deepEqual(await expand({ draft: true }, 0.1), { output: 'A fox runs.', asked: ['LLM', text, 'split'] });
  assert.deepEqual(await expand({}, 0.9), { output: 'A fox runs.', asked: ['LLM', 'split'] });
});

// Jev's answer to the split check, `asWritten` the chance the page plays as written.
const split = asWritten => ({
  answers: {
    'page.split': {
      choice: asWritten >= 0.5 ? 'as_written' : 'several',
      probabilities: { as_written: asWritten, several: 1 - asWritten, prepare: 0, fragment: 0, nothing: 0 },
    },
  },
});

test('a page Jev finds plays as written skips the LLM; any doubt, or what Jev cannot judge, asks it', async () => {
  const expand = async (input, answer) => {
    const asked = [];
    const result = await expandPage(input, {
      key: 'test',
      jevKey: 'test',
      request: async (url, options) => {
        const body = JSON.parse(options.body);
        if (!body.questions) return (asked.push('LLM'), reply('The girl sits.\nThe girl reads.'));
        asked.push(body.state);
        return typeof answer === 'number' ? Response.json(split(answer)) : answer();
      },
    });
    return { output: result.output, asked, timed: 'splitMs' in result };
  };
  const page = 'A girl sits on a bench. She reads a book.';
  const sure = await expand({ page, world: { present: ['casual_woman'] } }, 0.9);
  assert.deepEqual(sure.output, page, 'played as written, a step a sentence');
  assert.equal(sure.asked.length, 1, 'no LLM');
  assert.ok(sure.timed);
  assert.equal(sure.asked[0].page, page);
  assert.deepEqual(sure.asked[0].world, { present: ['casual_woman'] }, 'Jev sees the world the LLM would');
  assert.deepEqual((await expand({ page }, 0.6)).asked.at(-1), 'LLM', 'not sure enough');
  assert.deepEqual((await expand({ page }, () => new Response('', { status: 529 }))).asked.at(-1), 'LLM');
  assert.deepEqual(
    (
      await expand({ page }, () => {
        throw Error('offline');
      })
    ).asked.at(-1),
    'LLM',
  );
  // Only the words after the start already played are judged, with that start as story.
  const added = await expand(
    { page: 'A girl sits on a bench. She reads a book.', source: 'A girl sits on a bench.' },
    0.9,
  );
  assert.equal(added.output, 'She reads a book.');
  assert.equal(added.asked[0].page, 'She reads a book.');
  assert.match(added.asked[0].story, /so far: A girl sits on a bench\./);
  // Steps played since the start are known only to the LLM; more sentences than steps can't each be one.
  const since = await expand({ page, since: ['A girl sits on a bench.'] }, 0.9);
  assert.deepEqual(since.asked, ['LLM']);
  const long = await expand({ page: 'A fox runs. '.repeat(13).trim() }, 0.9);
  assert.deepEqual(long.asked, ['LLM']);
});
