/*
 * Builds Jev's questions from the catalog, on the server (to ask) and in the browser (to label the readings
 * panel).
 *
 * Keys
 *   scene.<section>.<control>   scenery (sections as in docs/SCENERY.md)
 *   cast.<category>.<control>   is the page about anything of a category, and which model shows it best
 *   cast.unlisted               something the catalog has no model for
 *   <subject id>.<control>      one subject's presence and details
 *
 * What is asked (server/scene-decision.js)
 *   always                      the scene questions, and one per category
 *   a category's models         when the page may be about that kind
 *   a subject's details         while it is on stage or just cast
 *   the place's land            when the place changes
 */
import { settings, subjects, byId, CATEGORIES, UNSTATED, CONTACT_RIGS, gaitsOf } from './catalog/index.js';
import { assetStateQuestions } from './asset-state.js';
import { oneLine } from './one-line.js';

const noul = (instructions, criteria) => ({ type: 'noul', instructions, ...(criteria && { criteria }) });
const choice = (instructions, criteria) => ({ type: 'choice', instructions, criteria });
const score = (instructions, criteria) => ({ type: 'score', instructions, criteria });

// Guidance shared by many questions, sent once per request.
export const STATE_TASK = oneLine`
  A live 3D scene illustrates one page of a children's storybook while it is typed, using only a catalog of 3D
  models.
  "page" is the page being drawn; "story" holds the earlier pages, numbered, and for a step the steps of this page
  already played, as context only. Questions about "the text" or "the final scene" mean this page's scene.
  Use the earlier pages to resolve what the page refers to (who "she" or "the dog" is, their colors) and keep the
  place, time and weather unless the page changes them.
  A name a reader would know from a fairy tale, film or book stands for that character: cast the model that best
  fits how it looks and who it is.
  A character from earlier pages is in this scene only if the page includes or implies it. Later words can revise,
  replace or remove earlier ones.
  Something introduced as new ("a flamingo" after "a bird") is a separate one; it is the same only when the text
  refers back to it ("the bird", "it", a name) or says so.
  When asked whether the scene includes a model, answer no if it is absent, removed, negated, only a metaphor, or
  a different kind of thing was asked for.
  Models are cast only for who and what the page is about: characters, and things they use or touch or that the
  text singles out. Whatever only makes up the place (a forest's trees, plants on the ground, rocks, the sea) is
  scenery, drawn from the questions about the place: answer no for it in cast and presence questions.
  Words about how the scene is filmed (the camera, lens, shot, angle, zoom) describe the view, not an object in
  the scene.
  For the lighting, atmosphere and scenery of the place, choose what a film director would to make this moment
  look its best and most lively: infer from the tone, setting and action, and follow the text wherever it states
  them.
  Everything chosen must be believable for this place, time of day and weather; a good director adds atmosphere,
  not clutter.
  When the text does not state the place, time or weather, infer the most likely ones from who is there and what
  they are doing, and fill the scene in as that place would look (weather, particles, things in the sky), keeping
  only what is believable there.
  How far an action sends an object is separate from how near or far that object stands in the picture.
  Film whatever moves from the side, so it crosses the picture rather than coming toward or away from the lens.
`;

// Added to STATE_TASK: for one step of a page, for an author's new scene, and when characters have roles.
export const STEP_TASK = oneLine`
  This is one step in a sequence. ONLY page is happening now; earlier story actions have finished. Preserve
  unrelated participants and surroundings. Never resume an earlier action. World records achieved object
  ownership: use its catalog IDs to resolve held objects. Walking alone is not a carry interaction; if carrying a
  held item, that item is the work target.
`;
export const NEW_SCENE_TASK = oneLine`
  The author explicitly requested a NEW SCENE. Cast only its current participants and props; old scene bystanders
  and props do not carry over.
`;
export const ROLES_TASK = oneLine`
  Role bindings identify existing people: keep each named person in their assigned model. Do not add a second
  model for another description of the same person.
`;

// Jev and the LLMs see the most recent earlier pages that fit in STORY_CHARS.
export const PAGE_CHARS = 1500;
export const STORY_CHARS = 6000;
export function recentPages(pages, limit = STORY_CHARS) {
  let used = 0,
    start = pages.length;
  while (start > 0 && (used += pages[start - 1].length + 1) <= limit) start--;
  return pages.slice(start);
}
// The pages just before page `number`, one a line, each with its number.
export const numberedPages = (pages, number) =>
  pages.map((page, i) => `Page ${number - pages.length + i}: ${page}`).join('\n');
