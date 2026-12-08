import {setupRecording} from './recording.js';
import { setupVoice } from './voice.js';
import { modelFiles } from '/shared/catalog/index.js';
import { interpret, upgradePlan, remember } from '/shared/interpret.js';
import {applyTransport,isTransport} from '/shared/transport.js';
import {playSentences,waitForStep,continueScene,rerunsCamera,currentStepAnswers,settleReactions,castReady,sceneCut,continuingWork} from './sentence-loop.js';
import {createSequenceState,createPageProgress,extendsSource,sameStoryRevision} from '/shared/sequence-state.js';
import { recentPages } from '/shared/questions.js';
import { compileWorkPlan } from '/shared/work-plan.js';
import { pageBeats, holdMs } from '/shared/beats.js';
import Stats from 'three/addons/libs/stats.module.js';
import { createStage } from './stage.js';
import { createPager, framesSettle, wait } from './pager.js';
import { createPanel } from './panel.js';
import { createGallery } from './gallery.js';
import { loadStories, saveStory, deleteStory, deleteAllStories, newStoryId, storybookFile, storybookFileName, parseStorybook, importStories, MAX_IMPORT_BYTES } from './stories.js';
import { createStoryAgent } from './story-agent.js';
import { prepareWork } from './prepare-work.js';
import { loadFile, download } from './subject.js';
import { storySceneBody, workParticipants, fixtureFor, WORK_FIXTURES } from './story-work.js';

const DEBOUNCE_MS = 750;
// The opening waits at most this long (milliseconds) for frames to settle once the stage is ready.
const OPENING_SETTLE = 8000;
const EMPTY_PLAN = interpret({});

