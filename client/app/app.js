import Stats from 'three/addons/libs/stats.module.js';
import { interpret, upgradePlan, remember } from '../../shared/interpret.js';
import { applyTransport, isTransport } from '../../shared/transport.js';
import {
  continueScene,
  currentStepAnswers,
  settleReactions,
  sceneCut,
  continuingWork,
} from '../../shared/continue-scene.js';
import {
  createSequenceState,
  createPageProgress,
  extendsSource,
  sameStoryRevision as sameJob,
} from '../../shared/sequence-state.js';
import { recentPages } from '../../shared/questions.js';
import { applyAction, compileWorkPlan } from '../../shared/work-plan.js';
import { pageBeats, holdMs } from '../../shared/beats.js';
import { createStage } from '../stage/stage.js';
import { loadFile } from '../stage/subject.js';
import { createPager } from '../book/pager.js';
import { createStoryAgent } from '../interaction/story-agent.js';
import { prepareWork } from '../interaction/prepare-work.js';
import { playSentences, waitForStep, castReady } from './sentence-loop.js';
import { setupVoice } from './voice.js';
import { createPanel } from './panel.js';
import { createGallery } from './gallery.js';
import { createLibrary } from './library.js';
import { playOpening } from './opening.js';
import { saveStory, newStoryId, sceneStory } from './stories.js';
import { startSpan } from './trace.js';
import { singlesOut, storySceneBody, workParticipants } from './story-work.js';

const DEBOUNCE_MS = 750;
const EMPTY_PLAN = interpret({});

const input = document.querySelector('#input');
const send = document.querySelector('#send');
const status = document.querySelector('#status');
// Speaking a page fills the box as typing does.
const voice = setupVoice({ button: document.querySelector('#mic'), input, onError: text => setStatus('error', text) });
// Noted when Jev is this sure the page names something no model can show.
const missing = document.querySelector('#missing'),
  UNLISTED = 0.75;
const playButton = document.querySelector('#play');
let autoplay = true; // the play/pause button (see play below)
const strip = document.querySelector('#story');
const sceneBreakInput = document.querySelector('#scene-break');
const panelElement = document.querySelector('#panel');
const toggle = document.querySelector('#panel-toggle');
// Frame rate (three.js's Stats; click it for frame time and memory). Before the stage, so it shows while loading.
const stats = new Stats(),
  statsToggle = document.querySelector('#stats-toggle');
stats.dom.id = 'stats';
stats.dom.style.cssText = ''; // placed by style.css, above its button
document.body.append(stats.dom);
statsToggle.addEventListener('click', () => {
  const on = statsToggle.getAttribute('aria-pressed') !== 'true';
  statsToggle.setAttribute('aria-pressed', on);
  stats.dom.style.display = on ? '' : 'none';
});
let frames = 0; // drawn so far
(function count() {
  stats.update();
  frames++;
  requestAnimationFrame(count);
})();
const stage = await createStage(document.querySelector('#stage'));
const panel = createPanel(panelElement);
createGallery(document.querySelector('#gallery'));
// The stories drawer (library.js).
const library = createLibrary({ currentId: () => story.id, isEmpty: () => !pages().length, open: openStory });
// Hands the camera back once the reader has moved it.
const follow = document.querySelector('#camera-follow');
stage.onCameraHeld(held => {
  follow.hidden = !held;
});
follow.addEventListener('click', () => stage.followCamera());
const sequenceState = createSequenceState(),
  pageProgress = createPageProgress();
let pendingIntent = null;
const workAgent = createStoryAgent({
  prepare: intent => prepareWork({ ...intent, stance: stage.stanceOf(intent) ?? undefined }, loadFile),
  loop: true,
  bring: () => stage.bringToWork(),
  mount(rig) {
    workShown = stage.mountWork(rig, { hide: workParticipants(pendingIntent) });
  },
  // A sit the seat cannot hold (too narrow for them all, or a failed fit): they stand beside it.
  onState(state) {
    const intent = state.plan?.intent;
    if (state.phase === 'blocked' && intent?.profile === 'support')
      stage.standAside([intent.actorId, ...(intent.companions ?? []).map(c => c.actorId)], intent.targetId);
  },
});
// Resolves once the interaction is compiled and can begin.
let workShown = Promise.resolve();
stage.setWorkTick(dt => {
  if (stage.workReady && !document.body.classList.contains('veiled')) workAgent.tick(dt);
});