// Jev's "story": the earlier pages, numbered, then the steps of this page already played.
export function storyContext(pages, { number = pages.length + 1, played = [] } = {}) {
  const earlier = recentPages(pages, STORY_CHARS - played.join('\n').length),
    steps = played.length ? `Page ${number}, steps already played:\n${played.map(s => '- ' + s).join('\n')}` : '';
  return [numberedPages(earlier, number), steps].filter(Boolean).join('\n');
}

export const SKIES = {
  light: 'Light: a daytime sky',
  sunset: 'Sunset or sunrise: a warm, low sun',
  dark: 'Dark: night, dusk, or a dark storm sky even by day',
};
export const LIGHT_DIRECTIONS = {
  front: 'From in front: even and clear',
  side: 'From one side: shape and long shadows',
  back: 'From behind: glowing outlines and silhouettes',
  top: 'From straight overhead: harsh midday light',
};
// Each its own yes/no, asking what is happening, not what would look good.
export const PRECIPITATION = { rain: 'Is it raining?', snow: 'Is it snowing?', hail: 'Is it hailing?' };
// Water beside the stage, behind it as the camera first sees it (client/world/land.js).
export const WATERS = {
  none: 'Away from water',
  river: 'On the bank of a river or stream',
  shore: 'On the shore of the sea or a lake (a beach, harbour or lakeside)',
};
// Ambient particles: likewise, so several can show at once.
export const PARTICLES = {
  fireflies: 'Are fireflies glowing in the air?',
  leaves: 'Are autumn leaves (red, orange or yellow) falling or blowing around?',
  greenLeaves: 'Are green leaves falling or blowing around?',
  petals: 'Are flower petals or blossoms falling?',
  bubbles: 'Are bubbles floating in the air?',
  sparkles: 'Are magic sparkles or glitter in the air?',
  confetti: 'Is confetti falling?',
};
// What a subject on stage gives off: light, and particles from itself.
export const SUBJECT_LIGHTS = {
  none: 'No light',
  fire: 'Flickering firelight (fire, candle, torch)',
  warm: 'Steady warm light (lamp, bulb)',
  white: 'Bright white light',
  cool: 'Cool blue light (screen, moonlight)',
  magic: 'Coloured or magical glow',
};
export const SUBJECT_EMISSIONS = {
  none: 'Nothing',
  smoke: 'Smoke',
  sparks: 'Sparks',
  sparkles: 'Magic sparkles',
  bubbles: 'Bubbles',
};
// The most of one model a scene shows, each drawn and animated on its own.
export const MAX_COUNT = 40;
const SIDES = {
  left: 'On the left side',
  center: 'In the center',
  right: 'On the right side',
  unspecified: 'No left or right position is stated',
};
const DEPTHS = {
  front: 'In the foreground, close to the viewer',
  middle: 'In the middle distance',
  back: 'In the background, far away',
  unspecified: 'No near or far position is stated',
};
const FACINGS = {
  viewer: 'The viewer',
  left: 'The left of the picture',
  right: 'The right of the picture',
  away: 'Away from the viewer',
  unspecified: 'Nothing suggests a direction',
};
// How it faces another model (facing.js).
const FACING_WAYS = {
  toward: 'Turned toward it: looking at it, talking to it, greeting it, acting on it or going to it',
  with: 'The same way it faces: side by side, following it, or sitting or riding on it',
  away: 'Turned away from it: fleeing, leaving or ignoring it',
};
const SIZES = [
  'Tiny, toy-sized',
  'Smaller than usual',
  'Its normal real-world size',
  'Bigger than usual',
  'Giant, towering over everything',
];
const PACES = ['Very slow, sluggish', 'Slow and relaxed', 'Normal speed', 'Fast and energetic', 'Very fast, frantic'];

const labels = list => list.map(s => s.label).join(', ');

// Asked of a page still being typed, before it is split into steps (server/expand-page.js).
export const draftQuestion = () => ({
  'page.unfinished': noul(
    'Does the page break off in the middle of a sentence, with words still missing from its end?',
  ),
});

// Asked before the page is split (server/expand-page.js): whether each sentence can be played as one step, as
// written, so the LLM split is not needed.
export const SPLIT_TASK = oneLine`
  A children's storybook page is acted out in a live 3D scene while it is typed, one short animation per step.
  "page" is the new text just written, to be acted out now. "story" is what was already acted out: context only, for
  who "he", "she" or "it" is. "world" says who is on stage now, and who holds, sits on or rides what, by model id.
  Each sentence of the page becomes one step, played as written, unless the page must first be rewritten into steps.
`;
export const splitQuestion = () => ({
  'page.split': choice('What must happen before the page can be acted out, one step for each of its sentences?', {
    as_written: 'Nothing: each sentence is complete, shows something, and tells one action or only describes',
    several: 'A sentence tells two or more actions, one after another or by different characters',
    prepare: oneLine`
      Someone in world.seated (sitting or riding) must first stand up or get off to walk, run, pick up or reach
      something; or someone must put down what world.holding says they hold to use that hand
    `,
    fragment: 'The page is not a complete sentence on its own: it goes on from the words before it',
    nothing: 'A sentence shows nothing that can be drawn',
  }),
});

