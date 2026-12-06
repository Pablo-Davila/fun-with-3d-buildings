/*
 * Stories are saved in this browser's localStorage, newest first:
 * { id, created, updated, pages: [{ text, plan, work, beats }] }. Each page keeps the plan
 * it was drawn with, so revisiting it needs no new Jev request. A page drawn as several
 * moments (shared/beats.js) also keeps beats: [{ text, plan, work }], and its plan is the
 * last moment's; a page without beats is one scene, as every page saved before them is. Stories can be
 * exported to a JSON storybook file and imported back (below). An export keeps each page's text
 * only; the scenes stay in this browser.
 */
import { MAX_BEATS } from '../../shared/beats.js';

const KEY = 'jev-and-3d.stories';

export function loadStories() {
  try {
    const stories = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(stories) ? stories.filter(s => s?.id && Array.isArray(s.pages)) : [];
  } catch { return []; }
}

// Returns false when the browser refuses to store it (storage full or disabled).
function store(stories) {
  try { localStorage.setItem(KEY, JSON.stringify(stories)); return true; }
  catch { return false; }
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
 * Export and import. A storybook file is JSON:
 * { format: 'jev-and-3d.storybook', version: 1, exported, stories: [{ id, created, updated, pages: [{ text }] }] }.
 * The file keeps the prompts (each page's text) and leaves out the scenes Jev decided
 * (plan, work, and any moments). Opening an imported page that has no scene asks Jev to draw it.
 * An older file that still includes scenes is read as before, and those scenes are
 * upgraded when shown, as saved ones are.
 */
export const FORMAT = 'jev-and-3d.storybook';
export const VERSION = 1;
export const MAX_IMPORT_BYTES = 20 * 1024 * 1024;

// The storybook file is the prompts. Scene decisions stay in this browser.
function promptsOnly(stories) {
  return stories.map(story => ({
    id: story.id,
    created: story.created,
    updated: story.updated,
    pages: (story.pages ?? []).map(page => ({ text: page.text })),
  }));
}

export function storybookFile(stories, now = Date.now()) {
  return JSON.stringify({
    format: FORMAT, version: VERSION, exported: new Date(now).toISOString(), stories: promptsOnly(stories),
  }, null, 2);
}

// A file name for one story (from its first page) or for several.
export function storybookFileName(stories, now = Date.now()) {
  const date = new Date(now).toISOString().slice(0, 10);
  const title = stories.length === 1 && stories[0].pages[0]?.text
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return `${title || 'storybook'}-${date}.json`;
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const timestamp = value => Number.isFinite(value) && value > 0 ? value : null;

// One story from a file, cleaned to the saved shape, or a reason it can't be read.
function readStory(raw, n) {
  const where = `story ${n}`;
  if (!isObject(raw)) return { error: `${where} is not a story` };
  if (!Array.isArray(raw.pages) || !raw.pages.length) return { error: `${where} has no pages` };
  const pages = [];
  for (const [i, page] of raw.pages.entries()) {
    if (!isObject(page) || typeof page.text !== 'string' || !page.text.trim())
      return { error: `page ${i + 1} of ${where} has no text` };
    if (page.plan != null && !isObject(page.plan)) return { error: `page ${i + 1} of ${where} has an unreadable scene` };
    const clean = { text: page.text, plan: page.plan ?? null };
    if (isObject(page.work)) clean.work = page.work;
    // Moments are kept only when every one can be shown; otherwise the page is one scene.
    if (Array.isArray(page.beats) && page.beats.length > 1 && page.beats.length <= MAX_BEATS &&
      page.beats.every(beat => isObject(beat) && typeof beat.text === 'string' && isObject(beat.plan)))
      clean.beats = page.beats.map(beat => ({ text: beat.text, plan: beat.plan, work: isObject(beat.work) ? beat.work : null }));
    pages.push(clean);
  }
  const id = typeof raw.id === 'string' && /^[\w-]{1,64}$/.test(raw.id) ? raw.id : null;
  const created = timestamp(raw.created) ?? Date.now();
  return { story: { id, created, updated: timestamp(raw.updated) ?? created, pages } };
}

/*
 * Reads a storybook file's text. Accepts this app's export, a bare list of
 * stories, or one story. Returns { stories, skipped } (skipped: reasons for
 * stories left out) or throws an Error with a message fit to show.
 */
export function parseStorybook(text) {
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('This file is not a storybook (it is not valid JSON).'); }
  let list;
  if (isObject(data) && 'format' in data) {
    if (data.format !== FORMAT) throw new Error('This file is not a jev-and-3d storybook.');
    if (!Number.isInteger(data.version) || data.version > VERSION)
      throw new Error('This storybook was made by a newer version of the app.');
    list = data.stories;
  } else if (Array.isArray(data)) list = data;
  else if (isObject(data) && Array.isArray(data.pages)) list = [data];
  if (!Array.isArray(list)) throw new Error('This file is not a jev-and-3d storybook.');
  const stories = [], skipped = [];
  list.forEach((raw, i) => {
    const { story, error } = readStory(raw, i + 1);
    if (story) stories.push(story); else skipped.push(error);
  });
  if (!stories.length) throw new Error(skipped.length ? `No story could be read: ${skipped[0]}.` : 'This storybook has no stories.');
  return { stories, skipped };
}

// The same story is the same prompts, whether or not a copy still carries its scenes.
const sameContent = (a, b) => a.pages.length === b.pages.length && a.pages.every((page, i) => page.text === b.pages[i].text);

/*
 * Merges imported stories into the saved ones. A story already saved with the
 * same page texts is left alone; one whose id is taken by a different story gets a
 * new id, so importing never overwrites a story. Returns { added, unchanged }
 * or null when the browser refuses to store them.
 */
export function mergeStories(saved, incoming) {
  const result = [...saved], added = [];
  let unchanged = 0;
  for (const story of incoming) {
    if (result.some(s => sameContent(s, story))) { unchanged++; continue; }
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
