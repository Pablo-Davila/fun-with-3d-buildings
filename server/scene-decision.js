import { byId } from '../shared/catalog/index.js';
import {
  STATE_TASK,
  STEP_TASK,
  NEW_SCENE_TASK,
  ROLES_TASK,
  PAGE_CHARS,
  MAX_COUNT,
  storyContext,
  withRoles,
  isCharacter,
  nameWords,
  characterQuestions,
  assignRoles,
  recentPages,
  sceneQuestions,
  samePlaceQuestion,
  categoryQuestions,
  castQuestions,
  detailQuestions,
  workQuestions,
  movementQuestions,
  placementQuestions,
  placeQuestions,
  mainQuestion,
  stepQuestions,
  actorQuestion,
  membersOf,
} from '../shared/questions.js';
import { selectSubjects, chooseSetting, wantedCategories, pickUnstated } from '../shared/interpret.js';
import { sceneCut } from '../shared/continue-scene.js';
import { askJev } from './jev.js';
import { countCast } from './count-cast.js';
import { bindCharacterRoles } from '../shared/character-identity.js';

const details = (ids, options) => Object.assign({}, ...ids.map(id => detailQuestions(byId.get(id), options)));

/*
 * Jev's answers for one /api/scene request: a page, or one step of it. Up to four rounds (marked below);
 * steady typing costs only the first. The language model counts newcomers, and those whose number the step
 * changes (count-cast.js). Returns [status, body].
 *
 *   page       the text to draw
 *   story      the earlier pages, oldest first, and `number`, this page's number
 *   active     the subject ids on stage
 *   setting    the place shown (null for none), and `built`, whether it is
 *   roles      who each character model plays
 *   counts     how many of each subject are on stage
 *   work       also ask about interactions
 *   sequence   a step of a page, with pageRequest (the whole page), played (its steps already played),
 *              pageStart, sceneBreak (the author's new scene) and world (who holds, sits on or stands on what)
 */