const input = document.querySelector('#input');
const send = document.querySelector('#send');
const status = document.querySelector('#status');
// Speaking a page fills the box as typing does (voice.js); the server's key, if any, makes the transcript.
const voice = setupVoice({ button: document.querySelector('#mic'), input, onError: text => setStatus('error', text) });
// Noted when Jev is this sure the page names something no model can show.
const missing = document.querySelector('#missing'), UNLISTED = .75;
// Without an API key, the interaction examples (offline fits) are offered under the empty bar; they
// fade out once the reader types (keeping their space, so the bar doesn't move) and go once the story has a page.
const examples = document.querySelector('#examples');
const playButton = document.querySelector('#play');
let autoplay = true;   // the play/pause button (see play below)
const strip = document.querySelector('#story');
const sceneBreakInput=document.querySelector('#scene-break');let stashedSceneBreak=false;
const editBar = document.querySelector('#editing');
const library = document.querySelector('#library');
const panelElement = document.querySelector('#panel');
const toggle = document.querySelector('#panel-toggle');
const stage = await createStage(document.querySelector('#stage'));
// Frame rate (three.js's Stats; click it for frame time and memory), bottom left, shown by its button.
const stats = new Stats(), statsToggle = document.querySelector('#stats-toggle');
Object.assign(stats.dom.style, { top: 'auto', bottom: '54px', left: '12px', display: 'none' });
document.body.append(stats.dom);
statsToggle.addEventListener('click', () => {
  const on = statsToggle.getAttribute('aria-pressed') !== 'true';
  statsToggle.setAttribute('aria-pressed', on);
  stats.dom.style.display = on ? '' : 'none';
});
(function count() { stats.update(); requestAnimationFrame(count); })();
const panel = createPanel(panelElement);
createGallery(document.querySelector('#gallery'));
// Once the reader moves the camera it stays put; this button hands it back to the automatic camera.
const follow = document.querySelector('#camera-follow');
stage.onCameraHeld(held => { follow.hidden = !held; });
follow.addEventListener('click', () => stage.followCamera());
const sequenceState = createSequenceState(), pageProgress = createPageProgress();
let pendingIntent = null;
const workAgent = createStoryAgent({
  prepare: intent => prepareWork(intent, loadFile),
  loop: true,
  mount(rig) {
    const held=pendingIntent&&sequenceState.holding[pendingIntent.targetId]===pendingIntent.actorId;
    workShown = stage.mountWork(rig, { hide: workParticipants(pendingIntent), anchor: held?pendingIntent.actorId:pendingIntent?.targetId??null });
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
stage.setWorkTick(dt => {
  if(!actionHeld&&stage.workVisible&&!document.body.classList.contains('veiled'))workAgent.tick(dt);
});
let configured = false;

function showWork(work, revision, preserve = false) {
  if (revision !== workAgent.revision) return;
  if (work?.status !== 'ready') {
    if(preserve){workAgent.resume(revision);return;}
    pendingIntent = null;
    if (workAgent.state.phase !== 'idle') workAgent.clear();
    else stage.mountWork(null);
    return;
  }
  // Prepare first; a failed or stale next action must leave the achieved pose intact.
  pendingIntent = work.intent;
  return workAgent.apply(work, revision);
}

setupRecording(stage,document.querySelector('#record-demo'),()=>({page:document.querySelector('#page-label').textContent,text:input.value.trim()||pages()[current]?.text||'',status:document.querySelector('#status-text').textContent}),message=>setStatus('error',message));

// `steps`: what drawing a page went through, listed under a toggle beside the status.
function setStatus(state, text, steps = []) {
  status.className = state;
  status.querySelector('#status-text').textContent = text;
  const toggle = status.querySelector('#status-steps');
  toggle.hidden = !steps.length;
  if (!steps.length) toggle.open = false;
  toggle.querySelector('ol').replaceChildren(...steps.map(step => Object.assign(document.createElement('li'), { textContent: step })));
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
// The page the reader is on: an added page, or pages().length, the next page (its draft, or blank paper).
let current = 0;
// The page being edited (its text is in the box), and the new page's draft put aside meanwhile.
let editing = null, stash = '';
let generation = 0;   // bumped when another story opens, so late answers about the old one are dropped
// The queue holds at most one request per page index: the latest draft, or an added page still waiting to be drawn.
let inFlight=false,running=null,queue=[],requested=null,drawn=null,debounce,previous=remember(EMPTY_PLAN),liveRun=null,preparingStep=false;
const shownIndex=()=>current;
// Every move between the start screen and the book's pages (pager.js).
const pager = createPager(stage, { story: () => generation });

const pages = () => story.pages;
const draft = () => input.value.trim();
// The page the box is writing: the one being edited, else the next one.
const draftIndex = () => editing ?? pages().length;
// The new page's draft, whether it is in the box or put aside during an edit.
const newDraft = () => editing === null ? draft() : stash.trim();
// beats: plan the page's moments and draw each one (an added page), rather than one scene (the draft).
const job = (text, index = draftIndex()) =>
  ({ text,index,newScene:index===editing||index===pages().length?sceneBreakInput.checked:Boolean(pages()[index]?.sceneBreak),story: recentPages(pages().slice(0, index).map(p => p.text)), generation });
const sameJob = sameStoryRevision;
const pageCount = n => n === 1 ? '1 page' : n + ' pages';
// A job already running or waiting its turn.
const pending = j => sameJob(running, j) || queue.some(q => sameJob(q, j));
// What a page continues from when it is drawn on its own: the scene of the page before it.
const before = index => { const plan = pages()[index - 1]?.plan; return remember(plan ? upgradePlan(plan) : EMPTY_PLAN); };

// Puts a scene on the page the reader is on (the book turns to it first if need be); resolves true once it shows.
function show(saved,preserveLayout=false,preserveCamera=preserveLayout) {
  const plan = upgradePlan(saved), index = current;
  missing.hidden = plan.unlisted < UNLISTED;
  return pager.show(index, () => stage.apply(plan, { story, index },{preserveLayout,preserveCamera}));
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

const wanted = next => {
  if(next.generation!==generation)return false;
  const text=next.index===editing?draft():pages()[next.index]?.text??(next.index===pages().length?draft():null);
  return text===next.text || liveRun?.next===next&&typeof text==='string'&&extendsSource(next.text,text);
};
async function post(url,body,signal){
  const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  if(response.status===404)throw Error('The running server is out of date. Restart it in Terminal, then reload this page.');
  let result;
  try{result=await response.json();}catch{throw Error(`The server returned an empty or invalid response (HTTP ${response.status}).`);}
  if(!response.ok)throw Error(result.error??response.statusText);return result;
}
async function evaluate(next) {
  if(!wanted(next))return;
  requested=next;
  if(inFlight){queue=[...queue.filter(j=>j.index!==next.index),next];return;}
  inFlight=true;running=next;stopPlayback();
  const controller=new AbortController(),signal=controller.signal,started=performance.now();
  liveRun={next,controller};
  let plan=!next.redraw&&(drawn?.index===next.index||drawn?.index===next.index-1)?drawn.plan:pages()[next.index-1]?.plan??null;
  if(next.redraw){pageProgress.clear();sequenceState.restore(plan?.worldFacts,plan?.completedSteps??[]);}
  previous=remember(plan??EMPTY_PLAN);
  let lastReport;
  const trace=[],beats=!next.redraw&&sameJob(drawn,next)?[...(drawn.beats??[])]:[];
  // Each update goes under the status's toggle; the status itself shows only the time taken.
  const log=[],elapsed=()=>`${Math.round(performance.now()-started)} ms`;
  const note=text=>{log.push(text);setStatus('pending',elapsed(),log);};
  try{
    if(!sequenceState.completed.length&&plan?.worldFacts)sequenceState.restore(plan.worldFacts,plan.completedSteps??[]);
    const progress=pageProgress.begin(next.index,next.text,{plan:structuredClone(plan),world:sequenceState.snapshot(plan),completed:sequenceState.completed,sceneBreak:next.newScene});
    if(progress.restore){plan=structuredClone(progress.restore.plan);sequenceState.restore(progress.restore.world,progress.restore.completed);previous=remember(plan??EMPTY_PLAN);workAgent.clear();pendingIntent=null;stage.setHolding(sequenceState.holding);}
    if(!progress.page){
      pageProgress.finish(next.index,next.text);
      if(drawn){drawn={...drawn,...next};const saved=pages()[next.index];if(saved?.text===next.text){Object.assign(saved,{plan:drawn.plan,work:drawn.work,beats:drawn.beats});persist();}}
      setStatus('done','Scene unchanged · write what happens next');
      return;
    }
    note('LLM expanding…');
    const canned=!configured&&fixtureFor(next.text);
    const expansion=canned?{input:next.text,output:next.text}:await post('/api/expand',{
      page:progress.page,drawn:progress.source||undefined,story:recentPages(next.story),
      completed:sequenceState.completed,world:sequenceState.snapshot(plan),
    },signal);
    if(expansion.output)await playSentences(expansion.output,async(sentence,{index,total,completed})=>{
      note(`Step ${index+1}/${total} · Jev: ${sentence}`);
      const body=canned?{answers:canned.answers}:await post('/api/scene',{
        ...storySceneBody({...next,text:sentence,story:recentPages([...next.story,...sequenceState.completed])},previous),sequence:true,sceneBreak:Boolean(next.newScene&&index===0),pageStart:index===0&&!progress.source&&!progress.completed.length,pageRequest:next.text,world:sequenceState.snapshot(plan),
      },signal);
      signal.throwIfAborted();
      const stepAnswers=currentStepAnswers(plan,body.answers);
      const locationChange=sceneCut(body.answers);
      const stepPlan=interpret(body.answers,locationChange?{...previous,setting:null}:previous),keepCamera=!locationChange&&!rerunsCamera(plan,stepPlan,body.answers);
      plan=continueScene(plan,stepPlan,body.answers,{holding:sequenceState.holding,aliases:body.aliases});
      plan.roles=body.roles??plan.roles;previous=remember(plan);
      let work={...compileWorkPlan(plan,stepAnswers,{holding:sequenceState.holding}),repeat:false};
      if(work.intent?.profile==='carry'&&!work.intent.destination&&
        plan.subjects.find(p=>p.id===work.intent.actorId)?.interaction&&
        sequenceState.holding[work.intent.targetId]===work.intent.actorId)
        work={status:'none',reason:'The movement controller carries the already-held item.'};
      plan=applyTransport(plan,work);
      if(work.status==='blocked'){
        panel.render({...body,expansion,sequence:[...trace,{sentence,status:'blocked',work}]},plan,performance.now()-started);
        throw Error(`${sentence} ${work.reason}`);
      }
      const holdingBefore={...sequenceState.holding};
      sequenceState.validate(work);
      sequenceState.establishHolding(plan,stepAnswers,work);
      stage.setHolding(sequenceState.holding);
      if(locationChange||isTransport(work)){workAgent.clear();pendingIntent=null;}
      const entry={sentence,action:work.intent?.action??'scene',status:'playing',started:performance.now()};trace.push(entry);
      preparingStep=true;
      drawn={...next,plan,work,beats};await show(plan,!locationChange,keepCamera);
      const report=lastReport={...body,expansion,sequence:trace};panel.render(report,plan,performance.now()-started);
      // Newly cast objects must exist before the controller can approach or release them.
      await waitForStep(()=>castReady(plan.subjects,id=>stage.participantState(id)),signal);
      const retained=continuingWork(work,workAgent.plan,plan,body.answers,locationChange);
      const version=workAgent.invalidate();
      if(work.status==='control'){
        if(workAgent.intent?.actorId===work.intent.actorId)workAgent.stop(work.intent.actorId);
        if(work.intent.action==='put_down')stage.releaseTool(work.intent.targetId);
        if(work.intent.action==='create')stage.reveal(work.intent.targetId);
        if(work.intent.action==='stand')workAgent.clear();
      }else{
        await showWork(work,version,work.status==='none'&&Boolean(retained));
      }
      if(workAgent.state.phase==='blocked')throw Error(workAgent.state.message);
      await waitForStep(()=>stage.workVisible,signal);
      preparingStep=false;
      await waitForStep(()=>!document.body.classList.contains('veiled'),signal);
      const visibleAt=performance.now();
      if(isTransport(work))await waitForStep(()=>work.intent.actors.every(id=>work.intent.action==='dismount'?!stage.participantState(id)?.carrier:stage.participantState(id)?.mounted),signal);
      note(`Step ${index+1}/${total} · Playing: ${sentence}`);
      const began=workAgent.progress?.elapsed??0;
      const approaches=plan.subjects.filter(p=>p.interaction?.kind==='approach'&&(body.answers['sequence.change.'+p.id]?.noul??1)>=.5);
      if(approaches.length)await waitForStep(()=>approaches.every(p=>stage.participantState(p.id)?.interaction?.arrived),signal);
      if(work.status==='ready')await waitForStep(()=>workAgent.progress?.completed||workAgent.progress?.elapsed>=began+workAgent.progress?.duration,signal);
      else await waitForStep(()=>performance.now()-visibleAt>=1000,signal,{frame:()=>new Promise(requestAnimationFrame)});
      signal.throwIfAborted();
      sequenceState.complete(work,sentence,plan);
      plan={...plan,worldFacts:sequenceState.snapshot(plan),completedSteps:sequenceState.completed};
      const settled=settleReactions(plan);
      if(settled!==plan){plan=settled;drawn={...drawn,plan};show(plan,true,true);}
      stage.setHolding(sequenceState.holding);
      pageProgress.complete(next.index,sentence);
      entry.status='completed';entry.elapsedMs=Math.round(performance.now()-started);
      entry.result={fitted:workAgent.intent?{...workAgent.intent,completed:workAgent.progress?.completed}:null,held:workAgent.progress?.held??false,world:sequenceState.snapshot(plan),camera:stage.cameraState(),participants:plan.subjects.map(p=>({id:p.id,...stage.participantState(p.id)}))};
      beats.push({text:sentence,plan,work:retained,holding:holdingBefore,preserveLayout:!locationChange,preserveCamera:keepCamera});
      drawn={...drawn,work:retained??work,beats};
      const page=pages()[next.index];if(page?.text===next.text){page.plan=plan;page.work=retained;page.beats=[...beats];persist();}
      panel.render(report,plan,performance.now()-started);
    },signal);
    pageProgress.finish(next.index,next.text);
    drawn={...drawn,...next};
    log.push(`${trace.length} ${trace.length===1?'step':'steps'} played`);setStatus('done',elapsed(),log);
  }catch(error){
    if(signal.aborted)return;
    workAgent.cancel();
    const failed=trace.at(-1);
    if(failed?.status==='playing'){failed.status='failed';failed.error=error.message;failed.result={world:sequenceState.snapshot(plan),camera:stage.cameraState(),participants:plan.subjects.map(p=>({id:p.id,...stage.participantState(p.id)}))};if(lastReport)panel.render({...lastReport,sequence:trace},plan,performance.now()-started);}
    if(next.generation===generation&&next.index===shownIndex()){panel.fail(error.message);setStatus('error',error.message);}
  }finally{
    preparingStep=false;
    if(liveRun?.controller===controller)liveRun=null;
    inFlight=false;running=null;renderStrip();queue=queue.filter(wanted);if(queue.length)void evaluate(queue.shift());
  }
}

// The moments of page `index` that can be shown, and how many it will have.
function momentsOf(index) {
  const page = pages()[index];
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
  const index = current, count = pages().length;
  if (index >= count || (editing !== null && draft() && draft() !== pages()[editing].text)) return false;
  // During an edit, playing stays on the page edited (the pager would move the edit).
  if (index + 1 < count && editing === null) return true;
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
  // Its hold starts once it shows (after the page turns to it).
  stage.setHolding(beat.holding??{});
  show(beat.plan,Boolean(beat.preserveLayout),Boolean(beat.preserveCamera)).then(async shown=>{
    if(!shown||playback!==run)return;await showWork(beat.work,workAgent.revision);await workShown;
    if(playback===run)playing(run,beat,total);
  });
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
let crossing = null;   // the run whose moment change is behind the still
async function crossFade(run, beat) {
  crossing = run;
  const live = () => playback === run && crossing === run;
  try {
    await pager.settled;
    if (!live()) return;
    stage.setPaused(true);
    actionHeld = true;
    // Without a copy of the picture (a browser that won't give one) the moment cuts in once built.
    const held = await stage.snapshot(still);
    if (!live()) return;
    still.className = held ? 'shown' : '';
    stage.setHidden(true);
    stage.setPaused(false);
    const framed = stage.cutToCast();
    stage.setHolding(beat.holding??{});
    await show(beat.plan,Boolean(beat.preserveLayout),Boolean(beat.preserveCamera));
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
  const index = current, page = pages()[index];
  if (!page || redrawing(index)) return;
  // Drawn as an added page is, from the page before it: its moments planned again, each drawn in turn (drawMoments), or one scene.
  evaluate({ ...job(page.text, index, true), redraw: true });
  renderStrip();
}
const redrawing = index => running?.index === index || queue.some(j => j.index === index);

let stripSelection='';
function renderStrip() {
  const count = pages().length, shown = shownIndex();
  strip.hidden = !count;
  const list = strip.querySelector('#pages');
  const scroll=list.scrollLeft;
  list.replaceChildren(...pages().map((page, i) => {
    const item = document.createElement('li');
    const button = Object.assign(document.createElement('button'), { type: 'button' });
    const preview=Object.assign(document.createElement('span'),{className:'page-preview',textContent:page.text});button.append(preview);
    button.setAttribute('aria-label',`Page ${i+1}: ${page.text}`);
    button.title = 'View page ' + (i+1);
    button.addEventListener('click', () => { setAutoplay(false);void goTo(i); });
    if (i === shown) { item.className = 'shown'; item.setAttribute('aria-current', 'page'); }
    if (i === editing) item.classList.add('editing');
    item.append(button);
    return item;
  }));
  const item = list.querySelector('.shown');
  list.scrollLeft=scroll;
  const selection=`${count}:${shown}`;
  if(selection!==stripSelection){stripSelection=selection;(item??list.lastElementChild)?.scrollIntoView({block:'nearest',inline:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
  strip.querySelector('#page-label').textContent = shown >= count ? `Draft · page ${count + 1}` : `${editing === null ? 'Page' : 'Editing page'} ${shown + 1} of ${count}`;
  strip.querySelector('#prev').disabled = shown <= 0;
  strip.querySelector('#next').disabled = shown >= count;
  strip.querySelector('#edit-page').disabled=shown>=count;
  strip.querySelector('#redraw').disabled = shown >= count || redrawing(shown);
  if(!document.body.classList.contains('opening'))input.placeholder = editing !== null ? `Page ${editing + 1}: rewrite this page`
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
  if(editing!==null)endEdit();
  liveRun?.controller.abort();workAgent.clear();
  pageProgress.clear();sequenceState.clear();stage.setHolding({});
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
  if(sameJob(liveRun?.next,drafted))return;
  // Same text, but the action was cleared by a failed edit (the period was removed, then put back).
  const replay = sameJob(drawn, drafted) && drawn.work?.status === 'ready' && workAgent.state.phase === 'idle';
  if (sameJob(drawn, drafted) && !replay) { show(drawn.plan,true,true); setStatus('done', 'draft · page ' + (drafted.index + 1)); return; }
  if (replay) {
    show(drawn.plan);
    setStatus('pending', 'Jev is deciding…');
    Promise.resolve(showWork(drawn.work, workAgent.revision)).then(() => {
      if (draft() !== drafted.text) return;
      setStatus('done', configured ? `draft · page ${drafted.index + 1}` : 'offline fit · no API key');
    });
    return;
  }
  setStatus('pending', 'Jev is deciding…');
  debounce = setTimeout(() => {
    // The first page: as Jev is asked, the start screen gives way to blank paper (pager.js).
    if (pager.page === null) pager.blank(current);
    evaluate(job(draft()));
  }, DEBOUNCE_MS);
}

function onInput() {
  clearTimeout(debounce);
  stopPlayback();
  const text = draft(), count = pages().length;
  if(liveRun&&!wanted(liveRun.next)){liveRun.controller.abort();workAgent.cancel();}
  send.disabled = !text;
  examples.hidden = count > 0;
  examples.classList.toggle('faded', Boolean(text));
  if (editing !== null) {
    renderStrip();
    // The page as saved plays until its text changes; the edit then draws from the page before it.
    if (!text || text === pages()[editing].text) return showPage(editing);
    return drawDraft();
  }
  if (!text) queue = queue.filter(j => j.index < count);
  // The box writes the next page: typing turns the book to it, blank until its scene comes in;
  // erasing it there leaves it blank.
  if (count) {
    if (text) current = count;
    if (current === count && (pager.page !== count || !text)) toNextPage();
    renderStrip();
    if (text) drawDraft();
    return;
  }
  renderStrip();
  if (text) return drawDraft();
  // An empty story is the start screen. The fitted farmer stays in the scene unless the rig is
  // cleared; forget the draft too, so pasting the same sentence plays it again.
  drawn = null;
  pageProgress.clear();sequenceState.clear();stage.setHolding({});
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

// Adds the draft as a page and turns over to a blank page for the next one. Its moments are
// planned and drawn meanwhile, and play when the page is shown again.
function addPage() {
  const text = draft();
  if (!text || input.disabled) return;
  voice.cancel();
  if (editing !== null) return savePage(text);
  clearTimeout(debounce);
  const drafted = job(text);
  // The whole page is known now, so its moments are planned and drawn (the draft's scene shows meanwhile).
  const moments = job(text, drafted.index, true);
  const drawnNow = sameJob(drawn, drafted) ? drawn : null;
  pages().push({text,sceneBreak:drafted.newScene,plan:drawnNow?.plan??null,work:drawnNow?.work?.status==='ready'?drawnNow.work:null,...(drawnNow?.beats?.length?{beats:drawnNow.beats}:{})});
  persist();
  if(!sameJob(requested,moments))void evaluate(moments);
  current = pages().length;sceneBreakInput.checked=false;
  input.value = '';
  onInput();
}

// Loads page `index` into the box to edit, putting the new page's draft aside.
sceneBreakInput.addEventListener('change',()=>{clearTimeout(debounce);liveRun?.controller.abort();if(draft())drawDraft();});
document.querySelector('#edit-page').addEventListener('click',()=>editPage(current));
function editPage(index) {
  const page = pages()[index];
  if (!page || input.disabled) return;
  if(editing===null){stash=input.value;stashedSceneBreak=sceneBreakInput.checked;}
  sceneBreakInput.checked=Boolean(page.sceneBreak);
  editing = current = index;
  input.value = page.text;
  onInput();
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);
}

// Ends the edit: the new page's draft comes back to the box.
function endEdit() {
  input.value = stash;
  editing = null;
  sceneBreakInput.checked=stashedSceneBreak;
  stash = '';
}

// Leaves the page as it was and goes back to writing the next page.
function cancelEdit() {
  if (editing === null) return;
  endEdit();
  current = pages().length;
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
    const drafted = job(text, index);
    const drawnNow = sameJob(drawn, drafted) ? drawn : null;
    pages()[index]={text,sceneBreak:drafted.newScene,plan:drawnNow?.plan??null,work:drawnNow?.work?.status==='ready'?drawnNow.work:null,...(drawnNow?.beats?.length?{beats:drawnNow.beats}:{})};
    for (const later of pages().slice(index + 1)) { later.plan = later.work = null; delete later.beats; }
    persist();
    for (let i = index; i < pages().length; i++) {
      const redraw = job(pages()[i].text, i, true);
      if (!pending(redraw)) evaluate(redraw);
    }
  }
  endEdit();
  current = index;
  stopPlayback();
  send.disabled = !draft();
  examples.classList.toggle('faded', Boolean(draft()));
  renderStrip();
  showPage(index);
}

// Opens a saved story at its latest page, or a blank one.
function openStory(saved, keepLibrary = false) {
  generation++;
  liveRun?.controller.abort();workAgent.clear();pendingIntent=null;
  pageProgress.clear();sequenceState.clear();stage.setHolding({});
  stopPlayback();
  queue = [];
  requested = drawn = null;
  editing = null;
  sceneBreakInput.checked=stashedSceneBreak;
  stash = '';
  sceneBreakInput.checked=false;
  story = saved ? structuredClone(saved) : { id: null, created: 0, pages: [] };
  input.value = '';
  current = Math.max(0, pages().length - 1);
  onInput();
  if (pages().length) showPage(current);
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
document.querySelector('#prev').addEventListener('click', () => { setAutoplay(true); goTo(current - 1); });
document.querySelector('#next').addEventListener('click', () => { setAutoplay(true); goTo(current + 1); });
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
stage.setIntro(true, true);
onInput();
endOpening();
// Without an API key, the interaction examples run offline; they are offered as buttons.
try {
  const serverStatus = await (await fetch('/api/status')).json();
  configured = Boolean(serverStatus.configured);
  voice.configure(serverStatus.voice);
  if (!configured) {
    if (!draft()) setStatus('', 'no API key: the interaction examples run offline');
    for (const fixture of WORK_FIXTURES) addExample(fixture.text);
  }
} catch { voice.configure(false); setStatus('error', 'server unavailable, reload to reconnect'); }
