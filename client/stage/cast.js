import * as THREE from 'three/webgpu';
import { gaitsOf, idleOf } from '../../shared/catalog/index.js';
import { Subject, trackRadius } from './subject.js';
import { avoidFreeTravel } from './navigation.js';
import { updateInteractions } from './movement.js';
import { keepFacing, standing } from './facing.js';
import { createGroups, modelOf, restOf } from './groups.js';
import { continuingParticipants, layoutSubjects, rideAlong } from './layout.js';

// How deep water a floating model needs: this share of its height, within these metres.
const DRAFT = [0.1, 0.3, 2];
const draft = height => THREE.MathUtils.clamp(DRAFT[0] * height, DRAFT[1], DRAFT[2]);

const UP = new THREE.Vector3(0, 1, 0);
const NOWHERE = { yaw: 0, weight: 0 }; // no facing of its own

// Who does a fitted action, and who and what else is in it.
const castOf = ({ actorId, targetId, destination, pedestal, companions = [] }) => ({
  actors: [actorId, ...companions.map(c => c.actorId)],
  others: [targetId, destination, pedestal].filter(Boolean),
});

// Who travels on the ground along a line.
const travels = s => s.def.travel === 'line' && !s.interaction && s.plan.travel > 0.1;

/*
 * The page's subjects: loads, places, moves and retires them as `show` is given new plans.
 * `subjects` maps each id to its Subject, or to null while its model loads.
 */
