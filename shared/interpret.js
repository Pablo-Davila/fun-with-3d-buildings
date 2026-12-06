/*
 * Maps Jev answers to render targets. Wherever an answer is a distribution,
 * the target blends every option by its probability (as jev-face blends poses),
 * so the scene glides as the text changes instead of snapping to the top
 * answer. Discrete choices (setting, count, who is on stage) use hysteresis
 * against the previous plan to stop flicker while typing.
 */
import { settings, subjects, byId, UNSTATED } from './catalog/index.js';
import { CATEGORY_IDS, membersOf, COLORS, SKIES, LIGHT_DIRECTIONS, SHOTS, CAMERA_SIDES, CAMERA_MOVES, GRADES, PRECIPITATION, WATERS, PARTICLES, SUBJECT_LIGHTS, SUBJECT_EMISSIONS, assignRoles } from './questions.js';

// Casting thresholds: "keep" applies to what is already on stage; a category's models are
// asked about from "ask", lower than "show", as one more question costs little and a
// missed one leaves a character out; a category's best model stands in for a general word
// only with "support" from its own question (a knife is a tool, but no axe); a model on stage
// is ranked "stay" higher, enough to win a near-tie ("a bird" while typing), not to keep a
// stork once the bird is said to be a flamingo.
export const THRESHOLDS = { samePlace: .5, show: .5, keep: .35, ask: .3, support: .3, stay: .5 };

const presence = (answers, id) => answers[id + '.present']?.noul ?? 0;
const any = (answers, category) => answers['cast.' + category + '.any']?.noul ?? 0;
const unstated = (answers, group) => answers['cast.' + group + '.unstated']?.noul ?? 0;
// The categories whose models are asked about: those the page may be about, and the kind
// picked for someone it leaves unstated.
export const wantedCategories = answers => CATEGORY_IDS.filter(category => any(answers, category) >= THRESHOLDS.ask ||
  Object.keys(UNSTATED).some(group => answers['cast.' + group + '.as']?.choice === category && unstated(answers, group) >= THRESHOLDS.ask));

/*
 * The kind to show someone the text leaves unstated as ("a friend": a man or a woman), for
 * each UNSTATED group the page may be about: the kind of one already on stage, so nobody
 * swaps while typing, or else one at random. Picked once on the server and returned with
 * Jev's answers as `cast.<group>.as`, so the browser casts the same.
 */
export function pickUnstated(answers, previous = new Set(), random = Math.random) {
  const picks = {};
  for (const [group, { kinds }] of Object.entries(UNSTATED)) {
    if (unstated(answers, group) < THRESHOLDS.ask) continue;
    const kind = kinds.find(k => membersOf(k).some(s => previous.has(s.id))) ?? kinds[Math.floor(random() * kinds.length)];
    picks['cast.' + group + '.as'] = { type: 'choice', choice: kind, probabilities: { [kind]: 1 } };
  }
  return picks;
}
// How strongly to show something Jev gives this chance (a yes/no, or one option of a
// choice): 0 below 0.35, 1 above 0.75, eased between, so a hesitant answer doesn't
// leave a few stray raindrops.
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
 * Who is on stage (questions.js, castQuestions): in each category, the models Jev says yes
 * to, as many as the page's different things of that kind, the best fits first (those
 * already on stage win near-ties, so nothing swaps while typing). A category the page is about with no
 * model said yes to (it names only the general kind: "a bird") shows its best model, if
 * that model's own answer gives it some support. Someone the text leaves unstated ("a friend")
 * is shown as the kind picked for them (pickUnstated), unless one of that kind is cast already.
 */
// How many different things of a category the page is about: the likeliest level of the count answer (level 0 is one).
function howMany(answer) {
  if (!answer) return Infinity;
  const levels = Object.entries(answer.probabilities ?? {});
  return 1 + (levels.length ? Number(levels.reduce((a, b) => b[1] > a[1] ? b : a)[0]) : Math.round(answer.score));
}

export function selectSubjects(answers, previous = new Set()) {
  const T = THRESHOLDS, active = new Set();
  for (const category of CATEGORY_IDS) {
    const members = membersOf(category), shown = members.find(s => previous.has(s.id));
    const best = answers['cast.' + category + '.best'], count = howMany(answers['cast.' + category + '.count']);
    const fit = s => (previous.has(s.id) ? T.stay : 0) + (best?.probabilities?.[s.id] ?? (best?.choice === s.id ? 1 : 0)) + presence(answers, s.id);
    const cast = members.filter(s => presence(answers, s.id) >= (previous.has(s.id) ? T.keep : T.show))
      .sort((a, b) => fit(b) - fit(a)).slice(0, count);
    if (!cast.length && any(answers, category) >= (shown ? T.keep : T.show)) {
      const pick = shown ?? (members.length > 1 ? byId.get(best?.choice) : members[0]);
      if (pick && (pick === shown || presence(answers, pick.id) >= T.support)) cast.push(pick);
    }
    for (const s of cast) active.add(s.id);
  }
  for (const group of Object.keys(UNSTATED)) {
    const kind = answers['cast.' + group + '.as']?.choice;
    if (!kind) continue;
    const members = membersOf(kind), shown = members.find(s => previous.has(s.id));
    if (members.some(s => active.has(s.id)) || unstated(answers, group) < (shown ? T.keep : T.show)) continue;
    const pick = shown ?? byId.get(answers['cast.' + kind + '.best']?.choice);
    if (pick) active.add(pick.id);
  }
  return active;
}

