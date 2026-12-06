import test from 'node:test';
import assert from 'node:assert/strict';
import { pageParts, pageUntil, beatQuestions, planBeats, pageBeats, holdMs, MAX_BEATS, MAX_PARTS, BEATS_TASK } from '../shared/beats.js';
import { decideBeats } from '../server/beat-decision.js';
import { decideScene } from '../server/scene-decision.js';
import { parseStorybook, storybookFile } from '../client/scene/stories.js';

const noul = value => ({ type: 'noul', noul: value });
const score = value => ({ type: 'score', score: value });
const choice = probabilities => ({ type: 'choice', choice: Object.keys(probabilities)[0], probabilities });

const PAGE = 'The wolf knocked on the door of the little cottage. When Grandmother asked who was there, he answered in a sweet little voice, and then he rushed inside. Poor Grandmother hid in the wardrobe.';

test('a page splits into sentences and clauses, keeping every word', () => {
  const parts = pageParts(PAGE);
  assert.deepEqual(parts, [
    'The wolf knocked on the door of the little cottage.',
    'When Grandmother asked who was there,',
    'he answered in a sweet little voice,',
    'and then he rushed inside.',
    'Poor Grandmother hid in the wardrobe.',
  ]);
  assert.equal(parts.join(' '), PAGE);
  assert.deepEqual(pageParts('A fox runs.'), ['A fox runs.']);
  assert.deepEqual(pageParts('  '), []);
  assert.deepEqual(pageParts('"Run!" she cried. The fox ran.'), ['"Run!" she cried.', 'The fox ran.']);
  const long = Array.from({ length: 20 }, (_, i) => `Sentence ${i}.`).join(' ');
  assert.equal(pageParts(long).length, MAX_PARTS);
  assert.equal(pageParts(long).join(' '), long);
});

test('a clause too short to show anything joins the next one in its sentence', () => {
  assert.deepEqual(pageParts('Luckily, a woodcutter walked past with his axe. He heard the loud screams, and he rushed inside.'),
    ['Luckily, a woodcutter walked past with his axe.', 'He heard the loud screams,', 'and he rushed inside.']);
  assert.deepEqual(pageParts('That evening, back home, she promised her mother.'), ['That evening, back home, she promised her mother.']);
  assert.deepEqual(pageParts('She ran. Fast, far.'), ['She ran.', 'Fast, far.']);
});

test('a moment reads the page up to its own end', () => {
  const page = 'She wandered off the path to pick flowers, while the wolf hurried away.  "Run!" she cried.';
  assert.equal(pageUntil(page, 'She wandered off the path to pick flowers.'), 'She wandered off the path to pick flowers.');
  assert.equal(pageUntil(page, 'while the wolf hurried away.'), 'She wandered off the path to pick flowers, while the wolf hurried away.');
  assert.equal(pageUntil(page, '"Run!" she cried.'), page);
  assert.equal(pageUntil(page, 'Something else.'), page);
});

test('the count, raised to the likely starts, comes first; the likeliest starts then split the parts', () => {
  const parts = pageParts(PAGE);
  const questions = beatQuestions(parts);
  assert.deepEqual(Object.keys(questions), ['beats.count', 'beats.starts.2', 'beats.starts.3', 'beats.starts.4', 'beats.starts.5']);
  assert.equal(questions['beats.count'].criteria.length, MAX_BEATS);
  const answers = count => ({ 'beats.count': score(count), 'beats.starts.2': noul(.2), 'beats.starts.3': noul(.1), 'beats.starts.4': noul(.9), 'beats.starts.5': noul(.7) });
  // Starts Jev thinks likely split the page even when the count says fewer moments.
  assert.equal(planBeats(parts, answers(0)).length, 3);
  const doubted = { ...answers(0), 'beats.starts.4': noul(.45), 'beats.starts.5': noul(.4) };
  assert.deepEqual(planBeats(parts, doubted), [PAGE]);
  assert.deepEqual(planBeats(parts, { ...doubted, 'beats.count': score(1) }), [
    'The wolf knocked on the door of the little cottage. When Grandmother asked who was there, he answered in a sweet little voice.',
    'and then he rushed inside. Poor Grandmother hid in the wardrobe.',
  ]);
  assert.equal(planBeats(parts, answers(2)).length, 3);
  // A start Jev doubts never splits the page, whatever the count.
  assert.equal(planBeats(parts, answers(3)).length, 3);
  assert.deepEqual(planBeats(['One part.'], {}), ['One part.']);
  assert.deepEqual(beatQuestions(['One part.']), {});
});

