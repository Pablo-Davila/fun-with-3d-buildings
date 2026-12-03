import * as THREE from 'three';

// Preserve established participants on unrelated edits. A new explicit target
// side/depth can request relocation; weak probability drift cannot.
export function continuingParticipants(subjects, next) {
  const plans = new Map(next.subjects.map(p => [p.id, p])), anchors = new Set();
  const explicit = field => field?.weight >= .5 ? Math.round(field.value) : null;
  const relocated = (old, plan) => ['side','depth'].some(key => {
    const value = explicit(plan[key]);
    return value !== null && value !== explicit(old[key]);
  });
  for (const [id, subject] of subjects) {
    const plan = plans.get(id), relation = plan?.interaction, current = subject?.interaction;
    if (!current || !relation || current.kind !== relation.kind || current.target !== relation.target) continue;
    const target = subjects.get(relation.target), targetPlan = plans.get(relation.target);
    if (!target || target.leaving || !targetPlan || plan.count !== 1 || targetPlan.count !== 1) continue;
    anchors.add(id); // The movement controller continues to own the actor.
    if (!relocated(target.plan, targetPlan)) anchors.add(relation.target);
  }
  return anchors;
}

// Shared by the live stage and real-asset regression tests.
export function layoutSubjects(subjects, order, stage, {room = 16, anchors = new Set()} = {}) {
  // Growing the scene must not resize an established participant's travel loop.
  for (const [id, subject] of subjects) if (subject) {
    if (anchors.has(id)) subject.layoutPathLength ??= stage.pathLength;
    else delete subject.layoutPathLength;
  }
  const row = order.map(id => subjects.get(id)).filter(s => s && !s.leaving && s.def.travel !== 'circle');
  row.sort((a, b) => (a.plan.side.value * a.plan.side.weight) - (b.plan.side.value * b.plan.side.weight) || order.indexOf(a.def.id) - order.indexOf(b.def.id));
  const prints = row.map(s => s.footprint);
  const gap = .6 + .3 * Math.max(0, ...prints.map(p => Math.min(p.width, 3)));
  // Rows no wider than the place allows (a room's projected floor, or open ground);
  // overflow wraps into further rows behind, so everything stays in view.
  const rows = [[]];
  prints.forEach((p, i) => {
    const current = rows.at(-1), width = current.reduce((sum, j) => sum + prints[j].width + gap, 0);
    if (current.length && width + p.width > room) rows.push([i]); else current.push(i);
  });
  const widthOf = r => r.reduce((sum, j) => sum + prints[j].width, 0) + gap * Math.max(0, r.length - 1);
  const half = Math.max(...rows.map(widthOf), 3) / 2;
  let back = 0;
  rows.forEach((r, k) => {
    let x = -widthOf(r) / 2;
    const rowDepth = Math.max(...r.map(j => prints[j].depth));
    for (const i of r) {
      const subject = row[i], { side, depth, facing } = subject.plan;
      const auto = x + prints[i].width / 2;
      x += prints[i].width + gap;
      if (!subject.interaction && !anchors.has(subject.def.id)) subject.home.set(THREE.MathUtils.lerp(auto, side.value * half * 1.15, side.weight), 0, -back + depth.value * Math.max(1.5, half * .6) * depth.weight);
      const rest = .35 * Math.sign(-subject.home.x || 1);
      subject.heading = subject.def.travel === 'line' && subject.plan.travel > .5
        ? (facing.weight > .3 ? facing.yaw : Math.PI / 2)
        : rest + angleBetween(rest, facing.yaw) * facing.weight;
    }
    back += rowDepth + gap;
  });
  // Travellers crossing sideways use a lane in front of everything else, so they don't drive through it.
  const front = Math.max(0, ...row.filter(s => s.def.travel !== 'line').map(s => s.home.z + s.footprint.depth / 2));
  for (const subject of row) {
    if (!anchors.has(subject.def.id) && !subject.plan.interaction && !subject.interaction && subject.def.travel === 'line' && subject.plan.travel > .5 && Math.abs(Math.sin(subject.heading)) > .7)
      subject.home.z = Math.max(subject.home.z, front + subject.footprint.depth / 2 + .5);
  }
  stage.pathLength = Math.max(half + 4, 7);
  stage.circleRadius = Math.max(half + 1, 3.5);
}

const angleBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
