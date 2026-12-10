export function sentences(text) {
  return [...new Intl.Segmenter('en', { granularity: 'sentence' }).segment(text)]
    .flatMap(s => s.segment.split('\n'))
    .map(s => s.trim())
    .filter(Boolean);
}

// Interpret only after the preceding action has actually finished playing.
export async function playSentences(text, play, signal) {
  const steps = sentences(text),
    completed = [];
  if (!steps.length || steps.length > 12) throw Error('Expansion must contain 1–12 short sentences.');
  for (const [index, sentence] of steps.entries()) {
    signal.throwIfAborted();
    await play(sentence, { index, total: steps.length, completed: [...completed] });
    signal.throwIfAborted();
    completed.push(sentence);
  }
  return completed;
}

export async function waitForStep(
  check,
  signal,
  { frame = () => new Promise(requestAnimationFrame), timeout = 45000 } = {},
) {
  const start = performance.now();
  while (true) {
    signal.throwIfAborted();
    if (check()) return;
    if (performance.now() - start > timeout) throw Error('The scene did not finish this step.');
    await frame();
  }
}

// Whether a step needs its camera decided again: it asks for another, or brings someone or something new.
export const rerunsCamera = (old, next, answers) =>
  (answers['sequence.camera']?.noul ?? 0) >= 0.5 || next.subjects.some(p => !old?.subjects.some(o => o.id === p.id));

/*
 * The scene after a step. What a subject is like and does is its own, and stays until Jev says the step changes
 * it. Which way it faces belongs to the moment, so it is taken from every step for everyone: what one does
 * moves where the others look. Those who move together do so as one: what changes one changes the other.
 * Scenery keeps its plan unless the step changes it.
 */
export function continueScene(old, next, answers, { holding = {}, aliases = {} } = {}) {
  if (!old) return next;
  if (Object.keys(aliases).length) old = { ...old, subjects: old.subjects.filter(p => !aliases[p.id]) };
  // A location cut replaces the cast/layout; a weather or object update does not.
  if (sceneCut(answers)) {
    const oldIds = new Set(old.subjects.map(p => p.id));
    const subjects = next.subjects.filter(
        p => !oldIds.has(p.id) || (answers['sequence.keep.' + p.id]?.noul ?? 1) >= 0.5,
      ),
      present = new Set(subjects.map(p => p.id));
    for (const [item, owner] of Object.entries(holding)) {
      const prop = old.subjects.find(p => p.id === item);
      if (prop && present.has(owner) && !present.has(item)) subjects.push({ ...prop, on: undefined, by: undefined });
    }
    return { ...next, subjects };
  }
  const changed = new Set(
    next.subjects
      .map(p => p.id)
      .filter(id => answers['sequence.actor']?.choice === id || (answers['sequence.change.' + id]?.noul ?? 0) >= 0.5),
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
    const own = changed.has(p.id) ? { ...n, count: p.count, scale: p.scale, side: p.side, depth: p.depth } : p;
    return { ...own, facing: n.facing };
  });
  subjects.push(...incoming.values());
  const environment = (answers['sequence.environment']?.noul ?? 0) >= 0.5 ? next : old;
  const lighting =
    answers['sequence.lighting'] && (answers['sequence.lighting'].noul ?? 0) < 0.5
      ? old.lighting
      : environment.lighting;
  const particles = { ...environment.particles };
  for (const [name, value] of Object.entries(old.particles ?? {}))
    if (answers['sequence.particles.' + name] && (answers['sequence.particles.' + name].noul ?? 0) < 0.5)
      particles[name] = value;
  return {
    ...environment,
    lighting,
    particles,
    camera: rerunsCamera(old, next, answers) ? next.camera : old.camera,
    subjects,
    unlisted: next.unlisted,
  };
}

// A stale inferred tree outcome must not preempt the current actor's action.
export function currentStepAnswers(old, answers) {
  const current = { ...answers };
  const actor = answers['sequence.actor']?.choice;
  const sharedRide = actor && ['mount', 'ride', 'dismount'].includes(answers[actor + '.work']?.choice);
  if (actor)
    for (const key of Object.keys(current))
      if (
        key.endsWith('.work') &&
        key !== actor + '.work' &&
        !(
          sharedRide &&
          answers[key]?.choice === answers[actor + '.work']?.choice &&
          answers[key.replace(/\.work$/, '.work_target')]?.choice === answers[actor + '.work_target']?.choice
        )
      )
        current[key] = { type: 'choice', choice: 'none', probabilities: { none: 1 } };
  for (const p of old?.subjects ?? [])
    if ((answers['sequence.change.' + p.id]?.noul ?? 0) < 0.5) {
      delete current[p.id + '.state.posture'];
      if (p.id !== actor && answers['sequence.change.' + p.id] && current[p.id + '.work'])
        current[p.id + '.work'] = { type: 'choice', choice: 'none', probabilities: { none: 1 } };
    }
  return current;
}

// Props retain their actual height and orientation when a rig is retired. Actors
// still use the grounded position handoff below.
export function placeObject(subject, node) {
  if (!subject || !node) return;
  const point = subject.root.worldToLocal(node.getWorldPosition(node.position.clone()));
  const q = subject.root
    .getWorldQuaternion(node.quaternion.clone())
    .invert()
    .multiply(node.getWorldQuaternion(node.quaternion.clone()));
  subject.home.copy(point);
  subject.heading = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z));
  Object.assign(subject.state, { x: point.x, y: point.y, z: point.z, yaw: subject.heading, travel: 0 });
  subject.travelled = 0;
  subject.interaction = null;
  for (const instance of subject.instances) {
    instance.pivot.position.copy(point);
    instance.pivot.quaternion.copy(q);
  }
}

// Return from a fitted rig to the ordinary model at the same ground position.
export function placeParticipant(subject, node) {
  if (!subject || !node) return;
  const point = node.getWorldPosition(node.position.clone()),
    direction = node.getWorldDirection(node.position.clone());
  subject.home.set(point.x, 0, point.z);
  subject.heading = Math.atan2(direction.x, direction.z);
  Object.assign(subject.state, { x: point.x, y: 0, z: point.z, yaw: subject.heading, travel: 0 });
  subject.travelled = 0;
  subject.interaction = null;
  for (const instance of subject.instances) instance.pivot.position.set(point.x, 0, point.z);
}

export function releaseTool(rig, subject) {
  if (subject?.def?.id !== 'axe' || !rig?.grip) throw Error('This held object has no release adapter.');
  placeParticipant(subject, rig.grip);
  rig.grip.visible = false;
}
import { byId } from '../../shared/catalog/index.js';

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

// A catalog patch renders several instances for each requested clump.
export function castReady(plans, state) {
  return plans.every(p => state(p.id)?.count === p.count * (byId.get(p.id)?.patch ?? 1));
}

export const sceneCut = answers =>
  (answers['sequence.location']?.noul ?? 0) >= 0.5 || answers['sequence.scene']?.choice === 'cut';

// Unrelated atmosphere updates keep the completed fitted component, including in saved beats.
export function continuingWork(work, active, scene, answers, cut = false) {
  if (work?.status === 'ready') return work;
  if (work?.status !== 'none' || cut || active?.status !== 'ready') return null;
  const intent = active.intent,
    ids = [intent.actorId, intent.targetId, intent.destination].filter(Boolean);
  if (!ids.every(id => scene.subjects.some(p => p.id === id))) return null;
  return (answers['sequence.change.' + intent.actorId]?.noul ?? 0) < 0.5 || answers['sequence.actor']?.choice === 'none'
    ? active
    : null;
}
