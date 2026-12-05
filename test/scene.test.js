import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { settings, subjects, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../shared/catalog/index.js';
import { RIGS } from '../client/scene/retarget.js';
import { sceneQuestions, presenceQuestions, detailQuestions, placeQuestions, SLOTS, STORY_CHARS, recentPages } from '../shared/questions.js';
import { interpret, selectSubjects, blendPose, upgradePlan, THRESHOLDS } from '../shared/interpret.js';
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
  for (const [key, action] of Object.entries(HUMANOID_ACTIONS)) assert.ok(libraries[action.from].includes(action.clip), `humanoid ${key}: ${action.clip}`);
  for (const s of subjects) {
    for (const file of s.forms ? Object.values(s.forms).map(f => f.file) : [s.file]) {
      const gltf = await gltfJson(file);
      const own = [...Object.entries(s.clips ?? {}).filter(([, c]) => !c.library).map(([name]) => name), ...Object.keys(s.gestures ?? {}), ...(s.toggle ? [s.toggle.clip] : [])];
      for (const name of own) assert.ok(clipsOf(gltf).includes(name), `${s.id}: clip ${name}`);
      if (s.actions) assert.ok(s.rig && gltf.nodes.some(n => (n.name ?? '').replace(/[.:]/g, '') === RIGS[s.rig]?.hips || s.vrm), `${s.id}: ${s.rig} skeleton`);
      if (s.vrm) for (const name of [...new Set(Object.values(s.emotions).flatMap(Object.keys)), ...(s.blink ?? [])])
        assert.ok(gltf.extensions.VRMC_vrm.expressions.preset[name], `${s.id}: expression ${name}`);
      const nodes = gltf.nodes.map(n => n.name);
      const hands = [s.clock?.hour, s.clock?.minute, s.clock?.second].filter(Boolean);
      for (const name of [...hands, ...(s.spin?.nodes ?? []), ...(s.keep ?? [])]) assert.ok(nodes.includes(name), `${s.id}: node ${name}`);
      if (s.wheels) assert.ok(nodes.filter(n => n.startsWith(s.wheels.prefix)).length >= 2, `${s.id}: wheels`);
      const materials = (gltf.materials ?? []).map(m => m.name);
      for (const prefix of [...(s.colors ?? []), ...(s.glass ?? []), ...(s.glow ?? []), ...(s.twoSided ?? [])]) assert.ok(materials.some(m => m.startsWith(prefix)), `${s.id}: material ${prefix}`);
      for (const variant of Object.keys(s.variants ?? {}))
        assert.ok(gltf.extensions.KHR_materials_variants.variants.some(v => v.name === variant), `${s.id}: variant ${variant}`);
    }
  }
});

test('questions are well-formed and the always-asked request stays within Jev limits', () => {
  const all = { ...sceneQuestions(), ...presenceQuestions(), ...Object.assign({}, ...subjects.map(detailQuestions)) };
  for (const [key, q] of Object.entries(all)) {
    assert.ok(typeof q.instructions === 'string' && q.instructions.length > 10, key);
    if (q.type === 'choice') assert.ok(Object.keys(q.criteria).length >= 2 && Object.keys(q.criteria).length <= 255, key);
    else if (q.type === 'score') assert.ok(q.criteria.length >= 2 && q.criteria.length <= 10, key);
    else assert.equal(q.type, 'noul', key);
  }
  // Asked on every update; details are added only for subjects on stage. Jev rejected
  // ~1,500 small questions (too many tokens) and accepted 800; keep well under.
  const always = Object.keys({ ...sceneQuestions(), ...presenceQuestions() }).length;
  assert.ok(always < 400, `${always} questions asked on every update`);
  for (const s of subjects) assert.ok(Object.keys(detailQuestions(s)).length <= 20, s.id);
});

const noul = p => ({ type: 'noul', noul: p });
const choice = (probabilities) => ({ type: 'choice', choice: Object.entries(probabilities).sort((a, b) => b[1] - a[1])[0][0], probabilities });
const score = s => ({ type: 'score', score: s });
const slots = (...picks) => Object.fromEntries(picks.map(([id, p], i) => ['cast.slot' + (i + 1), choice({ [id]: p, fox: 1 - p })]));

