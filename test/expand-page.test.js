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
  assert.ok(PROMPT.length < 1500);
  const context = sent.messages.at(-1).content;
  assert.ok(context.includes('Earlier story (context, not a task):\n' + input.story[0]));
  assert.ok(
    context.endsWith(
      'add no object, tool or place it does not mention. ONLY those it mentions, by name or as he, she or they, do anything:\n' +
        input.page,
    ),
  );
  assert.ok(
    EXAMPLES.filter(m => m.role === 'user').every(m => m.content.startsWith('Earlier story (context, not a task):\n')),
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
    { page: 'fox', completed: [{}] },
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

test('words added to a page receive the achieved state, and completed lines are removed', async () => {
  const input = {
    page: 'and makes a lantern appear.',
    story: ['A witch casts a spell.'],
    completed: ['The witch casts a spell.'],
    world: { setting: 'taiga', present: ['witch'], holding: {}, seated: {} },
  };
  const result = await expandPage(input, {
    key: 'test',
    request: async (url, options) => {
      const context = JSON.parse(options.body).messages.at(-1).content;
      assert.ok(context.includes('Completed steps (do not repeat):\n' + input.completed[0]));
      assert.ok(context.includes('Current world:\n' + JSON.stringify(input.world)));
      assert.ok(context.endsWith(input.page));
      return reply('The witch casts a spell.\nA lantern appears in front of the witch.');
    },
  });
  assert.equal(result.output, 'A lantern appears in front of the witch.');
  assert.equal((await expandPage(input, { key: 'test', request: async () => reply('NONE') })).output, '');
  await assert.rejects(
    expandPage({ page: 'A witch arrives.' }, { key: 'test', request: async () => reply('NONE') }),
    /omitted/,
  );
});
