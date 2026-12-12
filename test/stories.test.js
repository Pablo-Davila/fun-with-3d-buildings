import test from 'node:test';
import assert from 'node:assert/strict';
import {
  storybookFile,
  storybookFileName,
  parseStorybook,
  mergeStories,
  sceneStory,
  FORMAT,
} from '../client/app/stories.js';

const story = (id, ...texts) => ({
  id,
  created: 1,
  updated: 2,
  pages: texts.map(text => ({ text, plan: { setting: 'forest' } })),
});

test('an exported storybook keeps the prompts and leaves out scene decisions', () => {
  const stories = [story('a1', 'Once upon a time.', 'The end.'), story('b2', 'A fox runs.')];
  stories[0].pages[0].work = { status: 'ready', key: 'give' };
  stories[0].pages[0].beats = [{ text: 'Once upon a time.', plan: { setting: 'forest' }, work: null }];
  const file = storybookFile(stories, 0);
  const data = JSON.parse(file);
  assert.equal(data.format, FORMAT);
  assert.deepEqual(data.stories[0].pages, [{ text: 'Once upon a time.' }, { text: 'The end.' }]);
  assert.equal(file.includes('forest'), false);
  assert.equal(file.includes('"work"'), false);
  const { stories: read, skipped } = parseStorybook(file);
  assert.deepEqual(read[0].pages, [
    { text: 'Once upon a time.', plan: null },
    { text: 'The end.', plan: null },
  ]);
  assert.deepEqual(read[1].pages, [{ text: 'A fox runs.', plan: null }]);
  assert.equal(read[0].id, 'a1');
  assert.deepEqual(skipped, []);
});

test('a bare list or a single story is accepted too', () => {
  assert.equal(parseStorybook(JSON.stringify([story('a', 'Hi.')])).stories.length, 1);
  assert.equal(parseStorybook(JSON.stringify(story('a', 'Hi.'))).stories[0].pages[0].text, 'Hi.');
});

test('files that are not storybooks are refused with a readable reason', () => {
  assert.throws(() => parseStorybook('not json'), /not valid JSON/);
  assert.throws(() => parseStorybook('{"hello":1}'), /not a Storytelling with Jev storybook/);
  assert.throws(
    () => parseStorybook(JSON.stringify({ format: 'other', stories: [] })),
    /not a Storytelling with Jev storybook/,
  );
  assert.throws(() => parseStorybook(JSON.stringify({ format: FORMAT, version: 99, stories: [] })), /newer version/);
  assert.throws(() => parseStorybook(JSON.stringify({ format: FORMAT, version: 1, stories: [] })), /no stories/);
  assert.throws(() => parseStorybook(JSON.stringify([{ pages: [{ text: 5 }] }])), /page 1 of story 1 has no text/);
});

test("unreadable stories are skipped, and an old file's scene decisions are left out", () => {
  const { stories, skipped } = parseStorybook(
    JSON.stringify([
      { id: '../evil', pages: [{ text: 'Ok.', extra: 1, plan: { setting: 'forest' }, work: { status: 'ready' } }] },
      { pages: [] },
      { pages: [{ text: 'Bad plan.', plan: 'x', beats: [{ text: 'Bad plan.', plan: { setting: 'forest' } }] }] },
    ]),
  );
  assert.equal(stories.length, 2);
  assert.deepEqual(stories[0].pages, [{ text: 'Ok.', plan: null }]);
  assert.equal(stories[0].id, null);
  assert.deepEqual(stories[1].pages, [{ text: 'Bad plan.', plan: null }]);
  assert.ok(!('work' in stories[0].pages[0]) && !('beats' in stories[1].pages[0]));
  assert.equal(skipped.length, 1);
});

test('importing never overwrites a story and skips ones already saved', () => {
  const saved = [story('a', 'Mine.')];
  const { stories, added, unchanged } = mergeStories(saved, [
    story('a', 'Mine.'),
    story('a', 'Theirs.'),
    story(null, 'New.'),
  ]);
  assert.equal(unchanged, 1);
  assert.equal(added.length, 2);
  assert.equal(stories.length, 3);
  assert.equal(new Set(stories.map(s => s.id)).size, 3);
  assert.ok(stories.some(s => s.id === 'a' && s.pages[0].text === 'Mine.'));
  const again = mergeStories(saved, parseStorybook(storybookFile(saved)).stories);
  assert.equal(again.unchanged, 1);
  assert.equal(again.added.length, 0);
});

test('file names come from the first page of a single story', () => {
  assert.equal(storybookFileName([story('a', 'The Little Red Fox ran!')], 0), 'the-little-red-fox-ran-1970-01-01.json');
  assert.equal(storybookFileName([story('a', 'x'), story('b', 'y')], 0), 'storybook-1970-01-01.json');
});

test('an explicit scene break survives export/import without including rendered plans', () => {
  const original = story('cut', 'Another scene.');
  original.pages[0].sceneBreak = true;
  const saved = storybookFile([original]),
    page = parseStorybook(saved).stories[0].pages[0];
  assert.equal(page.sceneBreak, true);
  assert.equal(page.plan, null);
  assert.ok(!saved.includes('setting'));
});

test('a page follows on from the pages since the latest new scene, and a new scene from none', () => {
  const pages = [{ text: 'Snow in a forest.' }, { text: 'A fox runs.' }, { text: 'A girl.', sceneBreak: true }];
  assert.deepEqual(sceneStory(pages, 2, false), ['Snow in a forest.', 'A fox runs.']);
  assert.deepEqual(sceneStory(pages, 2, true), []);
  assert.deepEqual(sceneStory(pages, 3, false), ['A girl.']);
  assert.deepEqual(sceneStory([...pages, { text: 'She walks.' }], 4, false), ['A girl.', 'She walks.']);
  assert.deepEqual(sceneStory(pages, 0, false), []);
});
