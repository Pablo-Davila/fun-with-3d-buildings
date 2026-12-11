import { byId, CONTACT_RIGS } from './catalog/index.js';
import { compileTransport, missingTarget } from './transport.js';
import { readAssetStates } from './asset-state.js';
import { INTERACTION_PROFILES } from './interaction-profiles.js';

const profiles = {
  chop: 'strike',
  pick_up: 'grasp',
  sit: 'support',
  carry: 'carry',
  kick: 'kick',
  punch: 'punch',
  use: 'use',
  push: 'push',
  throw: 'throw',
  give: 'give',
  hug: 'hug',
  open: 'open',
};
// How far a kick, push, throw or carry sends the object, as a multiple of its ordinary distance.
export const WORK_REACH = [0.25, 0.55, 1, 2.2, 4];
const band = answer => {
  const score = answer?.score;
  return WORK_REACH[Number.isFinite(score) ? Math.max(0, Math.min(4, Math.round(score))) : 2];
};
// The interaction someone starts, as Jev answers. Giving hands a thing over, so one that names only someone living (the
// sheep fed, with no food or receiver named) is done to them.
function workOf(id, answers) {
  const work = answers[id + '.work']?.choice;
  if (work !== 'give' || (answers[id + '.work_destination']?.choice ?? 'none') !== 'none') return work;
  return byId.get(answers[id + '.work_target']?.choice)?.clips ? 'use' : work;
}
/*
 * What someone does with their hands, as Jev answers: the object they use (`tool`, none for bare hands), how it is
 * `hold`, and the movement (`clip`). Null if they do no such thing.
 */