function showWork(work, revision, preserve = false) {
  if (revision !== workAgent.revision) return;
  if (work?.status !== 'ready') {
    if (preserve) {
      workAgent.resume(revision);
      return;
    }
    pendingIntent = null;
    if (workAgent.state.phase !== 'idle') workAgent.clear();
    else stage.mountWork(null);
    return;
  }
  // Prepare first; a failed or stale next action must leave the achieved pose intact.
  pendingIntent = work.intent;
  return workAgent.apply(work, revision);
}

// The status line under the page: its dot (`state`: pending, done or error) and what it says.
function setStatus(state, text) {
  status.className = state;
  status.querySelector('#status-text').textContent = text;
}
// The scene centres in the space left by the readings panel and the composer.
function updateInsets() {
  const open = !panelElement.classList.contains('hidden');
  stage.setInsets(
    open ? panelElement.getBoundingClientRect().width : 0,
    innerHeight - document.querySelector('#composer').getBoundingClientRect().top,
  );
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
 * A story is a list of pages. The draft in the box is drawn as it is typed, with the earlier pages as
 * context; Enter adds it as a page. Each page keeps its plan, so it can be shown again.
 */
let story = { id: null, created: 0, pages: [] }; // pages: { text, plan, work, beats? }
// The page the reader is on; pages().length is the next page (its draft, or blank).
let current = 0;
let generation = 0; // bumped when another story opens, so late answers about the old one are dropped
// At most one waiting request per page index: the latest draft, or an added page.
let inFlight = false,
  running = null,
  queue = [],
  requested = null,
  drawn = null,
  debounce,
  previous = remember(EMPTY_PLAN),
  liveRun = null;
// Every move between the start screen and the book's pages (pager.js).
const pager = createPager(stage, { story: () => generation });

const pages = () => story.pages;
const draft = () => input.value.trim();
// What to draw: the draft (the page after the last), or the page at `index`.
function job(text, index = pages().length) {
  const newScene = index === pages().length ? sceneBreakInput.checked : Boolean(pages()[index]?.sceneBreak);
  return { text, index, newScene, story: recentPages(sceneStory(pages(), index, newScene)), generation };
}
// A job already running or waiting its turn.
const pending = j => sameJob(running, j) || queue.some(q => sameJob(q, j));

// Shows a scene on the reader's page, turning the book to it first if need be; resolves true once it shows.
let staged = null; // the page last shown: { story, index }
// work: the step's interaction. One not playing yet has its participants wait for it (cast.js).
function show(saved, preserveLayout = false, work = null) {
  const plan = upgradePlan(saved),
    index = current;
  staged = { story, index };
  missing.hidden = plan.unlisted < UNLISTED;
  return pager.show(index, () => {
    const begun = work?.key === workAgent.plan?.key && workAgent.progress?.begun,
      waits = work?.status === 'ready' && work.intent.profile !== 'world' && !begun;
    stage.apply(
      plan,
      { story, index },
      { preserveLayout, intent: waits ? work.intent : null, takes: singlesOut(work) ? work.intent : null },
    );
  });
}

// The opening (opening.js), then the start screen fades in and the box takes typing.
async function endOpening() {
  await playOpening({ input, stageReady: stage.ready });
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
  if (library.isOpen) library.render();
}

// Whether a request still matches the text it was made for.
const wanted = next => {
  if (next.generation !== generation) return false;
  const text = pages()[next.index]?.text ?? (next.index === pages().length ? draft() : null);
  return text === next.text || (liveRun?.next === next && typeof text === 'string' && extendsSource(next.text, text));
};

// POSTs JSON to the server and returns its JSON reply, or throws the server's error.
// span: the part of the page's trace the request belongs to.
async function post(url, body, { signal, span }) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...span.headers },
    body: JSON.stringify(body),
    signal,
  });
  if (response.status === 404)
    throw Error('The running server is out of date. Restart it in Terminal, then reload this page.');
  let result;
  try {
    result = await response.json();
  } catch {
    throw Error(`The server returned an empty or invalid response (HTTP ${response.status}).`);
  }
  if (!response.ok) throw Error(result.error ?? response.statusText);
  return result;
}

