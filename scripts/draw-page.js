// Draws a page as the app does (client/app/app.js), without a screen: the LLM splits it into steps, and Jev decides
// each. Used by probe.js and labs/scripts/page-evaluate.js.
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { expandPage } from '../server/expand-page.js';
import { decideScene } from '../server/scene-decision.js';
import { interpret, remember } from '../shared/interpret.js';
import { applyAction, compileWorkPlan } from '../shared/work-plan.js';
import { applyTransport } from '../shared/transport.js';
import { createSequenceState } from '../shared/sequence-state.js';
import { recentPages } from '../shared/questions.js';
import { continueScene, currentStepAnswers, sceneCut } from '../shared/continue-scene.js';
import { sentences } from '../client/app/sentence-loop.js';
import { storySceneBody } from '../client/app/story-work.js';

const env = await readFile(new URL('../.env', import.meta.url), 'utf8').then(parseEnv, () => ({}));
Object.assign(process.env, env); // .env overrides the shell, as in server/index.js
delete process.env.LANGFUSE_PUBLIC_KEY; // Langfuse holds only pages drawn in the app

// What a story has drawn so far; give the same one for each of its pages.
export const newStory = () => ({ pages: [], plan: null, state: createSequenceState() });

/*
 * Yields { steps, ms } once the page is split, then { sentence, plan, work, body } for each step. Throws if a step
 * can't be decided. An action that can't be done stops the page, as in the app; it is the last one yielded.
 */
export async function* drawPage(page, story = newStory()) {
  const { state } = story,
    earlier = [...story.pages];
  story.pages.push(page);
  const number = story.pages.length,
    expansion = await expandPage({ page, story: recentPages(earlier), number, world: state.snapshot(story.plan) }),
    steps = sentences(expansion.output),
    played = [];
  yield { steps, ms: expansion.ms };
  for (const [index, sentence] of steps.entries()) {
    const previous = remember(story.plan ?? interpret({}));
    const [status, body] = await decideScene(
      {
        ...storySceneBody({ text: sentence, story: recentPages(earlier) }, previous),
        number,
        played: [...played],
        sequence: true,
        pageStart: index === 0,
        pageRequest: page,
        world: state.snapshot(story.plan),
      },
      process.env.TYPESAFE_API_KEY,
    );
    if (status !== 200) throw Error(body.error);
    const { answers } = body,
      now = currentStepAnswers(story.plan, answers),
      next = interpret(answers, sceneCut(answers) ? { ...previous, setting: null } : previous),
      plan = continueScene(story.plan, next, answers, { holding: state.holding, aliases: body.aliases });
    plan.roles = body.roles ?? plan.roles;
    const work = compileWorkPlan(plan, now, { holding: state.holding });
    story.plan = applyAction(applyTransport(plan, work), work);
    yield { sentence, plan: story.plan, work, body, holding: state.holding };
    if (work.status === 'blocked') return;
    state.validate(work);
    state.free(work);
    state.establishHolding(story.plan, now, work);
    state.complete(work, sentence, story.plan);
    played.push(sentence);
  }
}
