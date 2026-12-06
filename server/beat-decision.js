import { PAGE_CHARS } from '../shared/questions.js';
import { BEATS_TASK, pageParts, beatQuestions, partsState, planBeats } from '../shared/beats.js';
import { askJev } from './jev.js';

/*
 * Plans a whole page's moments before they are drawn (shared/beats.js): one small request
 * with only the page's numbered parts as state. A page of one part needs no request.
 * Resolves to [status, body]; body is { beats: [text], answers, calls }.
 */
export async function decideBeats(input = {}, key, request = fetch) {
  const { page } = input ?? {};
  if (typeof page !== 'string' || !page.trim() || page.length > PAGE_CHARS) return [400, { error: `Enter 1–${PAGE_CHARS.toLocaleString('en')} characters.` }];
  const parts = pageParts(page);
  const questions = beatQuestions(parts);
  if (!Object.keys(questions).length) return [200, { beats: [page.trim()], answers: {}, calls: [] }];
  if (!key) return [503, { error: 'Add TYPESAFE_API_KEY to .env to enable live scenes.' }];
  const [status, body] = await askJev({ task: BEATS_TASK, parts: partsState(parts) }, questions, key, request);
  if (status !== 200) return [status, body];
  return [200, { beats: planBeats(parts, body.answers), answers: body.answers, calls: [{ questions: Object.keys(questions).length, tokens: body.tokens, ms: body.ms }] }];
}
