import { llmCall } from './tracing.js';

const ERRORS = {
  401: 'Check the TypeSafe key in .env.',
  402: 'Check your TypeSafe credit balance.',
  403: 'Check TypeSafe key permissions and model access.',
  429: 'TypeSafe rate limit reached. Try again shortly.',
  529: 'Jev is overloaded. Try again shortly.',
};

function valid(question, answer) {
  if (question.type === 'choice') return Object.hasOwn(question.criteria, answer?.choice);
  if (question.type === 'score')
    return Number.isFinite(answer?.score) && answer.score >= 0 && answer.score <= question.criteria.length - 1;
  if (question.type === 'noul') return Number.isFinite(answer?.noul) && answer.noul >= 0 && answer.noul <= 1;
  return false;
}

// One Jev request, traced under `name`. Resolves to [status, body]; body is { answers, tokens, ms, model } on success.
export function askJev(state, questions, key, request, name = 'jev') {
  return llmCall(name, { model: 'jev-latest', input: { state, questions } }, async generation => {
    const fail = error => {
      generation.update({ level: 'ERROR', statusMessage: error });
      return [502, { error }];
    };
    const started = performance.now();
    const response = await request('https://api.typesafe.ai/v1/systemone', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ model: 'jev-latest', state, questions }),
    });
    if (!response.ok) return fail(ERRORS[response.status] || `Jev returned HTTP ${response.status}.`);
    const { answers, usage, model } = await response.json();
    generation.update({ output: answers, usageDetails: { input: usage?.input_tokens ?? 0 } });
    for (const [name, question] of Object.entries(questions))
      if (!valid(question, answers?.[name])) return fail('Jev returned an incomplete answer for ' + name);
    return [200, { answers, tokens: usage?.input_tokens ?? 0, ms: Math.round(performance.now() - started), model }];
  });
}
