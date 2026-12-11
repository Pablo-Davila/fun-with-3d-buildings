// How a page's text is cut into steps: one per sentence (or line), and at most MAX_STEPS of them.

// The most steps a page may be split into.
export const MAX_STEPS = 12;

export function sentences(text) {
  return [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)]
    .flatMap(s => s.segment.split('\n'))
    .map(s => s.trim())
    .filter(Boolean);
}