// Asked on every request.
export function sceneQuestions() {
  return {
    'scene.place.setting': choice(
      oneLine`
        What kind of place is this scene in? When the text does not say, infer it from who is there, what they are
        doing and the weather (rain, snow or wind are outdoors); only when nothing hints at a place, no place.
      `,
      Object.fromEntries(settings.map(s => [s.id, s.label + ': ' + s.describe])),
    ),
    'scene.lighting.sky': choice('How light is the sky? When the text does not say, infer the most likely.', SKIES),
    'scene.lighting.direction': choice('Where should the main light come from?', LIGHT_DIRECTIONS),
    'scene.lighting.spotlight': noul(
      oneLine`
        Should a theatre-style spotlight pick out the main subject, with the rest darker? Only for a stage, a show
        or a dramatic reveal; sunlight, moonlight and lamps are not spotlights.
      `,
    ),
    'scene.look.glow': score('How much should lights and bright things glow?', [
      'No glow',
      'Subtle',
      'Soft glow',
      'Strong glow',
      'Dreamy, blooming',
    ]),
    'scene.fog.density': score(
      'How foggy or hazy is the air? Clear unless the text says or clearly implies fog, mist, haze or smoke.',
      ['Clear air', 'Slight haze', 'Misty', 'Foggy', 'Dense fog'],
    ),
    'scene.fog.ground': noul(
      'Does the text say or clearly imply low mist lying on the ground (a misty morning, a foggy moor)?',
    ),
    'scene.sky.clouds': score('How cloudy should the visible sky be (clear when no sky is visible)?', [
      'Clear sky',
      'A few clouds',
      'Partly cloudy',
      'Mostly cloudy',
      'Completely overcast',
    ]),
    'scene.sky.stars': noul('Should stars show in the visible sky?'),
    'scene.sky.shooting_stars': noul('Should shooting stars cross the visible sky?'),
    ...Object.fromEntries(
      Object.entries(PRECIPITATION).map(([name, ask]) => ['scene.precipitation.' + name, noul(ask)]),
    ),
    'scene.precipitation.amount': score('How heavy is the rain, snow or hail?', [
      'None',
      'Light',
      'Moderate',
      'Heavy',
      'Downpour or blizzard',
    ]),
    'scene.precipitation.lightning': noul('Is there thunder and lightning?'),
    'scene.wind.strength': score('How windy should it be?', [
      'Still air',
      'Light breeze',
      'Steady wind',
      'Strong wind',
      'Storm or gale',
    ]),
    ...Object.fromEntries(Object.entries(PARTICLES).map(([name, ask]) => ['scene.particles.' + name, noul(ask)])),
    'scene.ground.snow': score('How much snow should lie on the ground?', [
      'None',
      'A light dusting',
      'Patchy snow',
      'Snow-covered',
      'Deep snow',
    ]),
    'scene.ground.puddles': score('How wet should the ground be?', [
      'Dry',
      'Damp',
      'A few puddles',
      'Many puddles',
      'Flooded',
    ]),
    'scene.ground.current': score('If there is a river or stream, how fast does it flow?', [
      'Still',
      'Slow',
      'Gently flowing',
      'Fast',
      'Rushing rapids',
    ]),
    'cast.unlisted': noul(
      oneLine`
        Does the text name a person, creature or object to show that none of these models could stand for:
        ${labels(subjects)}? The place, ground, water, sky (sun, moon, stars, clouds), light and weather don't
        count.
      `,
    ),
  };
}

// The main subject, chosen among the cast (catalog ids) when there is more than one.
export function mainQuestion(ids) {
  if (ids.length < 2) return {};
  return {
    'scene.camera.main': choice(
      oneLine`
        Each option is a model standing in for someone or something in the text. Which one is the story about at
        this moment, the character the camera should feature?
      `,
      Object.fromEntries(ids.map(id => [id, 'the ' + labelOf(id)])),
    ),
  };
}

