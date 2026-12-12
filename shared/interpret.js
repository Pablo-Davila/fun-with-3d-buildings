/*
 * Maps Jev's answers to render targets. Distributions are blended by probability, so the scene glides as the
 * text changes rather than snapping to the top answer. Discrete choices (setting, count, who is on stage)
 * favour the previous plan, so nothing flickers while typing.
 */
import { settings, subjects, byId, UNSTATED, gaitsOf } from './catalog/index.js';
import {
  CATEGORY_IDS,
  membersOf,
  HOW_MANY,
  SKIES,
  LIGHT_DIRECTIONS,
  PRECIPITATION,
  WATERS,
  PARTICLES,
  SUBJECT_LIGHTS,
  SUBJECT_EMISSIONS,
  assignRoles,
} from './questions.js';
import { handiwork } from './work-plan.js';

// Casting thresholds:
//   ask      ask about a category's models: low, since a question is cheap and a miss drops a character
//   show     put a model on stage
//   keep     leave one on that is already there
//   support  let a category's best model stand in for a general word (a knife is a tool, but no axe)
//   stay     added to the rank of one on stage: wins a near-tie, not a correction
export const THRESHOLDS = { samePlace: 0.5, show: 0.5, keep: 0.35, ask: 0.3, support: 0.3, stay: 0.5 };

const presence = (answers, id) => answers[id + '.present']?.noul ?? 0;
const any = (answers, category) => answers['cast.' + category + '.any']?.noul ?? 0;
const unstated = (answers, group) => answers['cast.' + group + '.unstated']?.noul ?? 0;
// The categories whose models are asked about: those the page may be about, and the kind picked for someone
// unstated.
export const wantedCategories = answers =>
  CATEGORY_IDS.filter(
    category =>
      any(answers, category) >= THRESHOLDS.ask ||
      Object.keys(UNSTATED).some(
        group => answers['cast.' + group + '.as']?.choice === category && unstated(answers, group) >= THRESHOLDS.ask,
      ),
  );

/*
 * For someone the text leaves unstated ("a friend"), the kind to show (a man or a woman), per UNSTATED group:
 * that of one already on stage, or else random. Picked once on the server and returned as `cast.<group>.as`,
 * so the browser casts the same.
 */
export function pickUnstated(answers, previous = new Set(), random = Math.random) {
  const picks = {};
  for (const [group, { kinds }] of Object.entries(UNSTATED)) {
    if (unstated(answers, group) < THRESHOLDS.ask) continue;
    const kind =
      kinds.find(k => membersOf(k).some(s => previous.has(s.id))) ?? kinds[Math.floor(random() * kinds.length)];
    picks['cast.' + group + '.as'] = { type: 'choice', choice: kind, probabilities: { [kind]: 1 } };
  }
  return picks;
}
// How strongly to show something with this chance: 0 below 0.35, 1 above 0.75, eased between, so a hesitant
// answer doesn't leave a few stray raindrops.
export const sure = chance => {
  const t = Math.min(1, Math.max(0, (chance - 0.35) / 0.4));
  return t * t * (3 - 2 * t);
};
const likely = answer => sure(answer?.noul ?? 0);

// Probability-weighted mean of the numeric values assigned to options.
function expectation(answer, values) {
  let sum = 0,
    weight = 0;
  for (const [option, value] of Object.entries(values)) {
    const p = answer?.probabilities?.[option] ?? 0;
    sum += p * value;
    weight += p;
  }
  return weight > 0 ? { value: sum / weight, weight } : { value: 0, weight: 0 };
}

// Option probabilities normalised over `options`, falling back to a one-hot of `fallback`.
function distribution(answer, options, fallback) {
  const raw = options.map(option => answer?.probabilities?.[option] ?? 0);
  const total = raw.reduce((a, b) => a + b, 0);
  return Object.fromEntries(
    options.map((option, i) => [option, total > 0 ? raw[i] / total : option === fallback ? 1 : 0]),
  );
}

// How many different things of a category there are: the count answer's likeliest level (level 0 is one; the
// last of HOW_MANY, "or more", sets no limit).
function howMany(answer) {
  if (!answer) return Infinity;
  const levels = Object.entries(answer.probabilities ?? {});
  const level = levels.length ? Number(levels.reduce((a, b) => (b[1] > a[1] ? b : a))[0]) : Math.round(answer.score);
  return level >= HOW_MANY.length - 1 ? Infinity : level + 1;
}

