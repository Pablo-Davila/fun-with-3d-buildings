// POST /api/transcribe on Vercel; server/index.js serves the same route locally.
import { transcribe, MAX_AUDIO_BYTES } from '../server/transcribe.js';

const json = (status, data) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function POST(req) {
  try {
    if (Number(req.headers.get('content-length')) > MAX_AUDIO_BYTES) return json(413, { error: 'Recording too long.' });
    return json(...await transcribe(Buffer.from(await req.arrayBuffer()), req.headers.get('content-type')));
  } catch {
    return json(502, { error: 'Could not transcribe. Check the connection and try again.' });
  }
}
