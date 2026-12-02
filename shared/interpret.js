/*
 * Maps Jev answers to render targets. Wherever an answer is a distribution,
 * the target blends every option by its probability (as jev-face blends poses),
 * so the scene glides as the text changes instead of snapping to the top
 * answer. Discrete choices (setting, count, who is on stage) use hysteresis
 * against the previous plan to stop flicker while typing.
 */
import { settings, subjects } from './catalog/index.js';
import { SLOTS, GROUPS, COLORS, LIGHTS, SHOTS } from './questions.js';

// Presence thresholds. "keep" values apply to subjects already on stage.
export const THRESHOLDS = { show: .5, keep: .35, strong: .85, keepStrong: .7, slot: .5, keepSlot: .35, namedSlot: .9, support: .3, groupSupport: .15, groupSlot: .25 };

const presence = (answers, id) => answers[id + '.present']?.noul ?? 0;

// Probability-weighted mean of the numeric values assigned to options.
function expectation(answer, values) {
  let sum = 0, weight = 0;
  for (const [option, value] of Object.entries(values)) {
    const p = answer?.probabilities?.[option] ?? 0;
    sum += p * value; weight += p;
  }
  return weight > 0 ? { value: sum / weight, weight } : { value: 0, weight: 0 };
}

// Option probabilities normalised over `options`, falling back to a one-hot of `fallback`.
export function distribution(answer, options, fallback) {
  const raw = options.map(option => answer?.probabilities?.[option] ?? 0);
  const total = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(options.map((option, i) => [option, total > 0 ? raw[i] / total : option === fallback ? 1 : 0]));
}

/*
 * Who is on stage. A subject appears when its presence answer is high, or when
 * a casting slot picked it and its presence answer gives some support. Within
 * a group, a generic word ("a bird") lifts several members moderately, so only
 * the best of them is shown unless one was asked for explicitly; when the group
 * itself is wanted but no member qualifies, its best-cast member is shown.
 */
export function selectSubjects(answers, previous = new Set()) {
  const T = THRESHOLDS;
  const picks = new Map();
  for (let i = 1; i <= SLOTS; i++) {
    const slot = answers['scene.slot' + i];
    if (!slot) continue;
    const p = slot.probabilities?.[slot.choice] ?? 0;
    picks.set(slot.choice, Math.max(picks.get(slot.choice) ?? 0, p));
  }
  const active = new Set();
  const explicit = s => presence(answers, s.id) >= (previous.has(s.id) ? T.keepStrong : T.strong);
  // When a group member is asked for by name, later slots often re-cast the same
  // thing as a sibling with middling confidence ("an anime girl dances" → also the
  // dancer at 0.6), while a sibling that is really mentioned is cast at ≥ 0.95.
  const named = new Set(subjects.filter(s => s.group && explicit(s)).map(s => s.group));
  for (const s of subjects) {
    const was = previous.has(s.id), p = presence(answers, s.id);
    const slotNeeded = named.has(s.group) && !explicit(s) ? T.namedSlot : was ? T.keepSlot : T.slot;
    const cast = (picks.get(s.id) ?? 0) >= slotNeeded && p >= T.support;
    const plain = !s.group && p >= (was ? T.keep : T.show);
    if (cast || explicit(s) || plain) active.add(s.id);
  }
  for (const group of GROUPS) {
    const members = subjects.filter(s => s.group === group);
    if (members.some(s => active.has(s.id))) continue;
    const wasShown = members.some(s => previous.has(s.id));
    let eligible = members.filter(s => presence(answers, s.id) >= (previous.has(s.id) ? T.keep : T.show));
    // Groups overlap ("any outdoor plant" is true beside a tree), so a fallback member
    // needs its own evidence too: some presence plus a casting slot, or clear presence.
    if (!eligible.length && (answers['group.' + group + '.present']?.noul ?? 0) >= (wasShown ? T.keep : T.show))
      eligible = members.filter(s => presence(answers, s.id) >= T.groupSupport && (picks.get(s.id) ?? 0) >= T.groupSlot || presence(answers, s.id) >= T.support);
    const fit = s => presence(answers, s.id) + (picks.get(s.id) ?? 0);
    const best = eligible.find(s => previous.has(s.id)) ?? eligible.reduce((a, b) => (!a || fit(b) > fit(a) ? b : a), null);
    if (best) active.add(best.id);
  }
  return active;
}

function chooseSetting(answers, previous) {
  const place = answers['scene.place']?.noul ?? 0;
  if (place < (previous ? THRESHOLDS.keep : THRESHOLDS.show)) return null;
  const probabilities = answers['scene.setting']?.probabilities ?? {};
  const top = answers['scene.setting']?.choice;
  // Stay on the current setting unless another one clearly overtakes it.
  if (previous && (probabilities[previous] ?? 0) >= (probabilities[top] ?? 0) - .15) return previous;
  return settings.some(s => s.id === top) ? top : null;
}

const SIDE_X = { left: -1, center: 0, right: 1 };
const DEPTH_Z = { front: 1, middle: 0, back: -1 };
const FACING_YAW = { viewer: 0, right: Math.PI / 2, left: -Math.PI / 2, away: Math.PI };

