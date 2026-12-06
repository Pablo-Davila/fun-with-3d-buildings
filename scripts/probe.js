// Runs the real Jev pipeline on each argument, as an added story page is drawn, and prints the resulting plan and interaction (work).
// Usage: npm run probe -- "two foxes run through a forest" "a plant"
// With --story, the arguments are consecutive pages of one story: each is drawn with the earlier ones as context.
//        npm run probe -- --story "A girl walks her dog on the beach" "At night, she falls asleep"
// Each argument is drawn as an added page is: Jev first plans its moments (shared/beats.js),
// then each moment is drawn in turn.
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { decideScene } from '../server/scene-decision.js';
import { decideBeats } from '../server/beat-decision.js';
import { interpret, remember } from '../shared/interpret.js';
import { compileWorkPlan } from '../shared/work-plan.js';

const EMPTY_PLAN = interpret({});

const key = process.env.TYPESAFE_API_KEY ?? parseEnv(await readFile(new URL('../.env', import.meta.url), 'utf8')).TYPESAFE_API_KEY;
const top = (weights, n = 2) => Object.entries(weights).sort((a, b) => b[1] - a[1]).slice(0, n).filter(([, w]) => w >= .05).map(([k, w]) => k + ' ' + w.toFixed(2)).join(', ');
const f = x => x.toFixed(2);

const asStory = process.argv[2] === '--story';
const texts = process.argv.slice(asStory ? 3 : 2);
let previous = remember(EMPTY_PLAN);
for (const [i, text] of texts.entries()) {
  if (!asStory) previous = remember(EMPTY_PLAN);
  const [planned, beats] = await decideBeats({ page: text }, key);
  if (planned !== 200) { console.log(text, '→', beats.error); continue; }
  if (beats.beats.length > 1) console.log(`\n"${text}"  ${beats.beats.length} moments (${beats.calls.map(c => `${c.questions}q/${c.tokens}tok/${c.ms}ms`).join('')})`);
  for (const [m, moment] of beats.beats.entries()) {
    const several = beats.beats.length > 1;
    const [status, body] = await decideScene({ page: text, ...(several && { moment, follows: m > 0 }), story: asStory ? texts.slice(0, i) : [], active: [...previous.active], setting: previous.setting, built: previous.build != null, work: true, roles: previous.roles }, key);
    if (status !== 200) { console.log(text, '→', body.error); continue; }
    const plan = interpret(body.answers, previous);
    previous = remember(plan);
    console.log(`\n${several ? `  moment ${m + 1}: ` : ''}"${several ? moment : text}"  ${body.calls.map(c => `${c.questions}q/${c.tokens}tok/${c.ms}ms`).join(' + ')}`);
    console.log(`  setting ${plan.setting ?? 'studio'}${body.answers['scene.place.same'] ? ` (same place ${f(body.answers['scene.place.same'].noul)})` : ''} · wind ${f(plan.wind)} · unlisted ${f(plan.unlisted)}`);
    for (const section of ['lighting', 'camera', 'look', 'fog', 'sky', 'precipitation', 'particles', 'ground', 'build'].filter(section => plan[section]))
      console.log(`  ${section}: ` + Object.entries(plan[section]).map(([k, v]) => typeof v === 'number' ? (v >= .05 ? `${k} ${f(v)}` : '') : `${k} ${top(v)}`).filter(Boolean).join(' · '));
    const work = compileWorkPlan(plan, body.answers);
    if (Object.keys(plan.roles ?? {}).length) console.log(`  roles: ${Object.entries(plan.roles).map(([id, word]) => id + '=' + word).join(' · ')}`);
    console.log(`  work: ${work.status}${work.intent ? ` ${work.intent.actorId} ${work.intent.action} ${work.intent.targetId}${work.intent.destination ? ' → ' + work.intent.destination : ''}` : ''}${work.status === 'ready' ? '' : ` (${work.reason})`}`);
    for (const s of plan.subjects) {
      const extras = [s.clips && Object.keys(s.clips).length > 1 && 'motion ' + top(s.clips), s.gestures && 'gesture ' + top(s.gestures), s.color && 'color ' + top(s.color),
        s.variant && 'variant ' + s.variant, s.toggle != null && 'toggle ' + f(s.toggle), s.spin != null && 'spin ' + f(s.spin), top(s.light, 1) !== '' && !s.light.none && 'light ' + top(s.light, 1), s.emit && (s.emit.none ?? 1) < .7 && 'emit ' + top(s.emit, 1), s.focus >= .5 && 'focus ' + f(s.focus), s.emotion && 'emotion ' + s.emotion].filter(Boolean);
      console.log(`  ${s.id}${s.form ? ":" + s.form : ""} p=${f(s.presence)} ×${s.count} side ${f(s.side.value)}@${f(s.side.weight)} depth ${f(s.depth.value)}@${f(s.depth.weight)} scale ${f(s.scale)} yaw ${f(s.facing.yaw)}@${f(s.facing.weight)} pace ${f(s.pace)} travel ${f(s.travel)} ${extras.join(' · ')}`);
    }
  }
}
