import { subjects, byId } from '../shared/catalog/index.js';
import { STATE_TASK, sceneQuestions, presenceQuestions, detailQuestions } from '../shared/questions.js';
import { selectSubjects } from '../shared/interpret.js';
import { askJev } from './jev.js';

const details = (ids,options) => Object.assign({}, ...ids.map(id => detailQuestions(byId.get(id),options)));

/*
 * draft: the whole current text. active: subject ids on stage in the browser.
 * The first request asks the scene and presence questions plus the details of
 * subjects already on stage, so steady typing costs one round trip. Subjects
 * that newly qualify get their details in one follow-up request.
 */
export async function decideScene(draft, active, key, request = fetch, options = {}) {
  if (typeof draft !== 'string' || !draft.trim() || draft.length > 1500) return [400, { error: 'Enter 1–1,500 characters.' }];
  if (!key) return [503, { error: 'Add TYPESAFE_API_KEY to .env to enable live scenes.' }];
  const onStage = (Array.isArray(active) ? active : []).filter(id => subjects.some(s => s.id === id));
  const state = { text: draft, task: STATE_TASK };
  const calls = [];
  const ask = async questions => {
    const result = await askJev(state, questions, key, request);
    if (result[0] === 200) calls.push({ questions: Object.keys(questions).length, tokens: result[1].tokens, ms: result[1].ms });
    return result;
  };
  const first = await ask({ ...sceneQuestions(), ...presenceQuestions(), ...details(onStage,options) });
  if (first[0] !== 200) return first;
  const answers = { ...first[1].answers };
  const arriving = [...selectSubjects(answers, new Set(onStage))].filter(id => !onStage.includes(id));
  if (arriving.length) {
    const second = await ask(details(arriving,options));
    if (second[0] !== 200) return second;
    Object.assign(answers, second[1].answers);
  }
  return [200, { answers, model: first[1].model, calls, inputTokens: calls.reduce((sum, call) => sum + call.tokens, 0) }];
}
