// POST /api/scene on Vercel; server/index.js serves the same route locally.
import { decideScene } from '../server/scene-decision.js';

const json = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req) {
  try {
    if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return json(415, { error: 'Expected JSON.' });
    const text = await req.text();
    if (text.length > 64000) return json(413, { error: 'Story too long.' });
    let body;
    try { body = JSON.parse(text); } catch { return json(400, { error: 'Invalid JSON.' }); }
    return json(...await decideScene(body ?? {}, { typesafe: process.env.TYPESAFE_API_KEY, openai: process.env.OPENAI_KEY }));
  } catch {
    return json(502, { error: 'Could not complete the request. Check the connection and try again.' });
  }
}
