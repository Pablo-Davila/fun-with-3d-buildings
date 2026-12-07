import { modelFiles } from '/shared/catalog/index.js';
import { interpret, upgradePlan, remember } from '/shared/interpret.js';
import { recentPages } from '/shared/questions.js';
import { compileWorkPlan } from '/shared/work-plan.js';
import { pageBeats, holdMs } from '/shared/beats.js';
import Stats from 'three/addons/libs/stats.module.js';
import { createStage } from './stage.js';
import { createPanel } from './panel.js';
import { createGallery } from './gallery.js';
import { loadStories, saveStory, deleteStory, deleteAllStories, newStoryId, storybookFile, storybookFileName, parseStorybook, importStories, MAX_IMPORT_BYTES } from './stories.js';
import { createStoryAgent } from './story-agent.js';
import { prepareWork } from './prepare-work.js';
import { loadFile, download } from './subject.js';
import { storySceneBody, workParticipants, fixtureFor, WORK_FIXTURES } from './story-work.js';

const DEBOUNCE_MS = 750;
// The first scene of a story comes in behind a blank page (#veil): the longest wait (milliseconds) for
// the camera to move into the start screen's book, then for the page to cover the screen, then, once the scene is built and framed, the least and most it stays while
// frames settle.
const VEIL = { zoom: 4000, in: 250, least: 350, most: 3000 };
// The opening waits at most this long (milliseconds) for frames to settle once the stage is ready.
const OPENING_SETTLE = 8000;
const EMPTY_PLAN = interpret({});

const input = document.querySelector('#input');
const send = document.querySelector('#send');
const status = document.querySelector('#status');
// Noted when Jev is this sure the page names something no model can show.
const missing = document.querySelector('#missing'), UNLISTED = .75;
// Without an API key, the interaction examples (offline fits) are offered under the empty bar; they
// fade out once the reader types (keeping their space, so the bar doesn't move) and go once the story has a page.
const examples = document.querySelector('#examples');
const playButton = document.querySelector('#play');
let autoplay = true;   // the play/pause button (see play below)
const strip = document.querySelector('#story');
const editBar = document.querySelector('#editing');
const library = document.querySelector('#library');
const panelElement = document.querySelector('#panel');
const toggle = document.querySelector('#panel-toggle');
const stage = await createStage(document.querySelector('#stage'));
// Frame rate (three.js's Stats; click it for frame time and memory), bottom left.
const stats = new Stats();
Object.assign(stats.dom.style, { top: 'auto', bottom: '12px', left: '12px' });
document.body.append(stats.dom);
(function count() { stats.update(); requestAnimationFrame(count); })();
const panel = createPanel(panelElement);
createGallery(document.querySelector('#gallery'));
// Once the reader moves the camera it stays put; this button hands it back to the automatic camera.
const follow = document.querySelector('#camera-follow');
stage.onCameraHeld(held => { follow.hidden = !held; });
follow.addEventListener('click', () => stage.followCamera());
// The drawing style the picture is shown in, picked from a menu and kept between visits.
const styleToggle = document.querySelector('#style-toggle'), styleMenu = document.querySelector('#styles');
const styleOptions = [...styleMenu.querySelectorAll('[data-style]')];
function drawIn(style) {
  for (const option of styleOptions) option.setAttribute('aria-checked', option.dataset.style === style);
  styleToggle.classList.toggle('styled', style !== 'none');
  stage.setStyle(style);
  localStorage.setItem('style', style);
}
drawIn(styleOptions.some(option => option.dataset.style === localStorage.getItem('style')) ? localStorage.getItem('style') : 'none');
styleMenu.addEventListener('click', event => {
  const option = event.target.closest('[data-style]');
  if (!option) return;
  drawIn(option.dataset.style);
  styleMenu.hidePopover();
});
let pendingIntent = null;
const workAgent = createStoryAgent({
  prepare: intent => prepareWork(intent, loadFile),
  loop: true,
  mount(rig) {
    workShown = stage.mountWork(rig, { hide: workParticipants(pendingIntent), anchor: pendingIntent?.targetId ?? null });
  },
  // A sit the seat cannot hold (too narrow for them all, or a failed fit): they stand beside it.
  onState(state) {
    const intent = state.plan?.intent;
    if (state.phase === 'blocked' && intent?.profile === 'support')
      stage.standAside([intent.actorId, ...(intent.companions ?? []).map(c => c.actorId)], intent.targetId);
  },
});
// workShown: resolves once the mounted interaction is compiled and on stage. actionHeld: the
// interaction waits at its first pose (behind the fog between moments) rather than playing unseen.
let workShown = Promise.resolve(), actionHeld = false;
stage.setWorkTick(dt => { if (!actionHeld) workAgent.tick(dt); });
let configured = false;

function showWork(work, revision) {
  if (revision !== workAgent.revision) return;
  if (work?.status !== 'ready') {
    pendingIntent = null;
    if (workAgent.state.phase !== 'idle') workAgent.clear();
    else stage.mountWork(null);
    return;
  }
  // A new sentence replaces the previous interaction, including one still holding a prop.
  if (workAgent.state.plan?.key && workAgent.state.plan.key !== work.key) {
    workAgent.clear();
    revision = workAgent.revision;
  }
  pendingIntent = work.intent;
  return workAgent.apply(work, revision);
}

function setStatus(state, text) {
  status.className = state;
  status.querySelector('#status-text').textContent = text;
}
// The scene centres in the space left by the readings panel and the composer.
function updateInsets() {
  const open = !panelElement.classList.contains('hidden');
  stage.setInsets(open ? panelElement.getBoundingClientRect().width : 0, innerHeight - document.querySelector('#composer').getBoundingClientRect().top);
}
function setPanel(open) {
  panelElement.classList.toggle('hidden', !open);
  document.body.classList.toggle('panel-open', open);
  toggle.setAttribute('aria-expanded', open);
  updateInsets();
}
toggle.addEventListener('click', () => setPanel(panelElement.classList.contains('hidden')));
addEventListener('resize', updateInsets);
setPanel(false);

