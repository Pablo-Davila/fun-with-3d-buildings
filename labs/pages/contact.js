import * as THREE from 'three/webgpu';
import { byId } from '../../shared/catalog/index.js';
import { loadFile } from '../../client/stage/subject.js';
import {
  createContactRig,
  placeContactRig,
  contactMetrics,
  placementPasses,
} from '../../client/interaction/contact-fit.js';
import { CONTACT_CASES } from '../specs/contact-cases.js';
import { createViews, createMarker } from './views.js';

const METRICS = {
  strikeError: 'Strike gap',
  windowRms: 'Window surface error',
  maxCycleTipPenetration: 'Cycle tip penetration',
  bodyClearance: 'Body clearance',
  obstacleCollision: 'Blocked stance',
};
const status = document.querySelector('#status'),
  play = document.querySelector('#play'),
  timeInput = document.querySelector('#time');
const views = await createViews(document.querySelector('#comparison'), 3);
// One per view: its results below it, its markers and, once loaded, its rig and the obstacles in the way.
const panels = ['default', 'manual', 'fit'].map((method, i) => {
  const scene = views.scenes[i],
    results = document.querySelectorAll('#results section')[i],
    targetMarker = createMarker('#d9483b', 0.055),
    tipMarker = createMarker('#e0a32e', 0.045);
  scene.add(targetMarker, tipMarker);
  const list = document.createElement('dl');
  list.innerHTML = Object.entries(METRICS)
    .map(([name, label]) => `<dt>${label}</dt><dd data-metric="${name}">—</dd>`)
    .join('');
  results.append(list);
  return { method, scene, results, targetMarker, tipMarker, rig: null, obstacles: [] };
});
let playing = true,
  phase = 0,
  ready = false;
let currentScenario = CONTACT_CASES[0],
  loadVersion = 0;
const scenarioSelect = document.querySelector('#scenario');
for (const scenario of CONTACT_CASES) scenarioSelect.add(new Option(scenario.label, scenario.id));
const resetCamera = () => views.frame(new THREE.Vector3(-0.5, 0.28, 1));

function configure() {
  const actorScale = +document.querySelector('#actor-scale').value,
    treeScale = +document.querySelector('#tree-scale').value;
  const degrees = +document.querySelector('#tree-yaw').value;
  document.querySelector('#actor-value').value = actorScale.toFixed(2) + '×';
  document.querySelector('#tree-value').value = treeScale.toFixed(2) + '×';
  document.querySelector('#yaw-value').value = degrees + '°';
  const errors = [];
  for (const panel of panels) {
    try {
      panel.placement = placeContactRig(panel.rig, panel.method, {
        ...currentScenario,
        actorScale,
        treeScale,
        treeYaw: (degrees * Math.PI) / 180,
      });
      const metrics = contactMetrics(panel.rig, panel.placement);
      for (const [name, value] of Object.entries(metrics)) {
        const cell = panel.results.querySelector(`[data-metric="${name}"]`);
        if (!cell) continue;
        cell.textContent =
          typeof value === 'boolean'
            ? value
              ? 'yes'
              : 'no'
            : value == null
              ? 'no surface hit'
              : (value * 100).toFixed(1) + ' cm';
        cell.className =
          name === 'windowRms'
            ? ''
            : (
                  name === 'obstacleCollision'
                    ? !value
                    : name === 'bodyClearance'
                      ? value >= 0.04
                      : value != null && value <= (name === 'strikeError' ? 0.05 : 0.03)
                )
              ? 'good'
              : 'bad';
      }
      const passed = placementPasses(metrics),
        result = panel.results.querySelector('h2 span');
      result.textContent = passed ? 'Pass' : 'Fail';
      result.className = passed ? 'good' : 'bad';
      panel.targetMarker.position.copy(panel.placement.contact);
    } catch (error) {
      panel.placement = null;
      errors.push(panel.method + ': ' + error.message);
      const result = panel.results.querySelector('h2 span');
      result.textContent = 'Unsupported';
      result.className = 'unsupported';
      for (const cell of panel.results.querySelectorAll('[data-metric]')) {
        cell.textContent = '—';
        cell.className = '';
      }
    }
  }
  status.className = errors.length ? '' : 'ready';
  status.textContent = errors.join(' · ');
}

