import * as THREE from 'three/webgpu';
import { arrival, behind, chooseView } from './viewpoint.js';
import { meetingDistance } from './movement.js';
import { carried } from './facing.js';
import { INTRO_VIEW } from '../book/intro.js';
import { turnBetween } from '../../shared/facing.js';

const { lerp, degToRad } = THREE.MathUtils;
const UP = new THREE.Vector3(0, 1, 0);
// Share of the composer's height kept clear; framing above all of it would leave the cast too high.
const CLEAR_OF_COMPOSER = 0.4;
// The shot:
//   fill       share of the visible picture the whole cast fills (its height or width, whichever is larger)
//   least      it comes closer if the main subject, with those it has to do with, would fill less than this
//   alone      nor does it stand so far off that the main subject alone fills less than this: those far from it
//              (one chased, a long way ahead) leave the picture rather than shrink it
//   one        nor that one of a group (a herd, a crowd) fills less than this: a wide group is seen up close
//   reach      how much farther off than that it stands
//   elevation  degrees above the point aimed at
//   aim        that point, as a share of the way up what is framed
//   floor      lowest camera height above the ground, metres
//   fov        vertical field of view, degrees
const SHOT = {
  fill: 0.31,
  least: 0.27,
  alone: 0.2,
  one: 0.15,
  reach: 1.2,
  elevation: degToRad(9),
  aim: 0.75,
  floor: 1,
  fov: 38,
};
// MAIN_MARGIN: how far another subject must outrank the main one to replace it. CUT: in a new scene, a framing
// change in one frame larger than this share of the viewing distance is a cut, taken once it has held for SETTLE
// seconds; a scene that goes on glides instead. CAST_WAIT: longest wait (seconds) for a new page's cast to load.
const MAIN_MARGIN = 0.15,
  CUT = 0.12,
  SETTLE = 0.35,
  CAST_WAIT = 6;
// The camera eases toward a change of framing at this rate (per second), circling what it frames.
const CAMERA_EASE = 2;
const from = new THREE.Spherical(),
  to = new THREE.Spherical();
const framedAt = new THREE.Vector3(), // where the main subject stood when the goal was set
  drawnAt = new THREE.Vector3();