// How one step changes the scene. pageStart: the step opens its page; sceneBreak: the author asked for a new
// scene; before: ids on stage before the step; onStage: those that may stay.
export function stepQuestions({ pageStart, sceneBreak, before, onStage }) {
  const keep = id =>
    sceneBreak
      ? oneLine`
        The author requested a NEW SCENE. Is the previous scene’s ${byId.get(id).label} explicitly included in ONLY
        the current page step? Earlier story mentions do not count. Do not keep an unnamed bystander or prop.
        Otherwise answer no.
      `
      : oneLine`
        At a scene cut or location change, is the existing ${byId.get(id).label} present at the destination? Keep
        everyone named in this step as actor, recipient, target or companion, and items they hold; an approached
        target must be present before the approach. Do not bring old furniture or bystanders along. A separate
        vignette leaves previous bystanders and props behind even in the same biome. On a continuous update, answer
        yes.
      `;
  return {
    ...(pageStart && {
      'sequence.scene': choice(
        oneLine`
          Does this authored page open a separate scene, or continue the current scene? A cut can switch to another
          character group elsewhere in the SAME biome. Leave old scene props behind. Adding an object or continuing
          the same participants means continue. Judge only the current step against world.present and the preceding
          scene.
        `,
        {
          continue: 'Continue the established scene',
          cut: 'Start a separate scene with its own cast and layout',
        },
      ),
    }),
    'sequence.location': noul(
      oneLine`
        Compared with world.setting, the place drawn now, is ONLY this step set in a different physical place?
        world.setting is the scenery drawn for the story's place, so the story's own word for that same place (a
        garden drawn as grassland) is the same place. A new beach, city, room or forest means yes, even without a
        travel verb. Weather, time, camera, a new object, or movement within the place means no. Earlier story
        locations are context, not current locations.
      `,
    ),
    'sequence.environment': noul(
      oneLine`
        Does this current step explicitly change the existing background, weather, lighting or atmospheric particles
        (petals, fireflies, sparkles)? A participant action alone means no.
      `,
    ),
    'sequence.lighting': noul(
      oneLine`
        Does ONLY this step explicitly change time of day, sky lighting, light direction or a light source? Adding
        fireflies, petals or another object alone does not change the established time or lighting.
      `,
    ),
    ...Object.fromEntries(
      Object.keys(PARTICLES).map(name => [
        'sequence.particles.' + name,
        noul(
          oneLine`
            Does ONLY this step explicitly add, remove or change the atmospheric ${name} effect? Unmentioned
            existing effects stay unchanged.
          `,
        ),
      ]),
    ),
    ...Object.fromEntries(before.map(id => ['sequence.keep.' + id, noul(keep(id))])),
    ...Object.fromEntries(
      onStage.map(id => [
        'sequence.change.' + id,
        noul(
          oneLine`
            Does ONLY the current step say what the existing ${byId.get(id).label} does, where it is, or what it is
            like? Unrelated or merely present means no.
          `,
        ),
      ]),
    ),
    // If so, they are counted again (server/count-cast.js).
    ...Object.fromEntries(
      onStage.map(id => [
        'sequence.number.' + id,
        noul(
          oneLine`
            Does ONLY the current step change how many of the existing ${byId.get(id).label} there are in the scene:
            more arrive, or some are gone? One picked up, held, moved or used is still there.
          `,
        ),
      ]),
    ),
  };
}

// Who starts this step's action, among the humanoids in `ids`.
export function actorQuestion(ids) {
  const actors = ids.filter(id => byId.get(id).actions === 'humanoid');
  if (!actors.length) return {};
  return {
    'sequence.actor': choice(
      oneLine`
        Who INITIATES the action in ONLY this step? Choose the giver, thrower, kicker or moving participant, never
        the recipient or person being hit. Sitting down on furniture is an initiating action: choose its sitter. So
        is riding or sailing. When several act together, choose any one of them. None only for scenery or an idle
        stationary introduction.
      `,
      {
        none: 'No initiating participant',
        ...Object.fromEntries(actors.map(id => [id, byId.get(id).label])),
      },
    ),
  };
}

// Whether this page stays where the last one was; if so, the place is kept as built (interpret.js
// chooseSetting).
export const samePlaceQuestion = () => ({
  'scene.place.same': noul('Does this page take place in the same place as the previous page?'),
});

// How a new place's land lies. Its climate and plants are its biome's (shared/catalog/settings.js).
export function placeQuestions(setting) {
  const place = byId.get(setting);
  if (!place?.biome || place.land === false) return {};
  return {
    'scene.place.water': choice('Is the scene beside water?', WATERS),
    'scene.place.hills': score('How hilly is the land around the scene?', [
      'Flat',
      'Gently rolling',
      'Hilly',
      'Steep hills',
      'Mountainous',
    ]),
    'scene.place.mountains': noul('Do mountains rise in the distance?'),
  };
}

