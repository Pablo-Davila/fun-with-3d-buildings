import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { settings, subjects, lists, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../shared/catalog/index.js';
import { RIGS } from '../client/stage/retarget.js';
import {
  sceneQuestions,
  categoryQuestions,
  castQuestions,
  CATEGORY_IDS,
  detailQuestions,
  placeQuestions,
  STORY_CHARS,
  recentPages,
  storyContext,
} from '../shared/questions.js';
import { interpret, selectSubjects, pickUnstated, upgradePlan, THRESHOLDS } from '../shared/interpret.js';
import { decideScene } from '../server/scene-decision.js';

const asset = path => new URL('../assets/' + path, import.meta.url);
async function gltfJson(file) {
  const bytes = await readFile(asset('models/' + file));
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', file);
  return JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
}

test('every catalog asset is installed and references parts that exist in its file', async () => {
  const ids = [...settings, ...subjects].map(item => item.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  // three.js names unnamed clips "animation_<index>".
  const clipsOf = json => (json.animations ?? []).map((a, i) => a.name || 'animation_' + i);
  const libraries = {};
  for (const [key, source] of Object.entries(HUMANOID_SOURCES))
    libraries[key] = clipsOf(await gltfJson(source.file ?? subjects.find(d => d.id === source.subject).file));
  for (const [key, action] of Object.entries(HUMANOID_ACTIONS))
    assert.ok(libraries[action.from].includes(action.clip), `humanoid ${key}: ${action.clip}`);
  for (const s of subjects) {
    for (const file of s.forms ? Object.values(s.forms).map(f => f.file) : [s.file]) {
      const gltf = await gltfJson(file);
      const own = [
        ...Object.entries(s.clips ?? {})
          .filter(([, c]) => !c.library)
          .map(([name]) => name),
      ];
      for (const name of own) assert.ok(clipsOf(gltf).includes(name), `${s.id}: clip ${name}`);
      if (s.actions)
        assert.ok(
          s.rig && gltf.nodes.some(n => (n.name ?? '').replace(/[.:]/g, '') === RIGS[s.rig]?.hips),
          `${s.id}: ${s.rig} skeleton`,
        );
      const nodes = gltf.nodes.map(n => n.name);
      const hands = [s.clock?.hour, s.clock?.minute, s.clock?.second].filter(Boolean);
      for (const name of [...hands, ...(s.spin?.nodes ?? [])]) assert.ok(nodes.includes(name), `${s.id}: node ${name}`);
      if (s.wheels)
        assert.ok(
          s.wheels.nodes.every(name => nodes.some(n => n.startsWith(name))),
          `${s.id}: wheels`,
        );
      for (const name of [...(s.glass ?? []), ...(s.glow ?? []), ...(s.flames ?? []), ...(s.twoSided ?? [])])
        assert.ok(
          gltf.materials?.some(material => lists([name], material)),
          `${s.id}: material ${name}`,
        );
    }
  }
});

test('questions are well-formed and every request stays within Jev limits', () => {
  const all = {
    ...sceneQuestions(),
    ...categoryQuestions(),
    ...castQuestions(CATEGORY_IDS),
    ...Object.assign({}, ...subjects.map(detailQuestions)),
  };
  for (const [key, q] of Object.entries(all)) {
    assert.ok(typeof q.instructions === 'string' && q.instructions.length > 10, key);
    if (q.type === 'choice')
      assert.ok(Object.keys(q.criteria).length >= 2 && Object.keys(q.criteria).length <= 255, key);
    else if (q.type === 'score') assert.ok(q.criteria.length >= 2 && q.criteria.length <= 10, key);
    else assert.equal(q.type, 'noul', key);
  }
  // Jev rejected ~1,500 small questions (too many tokens) and accepted 800; keep well under,
  // even for a page about something of every category.
  const most = Object.keys({ ...sceneQuestions(), ...categoryQuestions(), ...castQuestions(CATEGORY_IDS) }).length;
  assert.ok(most < 400, `${most} questions when every category is asked about`);
  for (const category of CATEGORY_IDS)
    assert.ok(
      subjects.some(s => s.category === category),
      `${category} has models`,
    );
  for (const s of subjects)
    assert.ok(CATEGORY_IDS.includes(s.category), `${s.id}: its category has a general word (CATEGORIES)`);
  for (const s of subjects) assert.ok(Object.keys(detailQuestions(s)).length <= 20, s.id);
});

const noul = p => ({ type: 'noul', noul: p });
const choice = probabilities => ({
  type: 'choice',
  choice: Object.entries(probabilities).sort((a, b) => b[1] - a[1])[0][0],
  probabilities,
});
const score = s => ({ type: 'score', score: s });
const any = (category, p) => ({ ['cast.' + category + '.any']: noul(p) });
const best = (category, id) => ({ ['cast.' + category + '.best']: choice({ [id]: 0.9 }) });

test("selection: every model said yes to; a general word shows its category's best model", () => {
  // "a fox and a horse watch a parrot": any number of yeses, across categories and within one.
  assert.deepEqual(
    [...selectSubjects({ 'fox.present': noul(0.95), 'horse.present': noul(0.9), 'parrot.present': noul(0.8) })].sort(),
    ['fox', 'horse', 'parrot'],
  );
  // "a bird": no bird said yes to (the general kind only), so the best bird.
  const bird = {
    ...any('animals/birds', 0.97),
    ...best('animals/birds', 'parrot'),
    'flamingo.present': noul(0.1),
    'parrot.present': noul(0.4),
  };
  assert.deepEqual([...selectSubjects(bird)], ['parrot']);
  // …but not a pick its own question rejects ("she cuts an apple": a knife is a tool, but no axe).
  assert.deepEqual(
    [...selectSubjects({ ...any('objects/tools', 0.8), ...best('objects/tools', 'axe'), 'axe.present': noul(0.05) })],
    [],
  );
  // "…sat on the sofa next to an armchair…": two kinds of seat, both cast.
  assert.deepEqual(
    [
      ...selectSubjects({
        'sofa.present': noul(0.8),
        'armchair.present': noul(0.78),
        'cast.objects/furniture/seating.count': score(1),
        ...best('objects/furniture/seating', 'armchair'),
      }),
    ].sort(),
    ['armchair', 'sofa'],
  );
  // Two models fit one thing ("her dog"): as many as the page's different things of that kind, best first.
  assert.deepEqual(
    [
      ...selectSubjects({
        'husky.present': noul(0.97),
        'shiba.present': noul(0.97),
        'cast.animals/mammals.count': score(0),
        ...best('animals/mammals', 'shiba'),
      }),
    ],
    ['shiba'],
  );
  // …and the bird already on stage stays, rather than swapping as the pick wavers.
  assert.deepEqual([...selectSubjects(bird, new Set(['stork']))], ['stork']);
  // A category no one is about casts nothing, even with a best pick.
  assert.deepEqual([...selectSubjects({ ...any('animals/birds', 0.1), ...best('animals/birds', 'parrot') })], []);
  // "A friend waves": someone whose gender the text doesn't give is shown as the kind picked for them.
  const friend = {
    'cast.people.unstated': noul(0.9),
    ...best('people/women', 'casual_woman'),
    ...best('people/men', 'casual_man'),
  };
  const as = kind => pickUnstated(friend, new Set(), () => (kind === 'people/men' ? 0 : 0.99));
  assert.deepEqual([...selectSubjects({ ...friend, ...as('people/women') })], ['casual_woman']);
  assert.deepEqual([...selectSubjects({ ...friend, ...as('people/men') })], ['casual_man']);
  // …and someone of a kind already on stage keeps that kind.
  assert.equal(pickUnstated(friend, new Set(['businessman']), () => 0.99)['cast.people.as'].choice, 'people/men');
  // Hysteresis: a subject on stage stays at a lower presence than it needs to appear.
  const fading = { 'sports_car.present': noul(THRESHOLDS.show - 0.05) };
  assert.equal(selectSubjects(fading).size, 0);
  assert.equal(selectSubjects(fading, new Set(['sports_car'])).size, 1);
});

test('interpret blends distributions into continuous targets', () => {
  const plan = interpret({
    'scene.place.setting': choice({ grassland: 0.8, coast: 0.2 }),
    'scene.lighting.sky': choice({ light: 0.25, sunset: 0.75 }),
    'scene.wind.strength': score(2),
    'scene.precipitation.rain': noul(0.79),
    'scene.precipitation.snow': noul(0.01),
    'scene.precipitation.amount': score(4),
    'fox.present': noul(0.97),
    'fox.side': choice({ left: 0.5, center: 0.25, unspecified: 0.25 }),
    'fox.size': score(4),
    'fox.facing': choice({ left: 0.5, viewer: 0.5 }),
    'fox.pace': score(4),
    'fox.motion': choice({ 'AnimalArmature|Idle': 0.1, 'AnimalArmature|Walk': 0.3, 'AnimalArmature|Gallop': 0.6 }),
    'fox.count': { type: 'number', number: 2 },
  });
  assert.equal(plan.setting, 'grassland');
  assert.equal(plan.lighting.sky.sunset, 0.75);
  assert.equal(plan.lighting.sky.dark, 0);
  assert.equal(plan.wind, 0.5);
  assert.equal(plan.precipitation.rain, 1, 'a likely rain falls in full');
  assert.equal(plan.precipitation.snow, 0, 'a slight chance of snow shows no flakes');
  assert.equal(plan.lighting.direction.front, 1, 'unanswered choices fall back to their default');
  const fox = plan.subjects[0];
  assert.equal(fox.count, 2);
  assert.ok(Math.abs(fox.side.value - -0.5 / 0.75) < 1e-9 && Math.abs(fox.side.weight - 0.75) < 1e-9);
  assert.ok(Math.abs(fox.scale - 2 ** 1.5) < 1e-9);
  assert.ok(Math.abs(fox.facing.yaw - -Math.PI / 4) < 1e-9, 'halfway between viewer and left');
  assert.ok(Math.abs(fox.pace - 1.6) < 1e-9);
  assert.equal(fox.clips['AnimalArmature|Gallop'], 1, 'the likeliest action plays alone');
  assert.equal(fox.clips['AnimalArmature|Walk'], 0);
  // The setting holds unless another one clearly overtakes it.
  assert.equal(
    interpret({ 'scene.place.setting': choice({ coast: 0.55, grassland: 0.45 }) }, { setting: 'grassland' }).setting,
    'grassland',
  );
});

test('one request while typing; the models of new categories, then the details of arrivals', async () => {
  const place = 'grassland';
  const requests = [];
  const fox = subjects.find(s => s.id === 'fox');
  const answer = (questions, present) =>
    Object.fromEntries(
      Object.entries(questions).map(([key, q]) => [
        key,
        q.type === 'noul'
          ? noul(
              key.endsWith('.present')
                ? present.includes(key.split('.')[0])
                  ? 0.97
                  : 0.02
                : key.endsWith('.any') || key.endsWith('.unstated')
                  ? key === 'cast.' + fox.category + '.any'
                    ? 0.97
                    : 0.02
                  : 0.5,
            )
          : q.type === 'score'
            ? score(2)
            : choice({ [Object.keys(q.criteria)[0]]: 1 }),
      ]),
    );
  const jev = present => async (url, options) => {
    const { questions } = JSON.parse(options.body);
    requests.push(Object.keys(questions));
    return Response.json({ answers: answer(questions, present), usage: { input_tokens: 10 } });
  };
  const [status, body] = await decideScene({ page: 'Two foxes run.' }, 'key', jev(['fox']));
  assert.equal(status, 200);
  assert.equal(requests.length, 3);
  assert.ok(requests[0].includes('cast.' + fox.category + '.any') && !requests[0].includes('fox.present'));
  // Only the models of the category the page is about; every page takes place somewhere, so the first one also builds its place.
  assert.deepEqual(
    requests[1].sort(),
    Object.keys({ ...castQuestions([fox.category]), ...placeQuestions(place) }).sort(),
  );
  assert.deepEqual(requests[2].sort(), Object.keys(detailQuestions(fox)).sort());
  assert.equal(body.calls.length, 3);

  requests.length = 0;
  await decideScene({ page: 'Two foxes run fast.', active: ['fox'], setting: place }, 'key', jev(['fox']));
  assert.equal(requests.length, 1, "the on-stage category's models and details ride along in the first request");
  assert.ok(requests[0].includes('fox.motion') && requests[0].includes('fox.present'));

  // A newly chosen place on land gets its land questions in the follow-up; an unchanged one does not.
  requests.length = 0;
  await decideScene({ page: 'A fox in a place.', active: ['fox'] }, 'key', jev(['fox', 'scene']));
  assert.equal(requests.length, 2);
  assert.ok(requests[1].includes('scene.place.water'));
  requests.length = 0;
  await decideScene({ page: 'A fox in a place.', active: ['fox'], setting: place }, 'key', jev(['fox', 'scene']));
  assert.equal(requests.length, 1);
  assert.ok(!requests[0].includes('scene.place.water'));
});

test('earlier pages reach Jev as context; the page being drawn is sent separately', async () => {
  const states = [];
  const jev = async (url, options) => {
    const { state, questions } = JSON.parse(options.body);
    states.push(state);
    return Response.json({
      answers: Object.fromEntries(
        Object.entries(questions).map(([key, q]) => [
          key,
          q.type === 'noul' ? noul(0.02) : q.type === 'score' ? score(2) : choice({ [Object.keys(q.criteria)[0]]: 1 }),
        ]),
      ),
    });
  };
  await decideScene({ page: 'She falls asleep.' }, 'key', jev);
  assert.equal(states[0].page, 'She falls asleep.');
  assert.ok(!('story' in states[0]), 'the first page has no story context');

  states.length = 0;
  await decideScene(
    { page: 'She falls asleep.', story: ['A girl walks her dog.', 'They reach the beach.'] },
    'key',
    jev,
  );
  assert.equal(states[0].page, 'She falls asleep.');
  assert.match(states[0].story, /A girl walks her dog\.[\s\S]*They reach the beach\./);
  assert.ok(!states[0].story.includes('She falls asleep'));

  assert.equal((await decideScene({ page: 'x', story: 'not a list' }, 'key', jev))[0], 400);
  assert.equal((await decideScene({ page: 'x', story: ['y'.repeat(1501)] }, 'key', jev))[0], 400);
  assert.equal((await decideScene({ page: '' }, 'key', jev))[0], 400);
});

test('long stories keep only their most recent pages as context', () => {
  const pages = Array.from({ length: 20 }, (_, i) => `Page ${i} `.padEnd(600, '.'));
  const kept = recentPages(pages);
  assert.ok(kept.length > 0 && kept.length < pages.length);
  assert.equal(kept.at(-1), pages.at(-1));
  assert.ok(kept.join('\n').length <= STORY_CHARS);
  assert.deepEqual(recentPages(['short']), ['short']);
});

test("Jev's story numbers each earlier page once, then lists this page's steps already played", () => {
  assert.equal(
    storyContext(['A deer rests.', 'It rains.'], { number: 5, played: ['It snows.', 'A girl walks with a dog.'] }),
    [
      'Page 3: A deer rests.',
      'Page 4: It rains.',
      'Page 5, steps already played:',
      '- It snows.',
      '- A girl walks with a dog.',
    ].join('\n'),
  );
  assert.equal(storyContext(['A deer rests.']), 'Page 1: A deer rests.');
  const pages = Array.from({ length: 20 }, (_, i) => `Text ${i} `.padEnd(600, '.'));
  const kept = recentPages(pages).length;
  assert.ok(
    storyContext(pages, { number: 21 }).startsWith(`Page ${21 - kept}: Text ${20 - kept} `),
    'a trimmed story keeps true numbers',
  );
});

test('sequence decisions receive achieved ownership, limited to catalog participants', async () => {
  const states = [];
  const request = async (url, options) => {
    const { state, questions } = JSON.parse(options.body);
    states.push(state);
    return Response.json({
      answers: Object.fromEntries(
        Object.entries(questions).map(([key, q]) => [
          key,
          q.type === 'noul' ? noul(0.02) : q.type === 'score' ? score(2) : choice({ [Object.keys(q.criteria)[0]]: 1 }),
        ]),
      ),
    });
  };
  const [status] = await decideScene(
    {
      page: 'Anna walks to the campfire.',
      sequence: true,
      setting: 'grassland',
      world: { holding: { apple: 'girl', invented: 'girl' }, seated: { girl: 'plain_chair' }, supported: {} },
    },
    'test',
    request,
  );
  assert.equal(status, 200);
  assert.ok(states.length);
  for (const state of states)
    assert.deepEqual(state.world, {
      holding: { apple: 'girl' },
      seated: { girl: 'plain_chair' },
      supported: {},
      setting: 'grassland',
      present: [],
    });
});

test('newcomers are asked about in a world that includes them, and those who stayed', async () => {
  const worlds = async location => {
    const states = [];
    const cast = ['cast.people/women.any', 'girl.present', 'cast.objects/furniture/seating.any', 'bench.present'];
    const request = async (url, options) => {
      const { state, questions } = JSON.parse(options.body);
      states.push(state);
      return Response.json({
        answers: Object.fromEntries(
          Object.entries(questions).map(([key, q]) => [
            key,
            q.type === 'noul'
              ? noul(key === 'sequence.location' ? location : cast.includes(key) ? 0.95 : 0.02)
              : q.type === 'score'
                ? score(0)
                : choice({ [Object.keys(q.criteria)[0]]: 1 }),
          ]),
        ),
      });
    };
    const [status] = await decideScene(
      { page: 'The girl sits on the bench.', sequence: true, work: true, active: ['fox'] },
      'test',
      request,
    );
    assert.equal(status, 200);
    return states.map(state => state.world.present.sort());
  };
  const stayed = await worlds(0.02);
  assert.deepEqual(stayed[0], ['fox'], 'the first round judges the step against the scene before it');
  assert.deepEqual(stayed.at(-1), ['bench', 'fox', 'girl']);
  assert.deepEqual((await worlds(0.95)).at(-1), ['bench', 'girl'], 'a move leaves the old cast behind');
});

test('an explicit scene cut starts a fresh cast and place but still asks which old props to leave behind', async () => {
  const requests = [];
  const request = async (url, options) => {
    const body = JSON.parse(options.body);
    requests.push(body);
    return Response.json({
      answers: Object.fromEntries(
        Object.entries(body.questions).map(([key, q]) => [
          key,
          q.type === 'noul'
            ? noul(key === 'snowman.present' ? 0.95 : 0.02)
            : q.type === 'score'
              ? score(1)
              : choice({ [Object.keys(q.criteria)[0]]: 1 }),
        ]),
      ),
    });
  };
  const [status, body] = await decideScene(
    {
      page: 'A farmer chops a tree.',
      sequence: true,
      sceneBreak: true,
      pageStart: true,
      active: ['ice_queen', 'snowman'],
      setting: 'taiga',
    },
    'test',
    request,
  );
  assert.equal(status, 200);
  assert.equal(body.answers['sequence.scene'].choice, 'cut');
  assert.deepEqual(requests[0].state.world.present, []);
  assert.equal(requests[0].state.world.setting, null, 'the old place is not given');
  assert.ok(requests[0].questions['sequence.keep.snowman']);
  assert.ok(requests[0].questions['sequence.keep.ice_queen']);
  assert.equal(body.answers['sequence.keep.snowman'].noul, 0.02);
});

test('placement: on top of, beside and facing another cast member; circular links are broken', () => {
  const pick = (value, p = 1) => ({ type: 'choice', choice: value, probabilities: { [value]: p } });
  const plan = interpret({
    'wooden_chair.present': noul(1),
    'desk.present': noul(1),
    'laptop.present': noul(1),
    'casual_man.present': noul(1),
    'laptop.on': pick('desk'),
    'laptop.facing': pick('casual_man', 0.9),
    'laptop.facing_how': pick('toward'),
    'casual_man.facing': pick('desk', 0.4),
    'wooden_chair.by': pick('desk', 0.98),
    'wooden_chair.by_side': pick('front', 0.6),
    'desk.by': pick('wooden_chair', 0.89),
    'desk.on': pick('ground'),
    'casual_man.on': pick('laptop', 0.3),
  });
  const of = id => plan.subjects.find(s => s.id === id);
  assert.equal(of('laptop').on, 'desk');
  assert.deepEqual([of('laptop').facing.target, of('laptop').facing.how], ['casual_man', 'toward']);
  assert.equal(of('casual_man').facing.target, undefined, 'an unsure answer turns nobody');
  assert.deepEqual(of('wooden_chair').by, { target: 'desk', side: 'front' });
  assert.equal(of('desk').by, undefined, 'the less certain half of a circle is dropped');
  assert.equal(of('casual_man').on, undefined, 'an unsure answer places nothing');
});

test('someone on a travelling thing stays with it instead of walking alongside', () => {
  const pick = (value, p = 1) => ({ type: 'choice', choice: value, probabilities: { [value]: p } });
  const plan = interpret({
    'casual_man.present': noul(1),
    'sailboat.present': noul(1),
    'casual_man.travel': noul(1),
    'sailboat.travel': noul(1),
    'casual_man.on': pick('sailboat'),
    'casual_man.by': pick('sailboat'),
  });
  const of = id => plan.subjects.find(s => s.id === id);
  assert.equal(of('casual_man').on, 'sailboat');
  assert.equal(of('casual_man').travel, 0, 'the boat carries him');
  assert.equal(of('casual_man').by, undefined);
  assert.ok(of('sailboat').travel > 0.5);
  const walking = interpret({
    'casual_man.present': noul(1),
    'sailboat.present': noul(1),
    'casual_man.travel': noul(1),
    'casual_man.by': pick('sailboat'),
    'casual_man.by_side': pick('front'),
  });
  assert.equal(
    walking.subjects.find(s => s.id === 'casual_man').by,
    undefined,
    'a walker is not glued beside the boat',
  );
  const together = interpret({
    'casual_man.present': noul(1),
    'casual_woman.present': noul(1),
    'casual_man.travel': noul(1),
    'casual_woman.travel': noul(1),
    'casual_woman.by': pick('casual_man'),
    'casual_woman.by_side': pick('left'),
  });
  const woman = together.subjects.find(s => s.id === 'casual_woman');
  const man = together.subjects.find(s => s.id === 'casual_man');
  assert.deepEqual(woman.by, { target: 'casual_man', side: 'left', along: true, toward: false });
  assert.equal(woman.travel, 0, 'she shares his path');
  assert.ok(man.travel > 0.5);
  const toFox = id => ({ [id + '.interaction']: pick('approach'), [id + '.target']: pick('fox') }),
    both = interpret({
      'casual_man.present': noul(1),
      'casual_woman.present': noul(1),
      'fox.present': noul(1),
      'casual_man.travel': noul(1),
      'casual_woman.travel': noul(1),
      'casual_woman.by': pick('casual_man'),
      ...toFox('casual_man'),
      ...toFox('casual_woman'),
    }).subjects.find(s => s.id === 'casual_woman');
  assert.equal(both.interaction.target, 'fox');
  assert.equal(both.by, undefined, 'each walks up to the fox');
});

test('a rider sits or stands from what they are on', () => {
  const pick = (value, p = 1) => ({ type: 'choice', choice: value, probabilities: { [value]: p } });
  const riding = interpret({
    'farmer.present': noul(1),
    'horse.present': noul(1),
    'farmer.on': pick('horse'),
    'farmer.posture': pick('sit'),
    'farmer.motion': pick('walk'),
  });
  const rider = riding.subjects.find(s => s.id === 'farmer');
  assert.equal(rider.on, 'horse');
  assert.equal(rider.clips.sit, 1);
  assert.equal(rider.clips.walk, 0);
  const sailing = interpret({
    'farmer.present': noul(1),
    'sailboat.present': noul(1),
    'farmer.on': pick('sailboat'),
    'farmer.posture': pick('stand'),
    'farmer.motion': pick('walk'),
  });
  const sailor = sailing.subjects.find(s => s.id === 'farmer');
  assert.equal(sailor.clips.idle, 1);
  assert.equal(sailor.clips.walk, 0);
  const unspoken = interpret({
    'farmer.present': noul(1),
    'horse.present': noul(1),
    'farmer.on': pick('horse'),
    'farmer.motion': pick('walk'),
  });
  assert.equal(unspoken.subjects.find(s => s.id === 'farmer').clips.walk, 1);
});

test('every outdoor place is a threejs-biomes biome', async () => {
  const { BIOMES } = await import('threejs-biomes');
  const ids = new Set(Object.values(BIOMES).map(b => b.id));
  for (const s of settings.filter(s => s.category === 'outdoors')) assert.ok(ids.has(s.biome), s.id);
});

test('a saved plan from an older place list still loads', () => {
  const plan = upgradePlan({
    ...interpret({}),
    setting: 'beach',
    ground: { water: { none: 0.1, sea: 0.9 }, mountains: 0 },
    build: { indoor: 0, lie: { valley: 1 }, hills: 0.25 },
    dressing: [],
  });
  assert.equal(plan.setting, 'coast');
  assert.equal(plan.build.water.shore, 0.9);
  assert.equal(plan.dressing, undefined);
});

test("two models Jev names as one character leave a single model: the merged one's place is not refilled", async () => {
  const dogs = { beagle: 0.5, german_shepherd: 0.3, shiba: 0.15, husky: 0.05 };
  const answer = (key, q) => {
    const id = key.split('.')[0];
    if (key === 'cast.animals/mammals.count') return { type: 'score', score: 0.6, probabilities: { 0: 0.4, 1: 0.6 } };
    if (key === 'cast.animals/mammals.best') return choice(dogs);
    if (key.endsWith('.any')) return noul(/animals\/mammals|people\/women/.test(key) ? 0.95 : 0.02);
    if (key.endsWith('.present')) return noul(id in dogs || id === 'girl' ? 0.93 : 0.02);
    if (key.endsWith('.character')) {
      const name = id === 'girl' ? 'girl' : 'dog';
      return choice({ [name in q.criteria ? name : Object.keys(q.criteria)[0]]: 1 });
    }
    if (q.type === 'noul') return noul(0.02);
    if (q.type === 'score') return score(0);
    return choice({ [Object.keys(q.criteria)[0]]: 1 });
  };
  const jev = async (url, options) => {
    const { questions } = JSON.parse(options.body);
    return Response.json({
      answers: Object.fromEntries(Object.entries(questions).map(([key, q]) => [key, answer(key, q)])),
    });
  };
  const [status, body] = await decideScene(
    { page: 'The girl walks with the dog.', sequence: true, roles: { girl: 'girl' }, active: ['girl'] },
    'key',
    jev,
    async () => ({}),
  );
  assert.equal(status, 200, body.error);
  assert.deepEqual(body.aliases, { german_shepherd: 'beagle' });
  const mammals = [...selectSubjects(body.answers, new Set(['girl']))].filter(id => id in dogs);
  assert.deepEqual(mammals, ['beagle']);
});
