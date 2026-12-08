// POST /api/expand on Vercel; server/index.js serves the same route locally.
import { expandPage } from '../server/expand-page.js';

const json = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req) {
  try {
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return json(415, { error: 'Expected JSON.' });
    const text = await req.text();
    if (text.length > 64000) return json(413, { error: 'Story too long.' });
    let body;
    try { body = JSON.parse(text); } catch { return json(400, { error: 'Invalid JSON.' }); }
    // Without an expansion key the page is drawn as written, in one step.
    if (!process.env.EXPANSION_API_KEY && !process.env.TINKER_API_KEY) {
      if (typeof body?.page !== 'string' || !body.page.trim()) return json(400, { error: 'Enter a valid story page.' });
      return json(200, { input: body.page, output: body.page });
    }
    // Only /tmp is writable on Vercel.
    try { return json(200, await expandPage(body ?? {}, { logFile: new URL('file:///tmp/logs/expansions.jsonl') })); }
    catch (error) { return json(error.status ?? 502, { error: error.message }); }
  } catch {
    return json(502, { error: 'Could not complete the request. Check the connection and try again.' });
  }
}