/*
 * A story is a list of pages. The draft in the box is drawn as it is typed,
 * with the earlier pages sent as context; Enter or Send adds it as a page and
 * starts the next one. Each page keeps the plan it was drawn with, so any page
 * can be shown again, and every story is saved in this browser (stories.js).
 * Picking a page loads its text into the box to edit: the edit is drawn as it is typed (with
 * the pages before it as context), and Enter replaces the page and plans its moments again.
 */
let story = { id: null, created: 0, pages: [] };   // pages: { text, plan, work, beats? }
let viewing = null;   // index of a page picked with the pager, or null to follow the draft / latest page
// The page being edited (its text is in the box), and the new page's draft put aside meanwhile.
let editing = null, stash = '';
let generation = 0;   // bumped when another story opens, so late answers about the old one are dropped
// The queue holds at most one request per page index: the latest draft, or an added page still waiting to be drawn.
let inFlight = false, running = null, queue = [], requested = null, drawn = null, debounce, startScreen = false, veiling = null;
// The page whose scene is on stage (null on the start screen), the page turn under way (turnPage),
// and, once a page is added, the blank page it turned over to (the next page's index) until a scene shows.
let onStage = null, turning = null, blank = null;

const pages = () => story.pages;
const draft = () => input.value.trim();
// The page the box is writing: the one being edited, else the next one.
const draftIndex = () => editing ?? pages().length;
// The new page's draft, whether it is in the box or put aside during an edit.
const newDraft = () => editing === null ? draft() : stash.trim();
// beats: plan the page's moments and draw each one (an added page), rather than one scene (the draft).
const job = (text, index = draftIndex(), beats = false) =>
  ({ text, index, story: recentPages(pages().slice(0, index).map(p => p.text)), generation, ...(beats && { beats }) });
const sameJob = (a, b) => a && b && a.text === b.text && a.index === b.index && a.generation === b.generation && Boolean(a.beats) === Boolean(b.beats);
const pageCount = n => n === 1 ? '1 page' : n + ' pages';
// A job already running or waiting its turn.
const pending = j => sameJob(running, j) || queue.some(q => sameJob(q, j));
// What a page continues from when it is drawn on its own: the scene of the page before it.
const before = index => { const plan = pages()[index - 1]?.plan; return remember(plan ? upgradePlan(plan) : EMPTY_PLAN); };
// The page on stage: the one picked, else the draft while there is one (or the blank page a page
// added turned over to), else the latest page.
const shownIndex = () => viewing ?? (draft() || blank !== null ? pages().length : pages().length - 1);

