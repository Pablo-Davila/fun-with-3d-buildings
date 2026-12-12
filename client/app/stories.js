/*
 * Stories saved in this browser's localStorage, newest first: { id, created, updated, pages: [{ text, plan,
 * work, beats }] }. A page keeps its plan, so showing it again needs no Jev request. A page of several
 * moments also keeps beats: [{ text, plan, work }], and its plan is the last one's.
 */
import { upgradeWork } from '../../shared/work-plan.js';

// Under the project's first name, so stories already saved in a browser stay.
const KEY = 'jev-and-3d.stories';

// The texts of the earlier pages that page `index` follows on from: those since the latest new scene, that page
// included. A page that opens a new scene follows on from none.
export function sceneStory(pages, index, newScene) {
  if (newScene) return [];
  const start = pages.slice(0, index).findLastIndex(page => page.sceneBreak);
  return pages.slice(Math.max(0, start), index).map(page => page.text);
}

// A saved page with its actions in the current shape.
const upgradePage = page => ({
  ...page,
  ...(page.work ? { work: upgradeWork(page.work) } : {}),
  ...(Array.isArray(page.beats)
    ? { beats: page.beats.map(b => (b?.work ? { ...b, work: upgradeWork(b.work) } : b)) }
    : {}),
});

export function loadStories() {
  try {
    const stories = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(stories)
      ? stories.filter(s => s?.id && Array.isArray(s.pages)).map(s => ({ ...s, pages: s.pages.map(upgradePage) }))
      : [];
  } catch {
    return [];
  }
}

// Returns false when the browser refuses to store it (storage full or disabled).
function store(stories) {
  try {
    localStorage.setItem(KEY, JSON.stringify(stories));
    return true;
  } catch {
    return false;
  }
}

export function saveStory(story) {
  const others = loadStories().filter(s => s.id !== story.id);
  return store([{ ...story, updated: Date.now() }, ...others]);
}

export function deleteStory(id) {
  return store(loadStories().filter(s => s.id !== id));
}

export const deleteAllStories = () => store([]);

export const newStoryId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/*
 * A storybook file is JSON: { format: 'jev-and-3d.storybook', version: 1, exported, stories: [{ id, created,
 * updated, pages: [{ text }] }] }. It holds only the pages' text; an imported page is drawn again when
 * opened. The format keeps the project's first name, so files already exported still open.
 */
export const FORMAT = 'jev-and-3d.storybook';
const VERSION = 1;
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

// The storybook file is the prompts. Scene decisions stay in this browser.
function promptsOnly(stories) {
  return stories.map(story => ({
    id: story.id,
    created: story.created,
    updated: story.updated,
    pages: (story.pages ?? []).map(page => ({ text: page.text, ...(page.sceneBreak ? { sceneBreak: true } : {}) })),
  }));
}

export function storybookFile(stories, now = Date.now()) {
  return JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      exported: new Date(now).toISOString(),
      stories: promptsOnly(stories),
    },
    null,
    2,
  );
}

// A file name for one story (from its first page) or for several.
export function storybookFileName(stories, now = Date.now()) {
  const date = new Date(now).toISOString().slice(0, 10);
  const title =
    stories.length === 1 &&
    stories[0].pages[0]?.text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '');
  return `${title || 'storybook'}-${date}.json`;
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const timestamp = value => (Number.isFinite(value) && value > 0 ? value : null);

// One story from a file, cleaned to the saved shape, or a reason it can't be read.
function readStory(raw, n) {
  const where = `story ${n}`;
  if (!isObject(raw)) return { error: `${where} is not a story` };
  if (!Array.isArray(raw.pages) || !raw.pages.length) return { error: `${where} has no pages` };
  const pages = [];
  for (const [i, page] of raw.pages.entries()) {
    if (!isObject(page) || typeof page.text !== 'string' || !page.text.trim())
      return { error: `page ${i + 1} of ${where} has no text` };
    // Scene decisions in the file, including an older storybook's, are not the story.
    pages.push({ text: page.text, plan: null, ...(page.sceneBreak === true ? { sceneBreak: true } : {}) });
  }
  const id = typeof raw.id === 'string' && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : null;
  const created = timestamp(raw.created) ?? Date.now();
  return { story: { id, created, updated: timestamp(raw.updated) ?? created, pages } };
}

/*
 * Reads a storybook file: this app's export, a list of stories, or one story. Returns { stories, skipped
 * (reasons for those left out) }, or throws an Error fit to show.
 */
export function parseStorybook(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a storybook (it is not valid JSON).');
  }
  let list;
  if (isObject(data) && 'format' in data) {
    if (data.format !== FORMAT) throw new Error('This file is not a Storytelling with Jev storybook.');
    if (!Number.isInteger(data.version) || data.version > VERSION)
      throw new Error('This storybook was made by a newer version of the app.');
    list = data.stories;
  } else if (Array.isArray(data)) list = data;
  else if (isObject(data) && Array.isArray(data.pages)) list = [data];
  if (!Array.isArray(list)) throw new Error('This file is not a Storytelling with Jev storybook.');
  const stories = [],
    skipped = [];
  list.forEach((raw, i) => {
    const { story, error } = readStory(raw, i + 1);
    if (story) stories.push(story);
    else skipped.push(error);
  });
  if (!stories.length)
    throw new Error(skipped.length ? `No story could be read: ${skipped[0]}.` : 'This storybook has no stories.');
  return { stories, skipped };
}

// The same story is the same prompts, whether or not a copy still carries its scenes.
const sameContent = (a, b) =>
  a.pages.length === b.pages.length && a.pages.every((page, i) => page.text === b.pages[i].text);

/*
 * Adds imported stories to the saved ones, never overwriting: one with the same texts is left alone, and one
 * whose id is taken gets a new id. Returns { added, unchanged }, or null if the browser won't store them.
 */
export function mergeStories(saved, incoming) {
  const result = [...saved],
    added = [];
  let unchanged = 0;
  for (const story of incoming) {
    if (result.some(s => sameContent(s, story))) {
      unchanged++;
      continue;
    }
    const id = story.id && !result.some(s => s.id === story.id) ? story.id : newStoryId();
    const copy = { ...story, id };
    result.unshift(copy);
    added.push(copy);
  }
  result.sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  return { stories: result, added, unchanged };
}

export function importStories(incoming) {
  const merged = mergeStories(loadStories(), incoming);
  if (merged.added.length && !store(merged.stories)) return null;
  return { added: merged.added, unchanged: merged.unchanged };
}