test('the beat plan is one small request with only the page\'s parts as state', async () => {
  const requests = [];
  const jev = async (url, options) => {
    const { state, questions } = JSON.parse(options.body);
    requests.push({ state, questions });
    return Response.json({ answers: Object.fromEntries(Object.keys(questions).map(key =>
      [key, key === 'beats.count' ? score(1) : noul(key === 'beats.starts.4' ? .8 : .1)])), usage: { input_tokens: 50 } });
  };
  const [status, body] = await decideBeats({ page: PAGE }, 'key', jev);
  assert.equal(status, 200);
  assert.equal(body.beats.length, 2);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].state.task, BEATS_TASK);
  assert.match(requests[0].state.parts, /^1\. The wolf[\s\S]*\n5\. Poor Grandmother/);
  assert.ok(!('story' in requests[0].state));
  // One part: one moment, no request (and no key needed).
  requests.length = 0;
  assert.deepEqual((await decideBeats({ page: 'A fox runs.' }, null, jev))[1].beats, ['A fox runs.']);
  assert.equal(requests.length, 0);
  assert.equal((await decideBeats({ page: '' }, 'key', jev))[0], 400);
  assert.equal((await decideBeats({ page: PAGE }, null, jev))[0], 503);
});

test('a moment is drawn with the page up to its end as context; later moments ask whether the place holds', async () => {
  const states = [], asked = [];
  const jev = async (url, options) => {
    const { state, questions } = JSON.parse(options.body);
    states.push(state);
    asked.push(questions);
    return Response.json({ answers: Object.fromEntries(Object.entries(questions).map(([key, q]) =>
      [key, q.type === 'noul' ? noul(.02) : q.type === 'score' ? score(2) : choice({ [Object.keys(q.criteria)[0]]: 1 })])) });
  };
  await decideScene({ page: PAGE, moment: 'Poor Grandmother hid in the wardrobe.' }, 'key', jev);
  assert.equal(states[0].page, PAGE);
  assert.equal(states[0].moment, 'Poor Grandmother hid in the wardrobe.');
  assert.ok(!('scene.place.same' in asked[0]), 'the first moment of the first page has nothing to stay in');
  states.length = asked.length = 0;
  await decideScene({ page: PAGE, moment: 'When Grandmother asked who was there, he answered in a sweet little voice.' }, 'key', jev);
  assert.equal(states[0].page, 'The wolf knocked on the door of the little cottage. When Grandmother asked who was there, he answered in a sweet little voice.');
  states.length = asked.length = 0;
  await decideScene({ page: PAGE, moment: 'and then he rushed inside.', follows: true }, 'key', jev);
  assert.match(asked[0]['scene.place.same'].instructions, /moment before it/);
  states.length = 0;
  await decideScene({ page: 'A fox runs.' }, 'key', jev);
  assert.ok(!('moment' in states[0]));
  assert.equal((await decideScene({ page: 'A fox.', moment: 'A much longer moment than the page.' }, 'key', jev))[0], 400);
});

