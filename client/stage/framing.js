import * as THREE from 'three/webgpu';
import { CAMERA_DIRECTED } from '../../shared/questions.js';
import { sure } from '../../shared/interpret.js';
import { arrival, behind, chooseView } from './viewpoint.js';
import { meetingDistance } from './movement.js';
import { SHOT_PRESETS, SHOT_FLOOR, LENS_FOV } from './effects.js';
import { INTRO_VIEW } from '../book/intro.js';

const { damp, lerp, degToRad, smoothstep } = THREE.MathUtils;
// Share of the composer's height kept clear; framing above all of it would leave the cast too high.
const CLEAR_OF_COMPOSER = 0.4;
// Where Jev's side answer (CAMERA_DIRECTED) puts the camera, turned from the way the main subject faces.
const CAMERA_AZIMUTH = { front: 0, left: -Math.PI / 2, right: Math.PI / 2, behind: Math.PI, over_shoulder: Math.PI };
// MAIN_MARGIN: how far another subject must outrank the main one to replace it. CUT: a framing change in one
// frame larger than this share of the viewing distance is a cut, taken once it has held for SETTLE seconds.
// CAST_WAIT: longest wait (seconds) for a new page's cast to load.
const MAIN_MARGIN = 0.15,
  CUT = 0.12,
  SETTLE = 0.35,
  CAST_WAIT = 6;
// The camera eases toward a change of framing at this rate (per second).
const CAMERA_EASE = 2;
// What each subject counts for when the side is chosen: the main one, those it has to do with, and the rest.
const WORTH = { main: 1, partner: 0.8, other: 0.25 };
// The least size (metres) a shot frames, so a tiny subject isn't filled edge to edge.
const LEAST_FRAMED = 0.6;
// An orbit turns this far round the scene (radians, about 70°), easing in and out like the push-in.
const ORBIT_ARC = 1.2;
// The camera while CAMERA_DIRECTED is off. reach: how much farther off than the shot's own distance.
const PLAIN_CAMERA = { shot: { medium: 1 }, side: { front: 1 }, lens: 0.5, move: { still: 1 }, reach: 1.2 };

/*
 * The automatic camera. Each shot measures what it frames as drawn now and stands where that fills its share
 * of the picture (effects.js SHOT_PRESETS), so it keeps up with whatever moves. Shots are blended by their
 * chances; moves (push in, orbit…) play on top. Each frame, `frame` sets the `goal` and `follow` moves the
 * camera toward it. The side it stands on is chosen again (viewpoint.js) only when the scene changes: a step
 * is shown, someone arrives or leaves, an interaction starts or ends.
 */
