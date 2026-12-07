// GET /api/status on Vercel; server/index.js serves the same route locally.
export function GET() {
  return Response.json({ configured: Boolean(process.env.TYPESAFE_API_KEY), workPlanner: 2, voice: Boolean(process.env.OPENAI_API_KEY) }, { headers: { 'Cache-Control': 'no-store' } });
}