function show(saved) {
  const plan = upgradePlan(saved);
  missing.hidden = plan.unlisted < UNLISTED;
  const index = shownIndex();
  const draw = () => { stage.setIntro(false); stage.apply(plan, { story, index }); };
  if (startScreen) leaveStartScreen();
  if (veiling) { Object.assign(veiling, { draw, index }); return void veiling.arrive?.(); }
  // A page turn under way shows whichever page was asked for last.
  if (turning) { onStage = index; return turning.drawn ? draw() : void (turning.draw = draw); }
  // After a page is added, the next page's scene comes in on the blank page as it is first
  // drawn; an earlier page is turned back to.
  if (blank !== null) {
    const from = blank;
    blank = null;
    if (index >= from) return reveal(draw, index);
    return turnPage({ back: true, leaves: from - index, draw, index });
  }
  if (onStage !== null && index !== onStage) return turnPage({ back: index < onStage, leaves: Math.abs(index - onStage), draw, index });
  if (document.body.classList.contains('veiled')) return reveal(draw, index);
  onStage = index;
  draw();
}
// Leaving the start screen, as Jev is first asked for the first page: the camera moves down into
// the book until its pages fill the screen and a blank page fades in over them, which stays while
// Jev answers and the stage finishes preparing (the land, the shaders); the scene comes in on it (reveal).
function leaveStartScreen() {
  startScreen = false;
  blank = null;
  const leaving = veiling = { draw: null, index: null };
  const arrived = new Promise(resolve => { leaving.arrive = resolve; });
  (async () => {
    await stage.ready;
    await Promise.race([stage.zoomIntro(), wait(VEIL.zoom)]);
    // Back on the start screen meanwhile (the draft was erased).
    if (veiling !== leaving) return;
    setVeil(true);
    await wait(VEIL.in);
    await arrived;
    if (veiling === leaving) reveal(() => leaving.draw(), leaving.index, true);
  })();
}
// A scene comes in on the blank page (#veil): it is built behind it and the camera cuts to it
// (from the start screen, `leavingIntro`, once the stage is ready), and the page gives way once
// frames run smoothly again.
async function reveal(draw, index, leavingIntro = false) {
  onStage = index;
  const veil = veiling = { draw };
  if (leavingIntro) await stage.ready;
  const framed = leavingIntro ? stage.leaveIntro() : stage.cutToCast();
  veil.draw();
  if (veiling === veil) veiling = null;
  await framed;
  await framesSettle();
  // A turn to the blank page may still be under way: it lifts once the book is put away.
  await bookTurn;
  if (blank === null && !veiling) setVeil(false);
}
// The blank page fades in or out, or (`instantly`) is there or gone at once.
const blankPage = document.querySelector('#veil');
function setVeil(on, instantly = false) {
  if (instantly) blankPage.style.transition = 'none';
  document.body.classList.toggle('veiled', on);
  if (instantly) { blankPage.getBoundingClientRect(); blankPage.style.transition = ''; }
}
// Resolves once several frames in a row have come quickly (VEIL.least–`most` milliseconds on).
const framesSettle = (most = VEIL.most) => new Promise(resolve => {
  const start = performance.now();
  let last = start, quick = 0;
  const frame = now => {
    quick = now - last < 50 ? quick + 1 : 0;
    last = now;
    if ((quick >= 6 && now - start > VEIL.least) || now - start > most) resolve();
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
});

/*
 * Turning a page: the picture is a page of the storybook (turn.js), which the camera eases back
 * from to see the whole book; a page turns, and it moves down into the next. Forward, the page
 * shown turns over to the left; back, earlier leaves turn back over it from the left (going back
 * several pages), the last of them the earlier page. Each page shows a still of its picture, or
 * blank paper for one with no picture yet. The new page's scene is built first, behind a still of
 * the picture shown (#turn: its cast loaded and placed, light and weather set, the camera cut to
 * it) until frames run smoothly, and held still until the book is put away. Without `draw`, the
 * next page is blank: a page was just added.
 */
const cover = document.querySelector('#turn');
let bookTurn = Promise.resolve();   // the book's last turn, done once it is put away
// A still of the picture on stage for a page of the book (a canvas, taller than the screen: #turn
// shows its middle), or null if the browser would not copy it; `paused`: everything stays still
// after it, so the stage shows that picture until let go.
async function hold(paused = false) {
  const canvas = document.createElement('canvas');
  stage.setPaused(true);
  const held = await stage.snapshot(canvas, { page: true });
  stage.setPaused(paused);
  return held ? canvas : null;
}
async function turnPage({ back = false, leaves = 1, draw = null, index = onStage }) {
  // A turn to the blank page builds nothing, so a page asked for meanwhile is shown as from the blank page.
  const turn = draw ? (turning = { draw }) : {};
  onStage = index;
  let done;
  const previous = bookTurn;
  bookTurn = new Promise(resolve => { done = resolve; });
  try {
    await previous;
    const fromBlank = document.body.classList.contains('veiled');
    const shown = fromBlank ? null : await hold();
    // Without a still of the picture (or before the book is ready), the new page just comes in (on the blank page, if it has a scene).
    if (!stage.bookReady || (!fromBlank && !shown)) {
      if (turning === turn) turning = null;
      setVeil(true);
      return draw && reveal(turn.draw, index);
    }
    if (shown) cover.replaceChildren(shown);
    let arriving = null;
    if (draw) {
      stage.setHidden(true);
      const framed = stage.cutToCast();
      turn.draw();
      turn.drawn = true;
      await Promise.race([(async () => { await framed; await framesSettle(); })(), wait(DISSOLVE.most)]);
      stage.setHidden(false);
      arriving = await hold(true);
    }
    await stage.turnBook({ shown, arriving, back, leaves, onShown: () => { cover.replaceChildren(); setVeil(false, true); } });
    // The book, on the arriving page, gives way to it: the stage (still on that picture) or the blank page.
    if (!draw) setVeil(true, true);
    stage.closeBook();
    stage.setPaused(false);
  } finally {
    if (turning === turn) turning = null;
    done();
  }
}

// The opening (scene.css): a short line in the middle of the text bar fills as everything loads:
// every model file, and the stage (the land and every shader) with its frames running smoothly
// (half the line each). Once it is full, its head runs on to the bar's right edge and round it into
// a ring, the line's tail following it in, so the stroke draws a G as it goes; "Once upon a time…"
// then types where the line was, and the bar moves down to its place as the start screen fades in.
const TYPING = [55, 110], RING_MS = 2200;   // milliseconds between letters (least … most); the ring's drawing
const LOADING = { length: .3, pace: 4 };    // the line's share of the bar's width; how quickly it catches up with what has loaded (per second)
const easeInOutCubic = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
async function endOpening() {
  const field = document.querySelector('#field'), ring = document.querySelector('#ring'), [track, ink] = ring.querySelectorAll('path');
  // The line, then on from its right end, curving down at the bar's edge, along the bottom, up the
  // left, along the top and back down the right side to where the curve met it; inset by half the
  // stroke, its corners the bar's.
  let line = 0, toEdge = 0, length = 0;
  const trace = () => {
    const { width, height } = field.getBoundingClientRect();
    const e = .75, w = width - e, h = height - e, r = parseFloat(getComputedStyle(input).borderTopLeftRadius) - e, mid = height / 2;
    line = LOADING.length * width;
    const start = (width - line) / 2;
    track.setAttribute('d', `M${start},${mid}H${start + line}`);
    const bend = Math.max(0, Math.min(r, h - r - mid));
    ink.setAttribute('d', `M${start},${mid}H${w - bend}A${bend},${bend} 0 0 1 ${w},${mid + bend}V${h - r}A${r},${r} 0 0 1 ${w - r},${h}H${e + r}A${r},${r} 0 0 1 ${e},${h - r}V${e + r}A${r},${r} 0 0 1 ${e + r},${e}H${w - r}A${r},${r} 0 0 1 ${w},${e + r}V${mid + bend}`);
    toEdge = w - bend - start + Math.PI * bend / 2;
    length = ink.getTotalLength();
  };
  const resized = new ResizeObserver(trace);
  resized.observe(field);
  trace();
  let files = 0, staged = 0;
  for (const { file } of modelFiles) download(file).catch(() => {}).then(() => { files++; });
  Promise.all([stage.ready, document.fonts.load('17px Kalam').catch(() => {})]).then(() => framesSettle(OPENING_SETTLE)).then(() => { staged = 1; });
  const loaded = () => (files / modelFiles.length + staged) / 2;
  await new Promise(resolve => {
    let shown = 0, last = performance.now();
    const frame = now => {
      const target = loaded();
      shown += (target - shown) * (1 - Math.exp(-LOADING.pace * (now - last) / 1000));
      last = now;
      if (target === 1 && shown > .995) shown = 1;
      ink.style.strokeDasharray = `${shown * line} ${2 * length}`;
      ring.setAttribute('aria-valuenow', Math.round(shown * 100));
      if (shown === 1) resolve();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  resized.disconnect();
  // The stroke's head and tail along the path: the tail sets off just after the head and is round
  // the bar's edge a little after halfway, as the head goes on round the ring.
  const keyframes = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40, head = line + (length - line) * easeInOutCubic(t), tail = toEdge * easeInOutCubic(Math.min(1, Math.max(0, (t - .05) / .55)));
    return { strokeDasharray: `${head - tail} ${2 * length}`, strokeDashoffset: -tail };
  });
  await Promise.all([
    ink.animate(keyframes, { duration: RING_MS, fill: 'forwards' }).finished,
    track.animate([{ opacity: 1 }, { opacity: 0 }], { duration: RING_MS / 3, fill: 'forwards' }).finished,
  ]);
  const words = input.dataset.placeholder;
  for (let shown = 1; shown <= words.length; shown++) {
    input.placeholder = words.slice(0, shown) + '|';
    await wait(TYPING[0] + Math.random() * (TYPING[1] - TYPING[0]));
  }
  input.placeholder = words;
  await wait(300);
  document.body.classList.remove('opening');
  renderStrip();
  input.disabled = false;
  input.focus();
}

function persist() {
  if (!pages().length) return;
  story.id ??= newStoryId();
  story.created ||= Date.now();
  if (!saveStory(story)) setStatus('error', 'Could not save the story: browser storage is full or disabled');
  if (!library.classList.contains('hidden')) renderLibrary();
}

async function postJson(url, data) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error ?? response.statusText);
  return body;
}

