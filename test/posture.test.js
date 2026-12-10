import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { byId, CONTACT_RIGS, HUMANOID_ACTIONS, HUMANOID_SOURCES, subjects } from '../shared/catalog/index.js';
import { easeBack } from '../client/stage/posture.js';
import { describeRig, describeSubject, retarget, RIGS } from '../client/stage/retarget.js';
import { loadModel } from './helpers/load-model.js';

// Per sampled moment: how far the upper back leans from upright (radians) and the right hand's height.
function sample(clip, scene, rig) {
  const mixer = new THREE.AnimationMixer(scene),
    at = name => scene.getObjectByName(RIGS[rig][name]).getWorldPosition(new THREE.Vector3());
  const action = mixer.clipAction(clip).play();
  const moments = Array.from({ length: 20 }, (_, i) => {
    mixer.setTime((clip.duration * i) / 20);
    scene.updateMatrixWorld(true);
    return {
      lean: at('neck')
        .sub(at('chest'))
        .angleTo(new THREE.Vector3(0, 1, 0)),
      hand: at('rightHand').y,
    };
  });
  action.stop();
  return moments;
}

// One person per skeleton type.
for (const id of CONTACT_RIGS.map(rig => subjects.find(s => s.actions === 'humanoid' && s.rig === rig)?.id).filter(
  Boolean,
))
  test(`a pickup's back bends less, and the hand still goes as low: ${id}`, async () => {
    const def = byId.get(id),
      spec = HUMANOID_ACTIONS.pick_up,
      source = HUMANOID_SOURCES[spec.from];
    const [library, gltf] = await Promise.all([loadModel(source.file), loadModel(def.file)]);
    const clip = retarget(
      library.animations.find(a => a.name === spec.clip),
      describeRig(library, source.rig, source.rest),
      describeSubject(gltf, def),
    );
    const before = sample(clip, gltf.scene, def.rig),
      after = sample(easeBack(clip, gltf.scene, def.rig, spec.bend), gltf.scene, def.rig);
    const most = (moments, key) => Math.max(...moments.map(m => m[key])),
      least = moments => Math.min(...moments.map(m => m.hand));
    assert.ok(most(after, 'lean') < most(before, 'lean') - 0.3, 'the back is straighter');
    assert.ok(Math.abs(after[0].lean - before[0].lean) < 1e-3, 'it starts as the clip does');
    const height = new THREE.Box3().setFromObject(gltf.scene, true).getSize(new THREE.Vector3()).y;
    assert.ok(least(after) < least(before) + 0.04 * height, `hand ${least(before)} → ${least(after)}`);
  });
