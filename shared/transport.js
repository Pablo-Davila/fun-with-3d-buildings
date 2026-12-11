import { byId } from './catalog/index.js';
const actions = new Set(['mount', 'ride', 'dismount']);
/*
 * A step whose interaction has nothing on stage to be done to: the page names something with no model (a pear, a
 * boat). It plays without the interaction, and the reader is told what is missing (client/app/app.js).
 */
export const missingTarget = () => ({ status: 'none', missing: true, reason: 'What it is done to has no model yet.' });
export const isTransport = work => work?.status === 'control' && actions.has(work.intent?.action);
export function compileTransport(scene, answers, people) {
  const riders = people.filter(p => actions.has(answers[p.id + '.work']?.choice));
  if (!riders.length) return null;
  const action = answers[riders[0].id + '.work'].choice;
  const targetId = answers[riders[0].id + '.work_target']?.choice;
  const target = scene.subjects.find(p => p.id === targetId),
    seats = byId.get(targetId)?.passengers?.seats;
  const blocked = reason => ({ status: 'blocked', reason });
  if (!target) return missingTarget();
  if (!seats?.length) return blocked('Mounting requires one catalog model with passenger seats.');
  if (
    riders.some(p => answers[p.id + '.work'].choice !== action || answers[p.id + '.work_target']?.choice !== targetId)
  )
    return blocked('Mount or dismount one shared carrier at a time.');
  const occupied = scene.subjects.filter(
    p => byId.get(p.id)?.actions === 'humanoid' && p.on === targetId && !riders.some(r => r.id === p.id),
  );
  if (action !== 'dismount' && occupied.length + riders.length > seats.length)
    return blocked('There are not enough passenger seats for these riders.');
  return { status: 'control', intent: { action, actorId: riders[0].id, actors: riders.map(p => p.id), targetId } };
}
export function applyTransport(scene, work) {
  if (!isTransport(work)) return scene;
  const { action, actors, targetId } = work.intent,
    carrier = byId.get(targetId),
    riders = new Set(actors);
  return {
    ...scene,
    subjects: scene.subjects.map(p => {
      if (riders.has(p.id)) {
        const posture = action === 'dismount' ? 'idle' : carrier.passengers.pose === 'straddle' ? 'sit' : 'idle';
        return {
          ...p,
          passenger: action !== 'dismount',
          on: action === 'dismount' ? undefined : targetId,
          by: undefined,
          interaction: undefined,
          travel: 0,
          clips: Object.fromEntries(Object.keys(p.clips ?? {}).map(k => [k, k === posture ? 1 : 0])),
        };
      }
      if (p.id === targetId && action === 'mount') return { ...p, by: undefined, interaction: undefined, travel: 0 };
      if (p.id === targetId && action === 'ride')
        return {
          ...p,
          by: undefined,
          interaction: undefined,
          travel: 1,
          ...(carrier.bob ? { afloat: 1 } : {}),
          ...(carrier.passengers.motion
            ? {
                clips: Object.fromEntries(
                  Object.keys(p.clips ?? {}).map(k => [k, k === carrier.passengers.motion ? 1 : 0]),
                ),
              }
            : {}),
        };
      return p;
    }),
  };
}
