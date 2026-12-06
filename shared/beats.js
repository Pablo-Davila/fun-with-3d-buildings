/*
 * A page often tells a sequence of actions that one picture can't show ("the wolf knocked,
 * rushed inside and climbed into bed"). Before such a page is drawn, Jev plans its moments
 * ("beats"): how many pictures the page needs, then where each one starts. Each moment is
 * then drawn as its own scene, and the stage eases from one to the next.
 *
 * The page is cut into numbered parts (sentences and their comma-separated clauses) only so
 * that Jev can say where a moment starts; Jev decides how many moments
 * there are and which parts each holds. The reader never sees the plan.
 */

// The most moments a page is drawn as, and the most parts Jev reads (the rest join the last).
export const MAX_BEATS = 4;
export const MAX_PARTS = 12;

// A sentence ends at . ! ? or …; after a closing quote only when the next word is capitalised, so
// '"Run!" she cried.' stays one sentence while a page typed in lower case still splits.
const SENTENCE = /(?<=[.!?…])\s+(?=\S)|(?<=[.!?…]["'”’)\]]+)\s+(?=[^\s\p{Ll}])/u;
// Two actions joined by "and" or "then" ("she throws the apple and kicks him") may be two moments,
// so the joint is a part boundary too when both sides are long enough to tell something (joinShort).
const JOINT = /\s+(?=(?:and|then)\s)/iu;
const CLAUSE = /(?<=[,;:])\s+/u;

// A clause too short to show anything alone ("Luckily,", "A little while later,") joins the next one in its sentence,
// so that it is never asked about, or drawn, as a moment of its own.
export const SHORT_CLAUSE = 5;
const words = text => text.trim().split(/\s+/u).filter(Boolean).length;
// Splits a clause at "and"/"then" only where both sides keep at least SHORT_JOINT words besides the
// joining word ("kicks anna" splits off; "cakes and bread" stays whole).
export const SHORT_JOINT = 2;
function splitJoints(clause) {
  const pieces = clause.split(JOINT);
  const out = [];
  for (const piece of pieces) {
    if (out.length && (words(out.at(-1)) < SHORT_JOINT || words(piece) - 1 < SHORT_JOINT)) out[out.length - 1] += ' ' + piece;
    else out.push(piece);
  }
  return out;
}
function joinShort(clauses) {
  const joined = [];
  let carry = '';
  for (const [i, clause] of clauses.entries()) {
    const part = carry ? carry + ' ' + clause : clause;
    if (i < clauses.length - 1 && words(part) < SHORT_CLAUSE) carry = part;
    else { joined.push(part); carry = ''; }
  }
  return joined;
}

// The page's parts, in order; joined with single spaces they give back the page's words.
export function pageParts(page) {
  const parts = String(page ?? '').trim().split(SENTENCE).flatMap(sentence => joinShort(sentence.split(CLAUSE)).flatMap(splitJoints))
    .map(part => part.trim()).filter(Boolean);
  if (parts.length <= MAX_PARTS) return parts;
  return [...parts.slice(0, MAX_PARTS - 1), parts.slice(MAX_PARTS - 1).join(' ')];
}

export const BEATS_TASK = 'A children\'s storybook page is illustrated as a short sequence of live 3D scenes ("moments"). ' +
  'Each moment is one place at one time, where the characters can move and act; a sequence of moments tells the page like the panels of a comic. ' +
  '"parts" is the page split into numbered parts, in order; each moment is one or more consecutive parts. ' +
  'A new moment starts where one scene can no longer show what happens: the place changes, time passes, or an action follows another that could not be seen at the same time (someone arrives or leaves, falls, hides, an object changes hands). ' +
  'In one moment each character does one action, so a character\'s next action starts a new moment, even in the same sentence ("picks up a ball and runs off": two moments). ' +
  'Parts that describe, explain or speak about what is already shown belong to the same moment. Use as few moments as tell the page clearly.';

// A part Jev doubts starts a moment (below this chance) never splits the page, whatever the count;
// a part Jev thinks likely starts one (at least BEAT_SURE) always does, even when the count says fewer.
export const BEAT_START = .3;
export const BEAT_SURE = .5;

const BEAT_COUNTS = ['One scene shows the whole page', 'Two moments', 'Three moments', 'Four moments'];

// The beat-plan questions for a page's parts: how many moments, and whether each part after the first starts one.
// The start question names what starts a moment: asked bare, Jev kept "sits on a chair and picks up an apple" as one.
export function beatQuestions(parts) {
  if (parts.length < 2) return {};
  const questions = {
    'beats.count': { type: 'score', instructions: 'How many moments does this page need?', criteria: BEAT_COUNTS.slice(0, Math.min(MAX_BEATS, parts.length)) },
  };
  for (let i = 2; i <= parts.length; i++)
    questions['beats.starts.' + i] = { type: 'noul', instructions: `Does part ${i} start a new moment (a new place or time, or the next action of a character who already acted before it; speaking, looking or feeling is not an action)?` };
  return questions;
}

export const partsState = parts => parts.map((part, i) => `${i + 1}. ${part}`).join('\n');

// The moments' texts. The count, raised to the starts Jev thinks likely, is decided first;
// the most likely starts then split the parts.
export function planBeats(parts, answers = {}) {
  if (parts.length < 2) return [parts.join(' ')].filter(Boolean);
  const score = answers['beats.count']?.score;
  const starts = parts.slice(1).map((_, i) => ({ at: i + 1, chance: answers['beats.starts.' + (i + 2)]?.noul ?? 0 }));
  const sure = starts.filter(start => start.chance >= BEAT_SURE).length;
  const count = Math.max(1, Math.min(MAX_BEATS, parts.length, Math.max(1 + sure, 1 + Math.round(Number.isFinite(score) ? score : 0))));
  return split(parts, starts.filter(start => start.chance >= BEAT_START)
    .sort((a, b) => b.chance - a.chance || a.at - b.at)
    .slice(0, count - 1).map(start => start.at).sort((a, b) => a - b));
}

function split(parts, starts) {
  const bounds = [0, ...starts, parts.length];
  return bounds.slice(1).map((end, i) => parts.slice(bounds[i], end).join(' ').replace(/[,;:]$/u, '.'));
}

/*
 * The page as Jev reads it for one moment: up to the end of that moment. What the page tells
 * later has not happened yet, so it can't leak into the moment's scene. The moment's text may end
 * in "." where the page has "," (planBeats); a moment not found leaves the page whole.
 */
export function pageUntil(page, moment) {
  const core = String(moment ?? '').trim().replace(/[.,;:]$/u, '');
  if (!core) return page;
  const pattern = new RegExp(core.split(/\s+/u).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'gu');
  let end = -1;
  for (const match of String(page).matchAll(pattern)) end = match.index + match[0].length;
  if (end < 0) return page;
  const head = String(page).slice(0, end);
  if (/[.!?…]["'”’)\]]*$/u.test(head)) return head;
  return head + (String(page).slice(end).match(/^[.!?…]["'”’)\]]*/u)?.[0] || '.');
}

/*
 * A page's moments as drawn: [{ text, plan, work }]. A page saved before moments existed,
 * or one that needs a single scene, is its own single moment.
 */
export function pageBeats(page) {
  if (Array.isArray(page?.beats) && page.beats.length > 1 && page.beats.every(beat => beat?.plan)) return page.beats;
  return [{ text: page?.text ?? '', plan: page?.plan ?? null, work: page?.work ?? null }];
}

// How long a moment holds before the next one starts: long enough to read it and watch its action.
export const holdMs = text => Math.min(9000, Math.max(4000, 2500 + 45 * String(text ?? '').length));
