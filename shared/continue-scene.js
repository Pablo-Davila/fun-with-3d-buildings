/*
 * How one step of a page changes the scene: which of Jev's answers apply to this step, and the plan after it.
 * Used by the app (client/app/app.js), the server (server/scene-decision.js) and scripts/draw-page.js.
 */
import { byId } from './catalog/index.js';
import { circle } from './interpret.js';

const yes = answer => (answer?.noul ?? 0) >= 0.5;

// Whether the step moves to another place, or the author starts a new scene: the cast and layout are replaced.
export const sceneCut = answers => yes(answers['sequence.location']) || answers['sequence.scene']?.choice === 'cut';

/*
 * The scene after a step. What a subject is like and does is its own, and stays until Jev says the step changes
 * it. Which way it faces belongs to the moment, so it is taken from every step for everyone: what one does
 * moves where the others look. Those who move together do so as one: what changes one changes the other.
 * Scenery keeps its plan unless the step changes it. What is in a hand no longer rests where it was picked up, nor on
 * whoever holds it: it rests only where the step puts it.
 */
export function continueScene(old, next, answers, { holding = {}, aliases = {} } = {}) {
  if (!old) return next;
  if (Object.keys(aliases).length) old = { ...old, subjects: old.subjects.filter(p => !aliases[p.id]) };
  const inHand = p => ({ ...p, on: undefined, by: undefined });
  old = { ...old, subjects: old.subjects.map(p => (holding[p.id] ? inHand(p) : p)) };
  next = {
    ...next,
    subjects: next.subjects.map(p => (holding[p.id] && [p.on, p.by?.target].includes(holding[p.id]) ? inHand(p) : p)),
  };
  // A location cut replaces the cast/layout; a weather or object update does not.
  if (sceneCut(answers)) {
    const oldIds = new Set(old.subjects.map(p => p.id));
    const subjects = next.subjects.filter(
        p => !oldIds.has(p.id) || (answers['sequence.keep.' + p.id]?.noul ?? 1) >= 0.5,
      ),
      present = new Set(subjects.map(p => p.id));
    for (const [item, owner] of Object.entries(holding)) {
      const prop = old.subjects.find(p => p.id === item);
      if (prop && present.has(owner) && !present.has(item)) subjects.push(prop);
    }
    return { ...next, subjects };
  }
  const changed = new Set(
    next.subjects
      .map(p => p.id)
      .filter(id => answers['sequence.actor']?.choice === id || yes(answers['sequence.change.' + id])),
  );
  const pairs = next.subjects.filter(p => p.by?.along).map(p => [p.id, p.by.target]);
  for (let size = -1; size !== changed.size;) {
    size = changed.size;
    for (const pair of pairs) if (pair.some(id => changed.has(id))) pair.forEach(id => changed.add(id));
  }
  const incoming = new Map(next.subjects.map(p => [p.id, p]));
  const subjects = old.subjects.map(p => {
    const n = incoming.get(p.id);
    incoming.delete(p.id);
    if (!n) return p;
    const own = changed.has(p.id) ? { ...n, scale: p.scale, side: p.side, depth: p.depth } : p;
    return { ...own, count: answers[p.id + '.count'] ? n.count : p.count, facing: n.facing };
  });
  subjects.push(...incoming.values());
  untangle(subjects, changed, new Set(old.subjects.map(p => p.id)));
  // An answer of no keeps the old value; a step that wasn't asked keeps the environment's.
  const kept = key => answers[key] && !yes(answers[key]);
  const environment = yes(answers['sequence.environment']) ? next : old;
  const particles = { ...environment.particles };
  for (const [name, value] of Object.entries(old.particles ?? {}))
    if (kept('sequence.particles.' + name)) particles[name] = value;
  return {
    ...environment,
    lighting: kept('sequence.lighting') ? old.lighting : environment.lighting,
    particles,
    subjects,
    unlisted: next.unlisted,
  };
}

