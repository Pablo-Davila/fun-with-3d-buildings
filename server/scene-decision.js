import { subjects, byId } from '../shared/catalog/index.js';
import { STATE_TASK, PAGE_CHARS, storyContext, withRoles, isCharacter, nameWords, characterQuestions, assignRoles, recentPages, sceneQuestions, samePlaceQuestion, categoryQuestions, castQuestions, detailQuestions, workQuestions, placementQuestions, placeQuestions, mainQuestion } from '../shared/questions.js';
import { selectSubjects, chooseSetting, wantedCategories, pickUnstated } from '../shared/interpret.js';
import { askJev } from './jev.js';
import { pageUntil } from '../shared/beats.js';

const details = (ids, options) => Object.assign({}, ...ids.map(id => detailQuestions(byId.get(id), options)));

/*
 * page: the text of the page being drawn. story: the earlier pages, oldest
 * first, sent to Jev as context. active: subject ids on stage in the browser.
 * setting: the place shown in the browser (null for none).
 * moment (optional): the part of the page this scene shows, when the page is drawn as several
 * moments (shared/beats.js); follows: true for every moment after the page's first. Jev reads the
 * page only up to the end of the moment, so what happens later can't appear in it.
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
  const { page = input?.draft, story = [], active = [], setting = null, built = true, work = false, moment = null, follows = false, roles: given = {} } = input ?? {};
  if (typeof page !== 'string' || !page.trim() || page.length > PAGE_CHARS) return [400, { error: `Enter 1–${PAGE_CHARS.toLocaleString('en')} characters.` }];
  if (moment != null && (typeof moment !== 'string' || !moment.trim() || moment.length > page.length)) return [400, { error: 'Invalid moment.' }];
  if (!Array.isArray(story) || !story.every(p => typeof p === 'string' && p.length <= PAGE_CHARS)) return [400, { error: 'Invalid story pages.' }];
  if (!key) return [503, { error: 'Add TYPESAFE_API_KEY to .env to enable live scenes.' }];
  const onStage = (Array.isArray(active) ? active : []).filter(id => subjects.some(s => s.id === id));
  const context = storyContext(story.map(p => p.trim()).filter(Boolean));
  // Who each character model on stage plays, carried over from the moment or page before.
  const roles = Object.fromEntries(Object.entries(given && typeof given === 'object' ? given : {})
    .filter(([id, word]) => onStage.includes(id) && isCharacter(id) && typeof word === 'string' && /^\p{L}[\p{L}'’-]{0,29}$/u.test(word)));
  const state = { task: STATE_TASK, ...(context && { story: context }), page: moment ? pageUntil(page, moment) : page, ...(moment && { moment }) };
  const calls = [];
  const ask = async questions => {
    const result = await askJev(state, questions, key, request);
    if (result[0] === 200) calls.push({ questions: Object.keys(questions).length, tokens: result[1].tokens, ms: result[1].ms });
    return result;
  };
  const shown = [...new Set(onStage.map(id => byId.get(id).category))];
  const first = await ask(withRoles(roles, () => ({ ...sceneQuestions(), ...(moment && follows === true ? samePlaceQuestion(true) : context && samePlaceQuestion()), ...categoryQuestions(), ...castQuestions(shown), ...details(onStage, {work: work === true, cast: onStage}), ...mainQuestion(onStage) })));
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
  let arriving = cast.filter(id => !onStage.includes(id));
  // With two or more characters of one kind (people, or animals), "the girl" could be any of them,
  // so Jev names who every character plays before their questions are asked (questions.js
  // characterQuestions). Roles are asked afresh each time; one on stage whose role changed, or
  // who had none, is asked its questions again with it.
  const kind = id => byId.get(id).category.split('/')[0];
  const characters = cast.filter(isCharacter);
  if (characters.some(id => characters.some(other => other !== id && kind(other) === kind(id)))) {
    const words = nameWords([state.page, ...recentPages(story.map(p => p.trim()).filter(Boolean)).reverse()]);
    const questions = characterQuestions(characters, words, roles);
    const named = Object.keys(questions).length ? await ask(questions) : [200, { answers: {} }];
    if (named[0] !== 200) return named;
    Object.assign(answers, named[1].answers);
    const fresh = assignRoles(characters, named[1].answers);
    const changed = onStage.filter(id => fresh[id] && fresh[id] !== roles[id]);
    for (const id of Object.keys(roles)) delete roles[id];
    Object.assign(roles, fresh);
    arriving = [...new Set([...arriving, ...changed])];
  }
  if (arriving.length) {
    // A new arrival may be the main subject, so the choice is asked again over the whole cast.
    // Interaction targets and placements are chosen among the whole cast, so those already
    // on stage are asked again (the first answers could not name the arrivals).
    const third = await ask(withRoles(roles, () => {
      const retarget = Object.assign({}, ...onStage.filter(id => !arriving.includes(id)).map(id => ({ ...(work === true && workQuestions(byId.get(id), cast)), ...placementQuestions(byId.get(id), cast) })));
      return { ...details(arriving, {work: work === true, cast}), ...retarget, ...mainQuestion(cast) };
    }));
    if (third[0] !== 200) return third;
    Object.assign(answers, third[1].answers);
  }
  return [200, { answers, roles: Object.fromEntries(cast.filter(id => roles[id]).map(id => [id, roles[id]])), model: first[1].model, calls, inputTokens: calls.reduce((sum, call) => sum + call.tokens, 0) }];
}
