import { byId, idleOf } from '../../shared/catalog/index.js';

/*
 * A group is one subject with several copies. When something is done by or to fewer of them than there are (feeding
 * one of twelve sheep, sitting on one of four chairs), those take part and the rest stay as they were: the stage
 * shows the group as two subjects, the ones singled out under the group's own id and the rest under `restOf(id)`,
 * for as long as everyone keeps their place.
 */
const REST = '~rest';
export const restOf = id => id + REST;
// The catalog model of a subject on stage. The rest of a group is the same model under its own id.
const rests = new Map();
export function modelOf(id) {
  if (!id.endsWith(REST)) return byId.get(id);
  if (!rests.has(id)) rests.set(id, { ...byId.get(id.slice(0, -REST.length)), id });
  return rests.get(id);
}
// Ground cover (`patch`) shows that many plants per one counted.
export const copiesOf = plan => plan.copies ?? plan.count * (byId.get(plan.id)?.patch ?? 1);

// How many copies of each subject a fitted action uses ({ id: copies }).
function usedBy(intent) {
  const used = {};
  if (!intent) return used;
  const { actorId, targetId, destination, pedestal, tool, seats = 1, companions = [] } = intent;
  for (const id of [destination, pedestal, tool]) if (id) used[id] = 1;
  if (targetId) used[targetId] = seats;
  for (const id of [actorId, ...companions.map(c => c.actorId)]) if (id) used[id] = (used[id] ?? 0) + 1;
  return used;
}

// What a subject is doing, and whom it is with. The rest keep their own of each until the group's changes.
const DOES = ['clips', 'gait', 'travel', 'pace', 'spin', 'rock', 'afloat'],
  WITH = ['on', 'by', 'interaction', 'passenger'];
const pick = (plan, keys) => Object.fromEntries(keys.map(key => [key, plan[key]]));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Standing by, doing nothing.
function idle(plan) {
  const rest = idleOf(byId.get(plan.id));
  return {
    ...pick(plan, DOES),
    travel: 0,
    ...(rest && {
      clips: Object.fromEntries(Object.keys(plan.clips ?? {}).map(name => [name, name === rest ? 1 : 0])),
    }),
  };
}

/*
 * Splits the groups of each plan shown. `split(subjects, { intent, held, keep })` returns its subjects with each group
 * some are singled out of as two. intent: the step's fitted action; held: the ids in someone's hand; keep: everyone
 * keeps their place, so a group already split stays so.
 */
export function createGroups() {
  let shown = new Map(), // the group plans last shown
    apart = new Map(); // the split groups: how many are singled out, and what the rest do and whom they are with
  return function split(subjects, { intent = null, held = [], keep = false } = {}) {
    const acting = usedBy(intent),
      // One is carried, rides, or has something resting on it.
      single = new Set([
        ...held,
        ...subjects.filter(p => p.passenger).map(p => p.id),
        ...subjects.filter(p => p.on && copiesOf(p) === 1).map(p => p.on),
      ]);
    const now = new Map();
    const result = subjects.flatMap(p => {
      const total = copiesOf(p),
        before = keep ? apart.get(p.id) : null,
        used = acting[p.id] ?? (single.has(p.id) ? 1 : before?.used);
      if (!used || used >= total) return [p];
      const old = keep ? shown.get(p.id) : null,
        // What the group is given now is meant for the one singled out.
        meant = acting[p.id] || p.passenger || held.includes(p.id);
      const own = (keys, fresh) => {
        const next = pick(p, keys),
          mine = before?.[keys[0]];
        if (meant) return { group: next, rest: mine?.rest ?? (old ? pick(old, keys) : fresh) };
        return mine && same(mine.group, next) ? mine : { group: next, rest: next };
      };
      const does = own(DOES, idle(p)),
        together = own(WITH, pick({}, WITH));
      now.set(p.id, { used, [DOES[0]]: does, [WITH[0]]: together });
      const { hold, ...rest } = p;
      return [
        { ...p, copies: used },
        { ...rest, ...does.rest, ...together.rest, id: restOf(p.id), copies: total - used },
      ];
    });
    shown = new Map(subjects.map(p => [p.id, p]));
    apart = now;
    return result;
  };
}
