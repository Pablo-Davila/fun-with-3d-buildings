// Builds dist/ for a static host (vercel.json): the app's folders, the landing page at / (the storybook is at /demo,
// a rewrite), and the vendor files
// the pages load, with licences. Those are found by following imports through the import maps, plus any
// '/vendor/…' path in the code (one ending in '/' copies the folder). An import that doesn't resolve fails
// the build.
import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VENDOR } from '../server/vendor.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const dist = join(root, 'dist');
// Not served: read only by scripts/asset-docs.js (the site serves CREDITS.md), or run in Node only.
const skip = new Set(
  ['assets/credits.json', 'labs/scripts', 'labs/test', 'labs/README.md'].map(path => join(root, path)),
);

await rm(dist, { recursive: true, force: true });
for (const folder of ['client', 'shared', 'labs', 'assets'])
  await cp(join(root, folder), join(dist, folder), { recursive: true, filter: src => !skip.has(src) });
await cp(join(root, 'client/landing/index.html'), join(dist, 'index.html'));

const filesIn = async dir =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter(e => e.isFile())
    .map(e => join(e.parentPath, e.name));
const urlOf = file => '/' + relative(root, file).split(sep).join('/');
const vendorPrefix = url => Object.keys(VENDOR).find(prefix => url.startsWith(prefix));
const sourceOf = url =>
  vendorPrefix(url) ? join(root, VENDOR[vendorPrefix(url)], url.slice(vendorPrefix(url).length)) : join(root, url);
const exists = path =>
  stat(path).then(
    () => true,
    () => false,
  );

const app = (await Promise.all(['client', 'shared', 'labs'].map(folder => filesIn(join(root, folder)))))
  .flat()
  .filter(file => ![...skip].some(path => file.startsWith(path)));

const IMPORT_MAP = /<script type="importmap">([\s\S]*?)<\/script>/;
// The pages' import maps, merged; pages that share a specifier must agree on it.
const imports = {};
for (const page of app.filter(f => f.endsWith('.html'))) {
  const map = (await readFile(page, 'utf8')).match(IMPORT_MAP);
  for (const [spec, target] of Object.entries(map ? JSON.parse(map[1]).imports : {})) {
    if (imports[spec] && imports[spec] !== target)
      throw new Error(`${urlOf(page)} maps '${spec}' to ${target}, another page to ${imports[spec]}`);
    imports[spec] = target;
  }
}
function resolve(spec, from) {
  if (/^[a-z][\w+.-]*:/i.test(spec)) return null; // a full URL (https:, data:): not a file of ours
  if (/^\.{0,2}\//.test(spec)) return new URL(spec, 'file://' + from).pathname;
  if (imports[spec]) return imports[spec];
  const prefix = Object.keys(imports)
    .filter(key => key.endsWith('/') && spec.startsWith(key))
    .sort((a, b) => b.length - a.length)[0];
  if (prefix) return imports[prefix] + spec.slice(prefix.length);
  throw new Error(`${from}: no import map entry for '${spec}'`);
}

// Static and literal dynamic imports, in source or minified code.
const IMPORT = /(?:^|[^\w$.'"])(?:(?:import|export)\s*(?:[\w$*{}\s,]*?from\s*)?|import\s*\(\s*)(['"])([^'"\n]+)\1/g;
const VENDOR_PATH = /['"(](\/vendor\/[^'"()\s]+)/g;
const scripts = (text, path) =>
  path.endsWith('.html')
    ? [...text.matchAll(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n')
    : text;

const reached = new Set();
const queue = [];
const reach = (url, from) => {
  if (url && !reached.has(url)) {
    reached.add(url);
    queue.push([url, from]);
  }
};
for (const file of app) {
  const text = await readFile(file, 'utf8');
  const url = urlOf(file);
  if (/\.(js|mjs|html)$/.test(file))
    for (const m of scripts(text, file).matchAll(IMPORT)) reach(resolve(m[2], url), url);
  for (const m of text.replace(IMPORT_MAP, '').matchAll(VENDOR_PATH)) reach(m[1], url);
}

const packages = new Set();
while (queue.length) {
  const [url, from] = queue.pop();
  const source = sourceOf(url);
  if (!(await exists(source))) throw new Error(`${from}: ${url} not found (${relative(root, source)})`);
  if (!vendorPrefix(url)) continue; // the app's own files are copied and scanned above
  packages.add(vendorPrefix(url));
  await mkdir(dirname(join(dist, url)), { recursive: true });
  await cp(source, join(dist, url), { recursive: true });
  if (/\.m?js$/.test(url))
    for (const m of (await readFile(source, 'utf8')).matchAll(IMPORT)) reach(resolve(m[2], url), url);
}

// Each package's licence, from its root (the folder served may be its dist/).
for (const prefix of packages) {
  const packageRoot = join(root, VENDOR[prefix].match(/^node_modules\/(@[^/]+\/)?[^/]+\//)[0]);
  for (const name of await readdir(packageRoot))
    if (/^licen[cs]e/i.test(name)) await cp(join(packageRoot, name), join(dist, prefix, name));
}

let bytes = 0,
  count = 0;
for (const file of await filesIn(dist)) {
  bytes += (await stat(file)).size;
  count++;
}
console.log(
  `dist: ${count} files, ${(bytes / 2 ** 20).toFixed(1)} MiB (${[...reached].filter(vendorPrefix).length} vendor paths from ${packages.size} packages)`,
);
