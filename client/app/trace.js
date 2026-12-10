/*
 * The Langfuse trace of a page as it is drawn (server/tracing.js): a span for the page, and one in it for each step.
 * Requests made in a span carry its `headers`, so the server's own spans go inside it. `end` sends the span. Tracing
 * never holds up or fails a page.
 */
const hex = bytes =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), b => b.toString(16).padStart(2, '0')).join('');

export function startSpan(name, { input, session, within, send = post } = {}) {
  const trace = within?.trace ?? hex(16),
    span = hex(8),
    start = Date.now();
  let open = true;
  return {
    trace,
    span,
    session: session ?? within?.session,
    headers: { traceparent: `00-${trace}-${span}-01` },
    step: (title, about) => startSpan(title, { ...about, within: { trace, span, session }, send }),
    // result: { output, metadata, error, cancelled }. Only the first counts.
    end(result = {}) {
      if (!open) return;
      open = false;
      const about = {
        trace,
        span,
        parent: within?.span,
        name,
        start,
        end: Date.now(),
        session: session ?? within?.session,
      };
      send({ ...about, input, ...result });
    },
  };
}

// keepalive: it is sent even as the tab closes.
function post(body) {
  const text = JSON.stringify(body);
  fetch('/api/trace', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: text,
    keepalive: text.length < 60000,
  }).catch(() => {});
}
