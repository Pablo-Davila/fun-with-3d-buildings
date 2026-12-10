import * as THREE from 'three/webgpu';
import { byId } from '../../shared/catalog/index.js';
import { Subject, trackRadius } from './subject.js';
import { avoidFreeTravel } from './navigation.js';
import { updateInteractions } from './movement.js';
import { continuingParticipants, layoutSubjects, rideAlong } from './layout.js';

// How deep water a floating model needs: this share of its height, within these metres.
const DRAFT = [0.1, 0.3, 2];
const draft = height => THREE.MathUtils.clamp(DRAFT[0] * height, DRAFT[1], DRAFT[2]);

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
    heightAt: (x, z) => place.heightAt(x, z),
    waveAt: (x, z) => place.waveAt(x, z),
  };
  let plan = null,
    order = [],
    anchors = new Set(), // who keeps their spot
    aside = null, // who stands aside rather than doing an interaction that failed, and beside what
    placedFor = -1; // the place's version when the cast was last laid out
  const retiring = [], // old forms shrinking away
    loading = new Set(); // stops a second load of the same thing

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
    return { ...rest, clips, by: { target: aside.target, side: 'right', toward: false }, faces: undefined, travel: 0 };
  }

  // Loads a subject, or a new form of one on stage, which then replaces the old form as it shrinks away.
  async function add(subjectPlan) {
    const def = byId.get(subjectPlan.id),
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
      subject.setPlan(asideOf(current));
      subjects.set(def.id, subject);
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
    layoutSubjects(subjects, order, ground, { anchors });
    placedFor = place.version;
    for (const subject of subjects.values()) {
      if (!subject || subject.leaving) continue;
      const pinned = subject.interaction || anchors.has(subject.def.id),
        floats = Boolean(subject.def.bob) && (subject.plan.afloat ?? 1) > 0.5;
      const spot = pinned
        ? null
        : place.settle(subject.home.x, subject.home.z, { floats, draft: draft(subject.footprint.height) });
      if (spot) subject.home.set(spot.x, 0, spot.z);
      subject.root.position.y = spot ? spot.y : place.heightAt(subject.home.x, subject.home.z);
      subject.onWater = floats && Boolean(spot);
      subject.onSea = subject.onWater && place.seaAt(spot.x, spot.z);
    }
    const present = [...subjects.values()].filter(s => s && !s.leaving);
    ground.extent = Math.max(
      4,
      ...present.map(s => s.home.length() + Math.max(s.footprint.width, s.footprint.depth) / 2),
    );
    ground.lanes = present.filter(travels).map(laneOf);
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
      length: (s.layoutPathLength ?? ground.pathLength) + radius,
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

  return {
    ground,
    // Everyone has loaded.
    get loaded() {
      return order.every(id => subjects.get(id) !== null);
    },
    // Takes a page's plan. samePage: a later moment of the page shown; preserveLayout: everyone keeps their spot.
    show(next, { samePage, preserveLayout }) {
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
      plan = next;
      aside = null;
      order = next.subjects.map(s => s.id);
      for (const subjectPlan of next.subjects) {
        const subject = subjects.get(subjectPlan.id);
        if (subject === undefined) add(subjectPlan);
        if (!subject) continue;
        subject.leaving = false;
        subject.setPlan(subjectPlan);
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
    },
    // Those who could not do the interaction (a seat too narrow for them all) stand beside its target.
    standAside(ids, target) {
      aside = { ids, target };
      for (const subjectPlan of plan?.subjects ?? []) subjects.get(subjectPlan.id)?.setPlan(asideOf(subjectPlan));
      layout();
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
      ground.navigationIgnore = new Set([...work.hidden, ...Object.keys(work.holding)]);
      updateInteractions(subjects, dt, ground);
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
    // Turns see-through what stands between the camera and the main subject (except the shoulder looked
    // past), and hides what the camera is inside.
    clearView(dt, { main, shoulder, camera }) {
      if (!main?.instances.length) return;
      // Rays to the middle and near the top of each of its first few copies.
      const points = main.instances.slice(0, 3).flatMap(instance => {
        const own = work.hidden.has(main.def.id) ? work.boundsOf(main) : main.instanceBox(instance);
        if (!own || own.isEmpty()) return [];
        const middle = own.getCenter(new THREE.Vector3());
        return [middle, middle.clone().setY(own.max.y * 0.9)];
      });
      const rays = points.map(point => ({
        ray: new THREE.Ray(camera.position, point.clone().sub(camera.position).normalize()),
        far: camera.position.distanceTo(point),
        point,
      }));
      const hit = new THREE.Vector3(),
        bounds = new THREE.Box3();
      const blocks = ({ ray, far, point }) =>
        !bounds.containsPoint(point) && ray.intersectBox(bounds, hit) && camera.position.distanceTo(hit) < far;
      for (const subject of subjects.values()) {
        if (!subject || subject === main) continue;
        const fades = subject.instances.map(instance => {
          subject.instanceBox(instance, bounds);
          if (bounds.isEmpty()) return 0;
          if (bounds.containsPoint(camera.position)) return 1;
          return subject !== shoulder && rays.some(blocks) ? 0.8 : 0;
        });
        subject.updateFade(fades, dt);
      }
    },
  };
}
