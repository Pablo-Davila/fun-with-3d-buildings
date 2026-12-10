import * as THREE from 'three/webgpu';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { INTERACTION_PROFILES, PROFILE_CASES, profileFiles } from '../../shared/interaction-profiles.js';
import report from '../results/profile-results.js';
import { loadFile } from '../../client/stage/subject.js';
import { createProfileRig, fitProfile } from '../../client/interaction/profile-fit.js';
import { createViews, createMarker } from './views.js';

const $ = id => document.getElementById(id),
  views = await createViews($('scene'), 2),
  results = document.querySelectorAll('#results dl');
// On each view: where the hand, tool or pelvis is, and where it should meet the target.
const markers = views.scenes.map(scene => {
  const pair = ['#e0a32e', '#d9483b'].map(color => createMarker(color, 0.025));
  scene.add(...pair);
  return pair;
});
let panels = [],
  ready = false,
  playing = false,
  phase = 0,
  version = 0;
$('profile-summary').textContent = report.summary
  .filter(r => r.method === 'fit')
  .map(r => `${r.profile}: ${r.passes}/${r.positive} positive component cases pass; ${r.declined} declined`)
  .join(' · ');
for (const c of PROFILE_CASES) $('case').add(new Option(`${c.profile} · ${c.label}`, c.id));
const text = (tag, value, parent) => {
  const e = document.createElement(tag);
  e.textContent = value;
  parent.append(e);
  return e;
};
const cm = n => (n == null ? 'Unmeasured' : (n * 100).toFixed(2) + ' cm');
function dispose() {
  for (const { rig } of panels) {
    rig.root.removeFromParent();
    rig.dispose();
  }
  panels = [];
}
async function load() {
  const current = ++version,
    c = PROFILE_CASES.find(c => c.id === $('case').value),
    profile = INTERACTION_PROFILES[c.profile];
  ready = false;
  playing = false;
  $('play').textContent = 'Play';
  $('play').disabled = $('event').disabled = true;
  $('status').className = '';
  $('status').textContent = 'Loading existing assets…';
  for (const dl of results) dl.replaceChildren();
  $('policy').textContent = `${profile.label}. ${profile.contact}. Phase: ${profile.phase}`;
  $('limits').textContent = profile.limitations;
  try {
    const assets = Object.fromEntries(
      await Promise.all(
        Object.entries(profileFiles(c, byId, HUMANOID_ACTIONS, HUMANOID_SOURCES)).map(async ([key, file]) => [
          key,
          await loadFile(file),
        ]),
      ),
    );
    if (current !== version) return;
    dispose();
    ['default', 'fit'].forEach((method, i) => {
      const rig = createProfileRig(assets, c),
        result = fitProfile(rig, method);
      views.scenes[i].add(rig.root);
      markers[i][1].position.copy(rig.contactPoint);
      panels.push({ rig, result });
      for (const [label, value] of [
        ['Component', result.status + (result.reason ? ' · ' + result.reason : '')],
        ['Contact gap', cm(result.gapM)],
        ['Foot/ground proxy', cm(result.groundErrorM)],
        ['Attachment drift', cm(result.attachmentDriftM)],
        ['Cycle tip depth', cm(result.cycleDepthM)],
        ['Selected phase', (result.eventPhase * 100).toFixed(1) + '%'],
      ]) {
        text('dt', label, results[i]);
        text('dd', value, results[i]);
      }
    });
    phase = panels[1].rig.eventPhase;
    $('time').value = phase;
    for (const { rig } of panels) rig.pose(phase * rig.duration);
    views.frame(new THREE.Vector3(3, 1.6, 4.5));
    ready = true;
    $('status').className = 'ready';
    $('play').disabled = $('event').disabled = false;
  } catch (error) {
    if (current !== version) return;
    dispose();
    $('status').textContent = 'Could not run this profile: ' + error.message;
  }
}
$('case').addEventListener('change', load);
$('play').onclick = () => {
  playing = !playing;
  $('play').textContent = playing ? 'Pause' : 'Play';
};
$('event').onclick = () => {
  phase = panels[1].rig.eventPhase;
  playing = false;
  $('play').textContent = 'Play';
  $('time').value = phase;
};
$('time').oninput = () => {
  phase = +$('time').value;
  playing = false;
  $('play').textContent = 'Play';
};
views.start(dt => {
  if (!ready) return;
  if (playing) {
    phase = (phase + dt / panels[1].rig.duration) % 1;
    $('time').value = phase;
  }
  panels.forEach(({ rig, result }, i) => {
    rig.pose(phase * rig.duration);
    markers[i][0].position.copy(rig.effector());
    for (const marker of markers[i]) marker.visible = $('markers').checked && result.status !== 'declined';
  });
});
addEventListener('pagehide', () => {
  dispose();
  views.dispose();
});
load();
