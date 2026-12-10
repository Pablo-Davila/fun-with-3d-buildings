import test from 'node:test';
import assert from 'node:assert/strict';
import { startSpan } from '../client/app/trace.js';

delete process.env.LANGFUSE_PUBLIC_KEY; // nothing is sent
const { handle } = await import('../server/api.js');
const { parentOf } = await import('../server/tracing.js');

test('a page and its steps share one trace, and their requests name the span they belong to', () => {
  const sent = [],
    page = startSpan('page 1', { input: 'text', session: 'story', send: s => sent.push(s) }),
    step = page.step('step 1', { input: 'sentence' });
  step.end({ output: 'played' });
  step.end({ error: 'late' });
  page.end({ cancelled: true });
  assert.deepEqual(
    sent.map(s => [s.name, s.trace, s.parent, s.session]),
    [
      ['step 1', page.trace, page.span, 'story'],
      ['page 1', page.trace, undefined, 'story'],
    ],
  );
  assert.equal(sent[0].output, 'played');
  assert.ok(sent.every(s => s.start <= s.end));
  const parent = parentOf(step.headers.traceparent);
  assert.equal(parent.traceId, page.trace);
  assert.equal(parent.spanId, step.span);
});

test('the server takes a finished span, and refuses one that is not', async () => {
  const post = body =>
    handle(
      new Request('http://localhost/api/trace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  let good;
  startSpan('page 1', { send: s => (good = s) }).end();
  assert.equal((await post(good)).status, 200);
  for (const bad of [
    { trace: 'x' },
    { span: '0'.repeat(16) },
    { parent: 3 },
    { name: null },
    { start: null },
    { end: 0 },
  ])
    assert.equal((await post({ ...good, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal(parentOf(null), undefined);
  assert.equal(parentOf('00-nonsense-01'), undefined);
});