function clear(panel) {
  panel.rig?.root.removeFromParent();
  panel.rig?.dispose();
  for (const obstacle of panel.obstacles) {
    obstacle.removeFromParent();
    obstacle.geometry.dispose();
    obstacle.material.dispose();
  }
}

// The outline of a box from corner `min` to corner `max`.
function createObstacle({ min, max }) {
  const size = new THREE.Vector3().fromArray(max).sub(new THREE.Vector3().fromArray(min)),
    box = new THREE.BoxGeometry(...size);
  const outline = new THREE.LineSegments(new THREE.EdgesGeometry(box), new THREE.LineBasicMaterial({ color: 'black' }));
  box.dispose();
  outline.position.fromArray(min).addScaledVector(size, 0.5);
  return outline;
}

async function loadScenario() {
  const version = ++loadVersion;
  ready = false;
  status.className = '';
  status.textContent = 'Loading this test situation…';
  play.disabled = document.querySelector('#strike').disabled = true;
  const scenario = CONTACT_CASES.find(s => s.id === scenarioSelect.value) ?? CONTACT_CASES[0];
  const actorId = scenario.actorId ?? 'farmer',
    targetId = scenario.targetId ?? 'oak_tree',
    form = scenario.form ?? 'summer';
  const targetDef = byId.get(targetId);
  try {
    const files = {
      farmer: byId.get(actorId).file,
      tree: targetDef.forms ? targetDef.forms[form].file : targetDef.file,
      tool: byId.get('axe').file,
      animations: 'animations/humanoid_ual2.glb',
    };
    const assets = Object.fromEntries(
      await Promise.all(Object.entries(files).map(async ([key, file]) => [key, await loadFile(file)])),
    );
    if (version !== loadVersion) return;
    currentScenario = scenario;
    for (const panel of panels) {
      clear(panel);
      panel.rig = createContactRig(assets, { actorId, targetId, toolId: 'axe', form });
      panel.obstacles = (scenario.obstacles ?? []).map(createObstacle);
      panel.scene.add(panel.rig.root, ...panel.obstacles);
    }
    document.querySelector('#actor-scale').value = scenario.actorScale ?? 1;
    document.querySelector('#tree-scale').value = scenario.treeScale ?? 1;
    document.querySelector('#tree-yaw').value = ((scenario.treeYaw ?? 0) * 180) / Math.PI;
    configure();
    ready = true;
    phase = 0;
    resetCamera();
    play.disabled = document.querySelector('#strike').disabled = false;
  } catch (error) {
    status.textContent = 'Could not load the comparison: ' + error.message;
    console.error(error);
  }
}

const setPlaying = value => {
  playing = value;
  play.textContent = value ? 'Pause' : 'Play';
};
play.addEventListener('click', () => setPlaying(!playing));
timeInput.addEventListener('input', () => {
  phase = +timeInput.value;
  setPlaying(false);
});
document.querySelector('#strike').addEventListener('click', () => {
  const panel = ready && panels.find(p => p.placement);
  if (panel) {
    phase = panel.placement.strike.time / panel.rig.duration;
    timeInput.value = phase;
    setPlaying(false);
  }
});
scenarioSelect.addEventListener('change', loadScenario);
for (const id of ['actor-scale', 'tree-scale', 'tree-yaw'])
  document.querySelector('#' + id).addEventListener('input', () => {
    if (ready) configure();
  });
document.querySelector('#reset').addEventListener('click', () => {
  for (const id of ['actor-scale', 'tree-scale']) document.querySelector('#' + id).value = 1;
  document.querySelector('#tree-yaw').value = 0;
  if (ready) configure();
  resetCamera();
});
views.start(dt => {
  if (!ready) return;
  if (playing) {
    phase = (phase + dt / panels[0].rig.duration) % 1;
    timeInput.value = phase;
  }
  for (const { rig, placement, targetMarker, tipMarker } of panels) {
    rig.pose(phase * rig.duration);
    rig.tip.getWorldPosition(tipMarker.position);
    tipMarker.visible = targetMarker.visible = Boolean(placement) && document.querySelector('#markers').checked;
  }
});
addEventListener('pagehide', () => {
  panels.forEach(clear);
  views.dispose();
});
loadScenario();