export async function decideScene(input = {}, key, request = fetch, count = countCast) {
  input ??= {};
  const started = performance.now();
  const invalid = check(input, key);
  if (invalid) return invalid;
  const { page, story = [], active = [], setting = null, built = true, roles: given = {} } = input;
  const sequence = input.sequence === true,
    sceneBreak = input.sceneBreak === true,
    work = input.work === true;
  const before = (Array.isArray(active) ? active : []).filter(id => byId.has(id));
  const onStage = sceneBreak ? [] : before;
  const pages = story.map(p => p.trim()).filter(Boolean);
  const played = sequence ? (input.played ?? []) : [];
  const context = storyContext(pages, { number: input.number, played });
  const roles = knownRoles(given);
  const state = jevState(input, { page, context, setting, onStage, roles });
  const calls = [];
  const ask = async (label, questions) => {
    const result = await askJev(state, questions, key, request, 'jev: ' + label);
    if (result[0] === 200)
      calls.push({ label, questions: Object.keys(questions).length, tokens: result[1].tokens, ms: result[1].ms });
    return result;
  };
  // Who starts the action, asked only for a step whose interactions are asked about.
  const actor = ids => (sequence && work ? actorQuestion(ids) : {});

  // 1. The scene, the categories, and the subjects already on stage.
  const shown = [...new Set(onStage.map(id => byId.get(id).category))];
  const first = await ask(
    'scene and cast',
    withRoles(roles, () => ({
      ...sceneQuestions(),
      ...(context && samePlaceQuestion()),
      ...categoryQuestions(),
      ...castQuestions(shown),
      ...details(onStage, { work, cast: onStage }),
      ...mainQuestion(onStage),
      ...(sequence && stepQuestions({ pageStart: input.pageStart === true, sceneBreak, before, onStage })),
      ...actor(onStage),
    })),
  );
  if (first[0] !== 200) return first;
  const answers = { ...first[1].answers, ...pickUnstated(first[1].answers, new Set(onStage)) };
  if (sceneBreak) answers['sequence.scene'] = { type: 'choice', choice: 'cut', probabilities: { cut: 1 } };

  // 2. The models of the other categories the page may be about, and how a new place's land lies.
  const moved = sceneCut(answers);
  const place = chooseSetting(answers, moved || typeof setting !== 'string' ? null : setting);
  const build = place && (place !== setting || !built) ? placeQuestions(place) : {};
  const wanted = wantedCategories(answers).filter(category => !shown.includes(category));
  if (wanted.length || Object.keys(build).length) {
    const second = await ask('more cast and the place', { ...castQuestions(wanted), ...build });
    if (second[0] !== 200) return second;
    Object.assign(answers, second[1].answers);
  }

  const named = await nameCharacters(ask, {
    sequence,
    page,
    pages: [...pages, ...played],
    roles,
    answers,
    onStage,
    cast: [...selectSubjects(answers, new Set(onStage))],
  });
  if (named.error) return named.error;
  const { cast, arriving, aliases } = named;

  // Counted while Jev answers the last round.
  const known = knownCounts(input.counts, onStage),
    countStarted = performance.now();
  let countMs = 0;
  const recount = cast.filter(
    id => !known[id] || !sequence || moved || (answers['sequence.number.' + id]?.noul ?? 0) >= 0.5,
  );
  const counting = Promise.resolve(
    count({
      step: page,
      page: input.pageRequest ?? page,
      story: recentPages(pages),
      ids: recount,
      cast,
      roles,
      now: known,
    }),
  ).then(counted => {
    countMs = Math.round(performance.now() - countStarted);
    return counted;
  });

  // 3. The details of newcomers. Those on stage are asked again about the main subject, targets and
  // placements, as their first answers couldn't name the newcomers.
  if (arriving.length) {
    // The world now includes the newcomers; after a move, only those who came along.
    if (state.world)
      state.world.present = [...new Set([...(moved ? [] : onStage.filter(id => !aliases[id])), ...cast])];
    const third = await ask(
      'newcomers',
      withRoles(roles, () => {
        const staying = onStage.filter(id => cast.includes(id) && !arriving.includes(id));
        return {
          ...details(arriving, { work, cast }),
          ...Object.assign(
            {},
            ...staying.map(id => ({
              ...(work && workQuestions(byId.get(id), cast)),
              ...placementQuestions(byId.get(id), cast),
              ...movementQuestions(byId.get(id), cast),
            })),
          ),
          ...mainQuestion(cast),
          ...actor(cast),
        };
      }),
    );
    if (third[0] !== 200) return third;
    Object.assign(answers, third[1].answers);
  }
  const counted = await counting,
    counts = { ...known, ...counted };
  for (const id of cast) answers[id + '.count'] = { type: 'number', number: counts[id] ?? 1 };
  return [
    200,
    {
      answers,
      aliases,
      roles: sequence ? roles : Object.fromEntries(cast.filter(id => roles[id]).map(id => [id, roles[id]])),
      model: first[1].model,
      calls,
      inputTokens: calls.reduce((sum, call) => sum + call.tokens, 0),
      // The count runs alongside Jev's last round; `ms` is the whole request's time on the server.
      count: recount.length ? { ids: recount, counted: Object.keys(counted), ms: countMs } : null,
      ms: Math.round(performance.now() - started),
    },
  ];
}

// An error reply for a request that can't be asked, else null.
function check({ page, pageRequest, story = [], played = [], number }, key) {
  if ([page, pageRequest ?? page].some(text => typeof text !== 'string' || !text.trim() || text.length > PAGE_CHARS))
    return [400, { error: `Enter 1–${PAGE_CHARS.toLocaleString('en')} characters.` }];
  const texts = (list, most) =>
    Array.isArray(list) && list.length <= most && list.every(p => typeof p === 'string' && p.length <= PAGE_CHARS);
  if (!texts(story, Infinity) || !texts(played, 48) || !(number == null || (Number.isInteger(number) && number >= 1)))
    return [400, { error: 'Invalid story pages.' }];
  if (!key) return [503, { error: 'Add TYPESAFE_API_KEY to .env to enable live scenes.' }];
  return null;
}

