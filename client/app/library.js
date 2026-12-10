/*
 * The stories drawer: the stories saved in this browser (stories.js), to open, delete, export or import.
 *   currentId()      the id of the story open now
 *   isEmpty()        whether the story open now has no pages
 *   open(saved, keepOpen)   opens a saved story, or a new one for null; keepOpen leaves the drawer open
 */
import {
  loadStories,
  deleteStory,
  deleteAllStories,
  storybookFile,
  storybookFileName,
  parseStorybook,
  importStories,
  MAX_IMPORT_BYTES,
} from './stories.js';
import { el } from './dom.js';

const EXPORT_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';

const count = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`);
const titleOf = saved => saved.pages[0]?.text ?? 'Untitled';

// Downloads stories as a storybook file (stories.js describes the format).
function exportStories(stories) {
  if (!stories.length) return;
  const url = URL.createObjectURL(new Blob([storybookFile(stories)], { type: 'application/json' }));
  const link = Object.assign(el('a'), { href: url, download: storybookFileName(stories) });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createLibrary({ currentId, isEmpty, open }) {
  const library = document.querySelector('#library'),
    toggle = document.querySelector('#library-toggle'),
    importInput = document.querySelector('#import-file');
  const isOpen = () => !library.classList.contains('hidden');

  function render() {
    const stories = loadStories();
    library.querySelector('#no-stories').hidden = stories.length > 0;
    library.querySelector('#delete-all').hidden = !stories.length;
    library.querySelector('#export-all').hidden = !stories.length;
    library.querySelector('#stories').replaceChildren(...stories.map(storyItem));
  }

  function storyItem(saved) {
    const item = el('li', saved.id === currentId() ? 'current' : '');
    item.style.setProperty(
      '--hue',
      [...saved.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0),
    );
    const when = new Date(saved.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const openButton = Object.assign(el('button', 'open'), { type: 'button' });
    openButton.append(
      el('span', 'title', titleOf(saved)),
      el('span', 'meta', `${count(saved.pages.length, 'page', 'pages')} · ${when}`),
    );
    openButton.addEventListener('click', () => open(saved));
    const exportButton = Object.assign(el('button', 'export'), {
      type: 'button',
      title: 'Export this story',
      innerHTML: EXPORT_ICON,
    });
    exportButton.setAttribute('aria-label', 'Export story: ' + titleOf(saved));
    exportButton.addEventListener('click', () => exportStories([saved]));
    const remove = Object.assign(el('button', 'delete', '×'), { type: 'button', title: 'Delete this story' });
    remove.setAttribute('aria-label', 'Delete story: ' + titleOf(saved));
    remove.addEventListener('click', () => {
      deleteStory(saved.id);
      if (saved.id === currentId()) open(null);
      setOpen(true);
    });
    item.append(openButton, exportButton, remove);
    return item;
  }

  function note(text, error = false) {
    const line = library.querySelector('#library-note');
    line.textContent = text ?? '';
    line.classList.toggle('error', error);
    line.hidden = !text;
  }

  async function importFile(file) {
    if (!file) return;
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('This file is too large to be a storybook.');
      const { stories, skipped } = parseStorybook(await file.text());
      const result = importStories(stories);
      if (!result) throw new Error('Could not save the imported stories: browser storage is full or disabled.');
      const { added, unchanged } = result;
      const parts = [];
      if (added.length) parts.push(`Imported ${count(added.length, 'story', 'stories')}.`);
      if (unchanged) parts.push(`${count(unchanged, 'story was', 'stories were')} already here.`);
      if (skipped.length) parts.push(`Skipped ${skipped.length} that could not be read (${skipped[0]}).`);
      render();
      note(parts.join(' '));
      if (added.length === 1 && isEmpty()) open(added[0], true);
    } catch (error) {
      note(error.message || 'Could not read this file.', true);
    }
  }

  function setOpen(on) {
    if (on) render();
    else note(null);
    library.classList.toggle('hidden', !on);
    toggle.setAttribute('aria-expanded', on);
  }

  toggle.addEventListener('click', () => setOpen(!isOpen()));
  library.querySelector('#library-close').addEventListener('click', () => setOpen(false));
  library.querySelector('#delete-all').addEventListener('click', () => {
    deleteAllStories();
    open(null);
    setOpen(true);
  });
  library.querySelector('#export-all').addEventListener('click', () => exportStories(loadStories()));
  library.querySelector('#import-stories').addEventListener('click', () => importInput.click());
  importInput.addEventListener('change', () => {
    importFile(importInput.files[0]);
    importInput.value = '';
  });
  // Escape, or a press anywhere outside the drawer (other than its own toggle), closes it.
  addEventListener('keydown', event => {
    if (event.key === 'Escape' && isOpen()) setOpen(false);
  });
  addEventListener('pointerdown', event => {
    if (isOpen() && !event.target.closest('#library, #library-toggle')) setOpen(false);
  });

  return {
    render,
    setOpen,
    get isOpen() {
      return isOpen();
    },
  };
}
