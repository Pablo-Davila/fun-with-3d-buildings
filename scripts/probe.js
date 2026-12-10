// Runs each page through the app's live pipeline and prints what Jev decides:
// the expansion LLM splits the page into steps, then each step is one scene request.
//   npm run probe -- "two foxes run through a forest" "a plant"
//   npm run probe -- --story "A girl walks her dog on the beach" "At night, she falls asleep"
// With --story, the pages are one story: each is drawn with the earlier ones as context.
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { expandPage } from '../server/expand-page.js';
import { decideScene } from '../server/scene-decision.js';
import { interpret, remember } from '../shared/interpret.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { sentences, continueScene, sceneCut } from '../client/app/sentence-loop.js';

const env = await readFile(new URL('../.env', import.meta.url), 'utf8').then(parseEnv, () => ({}));
Object.assign(process.env, env); // .env overrides the shell, as in server/index.js
const key = process.env.TYPESAFE_API_KEY;

const EMPTY_PLAN = interpret({});
const f = x => x.toFixed(2);
const top = (weights, n = 2) =>
  Object.entries(weights)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .filter(([, w]) => w >= 0.05)
    .map(([k, w]) => `${k} ${f(w)}`)
    .join(', ');
const calls = body => body.calls.map(c => `${c.questions}q/${c.tokens}tok/${c.ms}ms`).join(' + ');

function printPlan(plan, answers) {
  console.log(`  setting ${plan.setting ?? 'none'} · wind ${f(plan.wind)} · unlisted ${f(plan.unlisted)}`);
  for (const section of ['lighting', 'look', 'fog', 'sky', 'precipitation', 'particles', 'ground', 'build'].filter(
    s => plan[s],
  ))
    console.log(
      `  ${section}: ` +
        Object.entries(plan[section])
          .map(([k, v]) => (typeof v === 'number' ? (v >= 0.05 ? `${k} ${f(v)}` : '') : `${k} ${top(v)}`))
          .filter(Boolean)
          .join(' · '),
    );
  if (Object.keys(plan.roles ?? {}).length)
    console.log(
      `  roles: ${Object.entries(plan.roles)
        .map(([id, word]) => `${id}=${word}`)
        .join(' · ')}`,
    );
  const work = compileWorkPlan(plan, answers);
  const { actorId, action = 'use', targetId = '', destination, tool, hold, clip } = work.intent ?? work.uses ?? {};
  const does = actorId
    ? ` ${actorId} ${action} ${targetId}${tool ? ` with ${tool} (${hold})` : ''}${clip ? ` · ${clip}` : ''}${destination ? ` → ${destination}` : ''}`
    : '';
  console.log(`  work: ${work.status}${does}${work.status === 'ready' ? '' : ` (${work.reason})`}`);
  for (const s of plan.subjects) {
    const extras = [
      s.clips && Object.keys(s.clips).length > 1 && 'motion ' + top(s.clips),
      s.gait && 'gait ' + s.gait.split('|').pop(),
      s.light && !s.light.none && top(s.light, 1) && 'light ' + top(s.light, 1),
    ].filter(Boolean);
    console.log(
      `  ${s.id}${s.form ? ':' + s.form : ''} p=${f(s.presence)} ×${s.count} scale ${f(s.scale)} pace ${f(s.pace)} travel ${f(s.travel)} ${extras.join(' · ')}`,
    );
  }
}

const asStory = process.argv[2] === '--story';
const pages = process.argv.slice(asStory ? 3 : 2);
let plan = null;
for (const [i, page] of pages.entries()) {
  if (!asStory) plan = null;
  const story = asStory ? pages.slice(0, i) : [];
  const expansion = await expandPage({ page, story }).catch(error => ({ error }));
  if (expansion.error) {
    console.log(`"${page}" → ${expansion.error.message}`);
    continue;
  }
  const steps = sentences(expansion.output);
  console.log(`\n"${page}" → ${steps.length} step${steps.length === 1 ? '' : 's'} (${expansion.ms} ms)`);
  for (const [n, step] of steps.entries()) {
    const previous = remember(plan ?? EMPTY_PLAN);
    const [status, body] = await decideScene(
      {
        page: step,
        story,
        active: [...previous.active],
        setting: previous.setting,
        built: previous.build != null,
        work: true,
        roles: previous.roles ?? {},
        sequence: true,
        pageStart: n === 0,
      },
      key,
    );
    if (status !== 200) {
      console.log(`  ${step} → ${body.error}`);
      break;
    }
    const cut = sceneCut(body.answers);
    plan = continueScene(plan, interpret(body.answers, cut ? { ...previous, setting: null } : previous), body.answers, {
      aliases: body.aliases,
    });
    plan.roles = body.roles ?? plan.roles;
    console.log(`\n step ${n + 1}: "${step}"  ${calls(body)}`);
    printPlan(plan, body.answers);
  }
}