export function handiwork(id, answers) {
  if (!['chop', 'use'].includes(workOf(id, answers))) return null;
  const actor = answers['sequence.actor'];
  if (actor && actor.choice !== id) return null;
  const tool = answers[id + '.work_tool']?.choice,
    clip = answers[id + '.work_motion']?.choice;
  return {
    ...(byId.get(tool)?.category.startsWith('objects/')
      ? { tool, hold: answers[id + '.work_hold']?.choice ?? 'upright' }
      : {}),
    clip: byId.get(id)?.clips?.[clip]?.hands ? clip : 'fix',
  };
}
const bad = reason => ({ status: 'blocked', reason });
// Whether a subject has a usable size.
const sized = subject => Number.isFinite(subject?.scale) && subject.scale > 0;
// holding: who holds what ({ item: holder }). felled: the tree lying down on stage, the only one that can stand up.
export function compileWorkPlan(scene, answers, { holding = {}, felled = null } = {}) {
  const people = scene.subjects.filter(
    p => byId.get(p.id)?.actions === 'humanoid' && CONTACT_RIGS.includes(byId.get(p.id)?.rig),
  );
  const transport = compileTransport(scene, answers, people);
  if (transport) return transport;
  const trees = scene.subjects.filter(p => byId.get(p.id)?.category === 'plants/trees');
  const fallen = trees.filter(p => readAssetStates(byId.get(p.id), answers).posture === 'fallen');
  function treePlan(tree, posture) {
    const def = byId.get(tree.id),
      actor = people.length === 1 ? people[0] : null;
    if (!sized(tree) || (def.forms && !Object.hasOwn(def.forms, tree.form)))
      return bad('The tree size or form is invalid.');
    if (actor && !sized(actor)) return bad('The actor size is invalid.');
    const intent = {
      action: 'tree_state',
      profile: 'world',
      targetId: tree.id,
      targetScale: tree.scale,
      ...(def.forms ? { form: tree.form } : {}),
      ...(actor ? { actorId: actor.id, actorScale: actor.scale } : {}),
    };
    return { status: 'ready', key: JSON.stringify(intent), intent, pace: 1, worldState: posture };
  }
  if (fallen.length > 1) return bad('This prototype changes the posture of one tree instance at a time.');
  if (fallen.length) return treePlan(fallen[0], 'fallen');
  if (people.length && !people.some(p => answers[p.id + '.work']))
    return bad('The server has not loaded the planner questions. Restart npm start, then retry.');
  const requests = people.filter(p => answers[p.id + '.work']?.choice && answers[p.id + '.work'].choice !== 'none');
  if (
    requests.length === 1 &&
    ['stop', 'stand', 'put_down', 'create'].includes(answers[requests[0].id + '.work'].choice)
  ) {
    const actor = requests[0],
      action = answers[actor.id + '.work'].choice,
      targetId = answers[actor.id + '.work_target']?.choice;
    if (action === 'create' && !scene.subjects.some(p => p.id === targetId)) return missingTarget();
    return { status: 'control', intent: { actorId: actor.id, action, targetId } };
  }
  // Sitting on the ground needs no seat; sitting on a chair still fails without one.
  const groundSit = p =>
    answers[p.id + '.work']?.choice === 'sit' &&
    (p.clips?.sit_ground ?? 0) > 0.5 &&
    ['none', 'ground', undefined].includes(answers[p.id + '.work_target']?.choice);
  const asked = people.filter(
    p => answers[p.id + '.work']?.choice && answers[p.id + '.work'].choice !== 'none' && !groundSit(p),
  );
  // A request that can't be done ("sitting by a campfire") doesn't compete with one that can. If none can,
  // all are kept, so the reason shown is the real one.
  const doable = p => {
    const work = answers[p.id + '.work'].choice,
      target = answers[p.id + '.work_target']?.choice;
    if (!Object.hasOwn(profiles, work) || target === p.id || !scene.subjects.some(s => s.id === target)) return false;
    return work !== 'sit' || byId.get(target)?.category === 'objects/furniture/seating';
  };
  const selected = asked.length > 1 && asked.some(doable) ? asked.filter(doable) : asked;
  requests.splice(0, requests.length, ...selected);
  if (!asked.length) {
    const standing = trees.filter(p => p.id === felled && answers[p.id + '.state.posture']?.choice === 'standing');
    return standing.length === 1
      ? treePlan(standing[0], 'standing')
      : { status: 'none', reason: 'No supported current object interaction was requested.' };
  }
  // Several sitting on the same seat share it, whether they are different people or
  // copies of one (two men); any other mix is still one at a time.
  const shared = requests.every(
    p =>
      answers[p.id + '.work'].choice === 'sit' &&
      answers[p.id + '.work_target']?.choice === answers[requests[0].id + '.work_target']?.choice,
  );
  const seated = shared
    ? requests.flatMap(p => Array.from({ length: Number.isInteger(p.count) && p.count > 0 ? p.count : 0 }, () => p))
    : [];
  if (seated.length > 1 && seated.some(p => !sized(p))) return bad('Each person sitting must have a valid size.');
  const sitters = seated.length > 1 ? seated.slice(1) : [];
  if (requests.length > 1 && !sitters.length)
    return bad('This prototype executes one object interaction at a time, or several people sitting on one seat.');
  const actor = requests[0],
    action = workOf(actor.id, answers),
    hands = handiwork(actor.id, answers);
  let profile = Object.hasOwn(profiles, action) ? profiles[action] : null;
  if (!profile)
    return bad(
      'That interaction has no validated profile yet. Supported actions: chop, use, pick up, sit, carry, kick, punch, push, throw, give, hug, open.',
    );
  let targetId = answers[actor.id + '.work_target']?.choice;
  // An unnamed item is the one the actor holds, if there is exactly one. Never a guess between several.
  if ((!targetId || targetId === 'none') && ['carry', 'give', 'throw'].includes(profile)) {
    const held = Object.keys(holding).filter(id => holding[id] === actor.id && scene.subjects.some(p => p.id === id));
    if (held.length > 1) return bad('It is unclear which of the things held is meant.');
    if (held.length === 1) targetId = held[0];
  }
  const target = scene.subjects.find(p => p.id === targetId),
    def = byId.get(targetId);
  // With nothing to do it to (sweeping, looking through binoculars), they do it where they are.
  if (hands && (!target || targetId === hands.tool))
    return { status: 'none', reason: 'Done where they are.', uses: { actorId: actor.id, ...hands } };
  // Only a tree is struck with a tool to fell it.
  if (profile === 'strike' && (def?.category !== 'plants/trees' || !hands.tool)) profile = 'use';
  if (!target || !def) return missingTarget();
  if (target.id === actor.id) return bad('Someone cannot do this to themselves.');
  // Sitters spread over several copies of the seat (two men on two chairs), as many as there are sitters. Any other
  // action is done by one to one; the rest of a group stay as they are (client/stage/groups.js).
  const seats = sitters.length ? Math.max(1, Math.min(target.count, seated.length)) : 1;
  if (![actor.scale, target.scale, actor.pace].every(v => Number.isFinite(v) && v > 0))
    return bad('The planned sizes or pace are invalid.');
  if (profile === 'support' && def.category !== 'objects/furniture/seating')
    return bad('The sitting profile requires seating furniture.');
  if (def.forms && !Object.hasOwn(def.forms, target.form))
    return bad('The requested target form is not in the catalog.');
  const { tool, hold, clip } = INTERACTION_PROFILES[profile]?.tool ? hands : {};
  const toolScale = scene.subjects.find(p => p.id === tool)?.scale ?? 1;
  // The named surface, if it is in the scene; otherwise the ground.
  const support = answers[actor.id + '.work_support']?.choice ?? 'ground';
  const surface = scene.subjects.find(p => p.id === support);
  const pedestal =
    (profile === 'grasp' || profile === 'carry') && support !== 'ground' && sized(surface) ? support : null;
  const named = answers[actor.id + '.work_destination']?.choice ?? 'none';
  let place = scene.subjects.find(p => p.id === named);
  const sends = ['carry', 'kick', 'punch', 'push', 'throw', 'give'].includes(profile);
  // "Carries it to a table" is sometimes answered as where the object rests: that is the end, unless it
  // starts there.
  if ((profile === 'carry' || profile === 'give') && !(named !== targetId && named !== actor.id && sized(place))) {
    const resting = answers[targetId + '.on']?.choice;
    const end = scene.subjects.find(p => p.id === resting);
    if (resting && resting !== support && resting !== targetId && resting !== actor.id && sized(end)) place = end;
  }
  const destination =
    sends && place && place.id !== targetId && place.id !== actor.id && sized(place) ? place.id : null;
  const reach = band(answers[actor.id + '.work_distance']);
  const height = answers[actor.id + '.work_height']?.choice;
  const bearing = answers[actor.id + '.work_bearing']?.choice;
  const intent = {
    action,
    profile,
    actorId: actor.id,
    targetId,
    actorScale: actor.scale,
    targetScale: target.scale,
    ...(def.forms ? { form: target.form } : {}),
    ...(profile === 'use' ? { clip } : {}),
    ...(tool ? { tool, hold: profile === 'strike' ? 'swing' : hold } : {}),
    ...(toolScale !== 1 ? { toolScale } : {}),
    ...(pedestal ? { pedestal } : {}),
    ...(destination ? { destination } : {}),
    ...(sends && reach !== 1 ? { reach } : {}),
    ...(sends && (height === 'low' || height === 'high') ? { height } : {}),
    ...(sends && (bearing === 'left' || bearing === 'right' || bearing === 'back') ? { bearing } : {}),
    ...(sitters.length ? { companions: sitters.map(p => ({ actorId: p.id, actorScale: p.scale })) } : {}),
    ...(seats > 1 ? { seats } : {}),
  };
  // The same intent keeps the same key, so a new pace or extra description doesn't restart the clip.
  return { status: 'ready', key: JSON.stringify(intent), intent, pace: actor.pace };
}