// Draws a page (or the draft): the expansion LLM splits it into steps; each is decided by Jev, staged and
// played before the next. One page draws at a time.
async function evaluate(next) {
  if (!wanted(next)) return;
  requested = next;
  if (inFlight) {
    queue = [...queue.filter(j => j.index !== next.index), next];
    return;
  }
  inFlight = true;
  running = next;
  stopPlayback();
  const controller = new AbortController();
  const run = startRun(next, controller.signal);
  liveRun = { next, controller, run };
  try {
    const progress = beginPage(run);
    if (!progress.added) {
      endTrace(run);
      return finishUnchanged(run);
    }
    run.note('Splitting the page into steps…');
    run.expansion = await run.decide(
      post(
        '/api/expand',
        {
          page: next.text,
          draft: !pages()[next.index],
          story: recentPages(next.story),
          number: next.index + 1,
          source: progress.source,
          since: progress.since,
          // A new scene starts with no place and nobody on stage.
          world:
            next.newScene && !progress.source && !progress.completed.length ? {} : sequenceState.snapshot(run.plan),
        },
        { signal: run.signal, span: run.span },
      ),
    );
    // Words without a step are sent again with those that follow.
    if (!run.expansion.output) {
      endTrace(run);
      return finishUnchanged(run);
    }
    await playSentences(
      run.expansion.output,
      async (sentence, { index, total }) => {
        const of = `Step ${index + 1} of ${total}`;
        run.note(`${of} · Jev is deciding…`);
        run.step = startStep(run, sentence, index);
        const step = await decideStep(run, progress, sentence, index);
        run.note(`${of} · Setting the scene…`);
        await stageStep(run, step);
        run.note(`${of} · Playing…`);
        await waitForPlayed(run, step);
        recordStep(run, step);
        run.step.end();
      },
      run.signal,
    );
    pageProgress.finish(next.index, next.text);
    drawn = { ...drawn, ...next };
    setStatus('done', run.elapsed());
    endTrace(run);
  } catch (error) {
    if (!run.signal.aborted) failRun(run, error);
    endTrace(run, error);
  } finally {
    if (liveRun?.controller === controller) liveRun = null;
    inFlight = false;
    running = null;
    renderStrip();
    queue = queue.filter(wanted);
    if (queue.length) void evaluate(queue.shift());
  }
}

// A page's drawing: the plan it continues from, its steps (`trace` for the readings panel, `beats` saved with
// the page) and its status log.
function startRun(next, signal) {
  const started = performance.now();
  const continued = drawn?.index === next.index || drawn?.index === next.index - 1;
  const plan = continued ? drawn.plan : (pages()[next.index - 1]?.plan ?? null);
  previous = remember(plan ?? EMPTY_PLAN);
  const log = [];
  // The time the models took to decide (splitting the page and each step), not to load, play or render it.
  let deciding = 0;
  const elapsed = () => `${Math.round(deciding)} ms`;
  return {
    next,
    signal,
    started,
    plan,
    log,
    elapsed,
    get deciding() {
      return deciding;
    },
    // Resolves as `request` does, counting the time it took.
    async decide(request) {
      const start = performance.now();
      try {
        return await request;
      } finally {
        deciding += performance.now() - start;
      }
    },
    trace: [],
    beats: [],
    expansion: null,
    report: null,
    span: startSpan('page ' + (next.index + 1), {
      session: (story.id ??= newStoryId()),
      input: { page: next.text, story: next.story, newScene: next.newScene },
    }),
    step: null, // the step's part of the trace
    // What it is doing now, shown after the time the models took so far (and kept for the trace).
    note: text => {
      log.push(text);
      setStatus('pending', `${elapsed()} · ${text}`);
    },
  };
}

/*
 * The page's Langfuse trace (trace.js). Each step tells what was decided (its plan and action) and how that played:
 * the fit, who ended where, the camera and the frame rate.
 */
function startStep(run, sentence, index) {
  const span = run.span.step('step ' + (index + 1), {
      input: { sentence, before: run.plan && { subjects: run.plan.subjects, world: sequenceState.snapshot(run.plan) } },
    }),
    since = { frames, time: performance.now() };
  return {
    ...span,
    work: null,
    end(error) {
      const { plan, signal } = run,
        entry = run.trace.at(-1),
        { intent } = workAgent,
        { result } = workAgent.state;
      span.end({
        ...(error && (signal.aborted ? { cancelled: true } : { error: error.message })),
        output: {
          action: this.work,
          plan,
          played: entry?.sentence === sentence ? entry : null,
        },
        metadata: {
          seconds: (performance.now() - since.time) / 1000,
          fps: Math.round((1000 * (frames - since.frames)) / (performance.now() - since.time)),
          fit: intent && this.work?.status === 'ready' ? { phase: workAgent.state.phase, ...result } : null,
        },
      });
    },
  };
}
function endTrace(run, error) {
  run.step?.end(error);
  run.span.end({
    ...(error && (run.signal.aborted ? { cancelled: true } : { error: error.message })),
    output: {
      outcome: !error ? 'done' : run.signal.aborted ? 'cancelled' : 'failed',
      steps: run.trace.map(({ sentence, action, status, elapsedMs }) => ({ sentence, action, status, elapsedMs })),
    },
    metadata: { draft: !pages()[run.next.index], log: run.log, browser: navigator.userAgent },
  });
}
addEventListener('pagehide', () => {
  if (!liveRun) return;
  liveRun.controller.abort();
  endTrace(liveRun.run, Error('The tab was closed.'));
});