/*
 * Casting, in two rounds. First, for every category: is the page about anything of that kind? Then, for each
 * that may be:
 * - a yes/no per model (a dog and a wolf can both be yes)
 * - how many different things of that kind there are ("her dog" fits both a husky and a shiba)
 * - which model fits best: ranks the yeses, and shows a thing named only by its general word ("a bird")
 */
export const CATEGORY_IDS = Object.keys(CATEGORIES);
export const membersOf = category => subjects.filter(s => s.category === category);
export const HOW_MANY = ['One', 'Two', 'Three', 'Four', 'Five or more'];

/*
 * Who each character model plays. With "anna" a girl and "elsa" a woman on stage, "the girl" could be either,
 * so questions would be answered for both. Jev names each model by a word of the text (characterQuestions);
 * questions built with those roles (withRoles) then say "the girl (anna)".
 */
let roles = {};
const labelOf = (id, label = byId.get(id)?.label ?? id) => label + (roles[id] ? ` (${roles[id]})` : '');
export function withRoles(given, build) {
  const before = roles;
  roles = given && typeof given === 'object' ? given : {};
  try {
    return build();
  } finally {
    roles = before;
  }
}
// Models that play a character: people and animals.
export const isCharacter = id => /^(people|animals)\//.test(byId.get(id)?.category ?? '');

