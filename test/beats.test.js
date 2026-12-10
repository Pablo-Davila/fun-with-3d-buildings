import test from 'node:test';
import assert from 'node:assert/strict';
import { pageBeats, holdMs } from '../shared/beats.js';
import { parseStorybook, storybookFile } from '../client/app/stories.js';

test('a page without moments is one; a storybook file keeps the page text only', () => {
  const plan = { setting: 'grassland' };
  assert.deepEqual(pageBeats({ text: 'Hi.', plan }), [{ text: 'Hi.', plan, work: null }]);
  const beats = [
    { text: 'A.', plan, work: null },
    { text: 'B.', plan: { setting: 'coast' }, work: null },
  ];
  assert.equal(pageBeats({ text: 'A. B.', plan: beats[1].plan, beats }), beats);
  assert.equal(pageBeats({ text: 'A. B.', plan, beats: [beats[0], { text: 'B.', plan: null }] }).length, 1);

  const story = {
    id: 's',
    created: 1,
    updated: 2,
    pages: [
      { text: 'A. B.', plan: beats[1].plan, beats },
      { text: 'Old page.', plan },
    ],
  };
  const read = parseStorybook(storybookFile([story])).stories[0];
  assert.deepEqual(read.pages, [
    { text: 'A. B.', plan: null },
    { text: 'Old page.', plan: null },
  ]);
  assert.ok(!('beats' in read.pages[0]));
  const kept = parseStorybook(JSON.stringify([story])).stories[0];
  assert.deepEqual(kept.pages, [
    { text: 'A. B.', plan: null },
    { text: 'Old page.', plan: null },
  ]);
  assert.ok(!('beats' in kept.pages[0]));
  const broken = parseStorybook(
    JSON.stringify([{ pages: [{ text: 'A. B.', plan, beats: [{ text: 'A.' }, { text: 'B.', plan }] }] }]),
  ).stories[0];
  assert.ok(!('beats' in broken.pages[0]));
  assert.ok(holdMs('short') >= 4000 && holdMs('x'.repeat(5000)) <= 9000);
});

test('two characters of one kind are told apart by the words that name them', async () => {
  const { assignRoles, nameWords, characterQuestions, withRoles, workQuestions } =
    await import('../shared/questions.js');
  const { byId } = await import('../shared/catalog/index.js');
  const pick = probabilities => ({ type: 'choice', choice: Object.keys(probabilities)[0], probabilities });
  // Both are most likely "anna": the likelier one is anna, the other takes its next choice.
  assert.deepEqual(
    assignRoles(['girl', 'casual_woman'], {
      'girl.character': pick({ anna: 0.75, elsa: 0.23 }),
      'casual_woman.character': pick({ anna: 0.54, elsa: 0.35, none: 0.11 }),
    }),
    { girl: 'anna', casual_woman: 'elsa' },
  );
  assert.deepEqual(nameWords(['anna gives the apple to Elsa.', "The wolf's plan"]), [
    'anna',
    'gives',
    'apple',
    'elsa',
    'wolf',
    'plan',
  ]);
  const asked = characterQuestions(['girl'], ['anna'], { girl: 'elsa' });
  assert.deepEqual(Object.keys(asked['girl.character'].criteria), ['none', 'elsa', 'anna']);
  assert.match(asked['girl.character'].instructions, /Just before, it played "elsa"/);
  // While roles are given, a model is called by its role too.
  const work = withRoles({ girl: 'anna', casual_woman: 'elsa' }, () =>
    workQuestions(byId.get('girl'), ['girl', 'casual_woman', 'apple']),
  );
  assert.match(work['girl.work'].instructions, /the girl \(anna\)/);
  assert.equal(work['girl.work_target'].criteria.casual_woman, byId.get('casual_woman').label + ' (elsa)');
  assert.doesNotMatch(workQuestions(byId.get('girl'), ['girl'])['girl.work'].instructions, /\(anna\)/);
});