// Where the page picks up (pageProgress): its first step, or after the steps already played.
function beginPage(run) {
  const { next } = run;
  if (!sequenceState.completed.length && run.plan?.worldFacts)
    sequenceState.restore(run.plan.worldFacts, run.plan.completedSteps ?? []);
  const progress = pageProgress.begin(next.index, next.text, {
    plan: structuredClone(run.plan),
    world: sequenceState.snapshot(run.plan),
    completed: sequenceState.completed,
    sceneBreak: next.newScene,
  });
  if (progress.restore) {
    run.plan = structuredClone(progress.restore.plan);
    sequenceState.restore(progress.restore.world, progress.restore.completed);
    previous = remember(run.plan ?? EMPTY_PLAN);
    workAgent.clear();
    pendingIntent = null;
    stage.setHolding(sequenceState.holding);
  } else if (drawn?.index === next.index && (progress.source || progress.completed.length))
    run.beats = [...(drawn.beats ?? [])];
  return progress;
}

// The text has no steps to play. What is drawn of the page stands. With nothing drawn, a draft stays blank until there
// is more of it, and an added page takes the scene it continues from.
function finishUnchanged({ next, plan }) {
  const page = pages()[next.index],
    added = page?.text === next.text,
    blank = drawn?.index !== next.index;
  if (!added && requested === next) requested = null; // once added, it is asked about again as a whole
  if (blank && !(added && plan)) return setStatus('done', 'Nothing to show yet · keep writing');
  drawn = { ...(blank ? { plan, work: null, beats: [] } : drawn), ...next };
  if (added) {
    Object.assign(page, { plan: drawn.plan, work: drawn.work, beats: drawn.beats });
    persist();
    if (blank && current === next.index) play(next.index);
  }
  setStatus('done', 'Scene unchanged · write what happens next');
}

// The steps of the page already played.
const stepsPlayed = run => run.beats.map(beat => beat.text);

// Asks Jev about one step and folds its answers into the plan; throws if the step can't be played.
async function decideStep(run, progress, sentence, index) {
  const { next, signal } = run;
  // Only the page's own first step opens it, and with it the author's new scene; words added later continue it.
  const pageStart = index === 0 && !progress.source && !progress.completed.length;
  const asked = performance.now();
  const body = await run.decide(
    post(
      '/api/scene',
      {
        ...storySceneBody({ ...next, text: sentence }, previous),
        number: next.index + 1,
        played: stepsPlayed(run),
        sequence: true,
        sceneBreak: Boolean(next.newScene) && pageStart,
        pageStart,
        pageRequest: next.text,
        world: sequenceState.snapshot(run.plan),
      },
      { signal, span: run.step },
    ),
  );
  signal.throwIfAborted();
  body.roundTripMs = performance.now() - asked;
  const stepAnswers = currentStepAnswers(run.plan, body.answers);
  const locationChange = sceneCut(body.answers);
  const stepPlan = interpret(body.answers, locationChange ? { ...previous, setting: null } : previous);
  const plan = continueScene(run.plan, stepPlan, body.answers, {
    holding: sequenceState.holding,
    aliases: body.aliases,
  });
  plan.roles = body.roles ?? plan.roles;
  previous = remember(plan);
  const { felled } = workAgent;
  let work = { ...compileWorkPlan(plan, stepAnswers, { holding: sequenceState.holding, felled }), repeat: false };
  // An item already held, carried nowhere in particular: the movement controller carries it.
  if (
    work.intent?.profile === 'carry' &&
    !work.intent.destination &&
    plan.subjects.find(p => p.id === work.intent.actorId)?.interaction &&
    sequenceState.holding[work.intent.targetId] === work.intent.actorId
  )
    work = { status: 'none', reason: 'The movement controller carries the already-held item.' };
  // Nothing on stage to do the action to: the page names something no model shows.
  if (work.missing) plan.unlisted = 1;
  run.plan = applyAction(applyTransport(plan, work), work);
  run.step.work = work;
  if (work.status === 'blocked') {
    const sequence = [...run.trace, { sentence, status: 'blocked', error: work.reason }];
    panel.render({ ...body, expansion: run.expansion, sequence, work }, run.plan, readings(run));
    throw Error(`${sentence} ${work.reason}`);
  }
  return { sentence, body, stepAnswers, locationChange, work };
}

