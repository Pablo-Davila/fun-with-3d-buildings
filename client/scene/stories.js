/*
 * Stories are saved in this browser's localStorage, newest first:
 * { id, created, updated, pages: [{ text, plan }] }. Each page keeps the plan
 * it was drawn with, so revisiting it needs no new Jev request.
 */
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
