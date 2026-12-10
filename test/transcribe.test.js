import test from 'node:test';
import assert from 'node:assert/strict';
import { transcribe, MAX_AUDIO_BYTES } from '../server/transcribe.js';

test('recorded audio goes to OpenAI with the server key and comes back as trimmed text', async () => {
  let sent;
  const result = await transcribe(Buffer.from('fake audio'), 'audio/webm;codecs=opus', {
    key: 'secret-test-key',
    model: 'gpt-4o-transcribe',
    request: async (url, options) => {
      sent = { url, options };
      return Response.json({ text: '  A fox naps under a tree. ' });
    },
  });
  assert.deepEqual(result, [200, { text: 'A fox naps under a tree.' }]);
  assert.equal(sent.url, 'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(sent.options.headers.Authorization, 'Bearer secret-test-key');
  assert.equal(sent.options.body.get('model'), 'gpt-4o-transcribe');
  assert.equal(sent.options.body.get('file').name, 'speech.webm');
});

test('no key, non-audio, empty or oversized recordings never contact OpenAI, and failures do not leak the key', async () => {
  const request = () => {
    throw Error('must not call');
  };
  assert.equal((await transcribe(Buffer.from('x'), 'audio/webm', { key: '', request }))[0], 503);
  assert.equal((await transcribe(Buffer.from('x'), 'application/json', { key: 'k', request }))[0], 415);
  assert.equal((await transcribe(Buffer.alloc(0), 'audio/webm', { key: 'k', request }))[0], 400);
  assert.equal((await transcribe(Buffer.alloc(MAX_AUDIO_BYTES + 1), 'audio/webm', { key: 'k', request }))[0], 413);
  const [status, body] = await transcribe(Buffer.from('x'), 'audio/mp4', {
    key: 'secret',
    request: async () => new Response('', { status: 401 }),
  });
  assert.equal(status, 502);
  assert.ok(!JSON.stringify(body).includes('secret'));
});
