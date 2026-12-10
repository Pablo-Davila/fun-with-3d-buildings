// Langfuse tracing: one trace per API request, with its LLM and Jev calls inside. On only when
// LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set; LANGFUSE_BASE_URL picks the region.
import { startActiveObservation, startObservation } from '@langfuse/tracing';

let ready; // resolves to the span processor, or null when tracing is off

// Started on first use, after the server has read .env.
function start() {
  ready ??= (async () => {
    if (!process.env.LANGFUSE_PUBLIC_KEY || !process.env.LANGFUSE_SECRET_KEY) return null;
    const [{ LangfuseSpanProcessor }, { NodeTracerProvider }] = await Promise.all([
      import('@langfuse/otel'),
      import('@opentelemetry/sdk-trace-node'),
    ]);
    const processor = new LangfuseSpanProcessor({ exportMode: 'immediate' });
    // Registered globally, so LLM calls nest under the request they are made in.
    new NodeTracerProvider({ spanProcessors: [processor] }).register();
    return processor;
  })();
  return ready;
}

// Runs one API request as a trace.
export async function traced(name, input, run) {
  if (!(await start())) return run();
  return startActiveObservation(name, async span => {
    span.update({ input });
    const result = await run();
    span.update({ output: result });
    return result;
  });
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
