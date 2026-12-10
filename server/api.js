// The API, shared by the local server (server/index.js) and Vercel's functions (api/*.js).
// Each route takes a web Request and resolves to a Response.
import { waitUntil } from '@vercel/functions';
import { decideScene } from './scene-decision.js';
import { expandPage } from './expand-page.js';
import { transcribe, MAX_AUDIO_BYTES } from './transcribe.js';
import { traced, record, parentOf, flush } from './tracing.js';

const MAX_JSON_BYTES = 64000,
  MAX_TRACE_BYTES = 512000;

const json = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

// Resolves to [status, body]: the parsed JSON, or an error.
async function readJson(request, limit = MAX_JSON_BYTES) {
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return [415, { error: 'Expected JSON.' }];
  const text = await request.text();
  if (text.length > limit) return [413, { error: 'Story too long.' }];
  try {
    return [200, JSON.parse(text) ?? {}];
  } catch {
    return [400, { error: 'Invalid JSON.' }];
  }
}

// A JSON route, traced in the page's Langfuse trace (server/tracing.js); `run(body)` resolves to [status, body].
function jsonRoute(name, run) {
  return async request => {
    const [status, body] = await readJson(request);
    if (status !== 200) return json(status, body);
    const result = await traced(name, body, () => run(body), parentOf(request.headers.get('traceparent')));
    waitUntil(flush());
    return json(...result);
  };
}

export const routes = {
  'GET /api/status': () =>
    json(200, { configured: Boolean(process.env.TYPESAFE_API_KEY), voice: Boolean(process.env.OPENAI_KEY) }),

  'POST /api/scene': jsonRoute('scene', body => decideScene(body, process.env.TYPESAFE_API_KEY)),

  'POST /api/expand': jsonRoute('expand into steps', body =>
    expandPage(body).then(
      result => [200, result],
      error => [error.status ?? 502, { error: error.message }],
    ),
  ),

  // A page or step the browser has finished.
  'POST /api/trace': async request => {
    const [status, body] = await readJson(request, MAX_TRACE_BYTES);
    if (status !== 200) return json(status, body);
    const result = await record(body);
    waitUntil(flush());
    return json(...result);
  },

  'POST /api/transcribe': async request => {
    if (Number(request.headers.get('content-length')) > MAX_AUDIO_BYTES)
      return json(413, { error: 'Recording too long.' });
    return json(...(await transcribe(Buffer.from(await request.arrayBuffer()), request.headers.get('content-type'))));
  },
};

// The route's response, or null when no route matches.
export async function handle(request) {
  const route = routes[`${request.method} ${new URL(request.url).pathname}`];
  if (!route) return null;
  try {
    return await route(request);
  } catch {
    return json(502, { error: 'Could not complete the request. Check the connection and try again.' });
  }
}