// Where a subject stands now (its first one, in the world), or null.
const standsAt = (s, out) => s?.instances[0]?.pivot.getWorldPosition(out) ?? null;
// What each subject counts for when the side is chosen: the main one, those it has to do with, and the rest.
const WORTH = { main: 1, partner: 0.8, other: 0.25 };
// The least size (metres) a shot frames, so a tiny subject isn't filled edge to edge.
const LEAST_FRAMED = 0.6;
/*
 * The automatic camera. It measures what it frames as drawn now and stands where that fills its share of the
 * picture, so it keeps up with whatever moves. Each frame, `frame` sets the `goal` and `follow` moves the camera
 * toward it. The side it stands on is chosen again (viewpoint.js) only when the scene changes: a step is shown,
 * someone arrives or leaves, an interaction starts or ends.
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
    side: 0,
    main: null,
    spot: new THREE.Vector3(0, 1.6, 7),
    sweep: null,
  };
  let easeUntil = 0, // changes of framing ease, rather than cut, until then
    castFrom = 0, // when the page was shown
    step = 0, // counts the steps shown
    anchored = false, // whether the goal was set round a main subject that stands somewhere (framedAt)
    fresh = true, // a new scene is shown, which the camera cuts to; one that goes on, it glides through
    sideFor = null, // the scene the side was last chosen for
    settled = false; // whether a side was chosen with everyone there; another must then be clearly better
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

  // The box round everyone, round the main subject with whoever it has to do with, round the main subject
  // (`ownBox`), and round one of it (`oneBox`).
  function measure(ranked) {
    const castBox = new THREE.Box3();
    for (const s of ranked) {
      const box = work.boundsOf(s);
      if (box) castBox.union(box);
    }
    if (castBox.isEmpty()) castBox.set(new THREE.Vector3(-1.5, 0, -1), new THREE.Vector3(1.5, 1.8, 1));
    const main = ranked[0],
      ownBox = (main && work.boundsOf(main)) ?? castBox.clone(),
      mainBox = ownBox.clone(),
      copy = main?.instances.length > 1 && !work.hidden.has(main.def.id) && main.instances.find(i => i.grow > 0.05),
      oneBox = copy ? main.instanceBox(copy, new THREE.Box3(), { full: true }) : ownBox;
    for (const s of ranked) {
      const box = s !== main && s.def.clips && related(s, main) && work.boundsOf(s);
      if (box) mainBox.union(box);
    }
    return { castBox, mainBox, ownBox, oneBox };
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

  // Where the step will have a subject ({ x, z, yaw }): where it is, or where its action or its walk to
  // another brings it. One aboard another is at its place there, and goes the way it goes.
  function settledAt(s) {
    const carrier = carrierOf(s);
    if (carrier) {
      const { x, z, yaw } = settledAt(carrier),
        { scale } = carrier.plan,
        turned = new THREE.Vector3(s.aboard.x, 0, s.aboard.z).multiplyScalar(scale).applyAxisAngle(UP, yaw);
      return { x: x + turned.x, z: z + turned.z, yaw: carried(s) ? yaw : yaw + s.heading - carrier.heading };
    }
    const { kind, target } = s.plan.interaction ?? {},
      to = kind && subjects.get(target),
      at = work.settledAt(s.def.id);
    if (!to) return at;
    const gap = meetingDistance(s, to);
    return kind === 'follow' ? behind(settledAt(to), gap) : arrival(at, work.settledAt(target), gap);
  }
  // What one is on, unless an action has them elsewhere.
  const carrierOf = s => (s.plan.on && s.aboard && !work.plays(s.def.id) && subjects.get(s.plan.on)) || null;
  // Goes to and fro, by itself, aboard or after another.
  function roams(s) {
    const carrier = carrierOf(s);
    if (carrier) return roams(carrier);
    const { kind, target } = s.plan.interaction ?? {},
      leader = kind === 'follow' && subjects.get(target);
    if (leader) return roams(leader);
    return !kind && s.plan.travel > 0.5 && !work.hidden.has(s.def.id);
  }

  // What the side is chosen by, with everyone where the step will have them, not where they are drawn on the way. A
  // group is seen copy by copy, and counts for as much as one.
  function viewsOf(s, main) {
    const at = settledAt(s),
      group = s.instances.length > 1 && s.def.travel !== 'circle' && !work.hidden.has(s.def.id),
      { width, depth } = group ? s.body : s.footprint,
      { height } = s.footprint;
    // One going to and fro faces both ways in turn; one circling, every way.
    const yaws = !roams(s) ? [at.yaw] : s.def.travel === 'circle' ? [] : [at.yaw, at.yaw + Math.PI];
    const view = {
      ...at,
      y: s.root.position.y + s.home.y + height / 2,
      width,
      height: height || 1e-3,
      depth,
      yaws,
      living: Boolean(s.def.clips),
      weight: s === main ? WORTH.main : related(s, main) ? WORTH.partner : WORTH.other,
    };
    if (!group) return [view];
    const { spread } = s;
    return spread.map(({ x, z }) => ({ ...view, x: at.x + x, z: at.z + z, weight: view.weight / spread.length }));
  }

  // Chooses the side when the scene has changed since it last was.
  function chooseSide(ranked) {
    const main = ranked[0];
    if (!main) return;
    const scene = [step, cast.loaded, work.rig?.root.id, ...ranked.map(s => s.def.id)].join();
    if (scene === sideFor) return;
    sideFor = scene;
    const views = ranked.flatMap(s => viewsOf(s, main)),
      { target, weight = 0 } = main.plan.facing ?? {};
    goal.side = chooseView(views, {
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

  // Sets the goal to the shot from the side chosen.
  function aimShot({ castBox, mainBox, ownBox, oneBox }) {
    const away = new THREE.Vector3(
        Math.sin(goal.side) * Math.cos(SHOT.elevation),
        Math.sin(SHOT.elevation),
        Math.cos(goal.side) * Math.cos(SHOT.elevation),
      ),
      near = distanceToFill(mainBox, SHOT.least) * SHOT.reach;
    let distance = distanceToFill(castBox, SHOT.fill) * SHOT.reach;
    goal.target.copy(aimIn(castBox));
    // Come closer, turning toward the main subject, when the cast would leave it too small.
    if (near < distance) {
      goal.target.lerp(aimIn(mainBox), 1 - near / distance);
      distance = near;
    }
    const alone = Math.min(distanceToFill(ownBox, SHOT.alone), distanceToFill(oneBox, SHOT.one)) * SHOT.reach;
    if (alone < distance) {
      goal.target.lerp(aimIn(ownBox), 1 - alone / distance);
      distance = alone;
    }
    const { x, y, z } = goal.position.copy(goal.target).addScaledVector(away, distance);
    goal.position.y = Math.max(y, place.heightAt(x, z) + SHOT.floor);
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
  function frame() {
    const ranked = rankCast(),
      main = ranked[0] ?? null,
      boxes = measure(ranked),
      middle = boxes.mainBox.getCenter(new THREE.Vector3());
    chooseSide(ranked);
    aimShot(boxes);
    goal.anchor.copy(middle);
    // Without the main subject's own movement, so the plants keep clear of one view, not a moving one.
    goal.spot.copy(goal.position);
    if (main) goal.spot.sub(middle.sub(main.home).setY(0));
    goal.sweep = main && cast.sweepOf(main);
    if (intro.active) frameIntro();
    else goal.position.y = Math.max(goal.position.y, cameraFloor(goal.position));
    goal.main = main;
    anchored = Boolean(standsAt(main, framedAt));
    return boxes.castBox;
  }

  // Everyone moves after the goal is set (cast.update): the shot moves on with its main subject, so it frames
  // where they are drawn rather than where they were a frame before.
  function catchUp() {
    if (intro.active || !anchored || !standsAt(goal.main, drawnAt)) return;
    const moved = drawnAt.sub(framedAt);
    goal.anchor.add(moved);
    goal.position.add(moved);
    goal.target.add(moved);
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
    if (jump && fresh && time > easeUntil) cut.at = time + SETTLE;
    // Cut once to a new page, rather than reframing as each of its models arrives.
    const castReady = cast.loaded || time - castFrom > CAST_WAIT;
    if (!castReady || control.held) return;
    if (cut.now) {
      cutToGoal();
      cut.now();
      cut.now = null;
    } else if (cut.at && time >= cut.at) cutToGoal();
    else if (!cut.at) glide(carried, 1 - Math.exp(-CAMERA_EASE * dt));
  }

  // Moves a share of the way to the goal round what is framed, the way a camera operator walks round a scene: the
  // aim, the distance, the height and the side each ease, so a new side is reached by circling, never through it.
  function glide(carried, share) {
    camera.position.add(carried);
    orbit.target.add(carried);
    from.setFromVector3(camera.position.clone().sub(orbit.target));
    to.setFromVector3(goal.position.clone().sub(goal.target));
    orbit.target.lerp(goal.target, share);
    from.radius = lerp(from.radius, to.radius, share);
    from.phi = lerp(from.phi, to.phi, share);
    from.theta += turnBetween(from.theta, to.theta) * share;
    camera.position.setFromSpherical(from).add(orbit.target);
  }

  return {
    view,
    goal,
    offsetView,
    frame,
    // A step is shown. fresh: a new scene, rather than more of the one shown.
    begin(time, { fresh: isNew }) {
      step++;
      fresh = isNew;
      if (isNew) settled = false;
      castFrom = time;
    },
    // Moves the camera for this frame, the automatic framing first and then the reader's hand.
    follow(dt, time) {
      control.begin();
      catchUp();
      moveToGoal(dt, time);
      // The page fills the view well before the eased move ends.
      if (zoomed && introPage && intro.fills(camera, introPage)) {
        zoomed();
        zoomed = null;
      }
      if (!control.held) camera.fov = SHOT.fov;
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

// The point the shot aims at in a box.
const aimIn = box => box.getCenter(new THREE.Vector3()).setY(lerp(box.min.y, box.max.y, SHOT.aim));