// Words of the text a character could be named by, the page's first: lower case, at most MAX_NAME_WORDS.
const MAX_NAME_WORDS = 80;
const NOT_NAMES = new Set(
  oneLine`
    the and then that this with from into onto over under who whom whose which what when where while was were are is
    has had have his her hers him she they them their its for but not all one two very too also out off away back
    down just only
  `.split(' '),
);
export function nameWords(texts) {
  const words = new Set();
  for (const text of texts)
    for (const word of String(text ?? '')
      .toLowerCase()
      .match(/\p{L}[\p{L}'’-]*/gu) ?? [])
      if (word.length > 2 && word.length <= 30 && !NOT_NAMES.has(word) && words.size < MAX_NAME_WORDS)
        words.add(word.replace(/['’]s$/u, ''));
  return [...words];
}
// Each model's role: the likeliest pairs first, one word per model and one model per word.
const ROLE_CHANCE = 0.1;
export function assignRoles(ids, answers, taken = {}) {
  const pairs = ids
    .flatMap(id =>
      Object.entries(
        answers[id + '.character']?.probabilities ??
          (answers[id + '.character']?.choice ? { [answers[id + '.character'].choice]: 1 } : {}),
      ).map(([word, chance]) => ({ id, word, chance })),
    )
    .filter(pair => pair.word !== 'none' && pair.chance >= ROLE_CHANCE)
    .sort((a, b) => b.chance - a.chance);
  const roles = {},
    used = new Set(Object.values(taken));
  for (const { id, word } of pairs)
    if (!roles[id] && !used.has(word)) {
      roles[id] = word;
      used.add(word);
    }
  return roles;
}
// before: the roles so far, which a model keeps unless the text changes who it is.
export function characterQuestions(ids, words, before = {}) {
  const all = [...new Set([...Object.values(before).filter(word => typeof word === 'string'), ...words])];
  if (!all.length) return {};
  const played = word =>
    word
      ? `Just before, it played "${word}": the same unless that character has left and the model now plays someone else.`
      : '';
  const options = { none: 'No one the text names', ...Object.fromEntries(all.map(word => [word, word])) };
  return Object.fromEntries(
    ids.map(id => [
      id + '.character',
      choice(
        oneLine`
          The ${byId.get(id).label} model plays one of the characters. Which word of the text names the character it
          plays in this scene (a name, or a noun such as "farmer"; for one called only "she" or "he" here, the name
          the earlier pages give)? Each character is played by only one model.
          ${played(before[id])}
        `,
        options,
      ),
    ]),
  );
}

const unstatedGroup = category => Object.values(UNSTATED).find(group => group.kinds.includes(category));

// Someone whose kind the text leaves unstated (UNSTATED) is asked about apart, and left out of those kinds'
// questions.
export function categoryQuestions() {
  const stated = category => {
    const group = unstatedGroup(category);
    return group
      ? `Only one the text gives as a ${CATEGORIES[category]}, not one whose ${group.aspect} it does not give.`
      : '';
  };
  return {
    ...Object.fromEntries(
      CATEGORY_IDS.map(category => [
        'cast.' + category + '.any',
        noul(
          oneLine`
            Is any ${CATEGORIES[category]} (such as ${labels(membersOf(category))}) one of who or what the page is
            about, not only part of the place?
            ${stated(category)}
          `,
        ),
      ]),
    ),
    ...Object.fromEntries(
      Object.entries(UNSTATED).map(([group, { word, aspect, examples, kinds }]) => [
        'cast.' + group + '.unstated',
        noul(
          oneLine`
            Is any ${word} whose ${aspect} the text does not give (${examples}) one of who or what the page is
            about? Not one these models show by what they are, whatever their ${aspect}:
            ${labels(kinds.flatMap(membersOf))}.
          `,
        ),
      ]),
    ),
  };
}

// Whether one catalog model is the closest fit for someone or something the page is about.
function presenceQuestion(subject) {
  const group = unstatedGroup(subject.category);
  const text = oneLine`
    Is the ${subject.label} (model: ${subject.describe}) the closest model for one of who or what the page is
    about? Yes even when details differ (breed, clothing, species).
    ${group ? `Not for one whose ${group.aspect} the text does not give.` : ''}
  `;
  return { [subject.id + '.present']: noul(text) };
}

// The model questions of the given categories.
export function castQuestions(categories) {
  return Object.assign(
    {},
    ...categories.map(category => {
      const members = membersOf(category),
        word = CATEGORIES[category];
      return Object.assign(
        members.length > 1
          ? {
              ['cast.' + category + '.count']: score(
                oneLine`
                  How many different kinds of ${word} does "page" itself show? Those only in the story do not count.
                  A group of one kind (three dogs, a flock of geese) counts as one.
                `,
                HOW_MANY.slice(0, members.length),
              ),
              ['cast.' + category + '.best']: choice(
                `Which of these models best shows the ${word} the page is about?`,
                Object.fromEntries(members.map(s => [s.id, s.label])),
              ),
            }
          : {},
        ...members.map(presenceQuestion),
      );
    }),
  );
}

const clipNames = subject => Object.keys(subject.clips ?? {});
export const moves = subject => Boolean(subject.clips || subject.travel || subject.spin || subject.rock);

// The interaction questions. cast: the ids on this page, to choose the target from (default: the whole
// catalog, for the readings panel).
export function workQuestions(subject, cast = subjects.map(s => s.id)) {
  const id = subject.id,
    name = 'the ' + labelOf(id, subject.label),
    q = {};
  if (!(subject.actions === 'humanoid' && CONTACT_RIGS.includes(subject.rig))) return q;
  q[id + '.work'] = choice(
    oneLine`
      Which current object interaction does ${name} INITIATE as the actor? An action done TO this person is not
      their action: receiving an object, being approached, hugged or kicked means none. Later words override earlier
      ones. Use stop for an explicit stop, put_down for releasing a held tool. Casting a spell alone MUST use none,
      even if a later step creates something. Unpaired actions (walking, dancing, talking, sitting on the ground)
      use none: their animation is handled by motion questions; sit requires seating furniture. Use none for absent
      or negated actions; use for any other action with an object.
    `,
    {
      none: 'Not the actor; no current action, or only receiving/being acted on',
      create: 'This step explicitly makes a named object appear; never a spell without a named result',
      mount: 'Get on an animal to ride it, or board a boat',
      ride: 'Ride an animal, or sail or row a boat they are on: it takes them along',
      dismount: 'Get off what they ride or sail',
      stop: 'Explicitly stop the current action',
      stand: 'Stop sitting and stand up',
      put_down: 'Put down the tool currently held',
      chop: 'Chop or strike a tree with something in hand',
      use: oneLine`
        Do anything else to someone or something (tend, wash, feed without saying what), or with a thing in hand:
        water, hit with it, fix, clean, dig, sweep, paint, drink, examine
      `,
      pick_up: 'Pick up an object and keep holding it',
      sit: 'Sit on a seat',
      carry: 'Carry an object to a place the text names, or keep holding it',
      kick: 'Kick an object',
      punch: 'Punch someone or something with the fist',
      push: 'Push an object',
      throw: 'Throw an object',
      give: 'Hand or feed someone or something a thing the text names',
      hug: 'Hug someone or hold them close',
      open: 'Open or close something',
    },
  );
  const others = cast.filter(c => c !== id && byId.has(c));
  const named = Object.fromEntries(others.map(c => [c, labelOf(c)]));
  const inHand = others.filter(
    c => byId.get(c).category.startsWith('objects/') && !byId.get(c).category.startsWith('objects/furniture/'),
  );
  q[id + '.holding'] = choice(
    oneLine`
      Which object is in ${name}'s hand NOW in the current step? If page explicitly says holding an object, choose
      it even when world.holding is empty: an empty world is unknown, not a denial. Otherwise keep achieved
      world.holding. Do not choose an item only approached or held by someone else.
    `,
    {
      none: 'No held object',
      ...Object.fromEntries(inHand.map(c => [c, labelOf(c)])),
    },
  );
  // What the page has, or any of the catalog's tools when the text names none.
  q[id + '.work_tool'] = choice(
    oneLine`
      With what in hand does ${name} do it? What the text says they use or hold; otherwise what someone would need
      for it. None if it is done with the body or bare hands.
    `,
    {
      none: 'Nothing in hand, or nothing like these',
      ...Object.fromEntries(
        [...new Set([...inHand, ...membersOf('objects/tools').map(s => s.id)])].map(c => [c, labelOf(c)]),
      ),
    },
  );
  q[id + '.work_hold'] = choice(`How is that held to do it?`, {
    swing: 'By one end, to strike, stir or turn with the other',
    down: 'By one end, with the other on the ground, to sweep, mop, rake, dig or lean on',
    upright: 'As it stands, to pour, drink from, shine, look through or show',
  });
  q[id + '.work_motion'] = choice(
    `Which of these movements is closest to what ${name} does with their hands?`,
    Object.fromEntries(
      Object.entries(subject.clips)
        .filter(([, clip]) => clip.hands)
        .map(([clip, spec]) => [clip, spec.describe]),
    ),
  );
  const surfaces = Object.fromEntries(others.map(c => [c, 'On the ' + labelOf(c)]));
  q[id + '.work_target'] = choice(
    oneLine`
      Which model does ${name} physically interact with: the one the action needs? If the action moves an object, or
      makes one appear, that object, not where it starts or ends up. Not a tool used on something else, nor the
      ground.
    `,
    { none: 'No target', ...named },
  );
  q[id + '.work_support'] = choice(
    oneLine`
      What is that object resting on before it is moved? Ground unless the text says it is already on a surface. A
      place it is carried to is not this.
    `,
    {
      ground: 'On the ground, or no surface named',
      ...surfaces,
      unsupported: 'On a surface that is not one of these models',
    },
  );
  q[id + '.work_destination'] = choice(
    oneLine`
      Where is the object released? For carry, choose none while the actor keeps holding it, even when walking
      toward someone or somewhere; choose a surface ONLY when explicitly setting the object down there. For give,
      choose its recipient. For kick, push or throw, choose the explicitly named destination. Never the object
      itself.
    `,
    {
      none: 'No place named',
      ...surfaces,
    },
  );
  q[id + '.work_distance'] = score(
    oneLine`
      How far does the action send or carry the object? Normal unless the text says it barely moves, goes a short
      way, goes far, or crosses the scene. A gentle action stays closer; a hard one sends it farther.
    `,
    ['Barely moves, stays by the hand or foot', 'A short way', 'A normal distance', 'Far', 'Across the scene'],
  );
  q[id + '.work_height'] = choice(
    oneLine`
      How high does the object rise on its way? A normal rise unless the text says it stays low or goes up high.
      Added to a kick, a push, a throw, or a give.
    `,
    {
      level: 'A normal rise',
      low: 'Low, skimming its path',
      high: 'High into the air',
    },
  );
  q[id + '.work_bearing'] = choice(
    `Which way does the object go when no place is named? Forward unless the text says left, right, or back.`,
    {
      forward: 'Forward, the way the action faces',
      left: 'To the left',
      right: 'To the right',
      back: 'Back the other way',
    },
  );
  return q;
}

// Where a subject stands relative to another: on it or beside it.
const BESIDE = {
  front: 'At its front: the side it faces or is used from',
  back: 'At its back',
  left: 'At its left side',
  right: 'At its right side',
};
export function placementQuestions(subject, cast = []) {
  const id = subject.id,
    name = 'the ' + labelOf(id, subject.label);
  const others = cast.filter(c => c !== id && byId.has(c)).map(c => [c, 'the ' + labelOf(c)]);
  if (!others.length) return {};
  return {
    [id + '.on']: choice(
      oneLine`
        What is ${name} on or in? The ground, unless they are explicitly on top of something or riding in it. By,
        beside, near, or standing up from a place do not put them on top of that model. A place an object is only
        carried to is not this.
      `,
      {
        ground: 'The ground or floor, or nothing (it flies, swims or hangs)',
        ...Object.fromEntries(others.map(([c, label]) => [c, 'On top of ' + label])),
      },
    ),
    [id + '.by']: choice(
      oneLine`
        Which model is ${name} right beside? None unless the text puts them together, they move together, or they
        belong together (a chair at a desk).
      `,
      { none: 'None', ...Object.fromEntries(others) },
    ),
    [id + '.by_side']: choice(`On which side of that model is ${name}?`, BESIDE),
    ...facingQuestions(subject, cast),
  };
}

// Which way a subject faces: one of the cast, or a direction in the picture.
export function facingQuestions(subject, cast = []) {
  const id = subject.id,
    name = 'the ' + labelOf(id, subject.label);
  const others = Object.fromEntries(cast.filter(c => c !== id && byId.has(c)).map(c => [c, 'The ' + labelOf(c)]));
  const asked = Object.keys(others).length > 0;
  return {
    [id + '.facing']: choice(
      asked
        ? oneLine`
          What is ${name} facing or heading for in this moment? Whatever it looks at, acts on or moves with. When
          the text does not say, infer the most likely.
        `
        : `Which way is ${name} facing or heading?`,
      { ...others, ...FACINGS },
    ),
    ...(asked && { [id + '.facing_how']: choice(`If that is another model, how does ${name} face it?`, FACING_WAYS) }),
  };
}

// Whether a subject that walks goes up to or follows another model on the page.
export function movementQuestions(subject, cast = subjects.map(s => s.id)) {
  const id = subject.id,
    name = 'the ' + labelOf(id, subject.label),
    q = {};
  if (subject.travel === 'line' && Object.values(subject.clips ?? {}).some(c => c.speed > 0)) {
    q[id + '.interaction'] = choice(
      oneLine`
        What is the current movement instruction for ${name}? Walking or running to, toward or up to a named object
        is approach: go to it, then stop. Following a moving target is follow. Use none if absent, negated or later
        cancelled.
      `,
      {
        none: 'No approach or follow instruction',
        approach: 'Walk up to another object, then stop beside it',
        follow: 'Keep following another object as it moves',
      },
    );
    q[id + '.target'] = choice(`Which object does ${name} approach or follow? Choose none if it does neither.`, {
      none: 'No target',
      ...Object.fromEntries(subjects.filter(s => s.id !== id && cast.includes(s.id)).map(s => [s.id, s.label])),
    });
    const gaits = gaitsOf(subject);
    if (gaits.length > 1)
      q[id + '.gait'] = choice(
        oneLine`
          When ${name} goes over to someone or something in this step, to meet it or to act on it, how do they get
          there? Walking unless the text or the moment calls for another.
        `,
        Object.fromEntries(gaits.map(clip => [clip, subject.clips[clip].describe])),
      );
  }
  return q;
}

// Everything asked about one subject on stage, with its interaction questions if `work`, and its placement if
// `cast` is given.
export function detailQuestions(subject, { work = false, cast } = {}) {
  const id = subject.id,
    name = 'the ' + labelOf(id, subject.label),
    q = {};
  // Its states (asset-state.js): its form (season), and for a tree, whether it has fallen.
  Object.assign(q, assetStateQuestions(subject, { work }));
  q[id + '.side'] = choice(`Where is ${name} placed horizontally in the picture?`, SIDES);
  q[id + '.depth'] = choice(`How near or far is ${name}?`, DEPTHS);
  q[id + '.size'] = score(`How big is ${name} compared with its normal real-world size?`, SIZES);
  if (clipNames(subject).length > 1)
    q[id + '.motion'] = choice(
      `What is ${name} doing?`,
      Object.fromEntries(Object.entries(subject.clips).map(([clip, spec]) => [clip, spec.describe])),
    );
  if (subject.clips?.sit && subject.clips?.idle)
    q[id + '.posture'] = choice(
      oneLine`
        If ${name} is on or in something, are they sitting or standing? Sitting when that thing is ridden or sat on,
        such as a horse or a seat. Standing when it is a deck or a floor, such as a boat. Standing unless the text
        says they sit.
      `,
      {
        stand: 'Standing on it',
        sit: 'Sitting on it',
      },
    );
  if (moves(subject)) q[id + '.pace'] = score(`How fast or energetically does ${name} move?`, PACES);
  if (subject.travel === 'line')
    q[id + '.travel'] = noul(
      oneLine`
        Is ${name} moving through the scene from place to place (walking, running, swimming, driving along), rather
        than staying in one spot?
      `,
    );
  Object.assign(q, movementQuestions(subject, cast));
  if (work) Object.assign(q, workQuestions(subject, cast));
  Object.assign(q, facingQuestions(subject, cast), cast && placementQuestions(subject, cast));
  q[id + '.light'] = choice(`Does ${name} give off light (lit, switched on, burning, glowing)?`, SUBJECT_LIGHTS);
  q[id + '.emit'] = choice(`Does ${name} give anything off?`, SUBJECT_EMISSIONS);
  if (subject.spin) q[id + '.spin'] = noul(subject.spin.ask);
  if (subject.rock) q[id + '.rock'] = noul(subject.rock.ask);
  if (subject.bob) q[id + '.afloat'] = noul(subject.bob.ask);
  return q;
}