/*
 * Who is on stage (questions.js castQuestions). In each category: the models Jev says yes to, best fits
 * first, as many as there are different things of that kind. With no yes ("a bird"), the best model, if its
 * own answer supports it. Someone unstated is shown as the kind picked for them, unless one of that kind is
 * cast.
 */
export function selectSubjects(answers, previous = new Set()) {
  const T = THRESHOLDS,
    active = new Set();
  for (const category of CATEGORY_IDS) {
    const members = membersOf(category),
      shown = members.find(s => previous.has(s.id));
    const best = answers['cast.' + category + '.best'],
      count = howMany(answers['cast.' + category + '.count']);
    const fit = s =>
      (previous.has(s.id) ? T.stay : 0) +
      (best?.probabilities?.[s.id] ?? (best?.choice === s.id ? 1 : 0)) +
      presence(answers, s.id);
    const cast = members
      .filter(s => presence(answers, s.id) >= (previous.has(s.id) ? T.keep : T.show))
      .sort((a, b) => fit(b) - fit(a))
      .slice(0, count);
    if (!cast.length && any(answers, category) >= (shown ? T.keep : T.show)) {
      const pick = shown ?? (members.length > 1 ? byId.get(best?.choice) : members[0]);
      if (pick && (pick === shown || presence(answers, pick.id) >= T.support)) cast.push(pick);
    }
    for (const s of cast) active.add(s.id);
  }
  for (const group of Object.keys(UNSTATED)) {
    const kind = answers['cast.' + group + '.as']?.choice;
    if (!kind) continue;
    const members = membersOf(kind),
      shown = members.find(s => previous.has(s.id));
    if (members.some(s => active.has(s.id)) || unstated(answers, group) < (shown ? T.keep : T.show)) continue;
    const pick = shown ?? byId.get(answers['cast.' + kind + '.best']?.choice);
    if (pick) active.add(pick.id);
  }
  return active;
}

// Jev's likeliest setting. The current one stays when Jev says it is the same place, or unless another
// clearly overtakes it.
export function chooseSetting(answers, previous) {
  if (previous && (answers['scene.place.same']?.noul ?? 0) >= THRESHOLDS.samePlace) return previous;
  const answer = answers['scene.place.setting'],
    top = answer?.choice,
    probabilities = answer?.probabilities ?? {};
  if (!settings.some(s => s.id === top)) return previous;
  if (previous && (probabilities[previous] ?? 0) >= (probabilities[top] ?? 0) - 0.15) return previous;
  return top;
}

const SIDE_X = { left: -1, center: 0, right: 1 };
const DEPTH_Z = { front: 1, middle: 0, back: -1 };
const FACING_YAW = { viewer: 0, right: Math.PI / 2, left: -Math.PI / 2, away: Math.PI };

// Which way a subject faces: `target` and `how` (facing.js) when Jev is sure of another subject, and its
// direction in the picture, for when there is none.
function facing(answers, id, others) {
  const answer = answers[id + '.facing'],
    target = answer?.choice;
  const direction = pictureFacing(answer);
  return others.has(target) && (answer.probabilities?.[target] ?? 1) >= 0.5
    ? { ...direction, target, how: likeliest(answers[id + '.facing_how'], ['toward', 'with', 'away']) }
    : direction;
}

function pictureFacing(answer) {
  let x = 0,
    z = 0,
    weight = 0;
  for (const [option, yaw] of Object.entries(FACING_YAW)) {
    const p = answer?.probabilities?.[option] ?? 0;
    x += p * Math.sin(yaw);
    z += p * Math.cos(yaw);
    weight += p;
  }
  return weight > 0 && Math.hypot(x, z) > 1e-3 ? { yaw: Math.atan2(x, z), weight } : { yaw: 0, weight: 0 };
}

// The option with the highest probability, or the first when unanswered.
function likeliest(answer, options) {
  return options.reduce(
    (best, option) => ((answer?.probabilities?.[option] ?? 0) > (answer?.probabilities?.[best] ?? 0) ? option : best),
    options[0],
  );
}

