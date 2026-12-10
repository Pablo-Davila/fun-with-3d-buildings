import test from 'node:test';
import assert from 'node:assert/strict';
import { interpret } from '../shared/interpret.js';
import { compileWorkPlan, WORK_REACH } from '../shared/work-plan.js';
import { storySceneBody, workParticipants } from '../client/app/story-work.js';
import { INTERACTIONS, answersFor } from './fixtures/interactions.js';

test('the story request opts into work questions', () => {
  const body = storySceneBody(
    { text: 'A farmer chops an oak tree.', story: ['Once there was a farm.'] },
    { active: new Set(['farmer']), setting: 'grassland', build: { water: { none: 1 } } },
  );
  assert.equal(body.work, true);
  assert.equal(body.page, 'A farmer chops an oak tree.');
  assert.deepEqual(body.story, ['Once there was a farm.']);
  assert.deepEqual(body.active, ['farmer']);
  assert.equal(body.setting, 'grassland');
  assert.equal(body.built, true);
});

test('an omitted carry target binds only to one achieved held item', () => {
  const scene = { subjects: ['girl', 'apple', 'lemon'].map(id => ({ id, count: 1, scale: 1, pace: 1 })) };
  const answers = { 'girl.work': { choice: 'carry' }, 'girl.work_target': { choice: 'none' } };
  assert.equal(compileWorkPlan(scene, answers).status, 'blocked');
  assert.equal(compileWorkPlan(scene, answers, { holding: { apple: 'girl' } }).intent.targetId, 'apple');
  assert.equal(compileWorkPlan(scene, answers, { holding: { apple: 'girl', lemon: 'girl' } }).status, 'blocked');
  assert.equal(compileWorkPlan(scene, answers, { holding: { apple: 'farmer' } }).status, 'blocked');
  assert.equal(
    compileWorkPlan(scene, { ...answers, 'girl.work_target': { choice: 'lemon' } }, { holding: { apple: 'girl' } })
      .intent.targetId,
    'lemon',
  );
});

test('each interaction fixture compiles to one ready profile and names every catalog copy to hide', () => {
  assert.equal(INTERACTIONS.length, 14);
  const expected = {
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
  for (const fixture of INTERACTIONS) {
    const answers = answersFor(fixture.text);
    const work = compileWorkPlan(interpret(answers), answers);
    assert.equal(work.status, 'ready', fixture.text);
    assert.equal(work.intent.profile, expected[fixture.action]);
    assert.equal(work.intent.actorId, fixture.actor);
    assert.equal(work.intent.targetId, fixture.target);
    const hidden = workParticipants(work.intent);
    assert.ok(hidden.includes(fixture.actor));
    assert.equal(hidden.includes(fixture.target), fixture.action !== 'use', 'what is only worked at stays on stage');
    if (fixture.tool) assert.ok(work.intent.tool === fixture.tool && hidden.includes(fixture.tool));
    if (fixture.support) assert.ok(hidden.includes(fixture.support));
    if (fixture.distance != null) assert.equal(work.intent.reach, WORK_REACH[fixture.distance]);
    if (fixture.height) assert.equal(work.intent.height, fixture.height);
    if (fixture.bearing) assert.equal(work.intent.bearing, fixture.bearing);
    if (fixture.destination) {
      assert.equal(work.intent.destination, fixture.destination);
      assert.equal(hidden.includes(fixture.destination), fixture.action === 'carry' || fixture.action === 'give');
    }
  }
  assert.equal(answersFor('A girl and her dog walked along the beach'), null);
  assert.deepEqual(workParticipants(null), []);
  assert.deepEqual(workParticipants({ profile: 'world', actorId: 'farmer', targetId: 'oak_tree' }), ['oak_tree']);
});

test('a selected ground-sitting animation needs no furniture target, but a missing chair still fails', () => {
  const scene = { subjects: [{ id: 'ice_queen', count: 1, scale: 1, pace: 1, clips: { sit_ground: 0.9 } }] },
    answers = { 'ice_queen.work': { choice: 'sit' }, 'ice_queen.work_target': { choice: 'none' } };
  assert.equal(compileWorkPlan(scene, answers).status, 'none');
  scene.subjects[0].clips = { sit: 1 };
  assert.equal(compileWorkPlan(scene, answers).status, 'blocked');
});
