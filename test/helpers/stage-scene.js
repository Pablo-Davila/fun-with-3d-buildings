import * as THREE from 'three/webgpu';
import { createMountedWork } from '../../client/interaction/mounted-work.js';
import { createCast } from '../../client/stage/cast.js';
import { createFraming } from '../../client/stage/framing.js';

const DT = 1 / 60;
const round = value => Math.round(value * 1e5) / 1e5 + 0;
const vector = v => v.toArray().map(round);
const heightAt = (x, z) => 0.03 * x + 0.02 * z;

// The stage's parts on a gentle slope, with nothing drawn and no reader at the camera.
export function createScene() {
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
    camera,
    subjects,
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