test('a page without moments is one; a storybook file keeps the page text only', () => {
  const plan = { setting: 'grassland' };
  assert.deepEqual(pageBeats({ text: 'Hi.', plan }), [{ text: 'Hi.', plan, work: null }]);
  const beats = [{ text: 'A.', plan, work: null }, { text: 'B.', plan: { setting: 'indoors' }, work: null }];
  assert.equal(pageBeats({ text: 'A. B.', plan: beats[1].plan, beats }), beats);
  assert.equal(pageBeats({ text: 'A. B.', plan, beats: [beats[0], { text: 'B.', plan: null }] }).length, 1);

  const story = { id: 's', created: 1, updated: 2, pages: [{ text: 'A. B.', plan: beats[1].plan, beats }, { text: 'Old page.', plan }] };
  const read = parseStorybook(storybookFile([story])).stories[0];
  assert.deepEqual(read.pages, [{ text: 'A. B.', plan: null }, { text: 'Old page.', plan: null }]);
  assert.ok(!('beats' in read.pages[0]));
  const kept = parseStorybook(JSON.stringify([story])).stories[0];
  assert.deepEqual(kept.pages, [{ text: 'A. B.', plan: null }, { text: 'Old page.', plan: null }]);
  assert.ok(!('beats' in kept.pages[0]));
  const broken = parseStorybook(JSON.stringify([{ pages: [{ text: 'A. B.', plan, beats: [{ text: 'A.' }, { text: 'B.', plan }] }] }])).stories[0];
  assert.ok(!('beats' in broken.pages[0]));
  assert.ok(holdMs('short') >= 4000 && holdMs('x'.repeat(5000)) <= 9000);
});

test('a page typed in lower case still splits, and two joined actions are separate parts', () => {
  assert.deepEqual(pageParts('anna gives the apple to elsa who is sitting by a campfire in the snowy mountains. elsa throws the apple and kicks anna.'), [
    'anna gives the apple to elsa who is sitting by a campfire in the snowy mountains.',
    'elsa throws the apple',
    'and kicks anna.',
  ]);
  assert.deepEqual(pageParts('Her mother baked a basket full of cakes and bread.'), ['Her mother baked a basket full of cakes and bread.']);
  assert.deepEqual(pageParts('"Run!" she cried.'), ['"Run!" she cried.']);
});

test('two characters of one kind are told apart by the words that name them', async () => {
  const { assignRoles, nameWords, characterQuestions, withRoles, workQuestions } = await import('../shared/questions.js');
  const { byId } = await import('../shared/catalog/index.js');
  const pick = probabilities => ({ type: 'choice', choice: Object.keys(probabilities)[0], probabilities });
  // Both are most likely "anna": the likelier one is anna, the other takes its next choice.
  assert.deepEqual(assignRoles(['girl', 'casual_woman'], {
    'girl.character': pick({ anna: .75, elsa: .23 }), 'casual_woman.character': pick({ anna: .54, elsa: .35, none: .11 }),
  }), { girl: 'anna', casual_woman: 'elsa' });
  assert.deepEqual(nameWords(['anna gives the apple to Elsa.', 'The wolf\'s plan']), ['anna', 'gives', 'apple', 'elsa', 'wolf', 'plan']);
  const asked = characterQuestions(['girl'], ['anna'], { girl: 'elsa' });
  assert.deepEqual(Object.keys(asked['girl.character'].criteria), ['none', 'elsa', 'anna']);
  assert.match(asked['girl.character'].instructions, /Just before, it played "elsa"/);
  // While roles are given, a model is called by its role too.
  const work = withRoles({ girl: 'anna', casual_woman: 'elsa' }, () => workQuestions(byId.get('girl'), ['girl', 'casual_woman', 'apple']));
  assert.match(work['girl.work'].instructions, /the girl \(anna\)/);
  assert.equal(work['girl.work_target'].criteria.casual_woman, byId.get('casual_woman').label + ' (elsa)');
  assert.doesNotMatch(workQuestions(byId.get('girl'), ['girl'])['girl.work'].instructions, /\(anna\)/);
});
