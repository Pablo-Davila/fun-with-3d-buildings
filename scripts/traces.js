// Reads the Langfuse traces of pages drawn (server/tracing.js), for debugging without spending Jev credit.
//   npm run traces                     the latest pages drawn, newest first
//   npm run traces -- <trace>          one of them: its steps, what was decided and how it played
//   npm run traces -- <trace> <span>   all of one span, as JSON (input, output, metadata)
// A trace or span may be given by the start of its id. Looks back 14 days (DAYS=… to change).
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';

const env = await readFile(new URL('../.env', import.meta.url), 'utf8').then(parseEnv, () => ({}));
Object.assign(process.env, env);
const {
  LANGFUSE_PUBLIC_KEY: user,
  LANGFUSE_SECRET_KEY: secret,
  LANGFUSE_BASE_URL: base = 'https://cloud.langfuse.com',
  DAYS: days = 14,
} = process.env;
if (!user || !secret) {
  console.error('Add LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY to .env.');
  process.exit(1);
}

// Every span that matches, up to `most`, newest first.
async function spans(query, most = Infinity) {
  const found = [];
  let cursor;
  do {
    const url = new URL('/api/public/v2/observations', base);
    url.search = new URLSearchParams({
      fromStartTime: new Date(Date.now() - days * 864e5).toISOString(),
      limit: 50,
      ...query,
      ...(cursor && { cursor }),
    });
    const response = await fetch(url, {
      headers: { Authorization: 'Basic ' + Buffer.from(`${user}:${secret}`).toString('base64') },
    });
    if (!response.ok)
      throw Error(`Langfuse returned HTTP ${response.status}: ${(await response.text()).slice(0, 300)}`);
    const { data, meta } = await response.json();
    found.push(...data);
    cursor = meta?.cursor;
  } while (cursor && found.length < most);
  return found.slice(0, most);
}
const read = value => {
  try {
    return typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return value;
  }
};
const seconds = s => ((new Date(s.endTime) - new Date(s.startTime)) / 1000).toFixed(1) + ' s';
const problem = s => (s.level === 'DEFAULT' || !s.level ? '' : `  ${s.level}: ${s.statusMessage}`);

const isPage = JSON.stringify([{ type: 'string', column: 'name', operator: 'starts with', value: 'page ' }]);
const pages = async (fields, most) =>
  (await spans({ fields, filter: isPage }, most)).filter(s => /^page \d+$/.test(s.name));

function printStep(span, indent) {
  const { action, plan, played } = read(span.output) ?? {},
    { fps, fit } = read(span.metadata) ?? {};
  const say = text => console.log(indent + '    ' + text);
  say(`“${read(span.input)?.sentence}”`);
  if (plan) {
    const doing = p =>
      Object.entries(p.clips ?? {})
        .filter(([, weight]) => weight > 0.5)
        .map(([clip]) => clip);
    const links = p => [
      p.on && 'on ' + p.on,
      p.by && `${p.by.side} of ${p.by.target}`,
      p.interaction && `${p.interaction.kind} ${p.interaction.target}`,
      p.facing?.target && 'facing ' + p.facing.target,
    ];
    say(`place: ${plan.setting ?? 'none'}`);
    for (const p of plan.subjects)
      say(`${p.count} × ${p.id}: ${[...doing(p), ...links(p)].filter(Boolean).join(', ')}`);
  }
  if (action) say(`action: ${action.status} ${action.reason ?? JSON.stringify(action.intent ?? action.uses ?? {})}`);
  if (fit) say('fit: ' + JSON.stringify(fit));
  if (played)
    say(
      `played: ${played.status}${fps ? `, ${fps} fps` : ''}; held ${JSON.stringify(played.result?.world?.holding ?? {})}`,
    );
}

const [trace, span] = process.argv.slice(2);
if (!trace) {
  for (const page of await pages('core,basic,io', 25)) {
    const { outcome } = read(page.output) ?? {};
    console.log(
      `${page.traceId.slice(0, 8)}  ${page.startTime.slice(0, 16)}  ${page.environment}  ${page.name}  ${outcome}  ${seconds(page)}${problem(page)}\n    ${read(page.input)?.page}`,
    );
  }
} else {
  const id = trace.length === 32 ? trace : (await pages('core,basic')).find(p => p.traceId.startsWith(trace))?.traceId;
  if (!id) throw Error(`No page drawn in the last ${days} days has a trace starting with ${trace}.`);
  const all = await spans({ traceId: id, fields: 'core,basic,io,metadata,usage', expandMetadata: 'fit,log' });
  all.sort((a, b) => a.startTime.localeCompare(b.startTime));
  if (span) {
    const { input, output, metadata, ...about } = all.find(s => s.id.startsWith(span)) ?? {};
    console.log(
      JSON.stringify({ ...about, input: read(input), output: read(output), metadata: read(metadata) }, null, 2),
    );
  } else {
    const known = new Set(all.map(s => s.id));
    const print = (parent, indent) => {
      // A page still being drawn has sent no span of its own yet.
      for (const s of all.filter(s => (known.has(s.parentObservationId) ? s.parentObservationId : null) === parent)) {
        const tokens = Object.values(s.usageDetails ?? {}).length ? `  ${s.usageDetails.input} tokens in` : '';
        console.log(`${indent}${s.id.slice(0, 8)}  ${s.name}  ${seconds(s)}${tokens}${problem(s)}`);
        if (s.name.startsWith('page ')) console.log(`${indent}    ${read(s.input)?.page}`);
        if (s.name.startsWith('step ')) printStep(s, indent);
        print(s.id, indent + '  ');
      }
    };
    print(null, '');
  }
}
