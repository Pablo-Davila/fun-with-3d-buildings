// Runs the real Jev pipeline on each argument and prints the resulting plan.
// Usage: npm run probe -- "two foxes run through a forest" "a plant"
// With --story, the arguments are consecutive pages of one story: each is drawn with the earlier ones as context.
//        npm run probe -- --story "A girl walks her dog on the beach" "At night, she falls asleep"
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { decideScene } from '../server/scene-decision.js';
import { interpret } from '../shared/interpret.js';

const key = process.env.TYPESAFE_API_KEY ?? parseEnv(await readFile(new URL('../.env', import.meta.url), 'utf8')).TYPESAFE_API_KEY;
const top = (weights, n = 2) => Object.entries(weights).sort((a, b) => b[1] - a[1]).slice(0, n).filter(([, w]) => w >= .05).map(([k, w]) => k + ' ' + w.toFixed(2)).join(', ');
const f = x => x.toFixed(2);

const asStory = process.argv[2] === '--story';
const texts = process.argv.slice(asStory ? 3 : 2);
for (const [i, text] of texts.entries()) {
  const [status, body] = await decideScene({ page: text, story: asStory ? texts.slice(0, i) : [] }, key);
  if (status !== 200) { console.log(text, '→', body.error); continue; }
  const plan = interpret(body.answers);
  console.log(`\n"${text}"  ${body.calls.map(c => `${c.questions}q/${c.tokens}tok/${c.ms}ms`).join(' + ')}`);
  console.log(`  setting ${plan.setting ?? 'studio'} · light ${top(plan.light)} · shot ${top(plan.shot)} · wind ${f(plan.wind)} rain ${f(plan.rain)} snow ${f(plan.snow)} fog ${f(plan.fog)} · unlisted ${f(plan.unlisted)}`);
  for (const s of plan.subjects) {
    const extras = [s.clips && Object.keys(s.clips).length > 1 && 'motion ' + top(s.clips), s.gestures && 'gesture ' + top(s.gestures), s.color && 'color ' + top(s.color),
      s.variant && 'variant ' + s.variant, s.toggle != null && 'toggle ' + f(s.toggle), s.spin != null && 'spin ' + f(s.spin), s.emotion && 'emotion ' + s.emotion].filter(Boolean);
    console.log(`  ${s.id} p=${f(s.presence)} ×${s.count} side ${f(s.side.value)}@${f(s.side.weight)} depth ${f(s.depth.value)}@${f(s.depth.weight)} scale ${f(s.scale)} yaw ${f(s.facing.yaw)}@${f(s.facing.weight)} pace ${f(s.pace)} travel ${f(s.travel)} ${extras.join(' · ')}`);
  }
}
