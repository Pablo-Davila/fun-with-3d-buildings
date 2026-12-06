import { subjects, byId } from '../shared/catalog/index.js';
import { STATE_TASK, PAGE_CHARS, storyContext, sceneQuestions, samePlaceQuestion, categoryQuestions, castQuestions, detailQuestions, workQuestions, placementQuestions, placeQuestions, mainQuestion } from '../shared/questions.js';
import { selectSubjects, chooseSetting, wantedCategories, pickUnstated } from '../shared/interpret.js';
import { askJev } from './jev.js';
import { describeScene } from './describe.js';

const details = (ids, options) => Object.assign({}, ...ids.map(id => detailQuestions(byId.get(id), options)));

/*
 * page: the text of the page being drawn. story: the earlier pages, oldest
 * first, sent to Jev as context. active: subject ids on stage in the browser.
 * setting: the place shown in the browser (null for none).
 * key: the TypeSafe key, or { typesafe, openai }; with an OpenAI key, a fast model first writes
 *    scene notes for the page (server/describe.js), which Jev reads beside it.
 * 1. The scene questions, whether the page is about anything of each catalog category, the
 *    model questions of the categories already on stage, and the details of the subjects on
 *    stage (and which of them is the main one): steady typing costs this one round trip.
 * 2. The model questions of the other categories the page may be about, and what a newly
 *    chosen place is built from (how its land lies).
 * 3. The details of subjects newly cast.
 */
export async function decideScene(input = {}, key, request = fetch, legacyRequest = fetch, legacyOptions = {}) {
  // Compatibility for the original interaction labs; normal story pages use the object API.
  if (typeof input === 'string') {
    input = { page: input, active: key, work: legacyOptions.work === true };
    key = request; request = legacyRequest;
  }
  const { page = input?.draft, story = [], active = [], setting = null, built = true, work = false } = input ?? {};
  if (typeof page !== 'string' || !page.trim() || page.length > PAGE_CHARS) return [400, { error: `Enter 1–${PAGE_CHARS.toLocaleString('en')} characters.` }];
  if (!Array.isArray(story) || !story.every(p => typeof p === 'string' && p.length <= PAGE_CHARS)) return [400, { error: 'Invalid story pages.' }];
  const keys = typeof key === 'object' && key ? key : { typesafe: key };
  if (!keys.typesafe) return [503, { error: 'Add TYPESAFE_API_KEY to .env to enable live scenes.' }];
  const onStage = (Array.isArray(active) ? active : []).filter(id => subjects.some(s => s.id === id));
  const context = storyContext(story.map(p => p.trim()).filter(Boolean));
  const notes = await describeScene({ page, story }, keys.openai, request);
  const state = { task: STATE_TASK, ...(context && { story: context }), page, ...(notes && { scene: notes.text }) };
  const calls = [];
  const ask = async questions => {
    const result = await askJev(state, questions, keys.typesafe, request);
    if (result[0] === 200) calls.push({ questions: Object.keys(questions).length, tokens: result[1].tokens, ms: result[1].ms });
    return result;
  };
  const shown = [...new Set(onStage.map(id => byId.get(id).category))];
  const first = await ask({ ...sceneQuestions(), ...(context && samePlaceQuestion()), ...categoryQuestions(), ...castQuestions(shown), ...details(onStage, {work: work === true, cast: onStage}), ...mainQuestion(onStage) });
  if (first[0] !== 200) return first;
  const answers = { ...first[1].answers, ...pickUnstated(first[1].answers, new Set(onStage)) };
  const place = chooseSetting(answers, typeof setting === 'string' ? setting : null);
  // A new place is built; so is one not built yet.
  const build = place && (place !== setting || !built) ? placeQuestions(place) : {};
  const wanted = wantedCategories(answers).filter(category => !shown.includes(category));
  if (wanted.length || Object.keys(build).length) {
    const second = await ask({ ...castQuestions(wanted), ...build });
    if (second[0] !== 200) return second;
    Object.assign(answers, second[1].answers);
  }
  const cast = [...selectSubjects(answers, new Set(onStage))];
  const arriving = cast.filter(id => !onStage.includes(id));
  if (arriving.length) {
    // A new arrival may be the main subject, so the choice is asked again over the whole cast.
    // Interaction targets and placements are chosen among the whole cast, so those already
    // on stage are asked again (the first answers could not name the arrivals).
    const retarget = Object.assign({}, ...onStage.map(id => ({ ...(work === true && workQuestions(byId.get(id), cast)), ...placementQuestions(byId.get(id), cast) })));
    const third = await ask({ ...details(arriving, {work: work === true, cast}), ...retarget, ...mainQuestion(cast) });
    if (third[0] !== 200) return third;
    Object.assign(answers, third[1].answers);
  }
  return [200, { answers, model: first[1].model, calls, inputTokens: calls.reduce((sum, call) => sum + call.tokens, 0),
    ...(notes && { notes: { text: notes.text, model: notes.model, ms: notes.ms } }) }];
}