// Every page takes place somewhere: Jev's likeliest setting, inferred when the text
// doesn't say. Stay on the current one when Jev says the page is in the same place as the
// last, or unless another clearly overtakes it.
export function chooseSetting(answers, previous) {
  if (previous && (answers['scene.place.same']?.noul ?? 0) >= THRESHOLDS.samePlace) return previous;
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
    // A traveller is not glued beside something, but someone on or in a thing
    // (a sailor, a rider) stays with it. That thing does the moving.
    if (def.travel === 'circle' || def.place === 'air') continue;
    const on = sure(plan.id + '.on', others);
    if (on) links.set(plan.id, { ...on, kind: 'on' });
    else {
      const by = sure(plan.id + '.by', others);
      const company = by && plans.find(p => p.id === by.target);
      // Two travellers the text puts together share one path. A walker stays
      // free of something that is standing still.
      const along = Boolean(by && plan.travel > .5 && company?.travel > .5);
      if (by && (plan.travel <= .5 || along)) links.set(plan.id, { ...by, kind: 'by', side: likeliest(answers[plan.id + '.by_side'], ['front', 'back', 'left', 'right']), along });
    }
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
  // work_support is where a moved object starts. The general resting answer often
  // names where a carry ends ("on the table"), which would stage the person there.
  const moved = new Set(['pick_up', 'carry', 'kick', 'punch', 'push', 'throw', 'water', 'give']);
  for (const actor of plans) {
    if (!moved.has(answers[actor.id + '.work']?.choice)) continue;
    const target = plans.find(p => p.id === answers[actor.id + '.work_target']?.choice);
    if (!target || target.id === actor.id) continue;
    const surface = plans.find(p => p.id === answers[actor.id + '.work_support']?.choice);
    if (surface && surface !== target) {
      if (links.get(surface.id)?.target === target.id) links.delete(surface.id);
      links.set(target.id, { target: surface.id, p: 1, kind: 'on' });
    } else links.delete(target.id);
  }
  for (const plan of plans) {
    const link = links.get(plan.id);
    if (link?.kind === 'on') {
      plan.on = link.target;
      plan.travel = 0;
      // Jev chooses the posture from what is being ridden. No answer leaves the motion clip alone.
      const posture = answers[plan.id + '.posture']?.choice;
      const clip = posture === 'sit' ? 'sit' : posture === 'stand' ? 'idle' : null;
      if (clip && plan.clips && Object.hasOwn(plan.clips, clip)) {
        for (const name of Object.keys(plan.clips)) plan.clips[name] = name === clip ? 1 : 0;
      }
    }
    if (link?.kind === 'by') {
      plan.by = link.along ? { target: link.target, side: link.side, along: true, toward: false } : { target: link.target, side: link.side };
      if (link.along) plan.travel = 0;
    }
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
  if (subject.bob) plan.afloat = a('afloat')?.noul ?? 1;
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
 * previous: { active: Set of subject ids, setting: id | null, build } from the last plan.
 * Returns everything the renderer needs; all weights are 0–1.
 */
export function interpret(answers, previous = {}) {
  const active = selectSubjects(answers, previous.active ?? new Set());
  const scene = key => answers['scene.' + key];
  const level = (key, fallback = 0) => (scene(key)?.score ?? fallback) / 4;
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
    lighting: {
      sky: distribution(scene('lighting.sky'), Object.keys(SKIES), 'light'),
      direction: distribution(scene('lighting.direction'), Object.keys(LIGHT_DIRECTIONS), 'front'),
      spotlight: likely(scene('lighting.spotlight')),
    },
    camera: {
      shot: distribution(scene('camera.shot'), Object.keys(SHOTS), 'medium'),
      side: distribution(scene('camera.side'), Object.keys(CAMERA_SIDES), 'front'),
      lens: level('camera.lens', 2),
      move: distribution(scene('camera.move'), Object.keys(CAMERA_MOVES), 'still'),
    },
    look: {
      glow: level('look.glow'), vignette: level('look.vignette'),
      grade: distribution(scene('look.grade'), Object.keys(GRADES), 'neutral'), miniature: likely(scene('look.miniature')),
    },
    fog: { density: level('fog.density'), ground: likely(scene('fog.ground')) },
    sky: {
      clouds: level('sky.clouds'),
      stars: likely(scene('sky.stars')), shootingStars: likely(scene('sky.shooting_stars')),
    },
    precipitation: Object.fromEntries([
      ...Object.keys(PRECIPITATION).map(k => [k, likely(scene('precipitation.' + k)) * amount]),
      ['lightning', likely(scene('precipitation.lightning'))],
    ]),
    wind: level('wind.strength', 1),
    particles: Object.fromEntries(Object.keys(PARTICLES).map(name => [name, likely(scene('particles.' + name))])),
    ground: {
      snow: level('ground.snow'), puddles: level('ground.puddles'), current: level('ground.current', 2),
    },
    // How the place's land lies, answered when the place changes and kept while it stays.
    build: answers['scene.place.water'] ? {
      water: distribution(scene('place.water'), Object.keys(WATERS), 'none'),
      hills: level('place.hills'),
      mountains: likely(scene('place.mountains')),
    } : setting === previous.setting ? previous.build ?? null : null,
    unlisted: answers['cast.unlisted']?.noul ?? 0,
    roles: rolesOf(plans, answers, previous.roles),
    subjects: plans,
  };
}

export const activeIds = plan => new Set(plan.subjects.map(s => s.id));
// What the next request carries over from a plan: hysteresis, and the place with how its land lies.
export const remember = plan => ({ active: activeIds(plan), setting: plan.setting, build: plan.build ?? null, roles: plan.roles ?? {} });

// Who each character model on stage plays (questions.js characterQuestions): the words Jev named
// them by when it was asked, else the roles kept from before.
function rolesOf(plans, answers, previous = {}) {
  const ids = plans.map(p => p.id);
  if (ids.some(id => answers[id + '.character'])) return assignRoles(ids.filter(id => answers[id + '.character']), answers);
  return Object.fromEntries(ids.filter(id => typeof previous?.[id] === 'string').map(id => [id, previous[id]]));
}

/*
 * Saved stories keep each page's plan; one saved in an older shape is converted to the
 * current one, with defaults for everything it lacks.
 */
// Places saved plans may name that are no longer offered, and the place each now is.
// The light moods and times of day saved plans may hold, and the sky each now is.
const OLD_SKIES = {
  daylight: 'light', overcast: 'light', dramatic: 'light', underwater: 'light', day: 'light',
  golden: 'sunset', blue_hour: 'dark', dusk: 'dark', night: 'dark', candlelit: 'dark', spooky: 'dark', neon: 'dark',
};
const skyOf = old => {
  const sky = Object.fromEntries(Object.keys(SKIES).map(s => [s, 0]));
  for (const [name, w] of Object.entries(old ?? { light: 1 })) sky[OLD_SKIES[name] ?? 'light'] += w;
  return sky;
};
const RENAMED_SETTINGS = {
  meadow: 'grassland', autumn_forest: 'deciduousForest', snow_field: 'tundra', mountain: 'alpineMeadow', beach: 'coast',
  lake_dawn: 'grassland', night_street: 'city', courtyard: 'city', sunset_path: 'grassland', storm: 'grassland', open_water: 'deepOcean',
};
export function upgradePlan(plan) {
  if (plan.build && !plan.build.water) {
    const water = plan.ground?.water ?? {};
    plan = { ...plan, build: {
      water: { none: water.none ?? 1, river: water.river ?? 0, shore: water.sea ?? 0 },
      hills: plan.build.hills ?? 0, mountains: plan.ground?.mountains ?? 0,
    } };
  }
  if (plan.setting && !settings.some(s => s.id === plan.setting)) plan = { ...plan, setting: RENAMED_SETTINGS[plan.setting] ?? 'indoors' };
  if (plan.dressing) { const { dressing, ...rest } = plan; plan = rest; }
  if (plan.lighting && !plan.lighting.sky) { const { mood, time, rim, ...lighting } = plan.lighting; plan = { ...plan, lighting: { ...lighting, sky: skyOf(time ?? mood) } }; }
  if (plan.lighting) return plan;
  const base = interpret({});
  return {
    ...base,
    setting: plan.setting ?? null, unlisted: plan.unlisted ?? 0, wind: plan.wind ?? base.wind,
    lighting: { ...base.lighting, sky: plan.light ? skyOf(plan.light) : base.lighting.sky },
    camera: { ...base.camera, shot: plan.shot ?? base.camera.shot },
    fog: { ...base.fog, density: plan.fog ?? 0 },
    precipitation: { ...base.precipitation, rain: plan.rain ?? 0, snow: plan.snow ?? 0 },
    subjects: (plan.subjects ?? []).map(s => ({ focus: 0, ...s })),
  };
}
