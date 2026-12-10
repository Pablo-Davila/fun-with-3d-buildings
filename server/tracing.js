/*
 * Langfuse tracing: one trace per page drawn, from its text to how it played. On only when LANGFUSE_PUBLIC_KEY and
 * LANGFUSE_SECRET_KEY are set; LANGFUSE_BASE_URL picks the region.
 *
 *   page N                  its text → how it ended, and the steps
 *   ├ expand into steps     the request, and the LLM call in it
 *   └ step N                its sentence → its plan and action, and how it played
 *     └ scene               the request, and the Jev and LLM calls in it
 *
 * The browser knows when a page and a step begin and end, so it picks their ids (client/app/trace.js). It sends them
 * with each request (a W3C `traceparent` header), and once over, the span itself (`record`).
 */
import { propagateAttributes, startActiveObservation, startObservation } from '@langfuse/tracing';

let ready, // resolves to the span processor, or null when tracing is off
  given = null; // the ids of the span being recorded

// Started on first use, after the server has read .env.
function start() {
  ready ??= (async () => {
    if (!process.env.LANGFUSE_PUBLIC_KEY || !process.env.LANGFUSE_SECRET_KEY) return null;
    const [{ LangfuseSpanProcessor }, { NodeTracerProvider, RandomIdGenerator }] = await Promise.all([
      import('@langfuse/otel'),
      import('@opentelemetry/sdk-trace-node'),
    ]);
    const processor = new LangfuseSpanProcessor({
        exportMode: 'immediate',
        environment: process.env.LANGFUSE_TRACING_ENVIRONMENT ?? process.env.VERCEL_ENV ?? 'local',
        release: process.env.VERCEL_GIT_COMMIT_SHA,
      }),
      random = new RandomIdGenerator();
    // Registered globally, so LLM calls nest under the request they are made in.
    new NodeTracerProvider({
      spanProcessors: [processor],
      idGenerator: {
        generateTraceId: () => given?.trace ?? random.generateTraceId(),
        generateSpanId: () => given?.span ?? random.generateSpanId(),
      },
    }).register();
    return processor;
  })();
  return ready;
}

const TRACE = /^(?!0+$)[0-9a-f]{32}$/,
  SPAN = /^(?!0+$)[0-9a-f]{16}$/;
const inside = (traceId, spanId) => ({ traceId, spanId, traceFlags: 1, isRemote: true });

// The span a request was made in, from its `traceparent` header; undefined without one.
export function parentOf(header) {
  const [, trace, span] = header?.split('-') ?? [];
  return TRACE.test(trace) && SPAN.test(span) ? inside(trace, span) : undefined;
}

// Runs one API request as a span, inside `parent` if given, else as its own trace. `run` resolves to [status, body].
export async function traced(name, input, run, parent) {
  if (!(await start())) return run();
  return startActiveObservation(
    name,
    async span => {
      span.update({ input });
      const result = await run(),
        [status, body] = result;
      span.update({
        output: body,
        metadata: { status },
        ...(status >= 400 && { level: 'ERROR', statusMessage: body?.error }),
      });
      return result;
    },
    { parentSpanContext: parent },
  );
}

/*
 * A page or step the browser has finished: { trace, span, parent (none for a page), name, start, end (ms since 1970),
 * input, output, metadata, error, cancelled, session }. Resolves to [status, body].
 */
export async function record({ trace, span, parent, name, start: from, end, session, ...about }) {
  const valid =
    TRACE.test(trace) &&
    SPAN.test(span) &&
    (parent === undefined || SPAN.test(parent)) &&
    typeof name === 'string' &&
    [from, end].every(time => typeof time === 'number' && Number.isFinite(new Date(time).getTime())) &&
    from <= end;
  if (!valid) return [400, { error: 'Invalid trace.' }];
  if (!(await start())) return [200, { traced: false }];
  const { input, output, metadata, error, cancelled } = about;
  propagateAttributes({ ...(typeof session === 'string' && { sessionId: session.slice(0, 200) }) }, () => {
    given = { trace, span };
    try {
      startObservation(
        name.slice(0, 200),
        {
          input,
          output,
          metadata,
          ...(error && { level: 'ERROR', statusMessage: String(error) }),
          ...(cancelled && { level: 'WARNING', statusMessage: 'Cancelled' }),
        },
        { startTime: new Date(from), parentSpanContext: parent && inside(trace, parent) },
      ).end(new Date(end));
    } finally {
      given = null;
    }
  });
  return [200, { traced: true }];
}

const OFF = { update() {} };

// One LLM call, recorded as a generation. `call` receives it to record output and usage.
export async function llmCall(name, attributes, call) {
  if (!(await start())) return call(OFF);
  const generation = startObservation(name, attributes, { asType: 'generation' });
  try {
    return await call(generation);
  } catch (error) {
    generation.update({ level: 'ERROR', statusMessage: error.message });
    throw error;
  } finally {
    generation.end();
  }
}

let warned = false;

// Sends any spans left, which serverless functions must do before they freeze. An upload error is logged once
// and never fails a request.
export async function flush() {
  try {
    await (await start())?.forceFlush();
  } catch (error) {
    if (!warned) console.warn('Langfuse: could not send traces:', error.message);
    warned = true;
  }
}