function facing(answer) {
  let x = 0, z = 0, weight = 0;
  for (const [option, yaw] of Object.entries(FACING_YAW)) {
    const p = answer?.probabilities?.[option] ?? 0;
    x += p * Math.sin(yaw); z += p * Math.cos(yaw); weight += p;
  }
  return weight > 0 && Math.hypot(x, z) > 1e-3 ? { yaw: Math.atan2(x, z), weight } : { yaw: 0, weight: 0 };
}

function argmaxNumber(answer, fallback) {
  const value = Number(answer?.choice);
  return Number.isFinite(value) ? value : fallback;
}

function subjectPlan(subject, answers) {
  const a = control => answers[subject.id + '.' + control];
  const clips = Object.keys(subject.clips ?? {});
  const plan = {
    id: subject.id,
    presence: presence(answers, subject.id),
    count: subject.single ? 1 : argmaxNumber(a('count'), 1),
    side: expectation(a('side'), SIDE_X),
    depth: expectation(a('depth'), DEPTH_Z),
    // Score 0–4 → 0.35×…2.8× the real-world size, 1× at "normal".
    scale: 2 ** (((a('size')?.score ?? 2) - 2) * .75),
    facing: facing(a('facing')),
    // Score 0–4 → playback and travel speed 0.4×…1.6×.
    pace: .4 + .3 * (a('pace')?.score ?? 2),
    clips: clips.length > 1 ? distribution(a('motion'), clips, clips[0]) : Object.fromEntries(clips.map(c => [c, 1])),
    travel: subject.travel === 'circle' ? 1 : subject.travel === 'line' ? (a('travel')?.noul ?? 0) : 0,
  };
  if (subject.gestures) plan.gestures = distribution(a('gesture'), ['none', ...Object.keys(subject.gestures)], 'none');
  if (subject.colors) plan.color = distribution(a('color'), Object.keys(COLORS), 'original');
  if (subject.variants) plan.variant = a('variant')?.choice ?? null;
  if (subject.toggle) plan.toggle = a('toggle')?.noul ?? 0;
  if (subject.spin) plan.spin = a('spin')?.noul ?? 1;
  if (subject.rock) plan.rock = a('rock')?.noul ?? 0;
  if (subject.forms) plan.form = a('form')?.choice ?? Object.keys(subject.forms)[0];
  if (subject.emotions && a('emotion')) {
    plan.emotion = a('emotion').choice;
    plan.pose = blendPose(a('emotion').probabilities ?? { [a('emotion').choice]: 1 }, a('intensity')?.score ?? 2, subject.emotions);
  }
  return plan;
}

/*
 * Weights every emotion's pose by its probability, scaled by intensity (0–4), so
 * an expression moves smoothly instead of snapping to the top emotion. A low
 * intensity still shows a trace of the feeling.
 */
export function blendPose(probabilities, intensity, poses) {
  const weights = {}, strength = .35 + .65 * intensity / 4;
  for (const [emotion, pose] of Object.entries(poses)) {
    const p = probabilities[emotion] ?? 0;
    if (p < .01) continue;
    for (const [shape, w] of Object.entries(pose)) weights[shape] = (weights[shape] ?? 0) + w * p * strength;
  }
  return weights;
}

/*
 * previous: { active: Set of subject ids, setting: id | null } from the last plan.
 * Returns everything the renderer needs; all weights are 0–1.
 */
export function interpret(answers, previous = {}) {
  const active = selectSubjects(answers, previous.active ?? new Set());
  const plans = subjects.filter(s => active.has(s.id)).map(s => subjectPlan(s, answers));
  // Only unambiguous single, grounded actors/targets. Ignore stale, self and cyclic links.
  const grounded = id => {
    const def = subjects.find(s => s.id === id);
    return def && def.travel !== 'circle' && !def.elevation && (!def.place || def.place === 'ground');
  };
  for (const plan of plans) {
    const kind = answers[plan.id + '.interaction']?.choice, target = answers[plan.id + '.target']?.choice;
    const other = plans.find(p => p.id === target), def = subjects.find(s => s.id === plan.id);
    if (['approach', 'follow'].includes(kind) && def.travel === 'line' && grounded(plan.id) && grounded(target) &&
        Object.values(def.clips ?? {}).some(c => c.speed > 0) && plan.count === 1 && other?.count === 1 && target !== plan.id)
      plan.interaction = { kind, target };
  }
  const cyclic = plans.filter(plan => {
    const seen = new Set();
    while (plan?.interaction) {
      if (seen.has(plan.id)) return true;
      seen.add(plan.id);
      plan = plans.find(p => p.id === plan.interaction.target);
    }
    return false;
  });
  for (const plan of cyclic) delete plan.interaction;
  const weather = answers['scene.weather']?.probabilities ?? {};
  const amount = .15 + .85 * (answers['scene.precipitation']?.score ?? 0) / 4;
  return {
    setting: chooseSetting(answers, previous.setting ?? null),
    light: distribution(answers['scene.light'], Object.keys(LIGHTS), 'daylight'),
    wind: (answers['scene.wind']?.score ?? 1) / 4,
    rain: (weather.rain ?? 0) * amount,
    snow: (weather.snow ?? 0) * amount,
    fog: (answers['scene.fog']?.score ?? 0) / 4,
    shot: distribution(answers['scene.shot'], Object.keys(SHOTS), 'medium'),
    unlisted: answers['scene.unlisted']?.noul ?? 0,
    subjects: plans,
  };
}

export const activeIds = plan => new Set(plan.subjects.map(s => s.id));
