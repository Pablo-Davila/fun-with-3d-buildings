import { subjects, byId } from '../shared/catalog/index.js';
import { STATE_TASK, PAGE_CHARS, storyContext, sceneQuestions, presenceQuestions, detailQuestions } from '../shared/questions.js';
import { selectSubjects } from '../shared/interpret.js';
import { askJev } from './jev.js';

const details = ids => Object.assign({}, ...ids.map(id => detailQuestions(byId.get(id))));

/*
 * page: the text of the page being drawn. story: the earlier pages, oldest
 * first, sent to Jev as context. active: subject ids on stage in the browser.
 * The first request asks the scene and presence questions plus the details of
 * subjects already on stage, so steady typing costs one round trip. Subjects
 * that newly qualify get their details in one follow-up request.
 */
export async function decideScene({ page, story = [], active = [] } = {}, key, request = fetch) {
  if (typeof page !== 'string' || !page.trim() || page.length > PAGE_CHARS) return [400, { error: `Enter 1–${PAGE_CHARS.toLocaleString('en')} characters.` }];
  if (!Array.isArray(story) || !story.every(p => typeof p === 'string' && p.length <= PAGE_CHARS)) return [400, { error: 'Invalid story pages.' }];
  if (!key) return [503, { error: 'Add TYPESAFE_API_KEY to .env to enable live scenes.' }];
  const onStage = (Array.isArray(active) ? active : []).filter(id => subjects.some(s => s.id === id));
  const context = storyContext(story.map(p => p.trim()).filter(Boolean));
  const state = { task: STATE_TASK, ...(context && { story: context }), page };
  const calls = [];
  const ask = async questions => {
    const result = await askJev(state, questions, key, request);
    if (result[0] === 200) calls.push({ questions: Object.keys(questions).length, tokens: result[1].tokens, ms: result[1].ms });
    return result;
  };
  const first = await ask({ ...sceneQuestions(), ...presenceQuestions(), ...details(onStage) });
  if (first[0] !== 200) return first;
  const answers = { ...first[1].answers };
  const arriving = [...selectSubjects(answers, new Set(onStage))].filter(id => !onStage.includes(id));
  if (arriving.length) {
    const second = await ask(details(arriving));
    if (second[0] !== 200) return second;
    Object.assign(answers, second[1].answers);
  }
  return [200, { answers, model: first[1].model, calls, inputTokens: calls.reduce((sum, call) => sum + call.tokens, 0) }];
}
