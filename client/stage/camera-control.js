import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Keys that fly the camera, at FLY_SPEED m/s, faster the higher it is.
const FLY_KEYS = {
  forward: ['ArrowUp', 'KeyW'],
  back: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['Space', 'KeyE'],
  down: ['ShiftLeft', 'ShiftRight', 'KeyQ'],
};
const FLY_SPEED = 4;
// Metres the camera stays above the ground within CLEARANCE_REACH of it (so the near plane never cuts a
// slope) and above the waves under it; what it looks at stays TARGET_CLEARANCE above.
// Radians either side of a room's audience side the camera may orbit to (not behind its stage).
const ROOM_ORBIT = 1.3;
const CLEARANCE = 0.3,
  CLEARANCE_REACH = 0.5,
  TARGET_CLEARANCE = 0.05;

/*
 * The reader's hand on the camera: the mouse (left drag orbits, right drag pans, scroll zooms), touch (one
 * finger orbits, two zoom and pan) and the fly keys. A view the reader moves is `held` until another page
 * shows or `release` is called. The start screen's camera can't be moved.
 */
export function createCameraControl(camera, canvas, { place, intro }) {
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true;
  orbit.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  orbit.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  orbit.target.set(0, 0.9, 0);

  // held: the page whose view the reader moved ({ story, index }), or null.
  let page = null,
    held = null,
    onHold = () => {};
  const hold = next => {
    if (!held !== !next) onHold(!!next);
    held = next;
  };
  orbit.addEventListener('start', () => hold(page ?? {}));

  // Keys fly the camera while no text box has focus (click the scene to leave the page's text).
  const keys = new Set(),
    flying = Object.values(FLY_KEYS).flat();
  const typing = event =>
    event.target.closest?.('input, textarea, select, [contenteditable]') ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey;
  addEventListener('keydown', event => {
    if (!flying.includes(event.code) || typing(event)) return;
    keys.add(event.code);
    event.preventDefault();
  });
  addEventListener('keyup', event => keys.delete(event.code));
  addEventListener('blur', () => keys.clear());

  const ahead = new THREE.Vector3(),
    across = new THREE.Vector3(),
    step = new THREE.Vector3();
  function fly(dt) {
    const pressed = name => (FLY_KEYS[name].some(code => keys.has(code)) ? 1 : 0);
    camera.getWorldDirection(ahead).setY(0).normalize();
    across.crossVectors(ahead, camera.up).normalize();
    step
      .copy(ahead)
      .multiplyScalar(pressed('forward') - pressed('back'))
      .addScaledVector(across, pressed('right') - pressed('left'));
    step.y = pressed('up') - pressed('down');
    if (!step.lengthSq() || intro.active) return;
    hold(page ?? {});
    const above = camera.position.y - place.heightAt(camera.position.x, camera.position.z);
    step.normalize().multiplyScalar(FLY_SPEED * Math.max(1, above / 5) * dt);
    camera.position.add(step);
    orbit.target.add(step);
    const floor = cameraFloor(camera.position);
    if (camera.position.y < floor) {
      orbit.target.y += floor - camera.position.y;
      camera.position.y = floor;
    }
  }
  // Height of the ground or water at a point, the sea's waves as they stand now included.
  const surfaceAt = (x, z) => place.heightAt(x, z) + (place.seaAt(x, z) ? place.waveAt(x, z) : 0);
  // The lowest the camera may be at a point (see CLEARANCE).
  const cameraFloor = ({ x, z }) => {
    let top = surfaceAt(x, z);
    for (let i = 0; i < 8; i++)
      top = Math.max(
        top,
        place.heightAt(
          x + CLEARANCE_REACH * Math.cos((i * Math.PI) / 4),
          z + CLEARANCE_REACH * Math.sin((i * Math.PI) / 4),
        ),
      );
    return top + CLEARANCE;
  };
  // Lifts the camera above the ground. The automatic camera keeps its aim, itself kept above ground. A held
  // view rises with its aim, so it keeps looking the same way, and sinks back by as much (`lifted`) once
  // there is room.
  let lifted = 0;
  function keepAboveGround() {
    const aim = surfaceAt(orbit.target.x, orbit.target.z) + TARGET_CLEARANCE;
    if (!held && orbit.target.y < aim) orbit.target.y = aim;
    const floor = cameraFloor(camera.position);
    if (!held) lifted = 0;
    else if (camera.position.y < floor || lifted > 0) {
      const shift =
        camera.position.y < floor ? floor - camera.position.y : -Math.min(lifted, camera.position.y - floor);
      camera.position.y += shift;
      orbit.target.y += shift;
      lifted += shift;
      return;
    }
    if (camera.position.y >= floor) return;
    camera.position.y = floor;
    camera.lookAt(orbit.target);
  }

  return {
    orbit,
    cameraFloor,
    get held() {
      return Boolean(held);
    },
    release: () => hold(null),
    // Called with true when the reader takes the camera, false when the automatic camera returns.
    onHeld(fn) {
      onHold = fn;
    },
    // The page now shown; a view held on another page is let go.
    showPage(next) {
      page = next;
      if (held && (held.story !== page?.story || held.index !== page?.index)) hold(null);
    },
    // Before the frame's framing: on the start screen the reader can't hold the camera.
    begin() {
      orbit.enabled = !intro.active;
      if (intro.active && held) hold(null);
    },
    fly,
    // After the frame's framing: the mouse's moves, then clear of the ground and inside a room's walls.
    finish() {
      const facing = place.roomFacing;
      orbit.minAzimuthAngle = facing == null ? -Infinity : facing - ROOM_ORBIT;
      orbit.maxAzimuthAngle = facing == null ? Infinity : facing + ROOM_ORBIT;
      orbit.update();
      keepAboveGround();
      if (place.keepInView?.(camera.position)) camera.lookAt(orbit.target);
    },
  };
}