// Puts a decided step on stage and starts its interaction; resolves once it shows.
async function stageStep(run, step) {
  const { next, signal, plan } = run;
  const { sentence, body, stepAnswers, locationChange, work } = step;
  sequenceState.validate(work);
  for (const id of sequenceState.free(work)) if (stage.participantState(id)) stage.releaseTool(id);
  sequenceState.establishHolding(plan, stepAnswers, work);
  step.holding = { ...sequenceState.holding };
  stage.setHolding(sequenceState.holding);
  if (locationChange || isTransport(work)) {
    workAgent.clear();
    pendingIntent = null;
  }
  step.entry = { sentence, action: work.intent?.action ?? 'scene', status: 'playing', started: performance.now() };
  run.trace.push(step.entry);
  drawn = { ...next, plan, work, beats: run.beats };
  await show(plan, !locationChange, work);
  run.report = { ...body, expansion: run.expansion, sequence: run.trace, work, holding: step.holding };
  panel.render(run.report, plan, readings(run));
  // Newly cast objects must exist before the controller can approach or release them.
  await waitForStep(() => castReady(plan.subjects, id => stage.participantState(id)), signal);
  step.retained = continuingWork(work, workAgent.plan, plan, body.answers, locationChange);
  const version = workAgent.invalidate();
  if (work.status === 'control') {
    if (workAgent.intent?.actorId === work.intent.actorId) workAgent.stop(work.intent.actorId);
    if (work.intent.action === 'put_down') stage.releaseTool(work.intent.targetId);
    if (work.intent.action === 'create') stage.reveal(work.intent.targetId, work.intent.actorId);
    if (work.intent.action === 'stand') workAgent.clear();
  } else {
    await showWork(work, version, work.status === 'none' && Boolean(step.retained));
  }
  if (workAgent.state.phase === 'blocked') throw Error(workAgent.state.message);
  await waitForStep(() => stage.workReady, signal);
  await waitForStep(() => !document.body.classList.contains('veiled'), signal);
  step.visibleAt = performance.now();
  if (isTransport(work)) {
    const done = id =>
      work.intent.action === 'dismount' ? !stage.participantState(id)?.carrier : stage.participantState(id)?.mounted;
    await waitForStep(() => work.intent.actors.every(done), signal);
  }
}

// Resolves once everyone has arrived and the interaction has finished. What is done on the spot plays through once; any
// other step without an interaction holds for a second.
async function waitForPlayed(run, { body, work, visibleAt }) {
  const { signal, plan } = run;
  const began = workAgent.progress?.elapsed ?? 0;
  const approaches = plan.subjects.filter(
    p => p.interaction?.kind === 'approach' && (body.answers['sequence.change.' + p.id]?.noul ?? 1) >= 0.5,
  );
  if (approaches.length)
    await waitForStep(() => approaches.every(p => stage.participantState(p.id)?.interaction?.arrived), signal);
  if (work.status === 'ready')
    await waitForStep(
      () => workAgent.progress?.completed || workAgent.progress?.elapsed >= began + workAgent.progress?.duration,
      signal,
    );
  else {
    const { actorId, clip } = work.uses ?? {},
      seconds = Math.max(1, stage.clipSeconds(actorId, clip));
    await waitForStep(() => performance.now() - visibleAt >= seconds * 1000, signal);
  }
  signal.throwIfAborted();
}

// What the readings panel shows of the page besides its step: the models' time so far.
const readings = run => ({ deciding: run.deciding });

// Records the step as done, and saves the page's plan and steps so far.
function recordStep(run, step) {
  const { next } = run;
  const { sentence, work, retained, holding, locationChange, entry } = step;
  sequenceState.complete(work, sentence, run.plan);
  let plan = { ...run.plan, worldFacts: sequenceState.snapshot(run.plan), completedSteps: sequenceState.completed };
  const settled = settleReactions(plan);
  if (settled !== plan) {
    plan = settled;
    drawn = { ...drawn, plan };
    show(plan, true);
  }
  run.plan = plan;
  stage.setHolding(sequenceState.holding);
  pageProgress.complete(next.index, sentence);
  entry.status = 'completed';
  entry.elapsedMs = Math.round(performance.now() - run.started);
  entry.result = {
    fitted: workAgent.intent ? { ...workAgent.intent, completed: workAgent.progress?.completed } : null,
    held: workAgent.progress?.held ?? false,
    world: sequenceState.snapshot(plan),
    camera: stage.cameraState(),
    participants: plan.subjects.map(p => ({ id: p.id, ...stage.participantState(p.id) })),
  };
  run.beats.push({
    text: sentence,
    plan,
    work: retained,
    // A fitted action starts with what they held before it; any other (putting down) shows what it leaves.
    holding: work.status === 'control' ? { ...sequenceState.holding } : holding,
    preserveLayout: !locationChange,
  });
  drawn = { ...drawn, work: retained ?? work, beats: run.beats };
  const page = pages()[next.index];
  if (page?.text === next.text) {
    page.plan = plan;
    page.work = retained;
    page.beats = [...run.beats];
    persist();
  }
  run.report = { ...run.report, holding: { ...sequenceState.holding } };
  panel.render(run.report, plan, readings(run));
}

