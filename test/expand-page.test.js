import test from 'node:test';
import assert from 'node:assert/strict';
import { expandPage, PROMPT, EXAMPLES } from '../server/expand-page.js';

const reply = (content, finish_reason = 'stop') =>
  Response.json({ choices: [{ message: { content }, finish_reason }] });

test('an expansion sends the prompt, examples and context, and returns the steps', async () => {
  const input = { page: 'He picks up an apple.', story: ['A farmer is chopping a tree.'], active: ['farmer'] };
  let sent;
  const result = await expandPage(input, {
    key: 'secret-test-key',
    request: async (url, options) => {
      sent = JSON.parse(options.body);
      return reply('The farmer puts down his axe, walks to the apple and picks it up.');
    },
  });
  assert.equal(sent.messages.length, EXAMPLES.length + 2);
  assert.equal(sent.messages[0].content, PROMPT);
  const context = sent.messages.at(-1).content;
  assert.ok(context.startsWith('Earlier pages (already played):\nPage 1: ' + input.story[0] + '\nWorld:\n'));
  assert.ok(context.includes('\nPage 2:\n' + input.page + '\nThe steps of page 2. '));
  assert.ok(
    EXAMPLES.filter(m => m.role === 'user').every(m =>
      /^(Earlier pages \(already played\):\n(Page \d+: .*\n)+)?World:\n/.test(m.content),
    ),
    'the examples look like the request',
  );
  assert.equal(result.input, input.page);
  assert.equal(result.output, 'The farmer puts down his axe, walks to the apple and picks it up.');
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
    { page: 'fox', played: [{}] },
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

test('a page whose first steps have played is sent whole, with those steps and the state they left', async () => {
  const input = {
    page: 'A witch casts a spell and makes a lantern appear.',
    story: ['Night falls.'],
    number: 4,
    played: ['The witch casts a spell.'],
    world: { setting: 'taiga', present: ['witch'], holding: {}, seated: {} },
  };
  const result = await expandPage(input, {
    key: 'test',
    request: async (url, options) => {
      const context = JSON.parse(options.body).messages.at(-1).content;
      assert.ok(context.startsWith('Earlier pages (already played):\nPage 3: Night falls.\n'));
      assert.ok(context.includes('Page 4, as written so far:\n' + input.page + '\n'));
      assert.ok(
        context.includes('Its steps (already played):\n' + input.played[0] + '\nThe steps for the rest of page 4. '),
      );
      assert.ok(context.includes('World:\n' + JSON.stringify(input.world)));
      return reply('A lantern appears in front of the witch.');
    },
  });
  assert.equal(result.output, 'A lantern appears in front of the witch.');
  // What the page says twice is played twice.
  const again = await expandPage(
    { page: 'The bird sings. The bird sings.', played: ['The bird sings.'] },
    { key: 'test', request: async () => reply('The bird sings.') },
  );
  assert.equal(again.output, 'The bird sings.');
});

test('a page that shows nothing has no steps', async () => {
  for (const played of [[], ['A witch casts a spell.']])
    assert.equal(
      (await expandPage({ page: 'The end.', played }, { key: 'test', request: async () => reply('NONE') })).output,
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
          asked.push(body.questions ? body.state.page : 'LLM');
          return body.questions ? Response.json({ answers: { 'page.unfinished': { noul } } }) : reply('A fox runs.');
        },
      },
    );
    return { output, asked };
  };
  const text = 'Night falls.\nAn owl sings and the fox runs to';
  assert.deepEqual(await expand({ draft: true }, 0.9), { output: '', asked: [text] });
  assert.deepEqual(await expand({ draft: true }, 0.1), { output: 'A fox runs.', asked: [text, 'LLM'] });
  assert.deepEqual(await expand({}, 0.9), { output: 'A fox runs.', asked: ['LLM'] });
});