// The ties (from `ties(id)`, each { target, p }) of one circle among `ids`, or null when none run in a circle.
export function circle(ids, ties) {
  const done = new Set(),
    path = [];
  const visit = id => {
    const start = path.findIndex(tie => tie.from === id);
    if (start >= 0) return path.slice(start);
    if (done.has(id)) return null;
    for (const tie of ties(id)) {
      path.push({ ...tie, from: id });
      const loop = visit(tie.target);
      if (loop) return loop;
      path.pop();
    }
    done.add(id);
    return null;
  };
  for (const id of ids) {
    const loop = visit(id);
    if (loop) return loop;
  }
  return null;
}

/*
 * Placement among the cast: `on` (on top of another subject) and `by` ({ target, side }: beside it). Each
 * subject hangs off one other at most, `on` before `by`. When these and approach/follow run in a circle, a place
 * is dropped before a way there (the walk ends beside them anyway); among places, that of one already on stage
 * (`before`) before a newcomer's, since newcomers come to those already there; then the least certain first.
 */
function place(plans, answers, before = new Set()) {
  const sure = (key, ids) => {
    const answer = answers[key],
      top = answer?.choice;
    const p = answer?.probabilities?.[top] ?? (answer ? 1 : 0);
    return ids.has(top) && p >= 0.5 ? { target: top, p } : null;
  };
  const links = new Map();
  for (const plan of plans) {
    const def = byId.get(plan.id);
    const others = new Set(plans.filter(p => p.id !== plan.id).map(p => p.id)),
      // One rests on one of several; several rest together only on one.
      holders = new Set(plans.filter(p => others.has(p.id) && (plan.count === 1 || p.count === 1)).map(p => p.id));
    // A traveller isn't fixed beside something, but a rider or sailor stays on what carries them.
    if (def.travel === 'circle' || def.place === 'air') continue;
    const on = sure(plan.id + '.on', holders);
    if (on) links.set(plan.id, { ...on, kind: 'on' });
    else {
      const by = sure(plan.id + '.by', others);
      const company = by && plans.find(p => p.id === by.target);
      // Two travellers the text puts together share one path, unless one is on its own way to someone.
      const along = Boolean(by && !plan.interaction && plan.travel > 0.5 && company?.travel > 0.5);
      if (by && (plan.travel <= 0.5 || along))
        links.set(plan.id, {
          ...by,
          kind: 'by',
          side: likeliest(answers[plan.id + '.by_side'], ['front', 'back', 'left', 'right']),
          along,
        });
    }
  }
  // What each one's place or path depends on: what it stands on or beside, and whom it goes to (approach, follow).
  // These must not run in a circle (a dinosaur kept beside the man who chases it). A place goes before a way there,
  // since the walk ends beside them anyway; among ties of one kind, the least certain.
  const ties = id => {
    const plan = plans.find(p => p.id === id),
      link = links.get(id),
      going = plan.interaction;
    return [
      link && { target: link.target, p: link.p, place: true, before: before.has(id), drop: () => links.delete(id) },
      going && {
        target: going.target,
        p: answers[id + '.interaction']?.probabilities?.[going.kind] ?? 1,
        place: false,
        drop: () => delete plan.interaction,
      },
    ].filter(Boolean);
  };
  const weaker = (a, b) => {
    if (a.place !== b.place) return b.place ? b : a;
    if (a.place && a.before !== b.before) return b.before ? b : a;
    return b.p < a.p ? b : a;
  };
  for (
    let loop;
    (loop = circle(
      plans.map(p => p.id),
      ties,
    ));
  )
    loop.reduce(weaker).drop();
  // work_support is where a moved object starts; the general resting answer often names where it ends up.
  const moved = new Set(['pick_up', 'carry', 'kick', 'punch', 'push', 'throw', 'use', 'give']);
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
      plan.by = link.along
        ? { target: link.target, side: link.side, along: true, toward: false }
        : { target: link.target, side: link.side };
      if (link.along) plan.travel = 0;
    }
  }
}