export function createCast({ scene, place, subjects, work, compile }) {
  // What subjects know of the ground: its height, the sea's waves, and the lanes travellers walk.
  const ground = {
    pathLength: 6,
    circleRadius: 4,
    extent: 4,
    lanes: [],
    front: 0, // the azimuth the picture is seen from now (framing.js)
    // Where a subject is drawn, a fitted rig's copy included.
    positionOf: id => (work.hidden.has(id) ? work.nodeOf(id)?.getWorldPosition(new THREE.Vector3()) : null),
    heightAt: (x, z) => place.heightAt(x, z),
    waveAt: (x, z) => place.waveAt(x, z),
  };
  let plan = null,
    order = [],
    anchors = new Set(), // who keeps their spot
    front = 0, // the azimuth this step was laid out for
    action = null, // the fitted action still to come ({ actors, others })
    aside = null, // who stands aside rather than doing an interaction that failed, and beside what
    placedFor = -1; // the place's version when the cast was last laid out
  const groups = createGroups();
  const joining = new Set(), // newcomers, who appear at their place rather than easing to it, until all have loaded
    retiring = [], // old forms shrinking away
    loading = new Set(); // stops a second load of the same thing

  // The plan a subject follows now.
  const planOf = subjectPlan => awaiting(asideOf(subjectPlan));

  // The plan of one whose action has not begun. Its actors stand where they are, not yet on or by what they go to,
  // until they are there (mounted-work.js bring); anyone else in it waits for them.
  function awaiting(p) {
    const acts = action?.actors.includes(p.id);
    if (!acts && !action?.others.includes(p.id)) return p;
    const def = modelOf(p.id),
      idle = idleOf(def),
      { interaction, on, by, ...rest } = p,
      rises = on && !p.passenger && (action.others.includes(on) || p.clips?.sit > 0.5),
      joins = by?.along || action.others.includes(by?.target);
    const still = idle && (acts || gaitsOf(def).some(clip => p.clips[clip] > 0.5));
    return {
      ...rest,
      ...(on && !(acts && rises) && { on }),
      ...(by && !(acts ? joins : by.along) && { by }),
      ...(still && { clips: Object.fromEntries(Object.keys(p.clips).map(name => [name, name === idle ? 1 : 0])) }),
      travel: 0,
    };
  }

  // The plan of one standing aside: idle, beside the target rather than on it.
  function asideOf(subjectPlan) {
    if (
      !aside?.ids.includes(subjectPlan.id) ||
      subjectPlan.id === aside.target ||
      !plan?.subjects.some(s => s.id === aside.target)
    )
      return subjectPlan;
    const clips = Object.fromEntries(Object.keys(subjectPlan.clips ?? {}).map(name => [name, name === 'idle' ? 1 : 0]));
    const { on, ...rest } = subjectPlan;
    return { ...rest, clips, by: { target: aside.target, side: 'right', toward: false }, facing: NOWHERE, travel: 0 };
  }

  // Loads a subject, or a new form of one on stage, which then replaces the old form as it shrinks away.
  async function add(subjectPlan) {
    const def = modelOf(subjectPlan.id),
      key = def.id + ':' + (subjectPlan.form ?? '');
    if (loading.has(key)) return;
    loading.add(key);
    if (!subjects.get(def.id)) subjects.set(def.id, null);
    // Its plan now, or null if the page no longer wants it in this form.
    const wanted = () => {
      const current = plan?.subjects.find(s => s.id === def.id);
      return current && (current.form ?? null) === (subjectPlan.form ?? null) ? current : null;
    };
    try {
      const subject = await Subject.create(def, subjectPlan.form);
      // It joins the scene once its shaders are compiled (one copy shows what they all need),
      // so its first frame doesn't stall.
      if (wanted()) {
        if (!subject.instances.length) subject.addInstance();
        await compile(subject.root);
      }
      const current = wanted();
      if (!current) {
        subject.dispose();
        if (!subjects.get(def.id)) subjects.delete(def.id);
        return;
      }
      const old = subjects.get(def.id);
      if (old) {
        old.leaving = true;
        retiring.push(old);
        subject.state.scale = old.state.scale;
        subject.home.copy(old.home);
      }
      subject.setPlan(planOf(current));
      subjects.set(def.id, subject);
      joining.add(subject);
      subject.root.visible = !work.hidden.has(def.id);
      scene.add(subject.root);
      layout();
    } catch (error) {
      if (!subjects.get(def.id)) subjects.delete(def.id);
      console.error('Could not load', def.id, error);
    } finally {
      loading.delete(key);
    }
  }

  // Places everyone where they fit on the land (land.js `settle`), except those an interaction or rig holds.
  function layout() {
    layoutSubjects(subjects, order, ground, { anchors, front });
    placedFor = place.version;
    for (const subject of subjects.values()) {
      if (!subject || subject.leaving) continue;
      const pinned = subject.interaction || anchors.has(subject.def.id),
        floats = Boolean(subject.def.bob) && (subject.plan.afloat ?? 1) > 0.5;
      const spot = pinned
        ? null
        : place.settle(subject.home.x, subject.home.z, { floats, draft: draft(subject.footprint.height) });
      if (spot) subject.home.set(spot.x, 0, spot.z);
      if (!pinned || subject.formation === undefined) subject.formation = subject.heading;
      subject.root.position.y = spot ? spot.y : place.heightAt(subject.home.x, subject.home.z);
      subject.onWater = floats && Boolean(spot) && !spot.dry;
      // A traveller's track stays where it can walk: within a room's floor (place.js reach).
      const radius = trackRadius(subject.footprint);
      subject.walkLimit = Math.max(
        0,
        (place.reach?.(subject.home.x, subject.home.z, subject.heading, 2 * radius) ?? Infinity) - radius,
      );
      subject.onSea = subject.onWater && place.seaAt(spot.x, spot.z);
    }
    const present = [...subjects.values()].filter(s => s && !s.leaving);
    for (const subject of joining) subject.arrive();
    if (order.every(id => subjects.get(id) !== null)) {
      // Placed among those who were there and may since move on, they keep that spot too.
      if (anchors.size) for (const subject of joining) anchors.add(subject.def.id);
      joining.clear();
    }
    ground.extent = Math.max(
      4,
      ...present.map(s => s.home.length() + Math.max(s.footprint.width, s.footprint.depth) / 2),
    );
    ground.lanes = present.filter(travels).map(laneOf);
    ground.circleReach = place.circleReach;
  }

  // The ground a traveller walks: x, z (the middle), dx, dz (the heading), length (each way), width (each
  // side). It comes back one lane to the left (subject.js), so the middle is one turn's radius to the left.
  function laneOf(s) {
    const radius = trackRadius(s.footprint),
      dx = Math.sin(s.heading),
      dz = Math.cos(s.heading);
    return {
      x: s.home.x + dz * radius,
      z: s.home.z - dx * radius,
      dx,
      dz,
      length: s.pathLength(ground) + radius,
      width: Math.max(s.footprint.width, s.footprint.depth) / 2 + radius,
    };
  }
  // The traveller that moves a subject: itself, or what it rides on or runs alongside (layout.js rideAlong).
  function carrierOf(s) {
    for (let at = s, depth = 0; at && !at.leaving && depth < 8; depth++) {
      if (travels(at)) return at;
      const id = at.plan.on ?? (at.plan.by?.along ? at.plan.by.target : null);
      at = id ? subjects.get(id) : null;
    }
    return null;
  }

  // Parts those singled out of a group on stage from the rest of it: the nearest to the one they have to do with, or
  // if that one is not there yet, to the viewer.
  function separate({ id, copies }, takes) {
    const rest = restOf(id),
      subject = subjects.get(id);
    if (!copies || !subject || subject.leaving || subjects.has(rest) || subject.instances.length <= copies) return;
    const { actorId, targetId } = takes ?? {},
      other = subjects.get(id === actorId ? targetId : actorId),
      to = other && other !== subject ? standing(other) : null,
      { front } = ground;
    const part = subject.split(copies, modelOf(rest), ({ x, z }) =>
      to ? Math.hypot(x - to.x, z - to.z) : -(x * Math.sin(front) + z * Math.cos(front)),
    );
    part.root.visible = subject.root.visible;
    subjects.set(rest, part);
    scene.add(part.root);
  }

  // Gives everyone their plan again, once what it depends on has changed.
  function follow() {
    for (const p of plan?.subjects ?? []) subjects.get(p.id)?.setPlan(planOf(p));
    layout();
  }

  return {
    ground,
    // Everyone has loaded.
    get loaded() {
      return order.every(id => subjects.get(id) !== null);
    },
    // Takes a page's plan. samePage: a later moment of the page shown; preserveLayout: everyone keeps their spot;
    // intent: the fitted action about to be mounted, if any; takes: the action some of a group are singled out for.
    show(page, { samePage, preserveLayout, intent = null, takes = intent }) {
      const next = {
        ...page,
        subjects: groups(page.subjects, { intent: takes, held: Object.keys(work.carried), keep: preserveLayout }),
      };
      if (preserveLayout) for (const p of next.subjects) separate(p, takes);
      if (!samePage) for (const subject of subjects.values()) if (subject) subject.interaction = null;
      anchors = preserveLayout
        ? new Set(subjects.keys())
        : samePage
          ? continuingParticipants(subjects, next)
          : new Set();
      // Afloat travel is an explicit placement change, not an unrelated reflow.
      for (const p of next.subjects) {
        const old = subjects.get(p.id);
        if (
          old?.def.bob &&
          p.afloat > 0.5 &&
          ((old.plan.afloat ?? 1) <= 0.5 || (old.onWater === false && p.travel > 0.5))
        )
          anchors.delete(p.id);
      }
      // Newcomers are placed as the scene is seen now; a new scene has its own front.
      front = ground.front = preserveLayout ? ground.front : 0;
      plan = next;
      aside = null;
      action = intent && castOf(intent);
      order = next.subjects.map(s => s.id);
      for (const subjectPlan of next.subjects) {
        const subject = subjects.get(subjectPlan.id);
        if (subject === undefined) add(subjectPlan);
        if (!subject) continue;
        subject.leaving = false;
        // A step that continues the scene goes on from where everyone is now: one who was on the move, or whom the
        // action stops on its way, keeps the spot reached. One still walking up to another keeps going there.
        const acts = action && [...action.actors, ...action.others].includes(subjectPlan.id);
        if (preserveLayout && (acts || !subject.interaction)) subject.goOnFrom(standing(subject));
        subject.setPlan(planOf(subjectPlan));
        if (!preserveLayout) {
          subject.navigation = null;
          // A scene cut places this cast afresh; it is not an in-world dismount
          // from a carrier left behind in another scene or a discarded draft.
          if (!subjectPlan.on) {
            subject.passenger = null;
            subject.alighting = null;
            subject.mounted = false;
          }
        }
        if (subject.def.forms && subjectPlan.form !== subject.form) add(subjectPlan);
      }
      for (const [id, subject] of subjects) if (subject && !order.includes(id)) subject.leaving = true;
      layout();
      // A new layout is a new shot: those who stay are at their new places at once, as the camera cuts to it,
      // rather than sliding across the scene to them.
      if (!preserveLayout)
        for (const id of order) {
          const subject = subjects.get(id);
          if (!subject || subject.interaction || subject.plan.on || anchors.has(id)) continue;
          subject.travelled = 0;
          subject.arrive();
        }
    },
    // Those who could not do the interaction (a seat too narrow for them all) stand beside its target.
    standAside(ids, target) {
      aside = { ids, target };
      action = null;
      follow();
    },
    // The action has begun: those in it are as the step has them from here on, and everyone keeps their place.
    begin() {
      if (!action) return;
      action = null;
      for (const id of order) anchors.add(id);
      follow();
    },
    // Keeps a subject where it is when the cast is next laid out.
    pin(id) {
      anchors.add(id);
    },
    // The lane of what carries a subject, relative to where that stands; null if it stays put.
    sweepOf(subject) {
      const carrier = carrierOf(subject),
        lane = carrier && laneOf(carrier);
      return lane ? { ...lane, x: lane.x - carrier.home.x, z: lane.z - carrier.home.z } : null;
    },
    // Moves those in an interaction, before the frame is framed.
    interact(dt) {
      ground.navigationIgnore = new Set([...work.hidden, ...Object.keys(work.carried)]);
      updateInteractions(subjects, dt, ground);
      keepFacing(subjects, work.hidden);
    },
    // Moves everyone else, on the land as it now is. Returns what gives light or particles.
    update(dt, time) {
      if (place.version !== placedFor) layout();
      const sources = [];
      for (const [id, subject] of subjects) {
        if (!subject) continue;
        subject.update(dt, time, ground);
        sources.push(...subject.sources());
        if (subject.gone) {
          subject.dispose();
          subjects.delete(id);
          layout();
        }
      }
      avoidFreeTravel(subjects, dt, ground.navigationIgnore);
      rideAlong(subjects, dt);
      return sources;
    },
    // Shrinks away old forms.
    retire(dt, time) {
      for (const old of [...retiring]) {
        old.update(dt, time, ground);
        if (old.gone) {
          old.dispose();
          retiring.splice(retiring.indexOf(old), 1);
        }
      }
    },
    // Turns see-through what stands between the camera and the main subject, and hides what the camera is
    // inside.
    clearView(dt, { main, camera }) {
      if (!main?.instances.length) return;
      // Rays to the middle and near the top of each of its first few copies.
      const points = main.instances.slice(0, 3).flatMap(instance => {
        const own = work.hidden.has(main.def.id) ? work.boundsOf(main) : main.instanceBox(instance);
        if (!own || own.isEmpty()) return [];
        const middle = own.getCenter(new THREE.Vector3());
        return [middle, middle.clone().setY(own.max.y * 0.9)];
      });
      // Judged in each copy's own frame, so a long one seen from the side blocks only what is behind it.
      const eye = new THREE.Vector3(),
        toward = new THREE.Vector3(),
        ray = new THREE.Ray(),
        hit = new THREE.Vector3();
      const inFrame = (point, { at, yaw }, out) => out.copy(point).sub(at).applyAxisAngle(UP, -yaw);
      const fadesOf = subject =>
        subject.instances.map(instance => {
          if (instance.grow < 0.01) return 0;
          const turned = subject.turnedBox(instance),
            { box } = turned;
          inFrame(camera.position, turned, eye);
          if (box.containsPoint(eye)) return 1;
          const blocks = point => {
            inFrame(point, turned, toward);
            if (box.containsPoint(toward)) return false;
            const far = eye.distanceTo(toward);
            ray.set(eye, toward.clone().sub(eye).normalize());
            return Boolean(ray.intersectBox(box, hit)) && eye.distanceTo(hit) < far;
          };
          return points.some(blocks) ? 0.8 : 0;
        });
      const held = work.carried;
      for (const subject of subjects.values()) {
        if (!subject) continue;
        // What someone holds is part of them.
        const holder = subjects.get(held[subject.def.id]),
          whole = subject === main ? main : (holder ?? subject),
          fades = whole === main ? [] : fadesOf(whole);
        subject.updateFade(holder ? subject.instances.map(() => fades[0] ?? 0) : fades, dt);
      }
    },
  };
}
