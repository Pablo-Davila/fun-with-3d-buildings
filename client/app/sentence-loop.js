// Plays a page's steps one at a time, each only once the one before has finished on stage.
import { byId } from '../../shared/catalog/index.js';

// The most steps a page may be split into.
const MAX_STEPS = 12;

export function sentences(text) {
  return [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)]
    .flatMap(s => s.segment.split('\n'))
    .map(s => s.trim())
    .filter(Boolean);
}

// Interpret only after the preceding action has actually finished playing.
export async function playSentences(text, play, signal) {
  const steps = sentences(text),
    completed = [];
  if (!steps.length || steps.length > MAX_STEPS) throw Error(`Expansion must contain 1–${MAX_STEPS} short sentences.`);
  for (const [index, sentence] of steps.entries()) {
    signal.throwIfAborted();
    await play(sentence, { index, total: steps.length, completed: [...completed] });
    signal.throwIfAborted();
    completed.push(sentence);
  }
  return completed;
}

// Resolves once `check()` is true, checked each frame; throws if aborted or after `timeout` ms.
export async function waitForStep(
  check,
  signal,
  { frame = () => new Promise(requestAnimationFrame), timeout = 45000 } = {},
) {
  const start = performance.now();
  while (true) {
    signal.throwIfAborted();
    if (check()) return;
    if (performance.now() - start > timeout) throw Error('The scene did not finish this step.');
    await frame();
  }
}

// Whether every subject of the plan is on stage, with all its copies. A catalog patch renders several instances
// for each requested clump.
export function castReady(plans, state) {
  return plans.every(p => state(p.id)?.count === p.count * (byId.get(p.id)?.patch ?? 1));
}
