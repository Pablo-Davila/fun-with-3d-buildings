// Draws the pages of labs/specs/pages.js with the live LLM and Jev, checks each against what it should come to, and
// compares with the last run saved. Uses Jev credit: about $0.05 for all.
//   npm run lab:pages              all, saved to labs/results/pages.json
//   npm run lab:pages -- sheep     only the stories that mention it; not saved
import { readFile, writeFile } from 'node:fs/promises';
import { drawPage, newStory } from '../../scripts/draw-page.js';
import { STORIES } from '../specs/pages.js';
import { gradePage } from '../specs/page-grade.js';

const file = new URL('../results/pages.json', import.meta.url),
  only = process.argv[2]?.toLowerCase(),
  stories = STORIES.filter(pages => !only || pages.some(p => p.text.toLowerCase().includes(only))),
  before = await readFile(file, 'utf8').then(JSON.parse, () => ({ pages: {} })),
  pages = {};
let tokens = 0,
  refused = 0;
const PACE = 4000; // ms a page takes at least, for the LLM's limit of requests a minute
for (const expected of stories) {
  const story = newStory();
  for (const page of expected) {
    const steps = [],
      pace = new Promise(resolve => setTimeout(resolve, PACE));
    let error = null;
    try {
      for await (const step of drawPage(page.text, story)) {
        if (step.steps) continue;
        steps.push(step);
        tokens += step.body.inputTokens;
      }
    } catch (e) {
      error = e.message;
      if (/HTTP|busy|timed out/.test(error)) refused++;
    }
    await pace;
    const checks = gradePage(page, { steps, plan: story.plan, holding: story.state.holding, error }),
      wrong = checks.filter(c => !c.pass).map(c => c.check),
      old = before.pages[page.text];
    pages[page.text] = { passed: checks.length - wrong.length, of: checks.length, wrong };
    const change =
      !old || old.wrong.length === wrong.length ? '' : wrong.length < old.wrong.length ? '  (better)' : '  (WORSE)';
    console.log(`${wrong.length ? '✖' : '✔'} ${page.text}${change}`);
    for (const check of wrong) console.log('    ' + check);
  }
}
const all = Object.values(pages),
  sum = key => all.reduce((total, p) => total + p[key], 0),
  summary = {
    pages: all.length,
    pagesRight: all.filter(p => !p.wrong.length).length,
    checks: sum('of'),
    checksRight: sum('passed'),
  };
console.log(
  `\n${summary.pagesRight} of ${summary.pages} pages right; ${summary.checksRight} of ${summary.checks} checks; ${tokens} tokens`,
);
if (before.summary)
  console.log(`Last saved: ${before.summary.pagesRight} of ${before.summary.pages} pages (${before.date})`);
if (refused) console.log(`Not saved: ${refused} pages could not be asked.`);
else if (!only)
  await writeFile(
    file,
    JSON.stringify({ date: new Date().toISOString().slice(0, 10), summary, pages }, null, 2) + '\n',
  );