async function evaluate(next) {
  requested = next;
  if (inFlight) { queue = [...queue.filter(j => j.index !== next.index), next]; return; }
  inFlight = true;
  running = next;
  const started = performance.now();
  // Planning an added page's moments leaves the scene on stage (its draft) playing meanwhile, as
  // does drawing a page that isn't shown (a later page redrawn after an edit).
  const planning = next.beats && pages()[next.index]?.plan;
  const revision = planning || next.index !== shownIndex() ? workAgent.revision : workAgent.invalidate();
  if (next.index === shownIndex() && !planning) setStatus('pending', 'Jev is deciding…');
  renderStrip();
  try {
    if (next.beats && configured && await drawMoments(next)) return;
    await drawScene(next, started, revision);
  } catch (error) {
    if (next.generation !== generation || next.index !== shownIndex()) return;
    pendingIntent = null;
    if (workAgent.state.phase !== 'idle') workAgent.clear();
    // The box may already be back on a sentence that can play, for example the period was put back.
    if (!next.beats && next.index === pages().length && !sameJob(job(draft()), next)) { drawDraft(); return; }
    panel.fail(String(error.message));
    setStatus('error', error.message);
  } finally {
    inFlight = false;
    running = null;
    renderStrip();
    queue = queue.filter(j => j.generation === generation);
    if (queue.length) evaluate(queue.shift());
  }
}

// One scene for the text: the draft as it is typed, or a page that needs a single scene.
async function drawScene(next, started, revision) {
  const canned = !configured && fixtureFor(next.text);
  // Every scene continues from the page before it, the draft too: who is cast follows the whole
  // text, not the half-typed sentence drawn a moment ago, so the draft shows what the page will be.
  const from = before(next.index);
  let plan, work, body = null;
  if (canned) {
    plan = interpret(canned.answers, from);
    work = compileWorkPlan(plan, canned.answers);
  } else {
    body = await postJson('/api/scene', storySceneBody(next, from));
    if (next.generation !== generation) return;
    plan = interpret(body.answers, from);
    work = compileWorkPlan(plan, body.answers);
  }
  if (next.generation !== generation) return;
  const page = pages()[next.index];
  // A page already drawn as moments keeps them (its plan is their last), unless it is redrawn as one scene.
  if (page?.text === next.text && (!page.beats || next.redraw)) { delete page.beats; page.plan = plan; page.work = work.status === 'ready' ? work : null; persist(); }
  // A draft erased meanwhile must not count as drawn: pasting the same sentence again would skip the action.
  if (next.index !== shownIndex() || (!next.beats && next.index === pages().length && !newDraft())) return;
  drawn = { ...next, plan, work };
  stopPlayback();
  show(plan);
  if (body) panel.render(body, plan, performance.now() - started);
  await showWork(work, revision);
  // A page drawn as one scene is held like a moment, then (while playing) the next page follows.
  if (page?.plan === plan && next.index === shownIndex() && !playback) {
    const run = playback = { index: next.index, at: 0, timer: null, waiting: false, until: performance.now() + holdMs(next.text), ended: true };
    holdThenAdvance(run, holdMs(next.text));
    renderPlay();
  }
  const ms = Math.round(performance.now() - started);
  if (work.status === 'blocked' || workAgent.state.phase === 'blocked') setStatus('error', work.reason || workAgent.state.message);
  else if (canned) setStatus('done', 'offline fit · no API key');
  else setStatus('done', page && !draft() ? `page ${next.index + 1} drawn in ${ms} ms · write what happens next` : `responded ${ms} ms`);
}

/*
 * An added page is drawn as the moments it tells (shared/beats.js), without asking the
 * reader: Jev plans them from the whole page, then each moment is drawn in turn, carrying the
 * cast and place over from the one before, and the page plays them as they arrive.
 * Returns false when the page needs one scene that it doesn't have yet, or is redrawn (drawScene draws it).
 */
