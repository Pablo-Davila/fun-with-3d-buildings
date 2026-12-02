/*
 * Builds Jev questions from the catalog. Every key is "<owner>.<control>",
 * where owner is "scene" or a subject id. The same builders run on the server
 * (to ask) and in the browser (to label the readings panel).
 *
 * Request plan: the scene questions and one presence question per subject are
 * always asked; a subject's detail questions are asked only while it is on
 * stage or has just been detected (see server/scene-decision.js).
 */
import { settings, subjects, CATEGORIES } from './catalog/index.js';
import {assetStateQuestions} from './asset-state.js';

const noul = (instructions, criteria) => ({ type: 'noul', instructions, ...(criteria && { criteria }) });
const choice = (instructions, criteria) => ({ type: 'choice', instructions, criteria });
const score = (instructions, criteria) => ({ type: 'score', instructions, criteria });

// Sent once per request as part of the state, so guidance shared by many questions is not repeated in each.
export const STATE_TASK = 'A live 3D scene is drawn from this text while it is typed, using only a catalog of 3D models. Judge the final scene the whole text asks for: later words can revise, replace or remove earlier ones. ' +
  'When asked whether the scene includes a model, answer no if it is absent, removed, negated, only a metaphor, or a different kind of thing was asked for.';

export const EMOTIONS = {
  neutral: 'Flat, calm or matter-of-fact; no emotional charge.',
  happy: 'Pleased, warm, amused, affectionate or relieved.',
  sad: 'Hurt, disappointed, lonely or let down.',
  angry: 'Irritated, offended, accusatory or hostile.',
  surprised: 'Caught off guard by something unexpected, good or bad.',
  fear: 'Anxious, threatened, dreading what comes next.',
  disgust: 'Repulsed, grossed out or morally revolted.',
  contempt: 'Looking down on someone, mocking or dismissive.',
};
export const INTENSITY = ['Barely registers', 'A slight flicker of the feeling', 'Clearly felt', 'Strongly felt', 'Overwhelming'];

export const LIGHTS = {
  daylight: 'Bright, ordinary daylight',
  golden: 'Warm low sun: sunrise, sunset or golden hour',
  overcast: 'Soft, grey, cloudy or rainy-day light',
  night: 'Dark night, moonlight or street lamps',
  dramatic: 'High-contrast, ominous or stormy light',
};
export const SHOTS = {
  wide: 'Wide shot showing the whole scene with space around it',
  medium: 'Medium shot of the subjects',
  close: 'Close-up on the main subject',
  low: 'Low angle looking up at the subjects',
  high: 'High angle or bird\'s-eye view looking down',
};
export const COLORS = {
  original: 'Its own original color (no color stated for it)', white: 'White', black: 'Black', red: 'Red', orange: 'Orange',
  yellow: 'Yellow', green: 'Green', blue: 'Blue', purple: 'Purple', pink: 'Pink', brown: 'Brown', gray: 'Grey or silver', gold: 'Gold',
};

export const COUNTS = { 1: 'One', 2: 'Two', 3: 'Three', 4: 'Four', 6: 'Several (five to seven)', 8: 'Many: a group, herd, flock, crowd or field of them' };
export const SIDES = { left: 'On the left side', center: 'In the center', right: 'On the right side', unspecified: 'No left or right position is stated' };
export const DEPTHS = { front: 'In the foreground, close to the viewer', middle: 'In the middle distance', back: 'In the background, far away', unspecified: 'No near or far position is stated' };
export const FACINGS = { viewer: 'Facing the viewer', left: 'Facing or heading to the left', right: 'Facing or heading to the right', away: 'Facing away from the viewer', unspecified: 'No direction is stated' };
export const SIZES = ['Tiny, toy-sized', 'Smaller than usual', 'Its normal real-world size', 'Bigger than usual', 'Giant, towering over everything'];
export const PACES = ['Very slow, sluggish', 'Slow and relaxed', 'Normal speed', 'Fast and energetic', 'Very fast, frantic'];

export function sceneQuestions() {
  return {
    'scene.place': noul('Does the text describe or imply a place, landscape or room for the scene (for example a forest, beach, street, cafe or living room)?'),
    'scene.setting': choice('Which setting best matches the place the text describes or the mood it evokes?',
      Object.fromEntries(settings.map(s => [s.id, s.label + ': ' + s.describe]))),
    'scene.light': choice('Which lighting fits the time of day and mood of the scene?', LIGHTS),
    'scene.wind': score('How windy is it in the scene?', ['Still air', 'Light breeze', 'Steady wind', 'Strong wind', 'Storm or gale']),
    'scene.weather': choice('What is falling from the sky?', { clear: 'Nothing: dry weather', rain: 'Rain', snow: 'Snow' }),
    'scene.precipitation': score('How heavy is the rain or snow?', ['None', 'Light', 'Moderate', 'Heavy', 'Downpour or blizzard']),
    'scene.fog': score('How foggy or hazy is the air?', ['Clear air', 'Slight haze', 'Misty', 'Foggy', 'Dense fog']),
    'scene.shot': choice('How should the camera frame the scene?', SHOTS),
    'scene.unlisted': noul('Does the text ask to show something visible that is NOT one of these: ' +
      subjects.map(s => s.label).join(', ') + ', or a place or weather?'),
    ...slotQuestions(),
    ...groupQuestions(),
  };
}

// "Is there any bird / person / plant…?": lets a generic word pick its best model
// even when no single model looks like a strong match (see interpret.js).
export const GROUPS = [...new Set(subjects.map(s => s.group).filter(Boolean))];
function groupQuestions() {
  return Object.fromEntries(GROUPS.map(group => ['group.' + group + '.present', noul(
    `Does the final scene include any ${CATEGORIES[group]} at all, of any kind? Answer no if it is absent, removed or negated.`)]));
}