/*
 * What one stands on or beside, and whom one goes to, must not run in a circle (a fox still walking to the horse that
 * now follows it). The step's own ties were untangled by interpret(); a circle left is closed by one carried over
 * from an earlier step, so that one goes: a place before a way there. `fresh`: those the step changed; `before`: those
 * already on stage.
 */
function untangle(subjects, fresh, before) {
  const plans = new Map(subjects.map((p, i) => [p.id, i]));
  const carried = id => before.has(id) && !fresh.has(id);
  const ties = id => {
    const p = subjects[plans.get(id)],
      clear = change => () => (subjects[plans.get(id)] = { ...subjects[plans.get(id)], ...change });
    return [
      p.on && { target: p.on, place: true, drop: clear({ on: undefined }) },
      p.by && { target: p.by.target, place: true, drop: clear({ by: undefined }) },
      p.interaction && { target: p.interaction.target, place: false, drop: clear({ interaction: undefined }) },
    ]
      .filter(tie => tie && plans.has(tie.target))
      .map(tie => ({ ...tie, carried: carried(id) }));
  };
  const weaker = (a, b) => (a.carried !== b.carried ? (b.carried ? b : a) : a.place !== b.place && b.place ? b : a);
  for (let loop; (loop = circle([...plans.keys()], ties));) loop.reduce(weaker).drop();
}

// The answers that apply to this step: only its actor (and those riding with them) acts, and a subject the step
// leaves unchanged keeps its posture. A stale inferred tree outcome must not preempt the current actor's action.
export function currentStepAnswers(old, answers) {
  const current = { ...answers };
  const actor = answers['sequence.actor']?.choice;
  const idle = { type: 'choice', choice: 'none', probabilities: { none: 1 } },
    work = id => answers[id + '.work']?.choice,
    target = id => answers[id + '.work_target']?.choice;
  // Those who ride with the actor do what the actor does.
  const acts = id =>
    id === actor ||
    (['mount', 'ride', 'dismount'].includes(work(actor)) && work(id) === work(actor) && target(id) === target(actor));
  if (actor)
    for (const key of Object.keys(current))
      if (key.endsWith('.work') && !acts(key.replace(/\.work$/, ''))) current[key] = idle;
  for (const p of old?.subjects ?? [])
    if (!yes(answers['sequence.change.' + p.id])) {
      delete current[p.id + '.state.posture'];
      if (!acts(p.id) && answers['sequence.change.' + p.id] && current[p.id + '.work']) current[p.id + '.work'] = idle;
    }
  return current;
}

// Once a one-off reaction (a recoil) has played, its subject goes back to standing idle.
export function settleReactions(scene) {
  let changed = false;
  const subjects = scene.subjects.map(p => {
    if (!Object.keys(p.clips ?? {}).some(name => byId.get(p.id)?.clips[name]?.recover && (p.clips[name] ?? 0) > 0.01))
      return p;
    changed = true;
    return {
      ...p,
      travel: 0,
      clips: Object.fromEntries(Object.keys(p.clips).map(name => [name, name === 'idle' ? 1 : 0])),
    };
  });
  return changed ? { ...scene, subjects } : scene;
}

// The fitted action a step keeps playing: its own, or, for a step with none that leaves the actor alone (an
// atmosphere update), the one already playing. Also what saved steps keep.
export function continuingWork(work, active, scene, answers, cut = false) {
  if (work?.status === 'ready') return work;
  if (work?.status !== 'none' || cut || active?.status !== 'ready') return null;
  const intent = active.intent,
    ids = [intent.actorId, intent.targetId, intent.destination].filter(Boolean);
  if (!ids.every(id => scene.subjects.some(p => p.id === id))) return null;
  return !yes(answers['sequence.change.' + intent.actorId]) || answers['sequence.actor']?.choice === 'none'
    ? active
    : null;
}
