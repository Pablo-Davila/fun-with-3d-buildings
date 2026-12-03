// Hosted version of the /api routes in server/index.js. Static files come from dist/.
import { decideScene } from '../../server/scene-decision.js';

const json = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export default async (req) => {
  const { pathname } = new URL(req.url);
  const key = process.env.TYPESAFE_API_KEY;
  try {
    if (pathname === '/api/status' && req.method === 'GET') return json(200, { configured: Boolean(key), workPlanner: 2 });
    if (pathname === '/api/scene' && req.method === 'POST') {
      if (req.headers.get('content-type')?.split(';')[0] !== 'application/json') return json(415, { error: 'Expected JSON.' });
      const text = await req.text();
      if (text.length > 12000) return json(413, { error: 'Description too long.' });
      let body;
      try { body = JSON.parse(text); } catch { return json(400, { error: 'Invalid JSON.' }); }
      return json(...await decideScene(body ?? {}, key));
    }
    return json(404, { error: 'Not found.' });
  } catch {
    return json(502, { error: 'Could not complete the request. Check the connection and try again.' });
  }
};

export const config = { path: '/api/*' };
