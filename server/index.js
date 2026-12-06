import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { join, normalize, sep } from 'node:path';
import { decideScene } from './scene-decision.js';
import { VENDOR } from './vendor.js';

const root = fileURLToPath(new URL('../', import.meta.url));
// The TypeSafe key for Jev and the OpenAI key for scene notes, from the environment or .env.
async function keys() {
  let env = {};
  try { env = parseEnv(await readFile(join(root, '.env'), 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return { typesafe: process.env.TYPESAFE_API_KEY || env.TYPESAFE_API_KEY, openai: process.env.OPENAI_KEY || env.OPENAI_KEY };
}

// URL paths mirror the repository layout, so the client also works from a static host.
const pages = { '/': 'client/scene/index.html', '/credits': 'assets/CREDITS.md' };
const folders = { '/client/': 'client/', '/shared/': 'shared/', '/assets/': 'assets/', ...VENDOR };
const types = {
  html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', wasm: 'application/wasm', md: 'text/plain; charset=utf-8',
  jpg: 'image/jpeg', png: 'image/png', glb: 'model/gltf-binary', vrm: 'model/gltf-binary',
};
function resolve(pathname) {
  if (pages[pathname]) return join(root, pages[pathname]);
  const prefix = Object.keys(folders).find(p => pathname.startsWith(p));
  if (!prefix) return null;
  const base = join(root, folders[prefix]);
  const file = normalize(join(base, decodeURIComponent(pathname.slice(prefix.length))));
  return file.startsWith(base + (base.endsWith(sep) ? '' : sep)) && types[file.split('.').pop()] ? file : null;
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') return [415, { error: 'Expected JSON.' }];
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    if ((size += chunk.length) > 64000) return [413, { error: 'Story too long.' }];
    chunks.push(chunk);
  }
  try { return [200, JSON.parse(Buffer.concat(chunks).toString())]; }
  catch { return [400, { error: 'Invalid JSON.' }]; }
}

const server = http.createServer(async (req, res) => {
  const json = (status, data) => res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(data));
  try {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/status' && req.method === 'GET') return json(200, { configured: Boolean((await keys()).typesafe), workPlanner: 2 });
    if (pathname === '/api/scene' && req.method === 'POST') {
      const [status, body] = await readJson(req);
      if (status !== 200) return json(status, body);
      return json(...await decideScene(body ?? {}, await keys()));
    }
    const file = req.method === 'GET' && resolve(pathname);
    if (!file) return res.writeHead(404).end();
    const content = await readFile(file).catch(() => null);
    if (!content) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': types[file.split('.').pop()], 'Cache-Control': 'no-cache' }).end(content);
  } catch { json(502, { error: 'Could not complete the request. Check the connection and try again.' }); }
});
server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () => console.log('jev-and-3d running on http://127.0.0.1:' + server.address().port));