function subjectPlan(subject, answers, active) {
  const a = control => answers[subject.id + '.' + control];
  const clips = Object.keys(subject.clips ?? {});
  const plan = {
    id: subject.id,
    presence: presence(answers, subject.id),
    count: a('count')?.number ?? 1,
    side: expectation(a('side'), SIDE_X),
    depth: expectation(a('depth'), DEPTH_Z),
    // Score 0–4 → 0.35×…2.8× the real-world size, 1× at "normal".
    scale: 2 ** (((a('size')?.score ?? 2) - 2) * 0.75),
    facing: facing(answers, subject.id, new Set([...active].filter(id => id !== subject.id))),
    // Score 0–4 → playback and travel speed 0.4×…1.6×.
    pace: 0.4 + 0.3 * (a('pace')?.score ?? 2),
    // One action at a time: a blend of standing and sitting sinks half into the ground. Clips crossfade on a
    // change.
    clips: Object.fromEntries(clips.map(c => [c, c === likeliest(a('motion'), clips) ? 1 : 0])),
    travel: subject.travel === 'circle' ? 1 : subject.travel === 'line' ? (a('travel')?.noul ?? 0) : 0,
  };
  if (a('gait')) plan.gait = likeliest(a('gait'), gaitsOf(subject));
  plan.focus =
    answers['scene.camera.main']?.probabilities?.[subject.id] ??
    (answers['scene.camera.main']?.choice === subject.id ? 1 : 0);
  plan.light = distribution(a('light'), Object.keys(SUBJECT_LIGHTS), 'none');
  plan.emit = distribution(a('emit'), Object.keys(SUBJECT_EMISSIONS), 'none');
  if (subject.spin) plan.spin = a('spin')?.noul ?? 1;
  if (subject.rock) plan.rock = a('rock')?.noul ?? 0;
  if (subject.bob) plan.afloat = a('afloat')?.noul ?? 1;
  if (subject.forms) plan.form = a('form')?.choice ?? Object.keys(subject.forms)[0];
  return plan;
}

/*
 * The plan: everything the renderer needs, all weights 0–1. previous: { active (subject ids), setting, build
 * } from the last plan.
 */
export function interpret(answers, previous = {}) {
  const active = selectSubjects(answers, previous.active ?? new Set());
  // What someone needs for what they do is in the scene too, named or not.
  for (const id of [...active]) {
    const { tool } = handiwork(id, answers) ?? {};
    if (tool) active.add(tool);
  }
  const scene = key => answers['scene.' + key];
  const level = (key, fallback = 0) => (scene(key)?.score ?? fallback) / 4;
  const amount = 0.15 + 0.85 * level('precipitation.amount');
  const setting = chooseSetting(answers, previous.setting ?? null);
  const plans = subjects.filter(s => active.has(s.id)).map(s => subjectPlan(s, answers, active));
  // Only grounded actors and targets. Ignore stale, self and cyclic links.
  const grounded = id => {
    const def = byId.get(id);
    return def && def.travel !== 'circle' && !def.elevation && (!def.place || def.place === 'ground');
  };
  for (const plan of plans) {
    const kind = answers[plan.id + '.interaction']?.choice,
      target = answers[plan.id + '.target']?.choice;
    const other = plans.find(p => p.id === target),
      def = byId.get(plan.id);
    if (
      ['approach', 'follow'].includes(kind) &&
      def.travel === 'line' &&
      grounded(plan.id) &&
      grounded(target) &&
      Object.values(def.clips ?? {}).some(c => c.speed > 0) &&
      other &&
      target !== plan.id
    )
      plan.interaction = { kind, target };
  }
  place(plans, answers, previous.active);
  return {
    setting,
    lighting: {
      sky: distribution(scene('lighting.sky'), Object.keys(SKIES), 'light'),
      direction: distribution(scene('lighting.direction'), Object.keys(LIGHT_DIRECTIONS), 'front'),
      spotlight: likely(scene('lighting.spotlight')),
    },
    look: { glow: level('look.glow') },
    fog: { density: level('fog.density'), ground: likely(scene('fog.ground')) },
    sky: {
      clouds: level('sky.clouds'),
      stars: likely(scene('sky.stars')),
      shootingStars: likely(scene('sky.shooting_stars')),
    },
    precipitation: Object.fromEntries([
      ...Object.keys(PRECIPITATION).map(k => [k, likely(scene('precipitation.' + k)) * amount]),
      ['lightning', likely(scene('precipitation.lightning'))],
    ]),
    wind: level('wind.strength', 1),
    particles: Object.fromEntries(Object.keys(PARTICLES).map(name => [name, likely(scene('particles.' + name))])),
    ground: {
      snow: level('ground.snow'),
      puddles: level('ground.puddles'),
      current: level('ground.current', 2),
    },
    // How the place's land lies, answered when the place changes and kept while it stays.
    build: answers['scene.place.water']
      ? {
          water: distribution(scene('place.water'), Object.keys(WATERS), 'none'),
          hills: level('place.hills'),
          mountains: likely(scene('place.mountains')),
        }
      : setting === previous.setting
        ? (previous.build ?? null)
        : null,
    unlisted: answers['cast.unlisted']?.noul ?? 0,
    roles: rolesOf(plans, answers, previous.roles),
    subjects: plans,
  };
}

