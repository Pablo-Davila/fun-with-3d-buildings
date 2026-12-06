// Runs the real Jev pipeline on each argument and prints the resulting plan.
// Usage: npm run probe -- "two foxes run through a forest" "a plant"
// With --story, the arguments are consecutive pages of one story: each is drawn with the earlier ones as context.
//        npm run probe -- --story "A girl walks her dog on the beach" "At night, she falls asleep"
// Requests are made as the app makes them (with the work questions and, given OPENAI_KEY, scene
// notes), and the work plan is printed. --no-notes asks Jev without notes; --show-notes prints them.
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { decideScene } from '../server/scene-decision.js';
import { interpret, remember } from '../shared/interpret.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { storySceneBody } from '../client/scene/story-work.js';

const EMPTY_PLAN = interpret({});

const env = parseEnv(await readFile(new URL('../.env', import.meta.url), 'utf8'));
const args = process.argv.slice(2);
const key = { typesafe: process.env.TYPESAFE_API_KEY ?? env.TYPESAFE_API_KEY, openai: args.includes('--no-notes') ? null : process.env.OPENAI_KEY ?? env.OPENAI_KEY };
const top = (weights, n = 2) => Object.entries(weights).sort((a, b) => b[1] - a[1]).slice(0, n).filter(([, w]) => w >= .05).map(([k, w]) => k + ' ' + w.toFixed(2)).join(', ');
const f = x => x.toFixed(2);

const asStory = args.includes('--story');
const texts = args.filter(a => !a.startsWith('--'));
let previous = remember(EMPTY_PLAN);
for (const [i, text] of texts.entries()) {
  if (!asStory) previous = remember(EMPTY_PLAN);
  const [status, body] = await decideScene(storySceneBody({ text, story: asStory ? texts.slice(0, i) : [] }, previous), key);
  if (status !== 200) { console.log(text, '→', body.error); continue; }
  const plan = interpret(body.answers, previous);
  previous = remember(plan);
  console.log(`\n"${text}"  ${body.notes ? `notes ${body.notes.ms}ms + ` : ''}${body.calls.map(c => `${c.questions}q/${c.tokens}tok/${c.ms}ms`).join(' + ')}`);
  if (body.notes && args.includes('--show-notes')) console.log(body.notes.text.replace(/^/gm, '  | '));
  console.log(`  setting ${plan.setting ?? 'studio'}${body.answers['scene.place.same'] ? ` (same place ${f(body.answers['scene.place.same'].noul)})` : ''} · wind ${f(plan.wind)} · unlisted ${f(plan.unlisted)}`);
  for (const section of ['lighting', 'camera', 'look', 'fog', 'sky', 'precipitation', 'particles', 'ground', 'build'].filter(section => plan[section]))
    console.log(`  ${section}: ` + Object.entries(plan[section]).map(([k, v]) => typeof v === 'number' ? (v >= .05 ? `${k} ${f(v)}` : '') : `${k} ${top(v)}`).filter(Boolean).join(' · '));
  for (const s of plan.subjects) {
    const extras = [s.clips && Object.keys(s.clips).length > 1 && 'motion ' + top(s.clips), s.gestures && 'gesture ' + top(s.gestures), s.color && 'color ' + top(s.color),
      s.variant && 'variant ' + s.variant, s.toggle != null && 'toggle ' + f(s.toggle), s.spin != null && 'spin ' + f(s.spin), top(s.light, 1) !== '' && !s.light.none && 'light ' + top(s.light, 1), s.emit && (s.emit.none ?? 1) < .7 && 'emit ' + top(s.emit, 1), s.focus >= .5 && 'focus ' + f(s.focus), s.emotion && 'emotion ' + s.emotion].filter(Boolean);
    console.log(`  ${s.id}${s.form ? ":" + s.form : ""} p=${f(s.presence)} ×${s.count} side ${f(s.side.value)}@${f(s.side.weight)} depth ${f(s.depth.value)}@${f(s.depth.weight)} scale ${f(s.scale)} yaw ${f(s.facing.yaw)}@${f(s.facing.weight)} pace ${f(s.pace)} travel ${f(s.travel)} ${extras.join(' · ')}`);
  }
  const work = compileWorkPlan(plan, body.answers);
  const intent = work.intent && [work.intent.action, work.intent.actorId, work.intent.targetId, work.intent.destination].filter(Boolean).join(' ');
  console.log(`  work: ${work.status}${intent ? ' ' + intent : ''}${work.reason ? ' (' + work.reason + ')' : ''}`);
}