let building = null;   // { index, text, generation, total, beats }: the moments of a page being drawn
async function drawMoments(next) {
  const pageNow = () => { const page = pages()[next.index]; return page?.text === next.text ? page : null; };
  let texts;
  try { texts = (await postJson('/api/beats', { page: next.text })).beats; }
  catch { texts = null; }
  if (next.generation !== generation) return true;
  if (!Array.isArray(texts) || texts.length < 2) return !next.redraw && Boolean(pageNow()?.plan);
  let carried = before(next.index);
  const run = building = { index: next.index, text: next.text, generation: next.generation, total: texts.length, beats: [] };
  try {
    for (const [i, text] of texts.entries()) {
      const started = performance.now();
      const body = await postJson('/api/scene', { ...storySceneBody(next, carried), moment: text, follows: i > 0 });
      if (next.generation !== generation) return true;
      const plan = interpret(body.answers, carried);
      const work = compileWorkPlan(plan, body.answers);
      carried = remember(plan);
      run.beats.push({ text, plan, work: work.status === 'ready' ? work : null });
      if (next.index !== shownIndex()) continue;
      panel.render(body, plan, performance.now() - started);
      if (playback?.index !== next.index || playback.ended) play(next.index);
      else if (playback.waiting) step(playback);
    }
  } catch (error) {
    // A page with a scene keeps it; one without shows why it could not be drawn.
    if (!pageNow()?.plan) throw error;
    if (next.index === shownIndex()) setStatus('error', error.message);
    return true;
  } finally { if (building === run) building = null; }
  const page = pageNow();
  if (page) {
    const last = run.beats.at(-1);
    Object.assign(page, { beats: run.beats, plan: last.plan, work: last.work });
    persist();
  }
  return true;
}

// The moments of page `index` that can be shown, and how many it will have.
function momentsOf(index) {
  const page = pages()[index];
  if (building?.index === index && building.generation === generation && building.text === page?.text && building.beats.length)
    return { beats: building.beats, total: building.total };
  const beats = pageBeats(page);
  return { beats, total: beats.length };
}

/*
 * A page shown plays its moments in turn, each held long enough to watch; a moment still being
 * drawn is waited for. The stage eases from one to the next. While playing (the play/pause
 * button), the last moment's hold is followed by the next page; paused, the scene on stage keeps
 * playing but nothing moves on to the next moment or page. Typing pauses; picking a page plays.
 */
let playback = null;   // { index, at, timer, waiting, until, ended }: until, when the moment's hold ends
function stopPlayback() {
  if (crossing) clearStill();
  if (!playback) return false;
  clearTimeout(playback.timer);
  const ended = playback.ended;
  playback = null;
  renderPlay();
  return !ended;
}
function play(index) {
  stopPlayback();
  step(playback = { index, at: 0, timer: null, waiting: false, until: 0, ended: false });
}
// Whether the stage has a scene to move on to: a later moment of the page shown, or the next page.
// A draft (or an edit that changed the page's text) is on stage instead of a page: nothing follows it.
function hasNext() {
  const index = shownIndex(), count = pages().length;
  if (index >= count || (editing !== null && draft() && draft() !== pages()[editing].text)) return false;
  if (index + 1 < count) return true;
  return playback?.index === index && playback.at + 1 < momentsOf(index).total;
}
function renderPlay() {
  const next = hasNext(), playing = autoplay && next;
  playButton.disabled = !next;
  playButton.classList.toggle('paused', !playing);
  playButton.setAttribute('aria-pressed', playing);
  playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  playButton.title = !next ? 'Nothing to play next' : playing ? 'Pause: stay on this scene' : 'Play: go on to the next scene';
}
function setAutoplay(on) {
  if (autoplay === on) return;
  autoplay = on;
  const run = playback;
  if (run && !on) {
    clearTimeout(run.timer);
    run.timer = null;
    // A later moment waited for (still being drawn) is not shown: the one on stage stays.
    if (run.waiting && run.at > 0) { run.at--; run.waiting = false; }
  }
  if (run && on && !run.waiting && run.until && crossing !== run) holdThenAdvance(run, run.until - performance.now());
  renderPlay();
}
// Once the moment on stage has been held, the next moment, else the next page (while playing).
function holdThenAdvance(run, ms) {
  clearTimeout(run.timer);
  run.timer = null;
  if (!autoplay || playback !== run) return;
  run.timer = setTimeout(() => {
    run.timer = null;
    if (playback !== run || !autoplay) return;
    if (run.at + 1 < momentsOf(run.index).total) { run.at++; step(run); }
    else if (run.index + 1 < pages().length && hasNext()) goTo(run.index + 1);
  }, Math.max(0, ms));
}
function step(run) {
  if (playback !== run) return;
  const { beats, total } = momentsOf(run.index);
  const beat = beats[run.at];
  run.waiting = !beat?.plan;
  renderPlay();
  if (run.waiting) return;
  // A page's first moment comes in as any page does; each later one dissolves in from a still (crossFade).
  if (run.at > 0) return void crossFade(run, beat);
  show(beat.plan);
  showWork(beat.work, workAgent.revision);
  playing(run, beat, total);
}
// The status line, and the moment's hold before the next one starts.
function playing(run, beat, total) {
  const count = pages().length, last = run.index === count - 1;
  setStatus('done', `page ${run.index + 1} of ${count}` + (total > 1 ? ` · scene ${run.at + 1} of ${total}` : '') + (run.index === editing ? ' · editing' : last && !draft() ? ' · write what happens next' : ''));
  // The last moment stays on stage; the run is kept (ended) so that playing can go on to the next page.
  run.ended = run.at + 1 >= total;
  run.until = performance.now() + holdMs(beat.text);
  holdThenAdvance(run, run.until - performance.now());
  renderPlay();
}