// Who each character model on stage plays, carried over from the step or page before.
const knownRoles = given =>
  Object.fromEntries(
    Object.entries(given && typeof given === 'object' ? given : {}).filter(
      ([id, word]) => isCharacter(id) && typeof word === 'string' && /^\p{L}[\p{L}'’-]{0,29}$/u.test(word),
    ),
  );

// How many of each subject were on stage before.
const knownCounts = (given, onStage) =>
  Object.fromEntries(
    Object.entries(given && typeof given === 'object' ? given : {}).filter(
      ([id, n]) => onStage.includes(id) && Number.isInteger(n) && n >= 1 && n <= MAX_COUNT,
    ),
  );

// What Jev is told besides the questions. `roles` stays the same object, so roles named later are sent too.
function jevState(input, { page, context, setting, onStage, roles }) {
  const task = [STATE_TASK],
    state = { task: '', ...(context && { story: context }), page };
  if (input.sequence === true) {
    task.push(STEP_TASK);
    const facts = ['holding', 'seated', 'supported'].map(k => [
      k,
      Object.fromEntries(
        Object.entries(input.world?.[k] ?? {}).filter(([item, owner]) => byId.has(item) && byId.has(owner)),
      ),
    ]);
    state.sceneBreak = input.sceneBreak === true;
    // A new scene starts with no place: Jev infers one from its own words.
    state.world = { ...Object.fromEntries(facts), setting: state.sceneBreak ? null : setting, present: onStage };
    state.pageStart = input.pageStart === true;
    if (state.sceneBreak) task.push(NEW_SCENE_TASK);
  }
  state.roles = roles;
  state.previousRoles = { ...roles };
  state.task = [...task, ROLES_TASK].join(' ');
  return state;
}

/*
 * With two or more characters of one kind, "the girl" could be any of them, so Jev first names who each one
 * plays (questions.js characterQuestions). Anyone on stage whose role changed is asked their questions again.
 * Updates `roles` and `answers`; returns the cast, who is arriving, and which models turned out to be someone
 * already on stage (`aliases`).
 */
async function nameCharacters(ask, { sequence, page, pages, roles, answers, onStage, cast }) {
  const arriving = cast.filter(id => !onStage.includes(id));
  const kind = id => byId.get(id).category.split('/')[0];
  const characters = [...new Set([...cast, ...(sequence ? onStage : [])])].filter(isCharacter);
  const unnamed = sequence && characters.some(id => !roles[id]);
  const alike = characters.some(id => characters.some(other => other !== id && kind(other) === kind(id)));
  if (!unnamed && !alike) return { cast, arriving, aliases: {} };
  const questions = characterQuestions(characters, nameWords([page, ...recentPages(pages).reverse()]), roles);
  const named = Object.keys(questions).length ? await ask('who plays whom', questions) : [200, { answers: {} }];
  if (named[0] !== 200) return { error: named };
  Object.assign(answers, named[1].answers);
  if (sequence) {
    const bound = bindCharacterRoles(roles, characters, named[1].answers);
    const recast = [...new Set(cast.map(id => bound.aliases[id] ?? id))];
    for (const canonical of Object.values(bound.aliases)) answers[canonical + '.present'] = { type: 'noul', noul: 1 };
    // The cast is settled: a merged model's place is not taken by another model of its category.
    for (const category of new Set(Object.keys(bound.aliases).map(id => byId.get(id).category)))
      for (const { id } of membersOf(category))
        if (!recast.includes(id)) answers[id + '.present'] = { type: 'noul', noul: 0 };
    Object.assign(roles, bound.roles);
    return { cast: recast, arriving: recast.filter(id => !onStage.includes(id)), aliases: bound.aliases };
  }
  const fresh = assignRoles(characters, named[1].answers);
  const changed = onStage.filter(id => fresh[id] && fresh[id] !== roles[id]);
  for (const id of Object.keys(roles)) delete roles[id];
  Object.assign(roles, fresh);
  return { cast, arriving: [...new Set([...arriving, ...changed])], aliases: {} };
}
