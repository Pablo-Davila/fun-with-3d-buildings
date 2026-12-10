// Whole scenes played without a renderer: the cast, the fitted interaction and the camera following
// them, recorded every half second. A refactor of cast.js, framing.js or mounted-work.js must leave
// this unchanged. After an intended change, write the new record with:
// UPDATE_SNAPSHOTS=1 node --test test/stage-snapshot.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { interpret } from '../shared/interpret.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { workParticipants } from '../client/app/story-work.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { Subject } from '../client/stage/subject.js';
import { answersFor } from './fixtures/interactions.js';
import { createScene } from './helpers/stage-scene.js';
import { fixed } from './helpers/fixed.js';
import { loadModel } from './helpers/load-model.js';

const FILE = new URL('./fixtures/stage-snapshot.json', import.meta.url);
// The page, its interaction, then the interaction taken away again.
async function playInteraction(text, { held } = {}) {
  const answers = answersFor(text),
    plan = interpret(answers),
    { intent } = compileWorkPlan(plan, answers),
    scene = createScene();
  await scene.show(plan, { intent });
  const before = scene.play(1);
  if (held) scene.work.hold({ [held]: intent.actorId });
  const rig = await prepareWork({ ...intent, stance: scene.work.stanceOf(intent) }, loadModel);
  let at = 0;
  scene.work.setTick(dt => {
    if (scene.work.bring()) rig.pose((at = Math.min(rig.duration, at + dt)));
  });
  await scene.work.mount(rig, { hide: workParticipants(intent) });
  const during = scene.play(5);
  if (held) {
    scene.work.release(held);
    scene.cast.pin(held);
  }
  await scene.work.mount(null);
  const after = scene.play(1);
  rig.dispose();
  return { before, during, after };
}

// Two pages: the second drops one subject and adds another.
async function playPages() {
  const scene = createScene(),
    first = interpret(answersFor('A farmer gives an apple to a witch.')),
    second = interpret(answersFor('A farmer hugs a woman.'));
  await scene.show(first, {});
  const one = scene.play(1);
  await scene.show(second, {});
  const two = scene.play(2);
  const [actor, target] = second.subjects.map(s => s.id);
  scene.cast.standAside([actor], target);
  return { one, two, aside: scene.play(1) };
}

async function snapshot() {
  return {
    chop: await playInteraction('A farmer chops an oak tree.'),
    sit: await playInteraction('A young woman sits on a wooden chair.'),
    give: await playInteraction('A farmer gives an apple to a witch.', { held: 'apple' }),
    hug: await playInteraction('A farmer hugs a woman.'),
    pages: await playPages(),
  };
}

test('scenes play exactly as recorded', async t => {
  const create = Subject.create;
  t.after(() => (Subject.create = create));
  Subject.create = async (def, form) =>
    new Subject(
      def,
      await loadModel(form ? def.forms[form].file : (def.file ?? Object.values(def.forms)[0].file)),
      [],
      form,
    );
  const now = await fixed(snapshot);
  if (process.env.UPDATE_SNAPSHOTS) {
    await writeFile(FILE, JSON.stringify(now) + '\n');
    return;
  }
  const saved = JSON.parse(await readFile(FILE, 'utf8'));
  for (const scene of Object.keys(saved))
    for (const part of Object.keys(saved[scene]))
      assert.deepEqual(now[scene][part], saved[scene][part], `${scene} ${part}`);
});