/*
 * From one moment to the next: everything stops where it is and that picture is held as a still
 * (#still), which softens slightly while the next moment is built behind it (its cast loaded and
 * placed, light and weather set, its interaction fitted and compiled, the camera cut to it) until
 * frames run smoothly. The still then dissolves into the new moment, and only then do the
 * moment's actions play, so none of them is missed.
 */
const still = document.querySelector('#still');
const DISSOLVE = { out: 1100, most: 8000 };   // milliseconds: the dissolve, and the longest wait behind the still
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let crossing = null;   // the run whose moment change is behind the still
async function crossFade(run, beat) {
  crossing = run;
  const live = () => playback === run && crossing === run;
  stage.setPaused(true);
  actionHeld = true;
  try {
    // Without a copy of the picture (a browser that won't give one) the moment cuts in once built.
    const held = await stage.snapshot(still);
    if (!live()) return;
    still.className = held ? 'shown' : '';
    stage.setHidden(true);
    stage.setPaused(false);
    const framed = stage.cutToCast();
    show(beat.plan);
    await Promise.race([
      (async () => { await showWork(beat.work, workAgent.revision); await workShown; await framed; await framesSettle(); })(),
      wait(DISSOLVE.most),
    ]);
    if (!live()) return;
    stage.setHidden(false);
    if (held) {
      still.className = 'dissolving';
      await wait(DISSOLVE.out);
      if (!live()) return;
    }
    actionHeld = false;
    const { total } = momentsOf(run.index);
    playing(run, beat, total);
  } finally { if (crossing === run) clearStill(); }
}
// Takes the still away and lets everything move again (also when the reader leaves the page meanwhile).
function clearStill() {
  crossing = null;
  stage.setPaused(false);
  stage.setHidden(false);
  actionHeld = false;
  still.className = '';
}

// Shows a page that was already added; one drawn before (or saved) needs no request.
function showPage(index) {
  const page = pages()[index];
  if (!page) return;
  if (page.plan) play(index);
  else {
    const redraw = job(page.text, index, true);
    if (!pending(redraw)) evaluate(redraw);
    setStatus('pending', 'Jev is deciding…');
  }
}

// Asks Jev again for the page on stage and replaces its saved plan (to see a change to the
// questions or the scene notes on a saved story).
function redrawPage() {
  const index = shownIndex(), page = pages()[index];
  if (!page || redrawing(index)) return;
  // Drawn as an added page is, from the page before it: its moments planned again, each drawn in turn (drawMoments), or one scene.
  evaluate({ ...job(page.text, index, true), redraw: true });
  renderStrip();
}
const redrawing = index => running?.index === index || queue.some(j => j.index === index);

function renderStrip() {
  const count = pages().length, shown = shownIndex();
  strip.hidden = !count;
  const list = strip.querySelector('#pages');
  list.replaceChildren(...pages().map((page, i) => {
    const item = document.createElement('li');
    const button = Object.assign(document.createElement('button'), { type: 'button', textContent: page.text });
    button.title = (i === editing ? 'Editing page ' : 'Edit page ') + (i + 1);
    button.addEventListener('click', () => { setAutoplay(true); editPage(i); });
    if (i === shown) { item.className = 'shown'; item.setAttribute('aria-current', 'page'); }
    if (i === editing) item.classList.add('editing');
    item.append(button);
    return item;
  }));
  const item = list.querySelector('.shown');
  list.scrollTop = item ? item.offsetTop - (list.clientHeight - item.offsetHeight) / 2 : list.scrollHeight;
  strip.querySelector('#page-label').textContent = shown >= count ? `Draft · page ${count + 1}` : `${editing === null ? 'Page' : 'Editing page'} ${shown + 1} of ${count}`;
  strip.querySelector('#prev').disabled = shown <= 0;
  strip.querySelector('#next').disabled = shown >= count;
  strip.querySelector('#redraw').disabled = shown >= count || redrawing(shown);
  // During the opening, endOpening types the placeholder out.
  if (!document.body.classList.contains('opening')) input.placeholder = editing !== null ? `Page ${editing + 1}: rewrite this page`
    : count ? `Page ${count + 1}: what happens next?` : input.dataset.placeholder;
  document.querySelector('#composer').classList.toggle('editing', editing !== null);
  editBar.hidden = editing === null;
  editBar.querySelector('#editing-label').textContent = `Editing page ${editing + 1} · Enter saves it and draws it again`;
  send.setAttribute('aria-label', editing === null ? 'Add this page and start the next one' : `Save page ${editing + 1} and draw it again`);
  renderPlay();
}

// Pager: moves the stage to page `index`; past the last page it returns to the page being written
// (its draft, or the blank page). During an edit it moves the edit instead (past the last page, it ends the edit).
function goTo(index) {
  const count = pages().length;
  if (index < 0 || index > count) return;
  if (editing !== null) return index < count ? editPage(index) : cancelEdit();
  clearTimeout(debounce);
  stopPlayback();
  viewing = index < count && !(index === count - 1 && !draft() && blank === null) ? index : null;
  if (index < count) showPage(index);
  else if (draft()) drawDraft();
  else {
    turnToBlank();
    setStatus('done', `page ${count + 1} · write what happens next`);
  }
  renderStrip();
}

