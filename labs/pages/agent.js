import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { interpret, activeIds } from '../../shared/interpret.js';
import { compileWorkPlan } from '../../shared/work-plan.js';
import { setupLoader, loadFile } from '../../client/stage/subject.js';
import { createStoryAgent } from '../../client/interaction/story-agent.js';
import { prepareWork } from '../../client/interaction/prepare-work.js';

const $ = id => document.getElementById(id),
  canvas = $('scene'),
  renderer = new THREE.WebGPURenderer({ canvas, antialias: true });
await renderer.init();
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
setupLoader();
const pmrem = new THREE.PMREMGenerator(renderer),
  environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#28343b');
scene.environment = environment;
scene.add(new THREE.HemisphereLight(0xffffff, 0x77816e, 2));
const light = new THREE.DirectionalLight(0xffffff, 3);
light.position.set(3, 5, 3);
scene.add(light);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(30, 30),
  new THREE.MeshStandardMaterial({ color: '#768773', roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.01;
scene.add(ground);
const camera = new THREE.PerspectiveCamera(42, 1, 0.03, 100),
  orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
camera.position.set(3, 2, 4);
orbit.target.set(0, 0.8, 0);
orbit.update();
const agent = createStoryAgent({
  prepare: intent => prepareWork(intent, loadFile),
  mount(rig, old) {
    old?.root.removeFromParent();
    if (!rig) return;
    scene.add(rig.root);
    const bounds = new THREE.Box3().setFromObject(rig.root, true),
      center = bounds.getCenter(new THREE.Vector3());
    center.y = Math.min(1.2, Math.max(0.5, center.y));
    const distance = Math.max(4.5, Math.min(12, bounds.getSize(new THREE.Vector3()).length() * 1.2));
    orbit.target.copy(center);
    camera.position.copy(center).add(new THREE.Vector3(2, 1.3, 3).normalize().multiplyScalar(distance));
    orbit.update();
  },
  onState(state) {
    $('agent-state').textContent = `${state.phase}: ${state.message}`;
    const intent = state.plan?.intent,
      result = state.result;
    $('trace').textContent = [
      intent
        ? `${state.plan?.source === 'offline' ? 'Offline fixture' : 'Jev'}: ${intent.actorId ?? 'scene'} → ${intent.action} → ${intent.targetId}${intent.pedestal ? ' on ' + intent.pedestal : ''}`
        : 'Jev: awaiting a current action',
      state.plan?.worldState
        ? `Desired tree posture: ${state.plan.worldState} (procedural tipping, not fracture physics)`
        : '',
      intent ? `Profile: ${intent.profile}` : '',
      result
        ? `Validation: ${result.status}; gap ${result.gapM == null ? 'unmeasured' : (result.gapM * 100).toFixed(2) + ' cm'}${result.groundErrorM == null ? '' : '; ground proxy ' + (result.groundErrorM * 100).toFixed(2) + ' cm'}${result.cycleDepthM == null ? '' : '; cycle tip depth ' + (result.cycleDepthM * 100).toFixed(2) + ' cm'}`
        : '',
      'Scope: profile component; full story interaction remains unmeasured.',
    ]
      .filter(Boolean)
      .join('\n');
  },
});

let previous = { active: new Set(), setting: null },
  inFlight = false,
  queued = null,
  timer;
async function decide(text, revision) {
  if (revision !== agent.revision) return;
  if (inFlight) {
    queued = { text, revision };
    return;
  }
  inFlight = true;
  try {
    const response = await fetch('/api/scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ page: text, active: [...previous.active], work: true }),
    });
    const body = await response.json();
    if (revision !== agent.revision) return;
    if (!response.ok) throw Error(body.error ?? 'Jev request failed.');
    const scenePlan = interpret(body.answers, previous);
    previous = { active: activeIds(scenePlan), setting: scenePlan.setting };
    await agent.apply(compileWorkPlan(scenePlan, body.answers), revision);
  } catch (error) {
    if (revision === agent.revision) await agent.apply({ status: 'blocked', reason: error.message }, revision);
  } finally {
    inFlight = false;
    const next = queued;
    queued = null;
    if (next && next.revision === agent.revision) decide(next.text, next.revision);
  }
}
function input() {
  clearTimeout(timer);
  const text = $('story').value.trim();
  if (!text) {
    queued = null;
    previous = { active: new Set(), setting: null };
    agent.clear();
    return;
  }
  const revision = agent.invalidate();
  timer = setTimeout(() => decide(text, revision), 250);
}
$('story').addEventListener('input', input);
$('clear').onclick = () => {
  $('story').value = '';
  input();
};
for (const example of [
  'A farmer chops an oak tree.',
  'A farmer chops an oak tree. The tree fell down.',
  'A farmer picks up an apple from a coffee table.',
  'A farmer picks up an apple from a wooden crate.',
  'A farmer picks up an apple from the ground.',
  'A young woman sits on a wooden chair.',
  'The farmer no longer chops the oak tree.',
]) {
  const button = document.createElement('button');
  button.textContent = example;
  button.disabled = true;
  button.onclick = () => {
    $('story').value = example;
    input();
  };
  $('examples').append(button);
}
$('preview-fall').onclick = () => {
  clearTimeout(timer);
  queued = null;
  const intent = {
    action: 'tree_state',
    profile: 'world',
    targetId: 'oak_tree',
    targetScale: 1,
    form: 'summer',
    actorId: 'farmer',
    actorScale: 1,
  };
  agent.apply(
    { status: 'ready', key: JSON.stringify(intent), intent, pace: 1, worldState: 'fallen', source: 'offline' },
    agent.invalidate(),
  );
};
const clock = new THREE.Timer();
renderer.setAnimationLoop(() => {
  clock.update();
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x !== w || size.y !== h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  agent.tick(clock.getDelta());
  orbit.update();
  renderer.render(scene, camera);
});
addEventListener('pagehide', () => {
  clearTimeout(timer);
  queued = null;
  agent.clear();
  renderer.setAnimationLoop(null);
  orbit.dispose();
  ground.geometry.dispose();
  ground.material.dispose();
  renderer.dispose();
  environment.dispose();
  pmrem.dispose();
});
try {
  const { configured } = await (await fetch('/api/status')).json(),
    enabled = configured;
  $('story').disabled = !enabled;
  document.querySelectorAll('#examples button').forEach(b => {
    b.disabled = !enabled;
  });
  $('status').textContent = configured
    ? 'Jev key configured. Use an example or type a story.'
    : 'Add TYPESAFE_API_KEY to .env and reload to use live planning.';
} catch {
  $('status').textContent = 'Start npm start to connect the live planner.';
}
