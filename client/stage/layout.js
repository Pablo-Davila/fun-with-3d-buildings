import { seatOf, passengerAt, straddle, movePassenger, dismountPassengers } from './riding.js';
import * as THREE from 'three';
import { inferSeat } from '../interaction/contact-points.js';
import { RIGS } from './retarget.js';
import { turnBetween } from '../../shared/facing.js';
import { carried, faceOthers, standing } from './facing.js';
import { meetingDistance, goingSpeed } from './movement.js';
import { INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';

// Those who keep their spot on an edit: a clear new side or depth moves someone, a small change in doubt
// doesn't.
export function continuingParticipants(subjects, next) {
  const plans = new Map(next.subjects.map(p => [p.id, p])),
    anchors = new Set();
  const explicit = field => (field?.weight >= 0.5 ? Math.round(field.value) : null);
  const relocated = (old, plan) =>
    ['side', 'depth'].some(key => {
      const value = explicit(plan[key]);
      return value !== null && value !== explicit(old[key]);
    });
  for (const [id, subject] of subjects) {
    const plan = plans.get(id),
      relation = plan?.interaction,
      current = subject?.interaction;
    if (!current || !relation || current.kind !== relation.kind || current.target !== relation.target) continue;
    const target = subjects.get(relation.target),
      targetPlan = plans.get(relation.target);
    if (!target || target.leaving || !targetPlan) continue;
    anchors.add(id); // The movement controller continues to own the actor.
    if (!relocated(target.plan, targetPlan)) anchors.add(relation.target);
  }
  return anchors;
}

// How sure Jev must be of a new direction in the picture for someone already placed to turn to it.
const TURN = 0.5;
// The least walk left to someone going to another, so it is seen: seconds at their own gait and pace, and metres.
const WALK = { seconds: 1.5, metres: 1 };
const walkFor = s => Math.max(WALK.metres, WALK.seconds * goingSpeed(s));

/*
 * Gives everyone a place (`home`) and a direction (`heading`). Those in `anchors` keep their place. `front`:
 * the azimuth the picture is seen from, which left, right, near and far are told by. Shared by the live stage
 * and real-asset regression tests.
 */
export function layoutSubjects(subjects, order, stage, { room = 16, anchors = new Set(), front = 0 } = {}) {
  // Growing the scene must not resize an established participant's travel loop.
  for (const [id, subject] of subjects)
    if (subject) {
      if (anchors.has(id)) subject.layoutPathLength ??= stage.pathLength;
      else delete subject.layoutPathLength;
    }
  const present = order.map(id => subjects.get(id)).filter(s => s && !s.leaving && s.def.travel !== 'circle');
  // Subjects placed on or beside another one go where that one is, not in the row. When one of the two is still
  // on its way to the other, beside is where that ends, not where they start.
  const goesTo = (a, b) => a.plan.interaction?.target === b.def.id;
  const holder = s => {
    const id = s.plan.on ?? s.plan.by?.target,
      other = id && subjects.get(id);
    if (!other || other === s || !present.includes(other)) return null;
    return !s.plan.on && (goesTo(s, other) || goesTo(other, s)) ? null : other;
  };
  const row = present.filter(s => !holder(s));
  row.sort(
    (a, b) =>
      a.plan.side.value * a.plan.side.weight - b.plan.side.value * b.plan.side.weight ||
      order.indexOf(a.def.id) - order.indexOf(b.def.id),
  );
  const prints = row.map(s => s.footprint);
  const gap = 0.6 + 0.3 * Math.max(0, ...prints.map(p => Math.min(p.width, 3)));
  // Rows no wider than the place allows; the overflow goes into rows behind.
  const rows = [[]];
  prints.forEach((p, i) => {
    const current = rows.at(-1),
      width = current.reduce((sum, j) => sum + prints[j].width + gap, 0);
    if (current.length && width + p.width > room) rows.push([i]);
    else current.push(i);
  });
  const widthOf = r => r.reduce((sum, j) => sum + prints[j].width, 0) + gap * Math.max(0, r.length - 1);
  const half = Math.max(...rows.map(widthOf), 3) / 2;
  // The picture's own axes, round the middle of those who stay.
  const across = new THREE.Vector3(Math.cos(front), 0, -Math.sin(front)),
    near = new THREE.Vector3(Math.sin(front), 0, Math.cos(front)),
    staying = present.filter(s => anchors.has(s.def.id) || s.interaction),
    // Where each is now: one on the move has left its home behind.
    now = new Map(staying.map(s => [s, new THREE.Vector3(standing(s).x, 0, standing(s).z)])),
    at = s => now.get(s) ?? s.home,
    middle = staying
      .reduce((sum, s) => sum.add(at(s)), new THREE.Vector3())
      .divideScalar(staying.length || 1)
      .setY(0);
  let back = 0;
  rows.forEach((r, k) => {
    let x = -widthOf(r) / 2;
    const rowDepth = Math.max(...r.map(j => prints[j].depth));
    for (const i of r) {
      const subject = row[i],
        { side, depth, facing } = subject.plan;
      const auto = x + prints[i].width / 2;
      x += prints[i].width + gap;
      const placed = anchors.has(subject.def.id);
      if (!subject.interaction && !placed)
        subject.home
          .copy(middle)
          .addScaledVector(across, THREE.MathUtils.lerp(auto, side.value * half * 1.15, side.weight))
          .addScaledVector(near, -back + depth.value * Math.max(1.5, half * 0.6) * depth.weight);
      // Someone already placed turns only to a new direction.
      const stated = facing.target || facing.weight < TURN ? null : facing.yaw;
      if (placed && (stated === null || stated === subject.stated)) continue;
      subject.stated = stated;
      if (placed) subject.goOnFrom(standing(subject));
      const rest = 0.35 * Math.sign(middle.clone().sub(at(subject)).dot(across) || 1);
      subject.heading =
        front +
        (subject.def.travel === 'line' && subject.plan.travel > 0.5
          ? facing.weight > 0.3
            ? facing.yaw
            : Math.PI / 2
          : rest + turnBetween(rest, facing.yaw) * facing.weight);
    }
    back += rowDepth + gap;
  });
  // Travellers crossing sideways go in front of everything else, so they don't pass through it.
  const toViewer = s => at(s).dot(near);
  const clear = Math.max(0, ...row.filter(s => s.def.travel !== 'line').map(s => toViewer(s) + s.footprint.depth / 2));
  for (const subject of row) {
    if (
      !anchors.has(subject.def.id) &&
      !subject.plan.interaction &&
      !subject.interaction &&
      subject.def.travel === 'line' &&
      subject.plan.travel > 0.5 &&
      Math.abs(Math.sin(subject.heading - front)) > 0.7
    )
      subject.home.addScaledVector(near, Math.max(0, clear + subject.footprint.depth / 2 + 0.5 - toViewer(subject)));
  }
  // Each not yet placed moves aside to the nearest free ground (0, -.25, .25, -.5 … metres across the picture):
  // clear of everyone, and a walk away from one they go to or who comes to them.
  const spread = ({ heading, footprint: { width, depth } }) => {
    const cos = Math.abs(Math.cos(heading)),
      sin = Math.abs(Math.sin(heading));
    return { x: width * cos + depth * sin, z: width * sin + depth * cos };
  };
  const clearOf = (s, x, z) =>
    staying.every(o => {
      if (o === s) return true;
      const walker = goesTo(s, o) ? s : goesTo(o, s) ? o : null;
      if (walker && Math.hypot(x - at(o).x, z - at(o).z) < meetingDistance(s, o) + walkFor(walker)) return false;
      const a = spread(s),
        b = spread(o);
      return Math.abs(x - at(o).x) >= (a.x + b.x) / 2 + 0.3 || Math.abs(z - at(o).z) >= (a.z + b.z) / 2 + 0.3;
    });
  for (const subject of row) {
    if (staying.includes(subject)) continue;
    const { x, z } = subject.home;
    const dx = Array.from({ length: 121 }, (_, i) => (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.25).find(d =>
      clearOf(subject, x + d * across.x, z + d * across.z),
    );
    subject.home.addScaledVector(across, dx ?? 0);
    staying.push(subject);
  }
  // A holder turns before those beside it are placed by its sides.
  faceOthers(new Map(row.map(s => [s.def.id, s])));
  // Then those placed relative to another, holders first.
  for (const subject of present) delete subject.aboard;
  const done = new Set(row),
    sharing = new Map();
  const relate = (subject, depth = 0) => {
    if (done.has(subject)) return;
    const other = holder(subject);
    if (other && depth < present.length) relate(other, depth + 1);
    done.add(subject);
    const placed = anchors.has(subject.def.id),
      along = subject.plan.by?.along,
      walking = subject.interaction && subject.plan.interaction; // one whose walk is over is free again
    if (!other || (!subject.plan.on && (walking || (placed && !along)))) return;
    const yaw = other.heading,
      theirs = other.footprint;
    if (subject.plan.on) {
      // On top: on the holder's broadest upward surface. Several share it in a line along whichever side has
      // room: across a sofa, along a horse's back.
      const group = sharing.get(other) ?? present.filter(s => holder(s) === other && s.plan.on);
      sharing.set(other, group);
      const top = surfaceOf(other),
        scale = other.plan.scale;
      const { x, z } = shareSurface(
        top,
        scale,
        group.map(s => s.footprint),
      )[group.indexOf(subject)];
      if (subject.plan.passenger && other.def.passengers && !subject.passenger && subject.instances[0])
        subject.passenger = {
          id: other.def.id,
          elapsed: 0,
          from: subject.instances[0].pivot.getWorldPosition(new THREE.Vector3()),
        };
      // A person on a carrier takes one of its seats; anything else, or anyone left over, shares its surface.
      const riders = group.filter(s => ridesOn(s, other));
      subject.seat = riders.includes(subject) ? seatOf(other, riders.indexOf(subject)) : null;
      subject.astride =
        subject.seat && other.def.passengers.pose === 'straddle'
          ? straddle(other.size.x * scale, subject.size.y * subject.plan.scale)
          : 0;
      // Kept in the holder's own frame, at its catalog size, so a boat or a horse carries them as it moves or grows.
      const at = subject.seat ?? { x: x / scale, y: top.y, z: z / scale };
      subject.aboard = subject.seat && subject.plan.passenger ? passengerAt(subject, other, subject.seat) : at;
      subject.home.set(
        other.home.x + (Math.cos(yaw) * at.x + Math.sin(yaw) * at.z) * scale,
        other.home.y + other.elevation + subject.aboard.y * scale,
        other.home.z + (Math.cos(yaw) * at.z - Math.sin(yaw) * at.x) * scale,
      );
      subject.heading = yaw;
    } else {
      // Beside: off one of the holder's sides, turned toward it; several on one side stand further out each.
      const side = subject.plan.by.side,
        turn = { front: 0, back: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }[side] ?? 0;
      const inLine = turn === 0 || turn === Math.PI,
        extent = s => (inLine ? s.footprint.depth : s.footprint.width);
      const queue = present.filter(s => holder(s) === other && !s.plan.on && s.plan.by?.side === side);
      const before = queue.slice(0, queue.indexOf(subject)).reduce((sum, s) => sum + extent(s) + 0.1, 0);
      const distance = (inLine ? theirs.depth : theirs.width) / 2 + 0.1 + before + extent(subject) / 2;
      // In the holder's frame, so someone running with them keeps this side as they move; one already there
      // comes over from where it is.
      const reach = distance / other.plan.scale,
        beside = { x: Math.sin(turn) * reach, y: 0, z: Math.cos(turn) * reach };
      if (along) subject.aboard = { ...((placed && offsetFrom(other, subject)) || beside), to: beside };
      if (placed) return;
      subject.home.set(
        other.home.x + Math.sin(yaw + turn) * distance,
        other.home.y,
        other.home.z + Math.cos(yaw + turn) * distance,
      );
      subject.heading = subject.plan.by.toward === false ? yaw : yaw + turn + Math.PI; // or facing the way it does
    }
  };
  for (const subject of present) relate(subject);
  faceOthers(new Map(present.map(s => [s.def.id, s])));
  // A traveller's loop: this far either side of where it stands, long enough to be a journey.
  stage.pathLength = 25 * Math.max(half + 4, 7);
  // Fliers loop round the subjects on the ground, or by their own size (subject.js).
  stage.circleRadius = present.length ? half + 1 : 0;
}

const UP = new THREE.Vector3(0, 1, 0);

// Whether one on a carrier is in one of its seats: a person, sitting if it is straddled.
const ridesOn = ({ def, plan }, { def: { passengers } }) =>
  Boolean(passengers) &&
  (plan.passenger || (def.actions === 'humanoid' && (passengers.pose !== 'straddle' || (plan.clips?.sit ?? 0) > 0.5)));

// Where one is drawn, in another's frame at its catalog size.
function offsetFrom(other, subject) {
  const from = other.instances[0]?.pivot;
  if (!from || !subject.instances[0]?.pivot) return null;
  const { x, z } = middleOf(subject)
    .sub(middleOf(other))
    .applyAxisAngle(UP, -from.rotation.y)
    .divideScalar(other.plan.scale);
  return { x, y: 0, z };
}

// The middle of a subject's group where it is drawn now, in the world.
const middleOf = subject => subject.root.localToWorld(subject.middle.clone());

// How fast one who joins another on the move comes to its side (per second).
const COME_OVER = 1.2;
const ORIGIN = new THREE.Vector3();

// Keeps those on or in another subject on it as it moves. Holders are moved first.
export function rideAlong(subjects, dt = 1 / 60) {
  dismountPassengers(subjects, dt);
  const withId = s => s.plan?.on || (s.plan?.by?.along ? s.plan.by.target : null);
  const riding = [...subjects.values()].filter(s => s?.aboard && withId(s) && !s.leaving);
  const depth = s => {
    let n = 0,
      id = withId(s);
    while (id && n < 8) {
      n++;
      id = withId(subjects.get(id) ?? {});
    }
    return n;
  };
  riding.sort((a, b) => depth(a) - depth(b));
  const local = new THREE.Vector3(),
    seatAt = new THREE.Vector3(),
    world = new THREE.Quaternion(),
    turned = new THREE.Quaternion(),
    parent = new THREE.Quaternion();
  for (const subject of riding) {
    const holder = subjects.get(withId(subject)),
      seat = holder?.instances?.[0]?.pivot;
    if (!holder || holder.leaving || !seat) continue;
    if (subject.plan.passenger && subject.seat) subject.aboard = passengerAt(subject, holder, subject.seat);
    const { aboard } = subject;
    if (aboard.to)
      for (const axis of ['x', 'z']) aboard[axis] = THREE.MathUtils.damp(aboard[axis], aboard.to[axis], COME_OVER, dt);
    seat.updateWorldMatrix(true, false);
    seat.getWorldQuaternion(world);
    // Beside a group on the move: off its middle, going its way, each copy at its own place in its own group.
    if (!subject.plan.on) {
      const middle = middleOf(holder).add(
        local.set(aboard.x, 0, aboard.z).multiplyScalar(holder.plan.scale).applyQuaternion(world),
      );
      for (const instance of subject.instances) {
        const pivot = instance.pivot;
        if (!pivot?.parent) continue;
        pivot.parent.updateWorldMatrix(true, false);
        local
          .copy(instance.offset ?? ORIGIN)
          .applyQuaternion(world)
          .add(middle);
        pivot.position.copy(pivot.parent.worldToLocal(local));
        pivot.quaternion.copy(parent.copy(pivot.parent.getWorldQuaternion(parent)).invert().multiply(world));
      }
      continue;
    }
    local.set(aboard.x, aboard.y, aboard.z);
    seat.localToWorld(local);
    if (subject.plan.passenger && subject.plan.on && holder.def?.passengers) {
      movePassenger(subject, local, world, dt);
      continue;
    }
    // Something set on another may face its own way on it.
    if (subject.plan.on && !carried(subject) && Number.isFinite(subject.heading))
      world.multiply(turned.setFromAxisAngle(UP, subject.heading - holder.heading));
    const sitting = subject.state?.clips?.sit ?? 0,
      hipsName = RIGS[subject.def?.rig]?.hips;
    for (const instance of subject.instances) {
      const pivot = instance.pivot;
      if (!pivot?.parent) continue;
      pivot.parent.updateWorldMatrix(true, false);
      pivot.position.copy(pivot.parent.worldToLocal(local.clone()));
      pivot.quaternion.copy(parent.copy(pivot.parent.getWorldQuaternion(parent)).invert().multiply(world));
      // Sitting, they rest where the pose's pelvis is (as in profile-fit.js), not on their soles.
      const hips = sitting > 0 && hipsName && (instance.hips ??= instance.model.getObjectByName(hipsName));
      if (!hips) continue;
      pivot.updateWorldMatrix(false, true);
      const pelvis =
        hips.getWorldPosition(seatAt).y -
        subject.size.y * (subject.plan.scale ?? 1) * INTERACTION_PROFILES.support.pelvisOffsetRatio;
      seatAt.copy(local).y -= sitting * (pelvis - local.y);
      pivot.position.copy(pivot.parent.worldToLocal(seatAt));
    }
  }
}

// Spots on a holder's surface (surfaceOf) for those sharing it, in the holder's frame at its scale: in a line
// across (x) or along it (z, first at the front), whichever has more room; spread out if it is long enough,
// else shoulder to shoulder.
export function shareSurface(top, scale, prints) {
  const across = { from: top.left * scale, to: top.right * scale, size: p => p.width };
  const along = { from: top.back * scale, to: top.front * scale, size: p => p.depth };
  const room = axis => (axis.to - axis.from) / prints.reduce((sum, p) => sum + axis.size(p), 0);
  const axis =
    prints.length > 1 && Number.isFinite(along.to - along.from) && room(along) > room(across) ? along : across;
  const sizes = prints.map(axis.size),
    total = sizes.reduce((sum, size) => sum + size, 0),
    length = axis.to - axis.from;
  // Each one's share of the line: an even slice of a long enough surface, or its own size.
  const slots = total <= length ? prints.map(() => length / prints.length) : sizes;
  let at = (axis.from + axis.to) / 2 - slots.reduce((sum, slot) => sum + slot, 0) / 2;
  const spots = slots.map(slot => {
    at += slot;
    return at - slot / 2;
  });
  return axis === along
    ? spots.reverse().map(z => ({ x: ((top.left + top.right) / 2) * scale, z }))
    : spots.map(x => ({ x, z: top.z * scale }));
}

// A subject's broadest upward surface at catalog size, where things rest on it; its bounding box's top if it
// has none.
const OWN_FRAME = new THREE.Matrix4(); // the template's world is the subject's own frame
const surfaces = new WeakMap();
function surfaceOf(subject) {
  if (!surfaces.has(subject)) {
    let top = {
      y: subject.size.y,
      left: -subject.size.x / 2,
      right: subject.size.x / 2,
      z: 0,
      back: -subject.size.z / 2,
      front: subject.size.z / 2,
    };
    try {
      // At any height, so a boat's deck counts; sitting searches a narrower range.
      const seat = inferSeat(subject.template, 1.01, 0, OWN_FRAME);
      top = {
        y: seat.point.y,
        left: seat.left,
        right: seat.right,
        z: seat.point.z,
        back: seat.back,
        front: seat.front,
      };
    } catch {
      /* no broad upward patch */
    }
    surfaces.set(subject, top);
  }
  return surfaces.get(subject);
}