function drawDraft() {
  const current = job(draft());
  // Same text, but the action was cleared by a failed edit (the period was removed, then put back).
  const replay = sameJob(drawn, current) && drawn.work?.status === 'ready' && workAgent.state.phase === 'idle';
  if (sameJob(drawn, current) && !replay) { show(drawn.plan); setStatus('done', 'draft · page ' + (current.index + 1)); return; }
  if (replay) {
    show(drawn.plan);
    setStatus('pending', 'Jev is deciding…');
    Promise.resolve(showWork(drawn.work, workAgent.revision)).then(() => {
      if (draft() !== current.text) return;
      setStatus('done', configured ? `draft · page ${current.index + 1}` : 'offline fit · no API key');
    });
    return;
  }
  setStatus('pending', 'Jev is deciding…');
  debounce = setTimeout(() => {
    if (startScreen) leaveStartScreen();
    evaluate(job(draft()));
  }, DEBOUNCE_MS);
}

function onInput() {
  clearTimeout(debounce);
  const played = stopPlayback();
  const text = draft();
  send.disabled = !text;
  examples.hidden = pages().length > 0;
  examples.classList.toggle('faded', Boolean(text));
  if (editing !== null) {
    renderStrip();
    // The page as saved plays until its text changes; the edit then draws from the page before it.
    if (!text || text === pages()[editing].text) return showPage(editing);
    return drawDraft();
  }
  // Typing returns the stage to the draft.
  if (viewing !== null || ((played || blank !== null) && text)) viewing = null;
  renderStrip();
  if (text) return drawDraft();
  queue = queue.filter(j => j.index < pages().length);
  if (blank !== null) return void setStatus('done', `page ${pages().length} added · write what happens next`);
  if (pages().length) return showPage(pages().length - 1);
  // The fitted farmer stays in the scene unless the rig is cleared; the book is a separate layer.
  // Forget the draft too, so pasting the same sentence plays it again.
  drawn = null;
  workAgent.clear();
  pendingIntent = null;
  missing.hidden = true;
  blank = null;
  if (veiling) veiling.draw = () => {};
  else setVeil(false);
  veiling = null;
  stage.apply(EMPTY_PLAN);
  stage.setIntro(true);
  startScreen = true;
  onStage = null;
  panel.clear();
  setStatus('', 'waiting for the first page');
}

// Adds the draft as a page: it turns over to a blank page for the next one. Its moments are
// planned and drawn meanwhile, and play when the page is shown again.
function addPage() {
  const text = draft();
  if (!text || input.disabled) return;
  if (editing !== null) return savePage(text);
  clearTimeout(debounce);
  const current = job(text);
  // The whole page is known now, so its moments are planned and drawn (the draft's scene shows meanwhile).
  const moments = job(text, current.index, true);
  if (!sameJob(requested, moments)) evaluate(moments);
  const drawnNow = sameJob(drawn, current) ? drawn : null;
  pages().push({ text, plan: drawnNow?.plan ?? null, work: drawnNow?.work?.status === 'ready' ? drawnNow.work : null });
  persist();
  stopPlayback();
  turnToBlank();
  input.value = '';
  onInput();
}
// Turns over to the blank page the next page is written on. Before anything is on stage (a page
// added before its scene came in) there is nothing to turn over: the blank page just covers it.
function turnToBlank() {
  const showing = onStage !== null && blank === null && !veiling && !turning && !startScreen;
  blank = pages().length;
  if (showing) turnPage({ index: blank });
  else if (!startScreen) setVeil(true);
}

// Loads page `index` into the box to edit, putting the new page's draft aside.
function editPage(index) {
  const page = pages()[index];
  if (!page || input.disabled) return;
  if (editing === null) stash = input.value;
  editing = viewing = index;
  input.value = page.text;
  onInput();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

// Ends the edit: the new page's draft comes back to the box.
function endEdit() {
  input.value = stash;
  editing = null;
  stash = '';
}

// Leaves the page as it was and goes back to writing the next page.
function cancelEdit() {
  if (editing === null) return;
  endEdit();
  viewing = pages().length - 1;   // onInput follows the draft / latest page again
  onInput();
  input.focus();
}

// Replaces the edited page with the text in the box and plans its moments again (a page
// with the same text is left as it is). The pages after it were drawn with the old page as
// context (its text, who was there, the place), so their saved scenes are dropped and they are
// drawn again in order, each from the new scene before it. The stage stays on the edited page.
function savePage(text) {
  const index = editing, page = pages()[index];
  clearTimeout(debounce);
  if (text !== page.text) {
    const current = job(text, index);
    const drawnNow = sameJob(drawn, current) ? drawn : null;
    pages()[index] = { text, plan: drawnNow?.plan ?? null, work: drawnNow?.work?.status === 'ready' ? drawnNow.work : null };
    for (const later of pages().slice(index + 1)) { later.plan = later.work = null; delete later.beats; }
    persist();
    for (let i = index; i < pages().length; i++) {
      const redraw = job(pages()[i].text, i, true);
      if (!pending(redraw)) evaluate(redraw);
    }
  }
  endEdit();
  viewing = index;
  stopPlayback();
  send.disabled = !draft();
  examples.classList.toggle('faded', Boolean(draft()));
  renderStrip();
  showPage(index);
}

// Opens a saved story at its latest page, or a blank one.
function openStory(saved, keepLibrary = false) {
  generation++;
  stopPlayback();
  queue = [];
  requested = drawn = null;
  viewing = editing = null;
  stash = '';
  story = saved ? structuredClone(saved) : { id: null, created: 0, pages: [] };
  // Leaving a blank page, the story opens from it (show turns or reveals from it).
  if (blank !== null) { blank = null; onStage = null; }
  input.value = '';
  onInput();
  if (keepLibrary) renderLibrary();
  else { setLibrary(false); input.focus(); }
}

function renderLibrary() {
  const stories = loadStories();
  const list = library.querySelector('#stories');
  library.querySelector('#no-stories').hidden = stories.length > 0;
  library.querySelector('#delete-all').hidden = !stories.length;
  library.querySelector('#export-all').hidden = !stories.length;
  list.replaceChildren(...stories.map(saved => {
    const item = document.createElement('li');
    if (saved.id === story.id) item.className = 'current';
    item.style.setProperty('--hue', [...saved.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0));
    const open = Object.assign(document.createElement('button'), { type: 'button', className: 'open' });
    const when = new Date(saved.updated).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    open.append(Object.assign(document.createElement('span'), { className: 'title', textContent: saved.pages[0]?.text ?? 'Untitled' }),
      Object.assign(document.createElement('span'), { className: 'meta', textContent: `${pageCount(saved.pages.length)} · ${when}` }));
    open.addEventListener('click', () => openStory(saved));
    const remove = Object.assign(document.createElement('button'), { type: 'button', className: 'delete', textContent: '×', title: 'Delete this story' });
    remove.setAttribute('aria-label', 'Delete story: ' + (saved.pages[0]?.text ?? 'Untitled'));
    remove.addEventListener('click', () => {
      deleteStory(saved.id);
      if (saved.id === story.id) openStory(null);
      setLibrary(true);
    });
    const exportOne = Object.assign(document.createElement('button'), { type: 'button', className: 'export', title: 'Export this story' });
    exportOne.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
    exportOne.setAttribute('aria-label', 'Export story: ' + (saved.pages[0]?.text ?? 'Untitled'));
    exportOne.addEventListener('click', () => exportStories([saved]));
    item.append(open, exportOne, remove);
    return item;
  }));
}

function libraryNote(text, error = false) {
  const note = library.querySelector('#library-note');
  note.textContent = text ?? '';
  note.classList.toggle('error', error);
  note.hidden = !text;
}

// Downloads stories as a storybook file (stories.js describes the format).
function exportStories(stories) {
  if (!stories.length) return;
  const url = URL.createObjectURL(new Blob([storybookFile(stories)], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: storybookFileName(stories) });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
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
    if (added.length) parts.push(`Imported ${added.length === 1 ? '1 story' : added.length + ' stories'}.`);
    if (unchanged) parts.push(`${unchanged === 1 ? '1 story was' : unchanged + ' stories were'} already here.`);
    if (skipped.length) parts.push(`Skipped ${skipped.length} that could not be read (${skipped[0]}).`);
    renderLibrary();
    libraryNote(parts.join(' '));
    if (added.length === 1 && !pages().length) openStory(added[0], true);
  } catch (error) {
    libraryNote(error.message || 'Could not read this file.', true);
  }
}

