import { interpret, activeIds } from '../../shared/interpret.js';
import { gradeJevFields } from './scene-oracle.js';

// Sends Jev only the text and the ids seen so far; the expected answers are used afterwards, for comparison.
export async function evaluateJevScene(c, { request = fetch, isCurrent = () => true, onBeat = () => {} } = {}) {
  let previous = { active: new Set(), setting: null };
  const results = [];
  for (let n = 0; n < c.beats.length; n++) {
    if (!isCurrent()) return { status: 'cancelled', results };
    const b = c.beats[n],
      draft = c.beats
        .slice(0, n + 1)
        .map(b => b.text)
        .join(' ');
    const response = await request('/api/scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft, active: [...previous.active], work: true }),
    });
    const body = await response.json();
    if (!isCurrent()) return { status: 'cancelled', results };
    if (!response.ok) throw Error(body.error ?? 'Jev request failed');
    const scene = interpret(body.answers, previous);
    previous = { active: activeIds(scene), setting: scene.setting };
    const result = {
      beatId: b.id,
      ...gradeJevFields(c, b, scene, body.answers),
      model: body.model,
      calls: body.calls?.length ?? null,
    };
    results.push(result);
    onBeat(result);
  }
  return {
    status: results.some(r => r.status === 'fail')
      ? 'fail'
      : results.some(r => r.status === 'partial')
        ? 'partial'
        : 'pass',
    results,
    scope: 'Jev field comparison only. No scene was executed and full interaction success is unmeasured.',
  };
}