/*
 * Casting slots: "which model best depicts the Nth thing mentioned?". They map
 * generic words ("a bird", "a person") to one model, which independent
 * presence questions cannot do; interpret.js accepts a slot pick only when the
 * subject's own presence answer gives it some support.
 */
export const SLOTS = 5;
const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th'];
function slotQuestions() {
  // Labels only: descriptions are already in each presence question, and the
  // slots list every subject, so they dominate the request size.
  const cast = Object.fromEntries(subjects.map(s => [s.id, `${s.label} (${s.look})`]));
  return Object.fromEntries(ORDINALS.slice(0, SLOTS).map((ordinal, i) => ['scene.slot' + (i + 1), choice(
    `Only these 3D models can be shown. Which model best depicts the ${ordinal} kind of visible thing in the final scene, in the order the text mentions them? ` +
    'Choose the closest available model even when details differ (breed, clothing, species); prefer photoreal models unless the text asks for a cartoon or stylized look.', cast)]));
}

// Generic words ("a chair") are resolved by the casting slots and group questions,
// so each presence question judges only its own model and stays short.
export function presenceQuestion(subject) {
  let text = `Does the final scene include the ${subject.label} (${subject.look} model: ${subject.describe})?`;
  if (subject.reacts) text += ` Also yes when the text is a personal message to someone; the ${subject.label} then shows its recipient's reaction.`;
  return { [subject.id + '.present']: noul(text) };
}

export function presenceQuestions() {
  return Object.assign({}, ...subjects.map(presenceQuestion));
}

const clipNames = subject => Object.keys(subject.clips ?? {});
export const moves = subject => Boolean(subject.clips || subject.travel || subject.spin || subject.rock);

export function detailQuestions(subject, {work=false} = {}) {
  const id = subject.id, name = 'the ' + subject.label, q = {};
  Object.assign(q,assetStateQuestions(subject,{work}));
  if (!subject.single) q[id + '.count'] = choice(`How many of ${subject.label} does the scene show? One unless the text says otherwise.`, COUNTS);
  q[id + '.side'] = choice(`Where is ${name} placed horizontally in the picture?`, SIDES);
  q[id + '.depth'] = choice(`How near or far is ${name}?`, DEPTHS);
  q[id + '.size'] = score(`How big is ${name} compared with its normal real-world size?`, SIZES);
  q[id + '.facing'] = choice(`Which way is ${name} facing or heading?`, FACINGS);
  if (clipNames(subject).length > 1) q[id + '.motion'] = choice(`What is ${name} doing?`,
    Object.fromEntries(Object.entries(subject.clips).map(([clip, spec]) => [clip, spec.describe])));
  if (moves(subject)) q[id + '.pace'] = score(`How fast or energetically does ${name} move?`, PACES);
  if (subject.travel === 'line') q[id + '.travel'] = noul(`Is ${name} moving through the scene from place to place (walking, running, driving along), rather than staying in one spot?`);
  if (subject.travel === 'line' && Object.values(subject.clips ?? {}).some(c => c.speed > 0)) {
    q[id + '.interaction'] = choice(`What is the current movement instruction for ${name}? Walking up to something and then stopping is approach. Following a moving target is follow. Use none if absent, negated or later cancelled.`, {
      none: 'No approach or follow instruction', approach: 'Walk up to another object, then stop beside it', follow: 'Keep following another object as it moves',
    });
    q[id + '.target'] = choice(`Which object does ${name} approach or follow? Choose none if it does neither.`,
      { none: 'No target', ...Object.fromEntries(subjects.filter(s => s.id !== id).map(s => [s.id, s.label])) });
  }
  if (subject.gestures) q[id + '.gesture'] = choice(`Which gesture or posture does ${name} add?`, { none: 'No particular gesture', ...subject.gestures });
  if (work && subject.actions === 'humanoid' && ['quaternius','mixamo'].includes(subject.rig)) {
    q[id + '.work'] = choice(`Which current object interaction does ${name} perform? Later words override earlier ones. Use none for absent, negated or cancelled instructions; unsupported for a different object interaction.`, {
      none: 'No current object interaction', chop: 'Chop a tree with an axe', pick_up: 'Pick up a small loose object', sit: 'Sit on a seat', unsupported: 'Another object interaction, such as give, hug, kick or open',
    });
    q[id + '.work_target'] = choice(`Which model is the target of that current object interaction by ${name}?`,
      {none:'No target',...Object.fromEntries(subjects.filter(s=>s.id!==id).map(s=>[s.id,s.label]))});
    q[id + '.work_support'] = choice(`Before that pickup, where does the item rest? Use ground unless a support is explicitly stated.`, {
      ground:'On the ground, or no support stated',wooden_crate:'On top of a wooden crate',unsupported:'On another support surface',
    });
  }
  if (subject.colors) q[id + '.color'] = choice(`What color does the text ask for ${name}? Use original when no color is stated for this ${subject.label}, even if other things have colors.`, COLORS);
  if (subject.variants) q[id + '.variant'] = choice(`Which color scheme fits ${name}?`, subject.variants);
  if (subject.spin) q[id + '.spin'] = noul(subject.spin.ask);
  if (subject.rock) q[id + '.rock'] = noul(subject.rock.ask);
  if (subject.emotions) {
    q[id + '.emotion'] = choice(`Which emotion does ${name} express?` +
      (subject.reacts ? ' If the text is a personal message to someone, the emotion its recipient would feel reading it.' : ''), EMOTIONS);
    q[id + '.intensity'] = score(`How strongly does ${name} show that emotion?`, INTENSITY);
  }
  return q;
}