function setLibrary(open) {
  if (open) renderLibrary(); else libraryNote(null);
  library.classList.toggle('hidden', !open);
  document.querySelector('#library-toggle').setAttribute('aria-expanded', open);
}

// Typing pauses: the scene on stage keeps playing, but the stage doesn't move on to the next one.
input.addEventListener('input', () => { setAutoplay(false); onInput(); });
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); addPage(); }
});
document.querySelector('#field').addEventListener('submit', event => { event.preventDefault(); addPage(); input.focus(); });
// Picking a page plays it (and the pages after it); the button toggles that.
document.querySelector('#prev').addEventListener('click', () => { setAutoplay(true); goTo(shownIndex() - 1); });
document.querySelector('#next').addEventListener('click', () => { setAutoplay(true); goTo(shownIndex() + 1); });
playButton.addEventListener('click', () => setAutoplay(!autoplay));
document.querySelector('#redraw').addEventListener('click', redrawPage);
for (const button of document.querySelectorAll('.new-story')) button.addEventListener('click', () => openStory(null));
document.querySelector('#library-toggle').addEventListener('click', () => setLibrary(library.classList.contains('hidden')));
document.querySelector('#library-close').addEventListener('click', () => setLibrary(false));
document.querySelector('#delete-all').addEventListener('click', () => {
  deleteAllStories();
  openStory(null);
  setLibrary(true);
});
document.querySelector('#export-all').addEventListener('click', () => exportStories(loadStories()));
const importInput = document.querySelector('#import-file');
document.querySelector('#import-stories').addEventListener('click', () => importInput.click());
importInput.addEventListener('change', () => { importFile(importInput.files[0]); importInput.value = ''; });
document.querySelector('#edit-cancel').addEventListener('click', cancelEdit);
// Escape closes the drawer, else ends an edit.
addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (!library.classList.contains('hidden')) setLibrary(false);
  else cancelEdit();
});
// A press anywhere outside the drawer (other than its own toggle) closes it.
addEventListener('pointerdown', event => {
  if (!library.classList.contains('hidden') && !event.target.closest('#library, #library-toggle')) setLibrary(false);
});
// The composer changes size as it grows, and moves (the panel) by a CSS transition.
new ResizeObserver(updateInsets).observe(document.querySelector('#composer'));
document.querySelector('#composer').addEventListener('transitionend', updateInsets);

function addExample(text) {
  const button = Object.assign(document.createElement('button'), { type: 'button', textContent: text });
  button.addEventListener('click', () => { input.value = text; onInput(); input.focus(); });
  examples.append(button);
}

// Every visit starts on a new story: the start screen shows in full at once, while the stage
// prepares behind it (stage.ready, awaited before the first scene is drawn). Saved stories open
// from Stories.
stage.apply(EMPTY_PLAN);
stage.setIntro(true, true);
onInput();
endOpening();
// Without an API key, the interaction examples run offline; they are offered as buttons.
try {
  configured = Boolean((await (await fetch('/api/status')).json()).configured);
  if (!configured) {
    if (!draft()) setStatus('', 'no API key: the interaction examples run offline');
    for (const fixture of WORK_FIXTURES) addExample(fixture.text);
  }
} catch { setStatus('error', 'server unavailable, reload to reconnect'); }