// Stops the interaction, records where the step failed, and tells the reader (who may be on the next page, writing).
function failRun(run, error) {
  const { next, plan } = run;
  workAgent.cancel();
  const failed = run.trace.at(-1);
  if (failed?.status === 'playing') {
    failed.status = 'failed';
    failed.error = error.message;
    failed.result = {
      world: sequenceState.snapshot(plan),
      camera: stage.cameraState(),
      participants: plan.subjects.map(p => ({ id: p.id, ...stage.participantState(p.id) })),
    };
    if (run.report) panel.render({ ...run.report, sequence: run.trace }, plan, readings(run));
  }
  if (next.generation === generation) {
    setStatus('error', error.message);
  }
}

// The moments of page `index` that can be shown.
const momentsOf = index => pageBeats(pages()[index]);

/*
 * A shown page plays its moments in turn, each held long enough to watch, waiting for any still being drawn;
 * then the next page follows. Paused, the scene keeps moving but nothing follows. Typing pauses; picking a
 * page plays.
 */
let playback = null; // { index, at, timer, waiting, until, ended }: until, when the moment's hold ends
function stopPlayback() {
  if (!playback) return false;
  clearTimeout(playback.timer);
  const ended = playback.ended;
  playback = null;
  renderPlay();
  return !ended;
}
function play(index) {
  stopPlayback();
  step((playback = { index, at: 0, timer: null, waiting: false, until: 0, ended: false }));
}
// Whether a later moment or page follows what is on stage. Nothing follows a draft.
function hasNext() {
  const index = current,
    count = pages().length;
  if (index >= count) return false;
  if (index + 1 < count) return true;
  return playback?.index === index && playback.at + 1 < momentsOf(index).length;
}
function renderPlay() {
  const next = hasNext(),
    playing = autoplay && next;
  playButton.disabled = !next;
  playButton.classList.toggle('paused', !playing);
  playButton.setAttribute('aria-pressed', playing);
  playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  playButton.title = !next
    ? 'Nothing to play next'
    : playing
      ? 'Pause: stay on this scene'
      : 'Play: go on to the next scene';
}
function setAutoplay(on) {
  if (autoplay === on) return;
  autoplay = on;
  const run = playback;
  if (run && !on) {
    clearTimeout(run.timer);
    run.timer = null;
    // A later moment waited for (still being drawn) is not shown: the one on stage stays.
    if (run.waiting && run.at > 0) {
      run.at--;
      run.waiting = false;
    }
  }
  if (run && on && !run.waiting && run.until) holdThenAdvance(run, run.until - performance.now());
  renderPlay();
}
// Once the moment on stage has been held, the next moment, else the next page (while playing).
const ACTION_WAIT = 20000; // longest wait for a moment's action past its hold, in milliseconds
// Whether the action on stage has played through once.
const played = () => {
  const { completed, elapsed, duration } = workAgent.progress ?? { completed: true };
  return completed || elapsed >= duration;
};
function holdThenAdvance(run, ms) {
  clearTimeout(run.timer);
  run.timer = null;
  if (!autoplay || playback !== run) return;
  run.timer = setTimeout(
    () => {
      run.timer = null;
      if (playback !== run || !autoplay) return;
      // Its action is seen through first.
      if (run.acting && !played() && performance.now() < run.until + ACTION_WAIT) return holdThenAdvance(run, 200);
      if (run.at + 1 < momentsOf(run.index).length) {
        run.at++;
        step(run);
      } else if (run.index + 1 < pages().length && hasNext()) goTo(run.index + 1);
    },
    Math.max(0, ms),
  );
}
function step(run) {
  if (playback !== run) return;
  const beats = momentsOf(run.index),
    beat = beats[run.at];
  run.waiting = !beat?.plan;
  renderPlay();
  if (run.waiting) return;
  // Its hold starts once it shows (after the page turns to it).
  run.until = 0;
  // It goes on from the moment before only if that is what is on stage; otherwise (going back, or jumping
  // ahead) everyone is placed afresh.
  const follows = run.at > 0 || (staged?.story === story && staged.index === run.index - 1),
    holding = beat.holding ?? {};
  // What is no longer held stays where it was let go; what the action on stage was done to, it leaves in place.
  if (follows) {
    const { tool, targetId } = workAgent.intent ?? {};
    for (const id of new Set([...Object.keys(stage.holding), tool]))
      if (id && !holding[id] && id !== targetId && stage.participantState(id)) stage.releaseTool(id);
  }
  stage.setHolding(holding);
  show(beat.plan, follows && Boolean(beat.preserveLayout), beat.work).then(async shown => {
    if (!shown || playback !== run) return;
    await showWork(beat.work, workAgent.revision);
    await workShown;
    if (playback === run) playing(run, beat, beats.length);
  });
}
// The status line, and the moment's hold before the next one starts.
function playing(run, beat, total) {
  const count = pages().length,
    last = run.index === count - 1;
  setStatus(
    'done',
    `page ${run.index + 1} of ${count}` +
      (total > 1 ? ` · scene ${run.at + 1} of ${total}` : '') +
      (last && !draft() ? ' · write what happens next' : ''),
  );
  // The last moment stays; its run is kept (ended), so playing can go on to the next page.
  run.ended = run.at + 1 >= total;
  run.until = performance.now() + holdMs(beat.text);
  run.acting = beat.work?.status === 'ready' && workAgent.plan?.key === beat.work.key;
  holdThenAdvance(run, run.until - performance.now());
  renderPlay();
}