test('selection: generic group words show one member, explicit requests show several', () => {
  // "a bird": every bird is plausible, no slot is confident → only the best bird.
  const birds = { 'flamingo.present': noul(.71), 'parrot.present': noul(.6), 'stork.present': noul(.8) };
  assert.deepEqual([...selectSubjects(birds)], ['stork']);
  // A confident casting slot with some presence support wins over the group's best.
  assert.deepEqual([...selectSubjects({ ...birds, ...slots(['parrot', .9]) })], ['parrot']);
  // "a fern and a snake plant": both explicit.
  assert.deepEqual([...selectSubjects({ 'fern.present': noul(.94), 'snake_plant.present': noul(.95) })].sort(), ['fern', 'snake_plant']);
  // "a happy witch dances": the dancer is re-cast by a later slot but was not named.
  assert.deepEqual([...selectSubjects({ 'witch.present': noul(.98), 'dancer.present': noul(.72), ...slots(['witch', .98], ['dancer', .59]) })], ['witch']);
  // "an angry robot and a sad witch": the robot's presence is moderate but its casting is certain.
  assert.deepEqual([...selectSubjects({ 'witch.present': noul(.98), 'robot.present': noul(.75), ...slots(['robot', 1], ['witch', 1]) })].sort(), ['robot', 'witch']);
  // A slot pick without presence support (a cat cast as a fox) is rejected.
  assert.deepEqual([...selectSubjects({ ...slots(['fox', .96]), 'fox.present': noul(.05) })], []);
  // "a person walking": no person model is a strong match, but a person is wanted → best cast.
  assert.deepEqual([...selectSubjects({ 'group.people.present': noul(.99), 'soldier.present': noul(.26), 'mannequin.present': noul(.2), ...slots(['mannequin', .76]) })], ['mannequin']);
  // Groups overlap: "a bird" makes "any animal" true, but the fox has no evidence of its own.
  assert.deepEqual([...selectSubjects({ 'group.animals/mammals.present': noul(.9), 'fox.present': noul(.07) })], []);
  // Hysteresis: a subject on stage stays at a lower presence than it needs to appear.
  const fading = { 'sports_car.present': noul(THRESHOLDS.show - .05) };
  assert.equal(selectSubjects(fading).size, 0);
  assert.equal(selectSubjects(fading, new Set(['sports_car'])).size, 1);
});

test('interpret blends distributions into continuous targets', () => {
  const plan = interpret({
    'scene.place.setting': choice({ grassland: .8, coast: .2 }),
    'scene.lighting.sky': choice({ light: .25, sunset: .75 }), 'scene.wind.strength': score(2),
    'scene.precipitation.type': choice({ clear: .2, rain: .79, snow: .01 }), 'scene.precipitation.amount': score(4),
    'fox.present': noul(.97), 'fox.side': choice({ left: .5, center: .25, unspecified: .25 }),
    'fox.size': score(4), 'fox.facing': choice({ left: .5, viewer: .5 }), 'fox.pace': score(4),
    'fox.motion': choice({ 'AnimalArmature|Idle': .1, 'AnimalArmature|Walk': .3, 'AnimalArmature|Gallop': .6 }), 'fox.count': choice({ 2: .9, 1: .1 }),
  });
  assert.equal(plan.setting, 'grassland');
  assert.equal(plan.lighting.sky.sunset, .75);
  assert.equal(plan.lighting.sky.dark, 0);
  assert.equal(plan.wind, .5);
  assert.equal(plan.precipitation.rain, 1, 'a likely rain falls in full');
  assert.equal(plan.precipitation.snow, 0, 'a slight chance of snow shows no flakes');
  assert.equal(plan.camera.side.front, 1, 'unanswered choices fall back to their default');
  const fox = plan.subjects[0];
  assert.equal(fox.count, 2);
  assert.ok(Math.abs(fox.side.value - (-.5 / .75)) < 1e-9 && Math.abs(fox.side.weight - .75) < 1e-9);
  assert.ok(Math.abs(fox.scale - 2 ** 1.5) < 1e-9);
  assert.ok(Math.abs(fox.facing.yaw - -Math.PI / 4) < 1e-9, 'halfway between viewer and left');
  assert.ok(Math.abs(fox.pace - 1.6) < 1e-9);
  assert.equal(fox.clips['AnimalArmature|Gallop'], 1, 'the likeliest action plays alone');
  assert.equal(fox.clips['AnimalArmature|Walk'], 0);
  // The setting holds unless another one clearly overtakes it.
  assert.equal(interpret({ 'scene.place.setting': choice({ coast: .55, grassland: .45 }) }, { setting: 'grassland' }).setting, 'grassland');
});

test('expressions blend every emotion by probability, scaled by intensity', () => {
  const poses = { happy: { smile: 1 }, sad: { frown: 1, brows: .5 } };
  const weights = blendPose({ happy: .75, sad: .25 }, 4, poses);
  assert.deepEqual(weights, { smile: .75, frown: .25, brows: .125 });
  assert.ok(Math.abs(blendPose({ happy: 1 }, 0, poses).smile - .35) < 1e-9, 'a calm reading keeps a trace of the feeling');
});

