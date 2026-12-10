// Whole scenes played without a renderer: the cast, the fitted interaction and the camera following
// them, recorded every half second. A refactor of cast.js, framing.js or mounted-work.js must leave
// this unchanged. After an intended change, write the new record with:
// UPDATE_SNAPSHOTS=1 node --test test/stage-snapshot.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import * as THREE from 'three/webgpu';
import { interpret } from '../shared/interpret.js';
import { compileWorkPlan } from '../shared/work-plan.js';
import { workParticipants } from '../client/app/story-work.js';
import { createMountedWork } from '../client/interaction/mounted-work.js';
import { prepareWork } from '../client/interaction/prepare-work.js';
import { createCast } from '../client/stage/cast.js';
import { createFraming } from '../client/stage/framing.js';
import { Subject } from '../client/stage/subject.js';
import { answersFor } from './fixtures/interactions.js';
import { fixed } from './helpers/fixed.js';
import { loadModel } from './helpers/load-model.js';

const FILE = new URL('./fixtures/stage-snapshot.json', import.meta.url);
const DT = 1 / 60;
const round = value => Math.round(value * 1e5) / 1e5 + 0;
const vector = v => v.toArray().map(round);
const heightAt = (x, z) => 0.03 * x + 0.02 * z;

// The stage's parts on a gentle slope, with nothing drawn and no reader at the camera.
function createScene() {
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(38, 1.6, 0.05, 3000),
    subjects = new Map(),
    compile = async () => {};
  camera.position.set(0, 1.6, 7);
  const place = {
    version: 0,
    heightAt,
    waveAt: () => 0,
    seaAt: () => false,
    settle: (x, z) => ({ x, y: heightAt(x, z), z }),
  };
  const control = {
    orbit: { target: new THREE.Vector3(0, 0.9, 0) },
    cameraFloor: ({ x, z }) => heightAt(x, z) + 0.3,
    held: false,
    begin() {},
    fly() {},
    finish() {},
    release() {},
  };
  const work = createMountedWork({ scene, subjects, compile, onBegin: () => cast.begin() });
  const cast = createCast({ scene, place, subjects, work, compile });
  const framing = createFraming({ camera, control, place, intro: { active: false }, subjects, work, cast });
  Object.assign(framing.view, { width: 1280, height: 800, right: 0, bottom: 160 });
  let time = 0;

  // One frame, in the order stage.js runs it.
  function step() {
    time += DT;
    cast.interact(DT);
    work.tick(DT);
    work.sync();
    framing.frame();
    cast.update(DT, time);
    work.syncHeld();
    cast.clearView(DT, { ...framing.goal, camera });
    cast.retire(DT, time);
    framing.follow(DT, time);
    scene.updateMatrixWorld(true);
  }
  return {
    work,
    cast,
    async show(plan, page) {
      framing.begin(time, { fresh: !page.samePage });
      cast.show(plan, { samePage: false, preserveLayout: false, ...page });
      while (!cast.loaded) await new Promise(resolve => setTimeout(resolve, 5));
    },
    // Plays `seconds`, recording every half second.
    play(seconds) {
      const out = [];
      for (let frame = 1; frame <= seconds * 60; frame++) {
        step();
        if (frame % 30) continue;
        const nodes = [...subjects.keys()].map(id => [id, work.nodeOf(id)?.getWorldPosition(new THREE.Vector3())]);
        out.push({
          camera: [...vector(camera.position), ...vector(control.orbit.target), round(camera.fov)],
          main: framing.goal.main?.def.id ?? null,
          hidden: [...work.hidden],
          subjects: Object.fromEntries(nodes.map(([id, at]) => [id, at ? vector(at) : null])),
        });
      }
      return out;
    },
  };
}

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