// Actions saved before intents named their tool: a chop was done with an axe, and watering was an action of its own.
export function upgradeWork(work) {
  const { profile, tool } = work?.intent ?? {},
    change =
      profile === 'strike' && !tool
        ? { tool: 'axe', hold: 'swing' }
        : profile === 'water'
          ? { profile: 'use', clip: 'water_plants' }
          : null;
  return change ? { ...work, intent: { ...work.intent, ...change } } : work;
}

/*
 * The scene of a step with its action. Going to one another is part of a fitted one, so nobody in it also walks up to
 * another of them. What someone uses is held the way they use it (`hold`), until it is moved some other way.
 */
export function applyAction(scene, work) {
  if (work?.status === 'control' && work.intent.action === 'create') return conjure(scene, work.intent);
  const { uses } = work ?? {},
    intent = work?.status === 'ready' && work.intent.profile !== 'world' ? work.intent : null;
  if (!uses && !intent) return scene;
  const { actorId, targetId, destination, companions = [] } = intent ?? {},
    together = new Set([actorId, targetId, destination, ...companions.map(c => c.actorId)]),
    { tool, hold } = uses ?? intent,
    taken = intent && !INTERACTION_PROFILES[intent.profile]?.apart ? targetId : null;
  return {
    ...scene,
    subjects: scene.subjects.map(p => {
      const next = { ...p };
      if (together.has(p.id) && together.has(p.interaction?.target)) next.interaction = undefined;
      // What is in a hand rests on nothing, nor on who takes it.
      if (p.id === tool) Object.assign(next, { hold, on: undefined, by: undefined });
      else if (p.id === taken) {
        delete next.hold;
        if (p.on === actorId) next.on = undefined;
      }
      if (p.id === uses?.actorId)
        next.clips = Object.fromEntries(Object.keys(p.clips).map(name => [name, name === uses.clip ? 1 : 0]));
      return next;
    }),
  };
}

// What someone makes appear stands before them: it comes out of the hand they hold out as they cast (stage.reveal).
function conjure(scene, { actorId, targetId }) {
  const casts = Boolean(byId.get(actorId)?.clips?.spell);
  return {
    ...scene,
    subjects: scene.subjects.map(p => {
      if (p.id === targetId) return { ...p, on: undefined, by: { target: actorId, side: 'front' } };
      if (p.id !== actorId || !casts) return p;
      const names = new Set([...Object.keys(p.clips ?? {}), 'spell']);
      return { ...p, clips: Object.fromEntries([...names].map(name => [name, name === 'spell' ? 1 : 0])) };
    }),
  };
}