test('one request while typing; one follow-up only for arriving subjects or a new place', async () => {
  const place = 'grassland';
  const requests = [];
  const answer = (questions, present) => Object.fromEntries(Object.entries(questions).map(([key, q]) => [key,
    q.type === 'noul' ? noul(key.endsWith('.present') ? (present.includes(key.split('.')[0]) ? .97 : .02) : .5)
      : q.type === 'score' ? score(2) : choice({ [Object.keys(q.criteria)[0]]: 1 })]));
  const jev = present => async (url, options) => {
    const { questions } = JSON.parse(options.body);
    requests.push(Object.keys(questions));
    return Response.json({ answers: answer(questions, present), usage: { input_tokens: 10 } });
  };
  const [status, body] = await decideScene({ page: 'Two foxes run.' }, 'key', jev(['fox']));
  assert.equal(status, 200);
  assert.equal(requests.length, 2);
  assert.ok(requests[0].includes('fox.present') && !requests[0].includes('fox.motion'));
  // Every page takes place somewhere, so the first one also builds its place.
  assert.deepEqual(requests[1].sort(), Object.keys({ ...detailQuestions(subjects.find(s => s.id === 'fox')), ...placeQuestions(place) }).sort());
  assert.equal(body.calls.length, 2);
  assert.equal(Object.keys(body.answers).filter(k => k.startsWith('cast.slot')).length, SLOTS);

  requests.length = 0;
  await decideScene({ page: 'Two foxes run fast.', active: ['fox'], setting: place }, 'key', jev(['fox']));
  assert.equal(requests.length, 1, 'details for on-stage subjects ride along in the first request');
  assert.ok(requests[0].includes('fox.motion'));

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
    return Response.json({ answers: Object.fromEntries(Object.entries(questions).map(([key, q]) =>
      [key, q.type === 'noul' ? noul(.02) : q.type === 'score' ? score(2) : choice({ [Object.keys(q.criteria)[0]]: 1 })])) });
  };
  await decideScene({ page: 'She falls asleep.' }, 'key', jev);
  assert.equal(states[0].page, 'She falls asleep.');
  assert.ok(!('story' in states[0]), 'the first page has no story context');

  states.length = 0;
  await decideScene({ page: 'She falls asleep.', story: ['A girl walks her dog.', 'They reach the beach.'] }, 'key', jev);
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

test('selection: a sibling no casting slot names is the same thing judged twice', () => {
  // "A man sits on a wooden chair in front of a desk…": the slots name each thing once
  // (and repeat the laptop), so the plain chair is a second reading of the wooden one.
  const chairs = { 'casual_man.present': noul(.9), 'wooden_chair.present': noul(.85), 'plain_chair.present': noul(.95), 'desk.present': noul(.97),
    ...slots(['casual_man', .93], ['wooden_chair', .95], ['desk', .91], ['desk', .9]) };
  assert.deepEqual([...selectSubjects(chairs)].sort(), ['casual_man', 'desk', 'wooden_chair']);
  // Already on stage, it stays (later pages need not mention it again).
  assert.ok(selectSubjects(chairs, new Set(['plain_chair'])).has('plain_chair'));
  // "…sat on the sofa next to an armchair…": the slots skip the sofa, but Jev counts two
  // kinds of seat in the text, so the sofa is a seat of its own and stays.
  const kinds = several => ({ type: 'choice', choice: several ? 'several' : 'one', probabilities: several ? { none: 0, one: .1, several: .9 } : { none: 0, one: .9, several: .1 } });
  const seats = { 'casual_man.present': noul(.9), 'sofa.present': noul(.8), 'armchair.present': noul(.78), 'coffee_table.present': noul(.9),
    ...slots(['casual_man', .94], ['armchair', .98], ['coffee_table', .96], ['coffee_table', .97]) };
  assert.ok(selectSubjects({ ...seats, 'group.objects/furniture/seating.present': kinds(true) }).has('sofa'));
  assert.ok(!selectSubjects({ ...chairs, 'group.objects/furniture/seating.present': kinds(false) }).has('plain_chair'));
});

test('placement: on top of, beside and facing another cast member; circular links are broken', () => {
  const pick = (value, p = 1) => ({ type: 'choice', choice: value, probabilities: { [value]: p } });
  const plan = interpret({
    'wooden_chair.present': noul(1), 'desk.present': noul(1), 'laptop.present': noul(1), 'casual_man.present': noul(1),
    'laptop.on': pick('desk'), 'laptop.faces': pick('casual_man', .9),
    'wooden_chair.by': pick('desk', .98), 'wooden_chair.by_side': pick('front', .6),
    'desk.by': pick('wooden_chair', .89), 'desk.on': pick('ground'),
    'casual_man.on': pick('laptop', .3),
  });
  const of = id => plan.subjects.find(s => s.id === id);
  assert.equal(of('laptop').on, 'desk');
  assert.equal(of('laptop').faces, 'casual_man');
  assert.deepEqual(of('wooden_chair').by, { target: 'desk', side: 'front' });
  assert.equal(of('desk').by, undefined, 'the less certain half of a circle is dropped');
  assert.equal(of('casual_man').on, undefined, 'an unsure answer places nothing');
});

test('every outdoor place is a threejs-biomes biome', async () => {
  const { BIOMES } = await import('threejs-biomes');
  const ids = new Set(Object.values(BIOMES).map(b => b.id));
  for (const s of settings.filter(s => s.category === 'outdoors')) assert.ok(ids.has(s.biome), s.id);
});

test('a saved plan from an older place list still loads', () => {
  const plan = upgradePlan({ ...interpret({}), setting: 'beach', ground: { water: { none: .1, sea: .9 }, mountains: 0 }, build: { indoor: 0, lie: { valley: 1 }, hills: .25 }, dressing: [] });
  assert.equal(plan.setting, 'coast');
  assert.equal(plan.build.water.shore, .9);
  assert.equal(plan.dressing, undefined);
});