// Shows a page that was already added; one drawn before (or saved) needs no request.
function showPage(index) {
  const page = pages()[index];
  if (!page) return;
  if (page.plan) play(index);
  else {
    const undrawn = job(page.text, index);
    if (!pending(undrawn)) evaluate(undrawn);
    setStatus('pending', 'Jev is deciding…');
  }
}

let stripSelection = '';
function renderStrip() {
  const count = pages().length,
    shown = current;
  strip.hidden = !count;
  const list = strip.querySelector('#pages');
  const scroll = list.scrollLeft;
  list.replaceChildren(
    ...pages().map((page, i) => {
      const item = document.createElement('li');
      const button = Object.assign(document.createElement('button'), { type: 'button' });
      const preview = Object.assign(document.createElement('span'), {
        className: 'page-preview',
        textContent: page.text,
      });
      button.append(preview);
      button.setAttribute('aria-label', `Page ${i + 1}: ${page.text}`);
      button.title = 'View page ' + (i + 1);
      button.addEventListener('click', () => {
        setAutoplay(false);
        void goTo(i);
      });
      if (i === shown) {
        item.className = 'shown';
        item.setAttribute('aria-current', 'page');
      }
      item.append(button);
      return item;
    }),
  );
  const item = list.querySelector('.shown');
  list.scrollLeft = scroll;
  const selection = `${count}:${shown}`;
  if (selection !== stripSelection) {
    stripSelection = selection;
    (item ?? list.lastElementChild)?.scrollIntoView({
      block: 'nearest',
      inline: 'center',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
  strip.querySelector('#page-label').textContent =
    shown >= count ? `Draft · page ${count + 1}` : `Page ${shown + 1} of ${count}`;
  strip.querySelector('#prev').disabled = shown <= 0;
  strip.querySelector('#next').disabled = shown >= count;
  if (!document.body.classList.contains('opening'))
    input.placeholder = count ? `Page ${count + 1}: what happens next?` : input.dataset.placeholder;
  renderPlay();
}

// Moves the stage to page `index`; past the last it returns to the page being written.
function goTo(index) {
  const count = pages().length;
  if (index < 0 || index > count) return;
  liveRun?.controller.abort();
  workAgent.clear();
  pageProgress.clear();
  sequenceState.clear();
  stage.setHolding({});
  clearTimeout(debounce);
  stopPlayback();
  current = index;
  if (index < count) showPage(index);
  else if (draft()) drawDraft();
  else toNextPage();
  renderStrip();
}

function drawDraft() {
  const drafted = job(draft());
  if (sameJob(liveRun?.next, drafted)) return;
  // Same text, but its action was cleared.
  const replay = sameJob(drawn, drafted) && drawn.work?.status === 'ready' && workAgent.state.phase === 'idle';
  if (sameJob(drawn, drafted) && !replay) {
    show(drawn.plan, true, drawn.work);
    setStatus('done', 'draft · page ' + (drafted.index + 1));
    return;
  }
  if (replay) {
    show(drawn.plan, false, drawn.work);
    setStatus('pending', 'Jev is deciding…');
    Promise.resolve(showWork(drawn.work, workAgent.revision)).then(() => {
      if (draft() !== drafted.text) return;
      setStatus('done', `draft · page ${drafted.index + 1}`);
    });
    return;
  }
  setStatus('pending', 'Waiting for a pause…');
  debounce = setTimeout(() => {
    // The first page: as Jev is asked, the start screen gives way to blank paper (pager.js).
    if (pager.page === null) pager.blank(current);
    evaluate(job(draft()));
  }, DEBOUNCE_MS);
}

function onInput() {
  clearTimeout(debounce);
  stopPlayback();
  const text = draft(),
    count = pages().length;
  if (liveRun && !wanted(liveRun.next)) {
    liveRun.controller.abort();
    workAgent.cancel();
  }
  send.disabled = !text;
  // A new scene is chosen before the page's first word.
  sceneBreakInput.disabled = Boolean(text);
  if (!text) queue = queue.filter(j => j.index < count);
  // Typing turns the book to the next page, blank until its scene comes in.
  if (count) {
    if (text) current = count;
    if (current === count && (pager.page !== count || !text)) toNextPage();
    renderStrip();
    if (text) drawDraft();
    return;
  }
  renderStrip();
  if (text) return drawDraft();
  // An empty story is the start screen. Forget the draft too, so pasting the same sentence plays it again.
  drawn = null;
  pageProgress.clear();
  sequenceState.clear();
  stage.setHolding({});
  workAgent.clear();
  pendingIntent = null;
  missing.hidden = true;
  current = 0;
  pager.startScreen(() => stage.apply(EMPTY_PLAN));
  panel.clear();
  setStatus('', 'waiting for the first page');
}
// The book turns to the next page, blank until it is written.
function toNextPage() {
  pager.blank(pages().length);
  setStatus('done', `page ${pages().length + 1} · write what happens next`);
}

// Adds the draft as a page and turns to a blank one. Its moments are drawn meanwhile, and play when it is
// shown again.
function addPage() {
  const text = draft();
  if (!text || input.disabled) return;
  voice.cancel();
  clearTimeout(debounce);
  const drafted = job(text);
  const drawnNow = sameJob(drawn, drafted) ? drawn : null;
  pages().push({
    text,
    sceneBreak: drafted.newScene,
    plan: drawnNow?.plan ?? null,
    work: drawnNow?.work?.status === 'ready' ? drawnNow.work : null,
    ...(drawnNow?.beats?.length ? { beats: drawnNow.beats } : {}),
  });
  persist();
  if (!sameJob(requested, drafted)) void evaluate(drafted);
  current = pages().length;
  sceneBreakInput.checked = false;
  input.value = '';
  onInput();
}

// Opens a saved story at its latest page, or a blank one.
function openStory(saved, keepLibrary = false) {
  generation++;
  liveRun?.controller.abort();
  workAgent.clear();
  pendingIntent = null;
  pageProgress.clear();
  sequenceState.clear();
  stage.setHolding({});
  stopPlayback();
  queue = [];
  requested = drawn = null;
  sceneBreakInput.checked = false;
  story = saved ? structuredClone(saved) : { id: null, created: 0, pages: [] };
  input.value = '';
  current = Math.max(0, pages().length - 1);
  onInput();
  if (pages().length) showPage(current);
  if (keepLibrary) library.render();
  else {
    library.setOpen(false);
    input.focus();
  }
}

// Typing pauses: the scene keeps moving, but nothing follows it.
input.addEventListener('input', () => {
  setAutoplay(false);
  onInput();
});
input.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    addPage();
  }
});
document.querySelector('#field').addEventListener('submit', event => {
  event.preventDefault();
  addPage();
  input.focus();
});
// Picking a page plays it (and the pages after it); the button toggles that.
document.querySelector('#prev').addEventListener('click', () => {
  setAutoplay(true);
  goTo(current - 1);
});
document.querySelector('#next').addEventListener('click', () => {
  setAutoplay(true);
  goTo(current + 1);
});
playButton.addEventListener('click', () => setAutoplay(!autoplay));
for (const button of document.querySelectorAll('.new-story')) button.addEventListener('click', () => openStory(null));
// The composer changes size as it grows, and moves (the panel) by a CSS transition.
new ResizeObserver(updateInsets).observe(document.querySelector('#composer'));
document.querySelector('#composer').addEventListener('transitionend', updateInsets);

// Every visit starts on a new story: the start screen shows while the stage prepares behind it.
stage.setIntro(true, true);
onInput();
endOpening();
try {
  const serverStatus = await (await fetch('/api/status')).json();
  voice.configure(serverStatus.voice);
  if (!serverStatus.configured) setStatus('error', 'no Jev key: pages cannot be drawn');
} catch {
  voice.configure(false);
  setStatus('error', 'server unavailable, reload to reconnect');
}
