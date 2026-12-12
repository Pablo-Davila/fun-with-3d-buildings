// Local server: the API (server/api.js) and the app's static files, on 127.0.0.1:4173 (PORT to change).
import http from 'node:http';
import { Readable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { join, normalize, sep } from 'node:path';
import { handle } from './api.js';
import { VENDOR } from './vendor.js';

const root = fileURLToPath(new URL('../', import.meta.url));

// Keys and settings in .env (gitignored) override the shell's, so this project's keys win.
try {
  Object.assign(process.env, parseEnv(await readFile(join(root, '.env'), 'utf8')));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

// URL paths mirror the repository layout, so the client also works from a static host.
const PAGES = {
  '/': 'client/landing/index.html',
  '/demo': 'client/index.html',
  '/how-it-works': 'client/how-it-works/index.html',
  '/related-work': 'client/related-work/index.html',
  '/labs': 'labs/index.html',
  '/credits': 'assets/CREDITS.md',
};
const FOLDERS = { '/client/': 'client/', '/shared/': 'shared/', '/labs/': 'labs/', '/assets/': 'assets/', ...VENDOR };
const TYPES = {
  html: 'text/html',
  js: 'text/javascript',
  mjs: 'text/javascript',
  css: 'text/css',
  wasm: 'application/wasm',
  md: 'text/plain; charset=utf-8',
  jpg: 'image/jpeg',
  png: 'image/png',
  bin: 'application/octet-stream',
  glb: 'model/gltf-binary',
  spz: 'application/octet-stream',
};

// The file a URL path names, or null for one outside the served folders.
function resolve(pathname) {
  if (PAGES[pathname]) return join(root, PAGES[pathname]);
  const prefix = Object.keys(FOLDERS).find(p => pathname.startsWith(p));
  if (!prefix) return null;
  const base = join(root, FOLDERS[prefix]);
  const file = normalize(join(base, decodeURIComponent(pathname.slice(prefix.length))));
  return file.startsWith(base.endsWith(sep) ? base : base + sep) && TYPES[file.split('.').pop()] ? file : null;
}

const toRequest = req =>
  new Request(new URL(req.url, 'http://localhost'), {
    method: req.method,
    headers: req.headers,
    ...(req.method !== 'GET' && req.method !== 'HEAD' && { body: Readable.toWeb(req), duplex: 'half' }),
  });

async function send(res, response) {
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}

const server = http.createServer(async (req, res) => {
  const response = await handle(toRequest(req));
  if (response) return send(res, response);
  const file = req.method === 'GET' && resolve(new URL(req.url, 'http://localhost').pathname);
  const content = file && (await readFile(file).catch(() => null));
  if (!content) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()], 'Cache-Control': 'no-cache' }).end(content);
});
server.listen(Number(process.env.PORT || 4173), '127.0.0.1', () =>
  console.log('Storytelling with Jev running on http://127.0.0.1:' + server.address().port),
);