export const activeIds = plan => new Set(plan.subjects.map(s => s.id));
// What the next request carries over from a plan.
export const remember = plan => ({
  active: activeIds(plan),
  setting: plan.setting,
  build: plan.build ?? null,
  roles: plan.roles ?? {},
  counts: Object.fromEntries(plan.subjects.map(s => [s.id, s.count])),
});

// Who each character on stage plays: the word Jev named them by, or their role from before.
function rolesOf(plans, answers, previous = {}) {
  const ids = plans.map(p => p.id);
  if (ids.some(id => answers[id + '.character']))
    return assignRoles(
      ids.filter(id => answers[id + '.character']),
      answers,
    );
  return Object.fromEntries(ids.filter(id => typeof previous?.[id] === 'string').map(id => [id, previous[id]]));
}

// Light moods and times of day in older saved plans, and the sky each now is.
const OLD_SKIES = {
  daylight: 'light',
  overcast: 'light',
  dramatic: 'light',
  underwater: 'light',
  day: 'light',
  golden: 'sunset',
  blue_hour: 'dark',
  dusk: 'dark',
  night: 'dark',
  candlelit: 'dark',
  spooky: 'dark',
  neon: 'dark',
};
const skyOf = old => {
  const sky = Object.fromEntries(Object.keys(SKIES).map(s => [s, 0]));
  for (const [name, w] of Object.entries(old ?? { light: 1 })) sky[OLD_SKIES[name] ?? 'light'] += w;
  return sky;
};
// Places in older saved plans that are no longer offered, and the place each now is.
const RENAMED_SETTINGS = {
  meadow: 'grassland',
  autumn_forest: 'deciduousForest',
  snow_field: 'tundra',
  mountain: 'alpineMeadow',
  beach: 'coast',
  lake_dawn: 'grassland',
  night_street: 'none',
  courtyard: 'none',
  city: 'none',
  sunset_path: 'grassland',
  storm: 'grassland',
  open_water: 'deepOcean',
  indoors: 'none',
};
// Converts a plan saved in an older shape to the current one, with defaults for what it lacks.
export function upgradePlan(plan) {
  if (plan.build && !plan.build.water) {
    const water = plan.ground?.water ?? {};
    plan = {
      ...plan,
      build: {
        water: { none: water.none ?? 1, river: water.river ?? 0, shore: water.sea ?? 0 },
        hills: plan.build.hills ?? 0,
        mountains: plan.ground?.mountains ?? 0,
      },
    };
  }
  if (plan.setting && !settings.some(s => s.id === plan.setting))
    plan = { ...plan, setting: RENAMED_SETTINGS[plan.setting] ?? null };
  if (plan.dressing || plan.camera) {
    const { dressing, camera, ...rest } = plan;
    plan = rest;
  }
  if (plan.lighting && !plan.lighting.sky) {
    const { mood, time, rim, ...lighting } = plan.lighting;
    plan = { ...plan, lighting: { ...lighting, sky: skyOf(time ?? mood) } };
  }
  if (plan.subjects?.some(s => s.faces))
    plan = {
      ...plan,
      subjects: plan.subjects.map(({ faces, ...s }) =>
        faces ? { ...s, facing: { yaw: 0, weight: 0, ...s.facing, target: faces, how: 'toward' } } : s,
      ),
    };
  if (plan.lighting) return plan;
  const base = interpret({});
  return {
    ...base,
    setting: plan.setting ?? null,
    unlisted: plan.unlisted ?? 0,
    wind: plan.wind ?? base.wind,
    lighting: { ...base.lighting, sky: plan.light ? skyOf(plan.light) : base.lighting.sky },
    fog: { ...base.fog, density: plan.fog ?? 0 },
    precipitation: { ...base.precipitation, rain: plan.rain ?? 0, snow: plan.snow ?? 0 },
    subjects: (plan.subjects ?? []).map(s => ({ focus: 0, ...s })),
  };
}
