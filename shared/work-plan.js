import { byId, CONTACT_RIGS } from './catalog/index.js';
import { compileTransport } from './transport.js';
import { readAssetStates } from './asset-state.js';
import { INTERACTION_PROFILES } from './interaction-profiles.js';

const profiles = {
  chop: 'strike',
  pick_up: 'grasp',
  sit: 'support',
  carry: 'carry',
  kick: 'kick',
  punch: 'punch',
  water: 'water',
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
const bad = reason => ({ status: 'blocked', reason });
const one = subject => subject?.count === 1 && Number.isFinite(subject.scale) && subject.scale > 0;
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
    if (tree.count !== 1) return bad('This prototype changes the posture of one tree instance at a time.');
    const def = byId.get(tree.id),
      actor = people.length === 1 && people[0].count === 1 ? people[0] : null;
    if (!Number.isFinite(tree.scale) || tree.scale <= 0 || (def.forms && !Object.hasOwn(def.forms, tree.form)))
      return bad('The tree size or form is invalid.');
    if (actor && (!Number.isFinite(actor.scale) || actor.scale <= 0)) return bad('The actor size is invalid.');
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
    if (action === 'create' && !scene.subjects.some(p => p.id === targetId && p.count === 1))
      return bad('Conjuring requires one identifiable catalog object.');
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
  if (seated.length > 1 && seated.some(p => !(Number.isFinite(p.scale) && p.scale > 0)))
    return bad('Each person sitting must have a valid size.');
  const sitters = seated.length > 1 ? seated.slice(1) : [];
  if (requests.length > 1 && !sitters.length)
    return bad('This prototype executes one object interaction at a time, or several people sitting on one seat.');
  const actor = requests[0],
    action = answers[actor.id + '.work'].choice,
    profile = Object.hasOwn(profiles, action) ? profiles[action] : null;
  if (!profile)
    return bad(
      'That interaction has no validated profile yet. Supported actions: chop, pick up, sit, carry, kick, punch, water, push, throw, give, hug, open.',
    );
  let targetId = answers[actor.id + '.work_target']?.choice;
  // An unnamed item is the one the actor holds, if there is exactly one. Never a guess between several.
  if ((!targetId || targetId === 'none') && ['carry', 'give', 'throw'].includes(profile)) {
    const held = Object.keys(holding).filter(id => holding[id] === actor.id && scene.subjects.some(p => p.id === id));
    if (held.length === 1) targetId = held[0];
  }
  const target = scene.subjects.find(p => p.id === targetId),
    def = byId.get(targetId);
  if (!target || !def || target.id === actor.id) return bad('The requested target is missing or ambiguous.');
  // Sitters spread over several copies of the seat (two men on two chairs), never fewer sitters than seats.
  const seats =
    sitters.length && Number.isInteger(target.count) && target.count > 1 && target.count <= seated.length
      ? target.count
      : 1;
  if ((actor.count !== 1 && !sitters.length) || target.count !== seats)
    return bad('Actor and target must each resolve to one instance.');
  if (![actor.scale, target.scale, actor.pace].every(v => Number.isFinite(v) && v > 0))
    return bad('The planned sizes or pace are invalid.');
  if (profile === 'strike' && def.category !== 'plants/trees')
    return bad('The chopping profile requires a tree target.');
  if (profile === 'support' && def.category !== 'objects/furniture/seating')
    return bad('The sitting profile requires seating furniture.');
  if (def.forms && !Object.hasOwn(def.forms, target.form))
    return bad('The requested target form is not in the catalog.');
  const toolId = INTERACTION_PROFILES[profile]?.tool ? answers[actor.id + '.work_tool']?.choice : null;
  if (toolId !== null && (!byId.has(toolId) || toolId === targetId)) return bad('What it is done with is missing.');
  const toolScale = scene.subjects.find(p => p.id === toolId)?.scale ?? 1;
  // The named surface, if it is one model in the scene; otherwise the ground.
  const support = answers[actor.id + '.work_support']?.choice ?? 'ground';
  const surface = scene.subjects.find(p => p.id === support);
  const pedestal =
    (profile === 'grasp' || profile === 'carry') && support !== 'ground' && one(surface) ? support : null;
  const named = answers[actor.id + '.work_destination']?.choice ?? 'none';
  let place = scene.subjects.find(p => p.id === named);
  const sends = ['carry', 'kick', 'punch', 'push', 'throw', 'give'].includes(profile);
  // "Carries it to a table" is sometimes answered as where the object rests: that is the end, unless it
  // starts there.
  if ((profile === 'carry' || profile === 'give') && !(named !== targetId && named !== actor.id && one(place))) {
    const resting = answers[targetId + '.on']?.choice;
    const end = scene.subjects.find(p => p.id === resting);
    if (resting && resting !== support && resting !== targetId && resting !== actor.id && one(end)) place = end;
  }
  const destination = sends && place && place.id !== targetId && place.id !== actor.id && one(place) ? place.id : null;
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
    ...(toolId ? { tool: toolId } : {}),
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

// An action saved before intents named their tool was done with an axe.
export function upgradeWork(work) {
  const { profile, tool } = work?.intent ?? {};
  return INTERACTION_PROFILES[profile]?.tool && !tool ? { ...work, intent: { ...work.intent, tool: 'axe' } } : work;
}

// The scene of a step with a fitted action. Going to one another is part of it, so nobody in it also walks up to
// another of them.
export function applyAction(scene, work) {
  if (work?.status !== 'ready' || work.intent.profile === 'world') return scene;
  const { actorId, targetId, destination, companions = [] } = work.intent,
    together = new Set([actorId, targetId, destination, ...companions.map(c => c.actorId)]);
  return {
    ...scene,
    subjects: scene.subjects.map(p =>
      together.has(p.id) && together.has(p.interaction?.target) ? { ...p, interaction: undefined } : p,
    ),
  };
}
