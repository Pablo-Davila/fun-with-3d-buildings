import test from 'node:test';
import assert from 'node:assert/strict';
import { settings } from '../shared/catalog/index.js';
import { describeScene, sceneNotes, SCENE_SCHEMA, DESCRIBE_MODEL } from '../server/describe.js';
import { decideScene } from '../server/scene-decision.js';

const NOTES = {
  moment: 'A fox runs past a lantern.', place: 'woodland (a leafy forest of oaks, beeches and maples)', place_look: 'Tall oaks.',
  sky: 'night', clouds: 'overcast', stars: false, falling: 'rain', amount: 'light', lightning: false, wind: 'breeze',
  characters: [{ name: 'fox', kind: 'fox', looks: 'red fur', count: 2, doing: 'running', moving_through_scene: true, on: 'none', beside: 'lantern', acts_on: 'none', feels: 'happy' }],
  things: [{ name: 'lantern', count: 1, state: 'lit', moving_through_scene: false, on: 'none', beside: 'none' }],
  main: 'fox',
};
const openai = (notes = NOTES, sent = []) => async (url, options) => {
  sent.push(JSON.parse(options.body));
  return Response.json({ model: DESCRIBE_MODEL, choices: [{ message: { content: JSON.stringify(notes) } }] });
};

test('scene notes lay the model\'s answer out as labelled lines, leaving out what is absent', () => {
  const text = sceneNotes(NOTES);
  assert.match(text, /^Moment: A fox runs past a lantern\./);
  assert.match(text, /Sky: night; overcast clouds\n/);
  assert.match(text, /Weather: light rain; breeze wind/);
  assert.match(text, /- fox \(two\): fox, red fur; running; feels happy; moving through the scene; beside lantern/);
  assert.match(text, /- lantern \(one\): lit\n/);
  assert.ok(!/on none|acting on none/.test(text));
});

test('the notes schema offers the catalog\'s places and is strict', () => {
  assert.equal(SCENE_SCHEMA.properties.place.enum.length, settings.length);
  const strict = schema => schema.type !== 'object' ? (schema.items ? strict(schema.items) : true)
    : schema.additionalProperties === false && Object.keys(schema.properties).every(k => schema.required.includes(k)) && Object.values(schema.properties).every(strict);
  assert.ok(strict(SCENE_SCHEMA), 'OpenAI strict mode needs every key required and no others allowed');
});

test('describing asks the fast model once per page and gives up quietly', async () => {
  const sent = [];
  const notes = await describeScene({ page: 'A fox runs.', story: ['A fox wakes.'] }, 'key', openai(NOTES, sent));
  assert.equal(sent[0].model, DESCRIBE_MODEL);
  assert.equal(sent[0].response_format.json_schema.strict, true);
  assert.match(sent[0].messages[1].content, /Earlier pages:\n- A fox wakes\.[\s\S]*Page to draw:\nA fox runs\./);
  assert.equal(notes.text, sceneNotes(NOTES));
  // The same page again comes from the cache.
  assert.equal((await describeScene({ page: 'A fox runs.', story: ['A fox wakes.'] }, 'key', openai(NOTES, sent))).text, notes.text);
  assert.equal(sent.length, 1);

  assert.equal(await describeScene({ page: 'A fox runs.' }, undefined, openai()), null);
  assert.equal(await describeScene({ page: 'A fox sleeps.' }, 'key', async () => new Response('no', { status: 500 })), null);
  assert.equal(await describeScene({ page: 'A fox hides.' }, 'key', async () => { throw new Error('offline'); }), null);
});

test('Jev reads the notes beside the page, and is asked without them when there is no OpenAI key', async () => {
  const states = [];
  const request = async (url, options) => {
    if (url.includes('openai.com')) return openai()(url, options);
    const { state, questions } = JSON.parse(options.body);
    states.push(state);
    return Response.json({ answers: Object.fromEntries(Object.entries(questions).map(([key, q]) => [key,
      q.type === 'noul' ? { type: 'noul', noul: .02 } : q.type === 'score' ? { type: 'score', score: 2 } : { type: 'choice', choice: Object.keys(q.criteria)[0] }])) });
  };
  const [status, body] = await decideScene({ page: 'A fox runs past a lantern.' }, { typesafe: 'key', openai: 'key' }, request);
  assert.equal(status, 200);
  assert.equal(states[0].page, 'A fox runs past a lantern.');
  assert.equal(states[0].scene, sceneNotes(NOTES));
  assert.equal(body.notes.text, sceneNotes(NOTES));

  states.length = 0;
  const [, plain] = await decideScene({ page: 'A fox runs past a lantern.' }, 'key', request);
  assert.ok(!('scene' in states[0]) && !plain.notes);
});
