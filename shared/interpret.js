/*
 * Maps Jev answers to render targets. Wherever an answer is a distribution,
 * the target blends every option by its probability (as jev-face blends poses),
 * so the scene glides as the text changes instead of snapping to the top
 * answer. Discrete choices (setting, count, who is on stage) use hysteresis
 * against the previous plan to stop flicker while typing.
 */
import { settings, subjects } from './catalog/index.js';
import { SLOTS, GROUPS, COLORS, LIGHTS, LIGHT_DIRECTIONS, SHOTS, CAMERA_SIDES, CAMERA_MOVES, GRADES, FOG_COLORS, MOONS, PRECIPITATION, WATERS, PARTICLES, SUBJECT_LIGHTS, SUBJECT_EMISSIONS, SKYLINE, DRESSING_SLOTS, DRESSING_COUNTS, DRESSING_COPIES, SURFACES, COVER, WALLS, LIES, TREES } from './questions.js';

// Presence thresholds. "keep" values apply to subjects already on stage.
export const THRESHOLDS = { show: .5, keep: .35, strong: .85, keepStrong: .7, slot: .5, keepSlot: .35, namedSlot: .9, support: .3, groupSupport: .15, groupSlot: .25 };

const presence = (answers, id) => answers[id + '.present']?.noul ?? 0;
// How strongly to show something Jev gives this chance (a yes/no, or one option of a
// choice): 0 below 0.35, 1 above 0.75, eased between, so a hesitant answer doesn't
// leave a half-visible rainbow or a few stray raindrops.
export const sure = chance => { const t = Math.min(1, Math.max(0, (chance - .35) / .4)); return t * t * (3 - 2 * t); };
const likely = answer => sure(answer?.noul ?? 0);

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
    const slot = answers['cast.slot' + i];
    if (!slot) continue;
    const p = slot.probabilities?.[slot.choice] ?? 0;
    picks.set(slot.choice, Math.max(picks.get(slot.choice) ?? 0, p));
  }
  const active = new Set();
  const explicit = s => presence(answers, s.id) >= (previous.has(s.id) ? T.keepStrong : T.strong);
  // When a group member is asked for by name, later slots often re-cast the same
  // thing as a sibling with middling confidence ("a witch dances" → also the
  // dancer at 0.6), while a sibling that is really mentioned is cast at ≥ 0.95.
  const named = new Set(subjects.filter(s => s.group && explicit(s)).map(s => s.group));
  for (const s of subjects) {
    const was = previous.has(s.id), p = presence(answers, s.id);
    const slotNeeded = named.has(s.group) && !explicit(s) ? T.namedSlot : was ? T.keepSlot : T.slot;
    const cast = (picks.get(s.id) ?? 0) >= slotNeeded && p >= T.support;
    const plain = !s.group && p >= (was ? T.keep : T.show);
    if (cast || explicit(s) || plain) active.add(s.id);
  }
  // The casting slots name each thing the page mentions once, in order. When they ran
  // out of new things (a slot repeats one), every mention was cast, so a sibling no slot
  // picked is the same thing judged twice by presence ("a wooden chair" is also a plain
  // chair) and is left out.
  const distinct = new Set([...picks].filter(([, p]) => p >= T.slot).map(([id]) => id));
  if (distinct.size < SLOTS) for (const s of subjects) {
    if (!active.has(s.id) || !s.group || previous.has(s.id) || (picks.get(s.id) ?? 0) >= T.keepSlot) continue;
    if (subjects.some(o => o.group === s.group && o.id !== s.id && distinct.has(o.id) && active.has(o.id))) active.delete(s.id);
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

// Every page takes place somewhere: Jev's likeliest setting, inferred when the text
// doesn't say. Stay on the current one unless another clearly overtakes it.
export function chooseSetting(answers, previous) {
  const answer = answers['scene.place.setting'], top = answer?.choice, probabilities = answer?.probabilities ?? {};
  if (!settings.some(s => s.id === top)) return previous;
  if (previous && (probabilities[previous] ?? 0) >= (probabilities[top] ?? 0) - .15) return previous;
  return top;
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

// The option with the highest probability, or the first when unanswered.
function likeliest(answer, options) {
  return options.reduce((best, option) => (answer?.probabilities?.[option] ?? 0) > (answer?.probabilities?.[best] ?? 0) ? option : best, options[0]);
}

function argmaxNumber(answer, fallback) {
  const value = Number(answer?.choice);
  return Number.isFinite(value) ? value : fallback;
}

/*
 * Placement among the cast: `on` (rests on top of another subject), `by` ({ target, side }:
 * right beside it) and `faces` (turns toward it), from Jev's answers. A subject hangs off
 * one other at most (on before by); when links run in a circle (the chair is by the desk,
 * the desk by the chair), the least certain one is dropped.
 */
function place(plans, answers) {
  const sure = (key, ids) => {
    const answer = answers[key], top = answer?.choice;
    const p = answer?.probabilities?.[top] ?? (answer ? 1 : 0);
    return ids.has(top) && p >= .5 ? { target: top, p } : null;
  };
  const links = new Map();
  for (const plan of plans) {
    const def = subjects.find(s => s.id === plan.id);
    const others = new Set(plans.filter(p => p.id !== plan.id && p.count === 1).map(p => p.id));
    const faces = sure(plan.id + '.faces', others);
    if (faces) plan.faces = faces.target;
    if (def.travel === 'circle' || def.place === 'air' || plan.travel > .5) continue;
    const on = sure(plan.id + '.on', others), by = !on && sure(plan.id + '.by', others);
    if (on) links.set(plan.id, { ...on, kind: 'on' });
    else if (by) links.set(plan.id, { ...by, kind: 'by', side: likeliest(answers[plan.id + '.by_side'], ['front', 'back', 'left', 'right']) });
  }
  for (;;) {
    const loop = [...links.keys()].map(start => {
      const seen = [];
      for (let id = start; links.has(id); id = links.get(id).target) { if (seen.includes(id)) return seen.slice(seen.indexOf(id)); seen.push(id); }
      return null;
    }).find(Boolean);
    if (!loop) break;
    links.delete(loop.reduce((a, b) => links.get(b).p < links.get(a).p ? b : a));
  }
  for (const plan of plans) {
    const link = links.get(plan.id);
    if (link?.kind === 'on') plan.on = link.target;
    if (link?.kind === 'by') plan.by = { target: link.target, side: link.side };
  }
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
    // A body does one thing at a time: blending actions (standing and sitting on the
    // ground) leaves it between them, half sunk in the ground. Clips crossfade on a change.
    clips: Object.fromEntries(clips.map(c => [c, c === likeliest(a('motion'), clips) ? 1 : 0])),
    travel: subject.travel === 'circle' ? 1 : subject.travel === 'line' ? (a('travel')?.noul ?? 0) : 0,
  };
  if (subject.gestures) plan.gestures = distribution(a('gesture'), ['none', ...Object.keys(subject.gestures)], 'none');
  if (subject.colors) plan.color = distribution(a('color'), Object.keys(COLORS), 'original');
  if (subject.variants) plan.variant = a('variant')?.choice ?? null;
  if (subject.toggle) plan.toggle = a('toggle')?.noul ?? 0;
  plan.focus = answers['scene.camera.main']?.probabilities?.[subject.id] ?? (answers['scene.camera.main']?.choice === subject.id ? 1 : 0);
  plan.light = distribution(a('light'), Object.keys(SUBJECT_LIGHTS), 'none');
  plan.emit = distribution(a('emit'), Object.keys(SUBJECT_EMISSIONS), 'none');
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
 * previous: { active: Set of subject ids, setting: id | null, build, dressing } from the last plan.
 * Returns everything the renderer needs; all weights are 0–1.
 */
export function interpret(answers, previous = {}) {
  const active = selectSubjects(answers, previous.active ?? new Set());
  const scene = key => answers['scene.' + key];
  const level = (key, fallback = 0) => (scene(key)?.score ?? fallback) / 4;
  const falling = scene('precipitation.type')?.probabilities ?? {};
  const amount = .15 + .85 * level('precipitation.amount');
  const setting = chooseSetting(answers, previous.setting ?? null);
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
  place(plans, answers);
  return {
    setting,
    // Metres where the place's sky begins, the expectation over the surroundings score.
    skyline: interpolate(SKYLINE, level('place.skyline', 1)),
    lighting: {
      mood: distribution(scene('lighting.mood'), Object.keys(LIGHTS), 'daylight'),
      direction: distribution(scene('lighting.direction'), Object.keys(LIGHT_DIRECTIONS), 'front'),
      rim: level('lighting.rim'),
      spotlight: likely(scene('lighting.spotlight')),
    },
    camera: {
      shot: distribution(scene('camera.shot'), Object.keys(SHOTS), 'medium'),
      side: distribution(scene('camera.side'), Object.keys(CAMERA_SIDES), 'front'),
      lens: level('camera.lens', 2),
      tilt: likely(scene('camera.tilt')),
      move: distribution(scene('camera.move'), Object.keys(CAMERA_MOVES), 'still'),
    },
    look: {
      glow: level('look.glow'), vignette: level('look.vignette'),
      grade: distribution(scene('look.grade'), Object.keys(GRADES), 'neutral'), miniature: likely(scene('look.miniature')),
    },
    fog: { density: level('fog.density'), ground: likely(scene('fog.ground')), color: distribution(scene('fog.color'), Object.keys(FOG_COLORS), 'natural') },
    sky: {
      clouds: level('sky.clouds'),
      moon: distribution(scene('sky.moon'), Object.keys(MOONS), 'none'),
      stars: likely(scene('sky.stars')), shootingStars: likely(scene('sky.shooting_stars')), rainbow: likely(scene('sky.rainbow')),
    },
    precipitation: Object.fromEntries([
      ...Object.keys(PRECIPITATION).filter(k => k !== 'clear').map(k => [k, sure(falling[k] ?? 0) * amount]),
      ['lightning', likely(scene('precipitation.lightning'))],
    ]),
    wind: level('wind.strength', 1),
    particles: Object.fromEntries(Object.keys(PARTICLES).map(name => [name, likely(scene('particles.' + name))])),
    ground: {
      snow: level('ground.snow'), puddles: level('ground.puddles'),
      water: distribution(scene('ground.water'), Object.keys(WATERS), 'none'), current: level('ground.current', 2), mountains: likely(scene('ground.mountains')),
    },
    // What the place is built from, and its background models, are answered when the
    // place changes and kept while it stays.
    build: answers['scene.place.indoor'] ? {
      indoor: likely(scene('place.indoor')),
      surface: distribution(scene('ground.surface'), Object.keys(SURFACES), 'grass'),
      cover: distribution(scene('ground.cover'), Object.keys(COVER), 'none'),
      plants: level('ground.plants'),
      walls: distribution(scene('place.walls'), Object.keys(WALLS), 'plaster'),
      hills: level('ground.hills'),
      lie: distribution(scene('place.lie'), Object.keys(LIES), 'valley'),
      forest: level('ground.forest'),
      trees: distribution(scene('ground.trees'), Object.keys(TREES), 'oak'),
    } : setting ? previous.build ?? null : null,
    dressing: answers['scene.dressing.slot1'] ? dressing(answers) : setting ? previous.dressing ?? [] : [],
    unlisted: answers['cast.unlisted']?.noul ?? 0,
    subjects: plans,
  };
}

/*
 * Background models: [{ id, form, count }]. Each slot spreads its count answer (copies)
 * over the models it may be, so an uncertain answer (pine .4, lamp .5) gives some of
 * both; later slots count only as far as the slots before chose a model ("nothing
 * more" ends the list). Kinds with fewer than MIN_COPIES expected copies are dropped.
 */
const MIN_COPIES = .5;
function dressing(answers) {
  const copies = new Map();
  let more = 1;
  for (let i = 1; i <= DRESSING_SLOTS; i++) {
    const slot = answers['scene.dressing.slot' + i];
    const probabilities = slot?.probabilities ?? (slot ? { [slot.choice]: 1 } : {});
    const count = interpolate(DRESSING_COPIES, (answers['scene.dressing.count' + i]?.score ?? 0) / (DRESSING_COUNTS.length - 1));
    for (const [option, p] of Object.entries(probabilities))
      if (option !== 'none') copies.set(option, (copies.get(option) ?? 0) + p * more * count);
    more *= 1 - (probabilities.none ?? 0);
  }
  return [...copies].filter(([, n]) => n >= MIN_COPIES).sort((a, b) => b[1] - a[1])
    .map(([option, n]) => { const [id, form] = option.split(':'); return { id, form: form ?? null, count: Math.round(n) }; });
}

// Value at a 0–1 position along evenly spaced stops.
function interpolate(stops, t) {
  const x = t * (stops.length - 1), i = Math.min(Math.floor(x), stops.length - 2);
  return stops[i] + (stops[i + 1] - stops[i]) * (x - i);
}

export const activeIds = plan => new Set(plan.subjects.map(s => s.id));
// What the next request carries over from a plan: hysteresis and the place's background models.
export const remember = plan => ({ active: activeIds(plan), setting: plan.setting, build: plan.build ?? null, dressing: plan.dressing ?? [] });

/*
 * Saved stories keep each page's plan. A plan saved before the scenery controls
 * (top-level light, shot, fog, rain, snow) is converted to the current shape,
 * with defaults for everything it lacks.
 */
// Older saved plans: background weights (shares of 100 spots) become a few copies each.
const LEGACY_COPIES = 8;
export function upgradePlan(plan) {
  if (plan.dressing?.some(pick => pick.count === undefined))
    plan = { ...plan, dressing: plan.dressing.map(({ id, form, weight = 0 }) => ({ id, form, count: Math.max(1, Math.round(weight * LEGACY_COPIES)) })) };
  if (plan.lighting) return plan;
  const base = interpret({});
  return {
    ...base,
    setting: plan.setting ?? null, unlisted: plan.unlisted ?? 0, wind: plan.wind ?? base.wind,
    lighting: { ...base.lighting, mood: plan.light ?? base.lighting.mood },
    camera: { ...base.camera, shot: plan.shot ?? base.camera.shot },
    fog: { ...base.fog, density: plan.fog ?? 0 },
    precipitation: { ...base.precipitation, rain: plan.rain ?? 0, snow: plan.snow ?? 0 },
    subjects: (plan.subjects ?? []).map(s => ({ focus: 0, ...s })),
  };
}
