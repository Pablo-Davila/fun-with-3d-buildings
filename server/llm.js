// Requests to the language model that splits pages into steps (expand-page.js) and counts the cast
// (count-cast.js): NVIDIA's free Nemotron endpoint by default, or any OpenAI-compatible one.
import { llmCall } from './tracing.js';

const DEFAULT_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const DEFAULT_MODEL = 'nvidia/nemotron-3.5-lightning-30b-a3b';

// Waits (ms) before asking again when there are too many requests (HTTP 429), as NVIDIA's free endpoint limits them.
const BUSY = 429,
  WAITS = [1500, 4000, 8000];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export const llmKey = () => process.env.EXPANSION_API_KEY;

/*
 * One request, asked again while the endpoint is busy, as long as `timeout` allows. Traced under `name`. Resolves to
 * { text, model, ms, tokens (input) }; throws an Error starting with `who` when it
 * fails or the reply is cut short.
 */
export function askLlm(name, messages, { who, key, request = fetch, maxTokens, timeout, waits = WAITS }) {
  const model = process.env.EXPANSION_MODEL || DEFAULT_MODEL;
  return llmCall(name, { model, input: messages }, async generation => {
    const started = performance.now();
    const options = {
      method: 'POST',
      signal: AbortSignal.timeout(timeout),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      // Thinking off, for speed.
      body: JSON.stringify({
        model,
        messages,
        temperature: 0,
        max_completion_tokens: maxTokens,
        stream: false,
        chat_template_kwargs: { enable_thinking: false },
      }),
    };
    const send = () =>
      request(process.env.EXPANSION_URL || DEFAULT_URL, options).catch(error => {
        throw Error(error.name === 'TimeoutError' ? `${who} timed out.` : error.message);
      });
    let response = await send();
    for (const wait of waits) {
      if (response.status !== BUSY || performance.now() - started + wait > timeout) break;
      await pause(wait);
      response = await send();
    }
    if (response.status === BUSY) throw Error(`${who} is busy (too many requests). Try again in a minute.`);
    if (!response.ok) throw Error(`${who} returned HTTP ${response.status}.`);
    const result = await response.json(),
      tokens = result.usage?.prompt_tokens ?? 0;
    const choice = result.choices?.[0],
      text = choice?.message?.content?.trim();
    generation.update({
      output: text,
      usageDetails: { input: tokens, output: result.usage?.completion_tokens ?? 0 },
    });
    if (choice?.finish_reason !== 'stop' || !text) throw Error(`${who} returned incomplete or oversized text.`);
    return { text, model, tokens, ms: Math.round(performance.now() - started) };
  });
}
