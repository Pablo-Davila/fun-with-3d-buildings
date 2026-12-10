// A page's saved steps ("beats", kept under that name in saved stories): [{ text, plan, work }].
// A page saved without steps, or with a step missing its plan, is a single step.
export function pageBeats(page) {
  if (Array.isArray(page?.beats) && page.beats.length > 1 && page.beats.every(beat => beat?.plan)) return page.beats;
  return [{ text: page?.text ?? '', plan: page?.plan ?? null, work: page?.work ?? null }];
}

// How long a step holds before the next one plays: long enough to read it and watch its action.
export const holdMs = text => Math.min(9000, Math.max(4000, 2500 + 45 * String(text ?? '').length));