export function createFraming({ camera, control, place, intro, subjects, work, cast }) {
  const { orbit, cameraFloor } = control;
  // right/bottom: pixels covered by the readings panel and the composer.
  const view = { width: 1, height: 1, right: 0, bottom: 0 };
  // anchor: the main subject's middle now, which the camera moves with. spot: where the shot would stand with
  // that subject at home, and sweep: the lane it follows; plants keep clear of both.
  const goal = {
    position: new THREE.Vector3(0, 1.6, 7),
    target: new THREE.Vector3(0, 0.9, 0),
    anchor: new THREE.Vector3(),
    azimuth: 0,
    side: 0,
    main: null,
    shoulder: null,
    spot: new THREE.Vector3(0, 1.6, 7),
    sweep: null,
  };
  let shots = PLAIN_CAMERA, // the camera answers followed
    move = null, // the likeliest move, and when it started
    moveStarted = 0,
    easeUntil = 0, // changes of framing ease, rather than cut, until then
    castFrom = 0, // when the page was shown
    step = 0, // counts the steps shown
    sideFor = null, // the scene the side was last chosen for
    settled = false, // whether a side was chosen with everyone there; another must then be clearly better
    targetFov = 38,
    fov = 38;
  let introPage = null, // the start screen's close view of its page (intro.closeView), as last framed
    zoomed = null; // resolves once the start screen's camera is down in the book's page
  // The last frame's framing (relative to its anchor), anchor and main subject, and when a pending cut is taken (0 for none).
  const cut = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    anchor: new THREE.Vector3(),
    main: null,
    at: 0,
    now: null,
  };

  function offsetView() {
    camera.aspect = view.width / Math.max(1, view.height);
    // The start screen's book centres in the whole space above the composer.
    camera.setViewOffset(
      view.width,
      view.height,
      view.right / 2,
      (view.bottom * (intro.active ? 1 : CLEAR_OF_COMPOSER)) / 2,
      view.width,
      view.height,
    );
    camera.updateProjectionMatrix();
  }

  // The cast, the one the story is about first; presence only breaks ties. The main subject
  // stays until another clearly outranks it.
  function rankCast() {
    const rank = s => (s.plan.focus ?? 0) + 0.1 * s.plan.presence;
    const ranked = [...subjects.values()].filter(s => s && !s.leaving).sort((a, b) => rank(b) - rank(a));
    if (goal.main && ranked.includes(goal.main) && rank(ranked[0]) < rank(goal.main) + MAIN_MARGIN)
      ranked.unshift(...ranked.splice(ranked.indexOf(goal.main), 1));
    return ranked;
  }

  // The box round everyone, and round the main subject with whoever it has to do with.
  function measure(ranked) {
    const castBox = new THREE.Box3();
    for (const s of ranked) {
      const box = work.boundsOf(s);
      if (box) castBox.union(box);
    }
    if (castBox.isEmpty()) castBox.set(new THREE.Vector3(-1.5, 0, -1), new THREE.Vector3(1.5, 1.8, 1));
    const main = ranked[0],
      mainBox = (main && work.boundsOf(main)) ?? castBox.clone();
    for (const s of ranked) {
      const box = s !== main && s.def.clips && related(s, main) && work.boundsOf(s);
      if (box) mainBox.union(box);
    }
    return { castBox, mainBox };
  }

  // Whether two have to do with each other: one faces, stands by, sits on or goes to the other, or they share
  // the interaction.
  function related(a, b) {
    const linked = ({ plan }, { def }) =>
      [plan.facing?.target, plan.on, plan.by?.target, plan.interaction?.target].includes(def.id);
    const { actorId, targetId, destination } = work.rig?.scenario ?? {},
      together = [actorId, targetId, destination];
    return linked(a, b) || linked(b, a) || (together.includes(a.def.id) && together.includes(b.def.id));
  }

  // Where the step will have a subject ({ x, z, yaw }): where it is, or where its walk to another brings it.
  function settledAt(s) {
    const { kind, target } = s.plan.interaction ?? {},
      to = kind && subjects.get(target),
      at = work.at(s.def.id);
    if (!to) return at;
    const gap = meetingDistance(s, to);
    return kind === 'follow' ? behind(settledAt(to), gap) : arrival(at, work.at(target), gap);
  }
  // Goes to and fro, by itself or after another.
  function roams(s) {
    const { kind, target } = s.plan.interaction ?? {},
      leader = kind === 'follow' && subjects.get(target);
    if (leader) return roams(leader);
    return !kind && s.plan.travel > 0.5 && !work.hidden.has(s.def.id);
  }

  // What the side is chosen by, with everyone where the step will have them, not where they are drawn on the way.
  function viewOf(s, main) {
    const at = settledAt(s),
      { width, height, depth } = s.footprint;
    // One going to and fro faces both ways in turn; one circling, every way.
    const yaws = !roams(s) ? [at.yaw] : s.def.travel === 'circle' ? [] : [at.yaw, at.yaw + Math.PI];
    return {
      ...at,
      y: s.root.position.y + s.home.y + height / 2,
      width,
      height: height || 1e-3,
      depth,
      yaws,
      living: Boolean(s.def.clips),
      weight: s === main ? WORTH.main : related(s, main) ? WORTH.partner : WORTH.other,
    };
  }

  // Chooses the side when the scene has changed since it last was.
  function chooseSide(ranked) {
    const main = ranked[0];
    if (!main) return;
    const scene = [step, cast.loaded, work.hidden.size, work.rig?.root.id, ...ranked.map(s => s.def.id)].join();
    if (scene === sideFor) return;
    sideFor = scene;
    const views = ranked.map(s => viewOf(s, main)),
      { target, weight = 0 } = main.plan.facing ?? {};
    const [asked] = Object.entries(shots.side).reduce((a, b) => (b[1] > a[1] ? b : a), ['front', 0]);
    goal.side = CAMERA_DIRECTED
      ? work.at(main.def.id).yaw + CAMERA_AZIMUTH[asked]
      : chooseView(views, {
          front: cast.ground.front,
          stated: target ? 0 : weight,
          present: settled ? goal.side : null,
        });
    if (!cast.loaded) return;
    settled = true;
    cast.ground.front = goal.side;
  }

  // How far off a box fills `share` of the visible picture (its height or width, whichever is larger on screen).
  function distanceToFill(box, share) {
    const below = view.bottom * CLEAR_OF_COMPOSER,
      visible = 1 - below / Math.max(1, view.height),
      aspect = (view.width - view.right) / Math.max(1, view.height - below);
    const across = 2 * Math.tan(degToRad(camera.fov / 2)) * visible,
      size = box.getSize(new THREE.Vector3());
    return Math.max(size.y / across, size.x / (across * aspect), LEAST_FRAMED / across) / share + size.z / 2;
  }

  // Sets the goal to the answers' shots, blended by their chances.
  function blendShots({ castBox, mainBox }, azimuth, reach) {
    goal.position.set(0, 0, 0);
    goal.target.set(0, 0, 0);
    let total = 0;
    for (const [name, w] of Object.entries(shots.shot)) {
      if (w < 0.01) continue;
      const shot = SHOT_PRESETS[name],
        box = shot.main ? mainBox : castBox;
      let distance = distanceToFill(box, shot.fill) * reach;
      const look = aimIn(box, shot.aim);
      // Come closer, turning toward the main subject, when the cast would leave it too small.
      const near = shot.least ? distanceToFill(mainBox, shot.least) * reach : Infinity;
      if (near < distance) {
        look.lerp(aimIn(mainBox, shot.aim), 1 - near / distance);
        distance = near;
      }
      const elevation = degToRad(shot.elevation);
      const away = new THREE.Vector3(
        Math.sin(azimuth) * Math.cos(elevation),
        Math.sin(elevation),
        Math.cos(azimuth) * Math.cos(elevation),
      );
      const position = look.clone().addScaledVector(away, distance);
      position.y = Math.max(position.y, place.heightAt(position.x, position.z) + (shot.floor ?? SHOT_FLOOR));
      goal.position.addScaledVector(position, w);
      goal.target.addScaledVector(look, w);
      total += w;
    }
    goal.position.divideScalar(total || 1);
    goal.target.divideScalar(total || 1);
  }

  // Over the shoulder: from just behind a second character, looking at the main one.
  function lookOverShoulder(other, mainBox) {
    const weight = shots.side.over_shoulder ?? 0;
    const box = weight > 0.01 && other ? work.boundsOf(other) : null;
    goal.shoulder = box ? other : null;
    if (!box) return;
    const at = box.getCenter(new THREE.Vector3()),
      back = at.clone().sub(mainBox.getCenter(new THREE.Vector3())).setY(0).normalize(),
      across = new THREE.Vector3(-back.z, 0, back.x);
    const position = at
      .clone()
      .addScaledVector(back, 1.8 + box.getSize(new THREE.Vector3()).z / 2)
      .addScaledVector(across, 0.9)
      .setY(box.max.y);
    goal.position.lerp(position, weight);
    goal.target.lerp(aimIn(mainBox, 0.6), weight);
  }

  // Frames the floating book, with about 2 m of width in view on any screen, then moves down into its pages.
  function frameIntro() {
    const aspect = (view.width - view.right) / Math.max(1, view.height),
      distance = INTRO_VIEW.position.distanceTo(INTRO_VIEW.target),
      visibleWidth = 2 * distance * Math.tan(degToRad(camera.fov / 2)) * aspect;
    introPage = intro.closeView(camera.fov, aspect);
    goal.target.copy(INTRO_VIEW.target).lerp(introPage.target, intro.close);
    goal.position
      .copy(INTRO_VIEW.position)
      .sub(INTRO_VIEW.target)
      .multiplyScalar(Math.max(1, 2 / visibleWidth))
      .add(INTRO_VIEW.target)
      .lerp(introPage.position, intro.close);
  }

  // Sets the goal for this frame; returns the box round the cast.
  function frame(time) {
    const ranked = rankCast(),
      main = ranked[0] ?? null,
      boxes = measure(ranked),
      middle = boxes.mainBox.getCenter(new THREE.Vector3());
    chooseSide(ranked);
    // A move plays only as far as Jev is sure of it; otherwise the camera holds still.
    const t = time - moveStarted,
      ease = smoothstep(t, 0, 12);
    const moves = Object.fromEntries(Object.entries(shots.move).map(([name, w]) => [name, sure(w)]));
    const azimuth = goal.side + (moves.orbit ?? 0) * ORBIT_ARC * ease + (moves.pan ?? 0) * 0.4 * Math.sin(t * 0.2);
    const reach =
      (shots.reach ?? 1) *
      (1 + (moves.push_in ?? 0) * (lerp(1.2, 0.7, ease) - 1) + (moves.pull_back ?? 0) * (lerp(0.75, 1.35, ease) - 1));
    blendShots(boxes, azimuth, reach);
    goal.anchor.copy(middle);
    // Without the main subject's own movement, so the plants keep clear of one view, not a moving one.
    goal.spot.copy(goal.position);
    if (main) goal.spot.sub(middle.sub(main.home).setY(0));
    goal.sweep = main && cast.sweepOf(main);
    lookOverShoulder(ranked[1], boxes.mainBox);
    // Handheld: a small wandering shake.
    const shake = new THREE.Vector3(
      Math.sin(time * 1.7) + Math.sin(time * 3.1),
      Math.sin(time * 2.3),
      Math.cos(time * 1.9),
    );
    goal.position.addScaledVector(shake, (moves.handheld ?? 0) * 0.06);
    if (intro.active) frameIntro();
    // The shoulder and shake moves can carry the framing over higher ground.
    else goal.position.y = Math.max(goal.position.y, cameraFloor(goal.position));
    goal.azimuth = azimuth;
    goal.main = main;
    return boxes.castBox;
  }

  function cutToGoal() {
    camera.position.copy(goal.position);
    orbit.target.copy(goal.target);
    cut.at = 0;
  }

  // Moves the camera with its anchor, so it never trails behind, and eases the framing round it. A jump (a
  // new shot) is a cut, once the new framing holds still. The start screen always eases.
  function moveToGoal(dt, time) {
    if (intro.active) easeUntil = time + 2.5;
    const carried = goal.main === cut.main ? goal.anchor.clone().sub(cut.anchor) : new THREE.Vector3();
    const framed = goal.position.clone().sub(goal.anchor),
      aimed = goal.target.clone().sub(goal.anchor);
    const jump =
      framed.distanceTo(cut.position) + aimed.distanceTo(cut.target) > CUT * goal.position.distanceTo(goal.target);
    cut.position.copy(framed);
    cut.target.copy(aimed);
    cut.anchor.copy(goal.anchor);
    cut.main = goal.main;
    if (jump && time > easeUntil) cut.at = time + SETTLE;
    // Cut once to a new page, rather than reframing as each of its models arrives.
    const castReady = cast.loaded || time - castFrom > CAST_WAIT;
    if (!castReady || control.held) return;
    if (cut.now) {
      cutToGoal();
      cut.now();
      cut.now = null;
    } else if (cut.at && time >= cut.at) cutToGoal();
    else if (!cut.at) {
      const share = 1 - Math.exp(-CAMERA_EASE * dt);
      camera.position.add(carried).lerp(goal.position, share);
      orbit.target.add(carried).lerp(goal.target, share);
    }
  }

  return {
    view,
    goal,
    offsetView,
    frame,
    // Takes a step's camera answers. fresh: a new scene, rather than more of the one shown.
    direct(answers, time, { fresh }) {
      step++;
      if (fresh) settled = false;
      shots = CAMERA_DIRECTED ? answers : PLAIN_CAMERA;
      // Lens: the score (0–1) steps through the field-of-view table.
      const lens = shots.lens * (LENS_FOV.length - 1),
        low = Math.floor(lens);
      targetFov = lerp(LENS_FOV[low], LENS_FOV[Math.min(low + 1, LENS_FOV.length - 1)], lens - low);
      const likeliest = Object.entries(shots.move).sort((a, b) => b[1] - a[1])[0][0];
      if (likeliest !== move) {
        move = likeliest;
        moveStarted = time;
      }
      castFrom = time;
    },
    // Moves the camera for this frame, the automatic framing first and then the reader's hand.
    // lensDt: the time the lens eases over.
    follow(dt, time, lensDt) {
      control.begin();
      moveToGoal(dt, time);
      // The page fills the view well before the eased move ends.
      if (zoomed && introPage && intro.fills(camera, introPage)) {
        zoomed();
        zoomed = null;
      }
      fov = damp(fov, targetFov, 2, lensDt);
      if (!control.held) camera.fov = fov;
      control.fly(dt);
      offsetView();
      control.finish();
    },
    // Chooses the side afresh, and eases back to the automatic framing.
    reset() {
      settled = false;
      sideFor = null;
      control.release();
    },
    cutNow() {
      cut.now = () => {};
    },
    // Resolves once the cast has loaded (or CAST_WAIT has passed) and the camera has cut to its framing.
    cutToCast() {
      if (control.held) return Promise.resolve();
      return new Promise(resolve => {
        const before = cut.now;
        cut.now = () => {
          before?.();
          resolve();
        };
      });
    },
    // Moves the start screen's camera down into the book's pages; resolves once they fill the view.
    zoomIntro() {
      intro.setZoom(true);
      return new Promise(resolve => {
        zoomed = resolve;
      });
    },
  };
}

// The point a shot aims at in a box: its middle, `aim` (0–1) of the way up.
const aimIn = (box, aim) => box.getCenter(new THREE.Vector3()).setY(lerp(box.min.y, box.max.y, aim));
