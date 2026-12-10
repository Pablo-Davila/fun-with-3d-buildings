import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { byId } from '../../shared/catalog/index.js';
import { setupLoader, loadFile } from '../../client/stage/subject.js';
import {
  createContactRig,
  placeContactRig,
  contactMetrics,
  placementPasses,
} from '../../client/interaction/contact-fit.js';
import { CONTACT_CASES } from '../specs/contact-cases.js';

const canvas = document.querySelector('#comparison'),
  status = document.querySelector('#status');
const play = document.querySelector('#play'),
  timeInput = document.querySelector('#time');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
await renderer.init();
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
setupLoader();
const pmrem = new THREE.PMREMGenerator(renderer);
const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const panels = [],
  methods = ['default', 'manual', 'fit'];
let playing = true,
  phase = 0,
  ready = false;
let currentScenario = CONTACT_CASES[0],
  loadVersion = 0;
const scenarioSelect = document.querySelector('#scenario');
for (const scenario of CONTACT_CASES) scenarioSelect.add(new Option(scenario.label, scenario.id));
const camera = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
function resetCamera() {
  const points = panels.filter(p => p.placement).flatMap(p => [p.rig.actor.pivot.position, p.placement.trunk.center]);
  const box = new THREE.Box3().setFromPoints(points),
    center = points.length ? box.getCenter(new THREE.Vector3()) : new THREE.Vector3(-1.7, 1.1, -0.3);
  center.y = 1.1;
  const span = points.length ? box.getSize(new THREE.Vector3()).length() : 4;
  const distance = Math.max(10, span * 1.8);
  orbit.target.copy(center);
  camera.position.copy(center).add(new THREE.Vector3(-0.5, 0.28, 1).normalize().multiplyScalar(distance));
  orbit.update();
}
resetCamera();

function metricCell() {
  const section = document.createElement('section');
  section.innerHTML =
    '<dl><dt>Placement test</dt><dd data-status>—</dd><dt>Strike gap</dt><dd data-metric="strikeError">—</dd><dt>Window surface error</dt><dd data-metric="windowRms">—</dd><dt>Cycle tip penetration</dt><dd data-metric="maxCycleTipPenetration">—</dd><dt>Body clearance</dt><dd data-metric="bodyClearance">—</dd><dt>Blocked stance</dt><dd data-metric="obstacleCollision">—</dd></dl>';
  document.querySelector('#metrics').append(section);
  return section;
}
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
        const cell = panel.metrics.querySelector(`[data-metric="${name}"]`);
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
        result = panel.metrics.querySelector('[data-status]');
      result.textContent = passed ? 'PASS' : 'FAIL';
      result.className = passed ? 'good' : 'bad';
      panel.targetMarker.position.copy(panel.placement.contact);
    } catch (error) {
      panel.placement = null;
      errors.push(panel.method + ': ' + error.message);
      panel.metrics.querySelector('[data-status]').textContent = 'UNSUPPORTED';
      for (const cell of panel.metrics.querySelectorAll('[data-metric]')) cell.textContent = '—';
    }
  }
  status.className = errors.length ? '' : 'ready';
  status.textContent = errors.join(' · ');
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
      axe: byId.get('axe').file,
      animations: 'animations/humanoid_ual2.glb',
    };
    const assets = Object.fromEntries(
      await Promise.all(Object.entries(files).map(async ([key, file]) => [key, await loadFile(file)])),
    );
    if (version !== loadVersion) return;
    currentScenario = scenario;
    for (const panel of panels) {
      panel.rig.dispose();
      panel.scene.traverse(object => {
        object.geometry?.dispose();
        for (const material of [object.material].flat()) material?.dispose();
      });
      panel.scene.clear();
    }
    panels.length = 0;
    document.querySelector('#metrics').replaceChildren();
    for (const method of methods) {
      const rig = createContactRig(assets, { actorId, targetId, form }),
        scene = new THREE.Scene();
      scene.background = new THREE.Color('#28323d');
      scene.environment = environment;
      scene.add(rig.root, new THREE.HemisphereLight(0xe2eaff, 0x34302a, 1.5));
      const sun = new THREE.DirectionalLight(0xffe8cc, 3);
      sun.position.set(-3, 7, 5);
      sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      sun.shadow.normalBias = 0.02;
      Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
      scene.add(sun);
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(80, 80),
        new THREE.MeshStandardMaterial({ color: '#303c46', roughness: 0.95 }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -0.012;
      floor.receiveShadow = true;
      scene.add(floor);
      const grid = new THREE.GridHelper(20, 40, 0x51616b, 0x3b4a54);
      grid.position.y = -0.01;
      scene.add(grid);
      for (const obstacle of scenario.obstacles ?? []) {
        const size = new THREE.Vector3().fromArray(obstacle.max).sub(new THREE.Vector3().fromArray(obstacle.min));
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(size.x, size.y, size.z),
          new THREE.MeshStandardMaterial({ color: '#da8c78', transparent: true, opacity: 0.25, depthWrite: false }),
        );
        mesh.position.fromArray(obstacle.min).addScaledVector(size, 0.5);
        scene.add(mesh);
      }
      const targetMarker = new THREE.Mesh(
        new THREE.SphereGeometry(0.035, 12, 8),
        new THREE.MeshBasicMaterial({ color: '#ff857b', depthTest: false }),
      );
      const tipMarker = new THREE.Mesh(
        new THREE.SphereGeometry(0.027, 12, 8),
        new THREE.MeshBasicMaterial({ color: '#ffe37a', depthTest: false }),
      );
      targetMarker.renderOrder = tipMarker.renderOrder = 5;
      scene.add(targetMarker, tipMarker);
      panels.push({ method, rig, scene, targetMarker, tipMarker, metrics: metricCell() });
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
  const panel = panels.find(p => p.placement);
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
const clock = new THREE.Timer();
renderer.setAnimationLoop(() => {
  clock.update();
  const dt = Math.min(clock.getDelta(), 0.1),
    width = canvas.clientWidth,
    height = canvas.clientHeight;
  if (!ready || !width || !height) return;
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x !== width || size.y !== height) renderer.setSize(width, height, false);
  if (playing) {
    phase = (phase + dt / panels[0].rig.duration) % 1;
    timeInput.value = phase;
  }
  orbit.update();
  camera.aspect = width / 3 / height;
  camera.updateProjectionMatrix();
  renderer.setScissorTest(true);
  panels.forEach((panel, index) => {
    panel.rig.pose(phase * panel.rig.duration);
    panel.tipMarker.position.copy(panel.rig.tip.getWorldPosition(new THREE.Vector3()));
    panel.tipMarker.visible = panel.targetMarker.visible =
      Boolean(panel.placement) && document.querySelector('#markers').checked;
    const x = Math.floor((width * index) / 3),
      next = Math.floor((width * (index + 1)) / 3);
    renderer.setViewport(x, 0, next - x, height);
    renderer.setScissor(x, 0, next - x, height);
    renderer.render(panel.scene, camera);
  });
});
addEventListener('pagehide', () => {
  renderer.setAnimationLoop(null);
  panels.forEach(p => p.rig.dispose());
  renderer.dispose();
  pmrem.dispose();
  environment.dispose();
});
loadScenario();
