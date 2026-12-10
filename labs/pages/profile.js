import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { byId, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../../shared/catalog/index.js';
import { INTERACTION_PROFILES, PROFILE_CASES, profileFiles } from '../../shared/interaction-profiles.js';
import report from '../results/profile-results.js';
import { setupLoader, loadFile } from '../../client/stage/subject.js';
import { createProfileRig, fitProfile } from '../../client/interaction/profile-fit.js';

const $ = id => document.getElementById(id),
  canvas = $('scene'),
  renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
await renderer.init();
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
setupLoader();
const pmrem = new THREE.PMREMGenerator(renderer),
  environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(42, 1, 0.03, 100),
  orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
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
  for (const p of panels) {
    p.rig.dispose();
    p.ground.geometry.dispose();
    p.ground.material.dispose();
    for (const m of p.markers) {
      m.geometry.dispose();
      m.material.dispose();
    }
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
  $('metrics').replaceChildren();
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
    for (const method of ['default', 'fit']) {
      const rig = createProfileRig(assets, c),
        result = fitProfile(rig, method),
        scene = new THREE.Scene();
      scene.background = new THREE.Color('#26323b');
      scene.environment = environment;
      scene.add(rig.root, new THREE.HemisphereLight(0xffffff, 0x6c7b67, 2));
      const sun = new THREE.DirectionalLight(0xffffff, 3);
      sun.position.set(3, 5, 2);
      scene.add(sun);
      const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(22, 22),
        new THREE.MeshStandardMaterial({ color: '#697b68', roughness: 1 }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.01;
      scene.add(ground);
      const markers = [0xffc878, 0x7de2ca].map(color => {
        const m = new THREE.Mesh(
          new THREE.SphereGeometry(0.025, 12, 8),
          new THREE.MeshBasicMaterial({ color, depthTest: false }),
        );
        m.renderOrder = 5;
        scene.add(m);
        return m;
      });
      markers[1].position.copy(rig.contactPoint);
      panels.push({ rig, result, scene, ground, markers });
      const section = document.createElement('section');
      $('metrics').append(section);
      const dl = document.createElement('dl');
      section.append(dl);
      for (const [label, value] of [
        ['Component', result.status + (result.reason ? ' · ' + result.reason : '')],
        ['Contact gap', cm(result.gapM)],
        ['Foot/ground proxy', cm(result.groundErrorM)],
        ['Attachment drift', cm(result.attachmentDriftM)],
        ['Cycle tip depth', cm(result.cycleDepthM)],
        ['Selected phase', (result.eventPhase * 100).toFixed(1) + '%'],
      ]) {
        text('dt', label, dl);
        text('dd', value, dl);
      }
    }
    const points = panels.flatMap(p => [p.rig.actor.pivot.position, p.rig.contactPoint]);
    const box = new THREE.Box3().setFromPoints(points),
      center = box.getCenter(new THREE.Vector3());
    center.y = 0.9;
    orbit.target.copy(center);
    camera.position
      .copy(center)
      .add(
        new THREE.Vector3(3, 1.6, 4.5)
          .normalize()
          .multiplyScalar(Math.max(4.5, box.getSize(new THREE.Vector3()).length() * 1.4)),
      );
    orbit.update();
    phase = panels[1].rig.eventPhase;
    $('time').value = phase;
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
const clock = new THREE.Timer();
renderer.setAnimationLoop(() => {
  clock.update();
  const dt = Math.min(clock.getDelta(), 0.1),
    w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!ready || !w || !h) return;
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
  if (playing) {
    phase = (phase + dt / panels[1].rig.duration) % 1;
    $('time').value = phase;
  }
  orbit.update();
  camera.aspect = w / 2 / h;
  camera.updateProjectionMatrix();
  renderer.setScissorTest(true);
  panels.forEach((p, i) => {
    p.rig.pose(phase * p.rig.duration);
    p.markers[0].position.copy(p.rig.effector());
    p.markers.forEach(m => {
      m.visible = $('markers').checked && p.result.status !== 'declined';
    });
    const x = Math.floor((w * i) / 2),
      end = Math.floor((w * (i + 1)) / 2);
    renderer.setViewport(x, 0, end - x, h);
    renderer.setScissor(x, 0, end - x, h);
    renderer.render(p.scene, camera);
  });
});
addEventListener('pagehide', () => {
  renderer.setAnimationLoop(null);
  dispose();
  orbit.dispose();
  renderer.dispose();
  pmrem.dispose();
  environment.dispose();
});
load();
