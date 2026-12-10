import * as THREE from 'three';
import { byId } from '../../shared/catalog/index.js';
import { Subject } from '../stage/subject.js';
import { describeRig, describeSubject, retarget, RIGS } from '../stage/retarget.js';

// Only the strike itself should touch: the tool withdraws on either side of it, and penetration is checked
// over the whole cycle.
export const placementPasses = metrics =>
  metrics.feasible && metrics.strikeError <= 0.05 && metrics.maxCycleTipPenetration <= 0.03;

const UP = new THREE.Vector3(0, 1, 0);
// Where a tool is held: this share of its length up the handle, or higher if it would reach farther past the hand
// than this share of the actor's height.
const GRIP = { handle: 0.3, reach: 0.33 };
// Finds bark by leaving out foliage (named Green or DarkGreen): birch bark is White and Black, not Wood.
const solidMaterial = (mesh, index = 0) =>
  !/green|leav|leaf|foliage/i.test((Array.isArray(mesh.material) ? mesh.material[index] : mesh.material)?.name ?? '');
// Authored once for the prepared summer oak, in metres. This is intentionally
// independent of the automatic trunk estimate and animation-based fit.
export const MANUAL_STAND = new THREE.Vector3(-1.1, 0, -0.45);

function vertices(root) {
  root.updateWorldMatrix(true, true);
  const points = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++)
      points.push(mesh.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld));
  });
  return points;
}

// Cuts the triangles with a horizontal plane: sparse trees may have no vertices at that height.
function trunkSection(root, height) {
  root.updateWorldMatrix(true, true);
  const points = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const g = mesh.geometry,
      count = g.index?.count ?? g.attributes.position.count;
    const point = i =>
      mesh.getVertexPosition(g.index ? g.index.getX(i) : i, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    for (let i = 0; i < count; i += 3) {
      const material = g.groups.find(group => i >= group.start && i < group.start + group.count)?.materialIndex ?? 0;
      if (!solidMaterial(mesh, material)) continue;
      const triangle = [point(i), point(i + 1), point(i + 2)];
      for (let j = 0; j < 3; j++) {
        const a = triangle[j],
          b = triangle[(j + 1) % 3];
        if (a.y < height === b.y < height || Math.abs(a.y - b.y) < 1e-10) continue;
        points.push(a.clone().lerp(b, (height - a.y) / (b.y - a.y)));
      }
    }
  });
  if (!points.length) throw new Error('No mesh cross-section at the requested trunk height.');
  const box = new THREE.Box3().setFromPoints(points),
    center = box.getCenter(new THREE.Vector3());
  const radius = Math.max(...points.map(p => Math.hypot(p.x - center.x, p.z - center.z)));
  return { center, radius, points };
}

export function inferTrunk(root) {
  const box = new THREE.Box3().setFromObject(root, true);
  const section = trunkSection(root, box.min.y + (box.max.y - box.min.y) * 0.14);
  return { ...section, bottom: box.min.y, height: box.max.y - box.min.y };
}

// How an object is swung, read from its mesh in its own frame: the shaft runs along its longest side from the
// slimmer end (the butt), and it strikes with what is farthest out from the shaft at the other end (the tip, on
// its `front`).
export function inferTool(root) {
  const points = vertices(root),
    box = new THREE.Box3().setFromPoints(points),
    size = box.getSize(new THREE.Vector3()).toArray(),
    long = size.indexOf(Math.max(...size)),
    length = size[long],
    across = [0, 1, 2].filter(axis => axis !== long),
    low = box.min.getComponent(long),
    high = box.max.getComponent(long);
  const axis = (k, sign) => new THREE.Vector3().setComponent(k, sign);
  const lowEnd = share => points.filter(p => p.getComponent(long) - low <= length * share),
    highEnd = share => points.filter(p => high - p.getComponent(long) <= length * share);
  const boxOf = part => new THREE.Box3().setFromPoints(part);
  const girth = part => {
    const s = boxOf(part).getSize(new THREE.Vector3());
    return Math.hypot(...across.map(k => s.getComponent(k)));
  };
  const upright = girth(lowEnd(0.25)) <= girth(highEnd(0.25)),
    [handle, head] = upright ? [lowEnd(0.45), highEnd(0.25)] : [highEnd(0.45), lowEnd(0.25)];
  const butt = boxOf(handle)
    .getCenter(new THREE.Vector3())
    .setComponent(long, upright ? low : high);
  const reach = front => Math.max(...head.map(p => p.clone().sub(butt).dot(front)));
  const front = across
    .flatMap(k => [axis(k, 1), axis(k, -1)])
    .reduce((best, way) => (reach(way) > reach(best) + 1e-6 ? way : best));
  const edge = head.filter(p => p.clone().sub(butt).dot(front) >= reach(front) - 0.003);
  const tip = edge.reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(edge.length);
  return { shaft: axis(long, upright ? 1 : -1), front, butt, length, tip };
}

// Puts a tool in the right hand, which swings it alone: its shaft along the line between the hands, its front
// forward. It keeps its own size whatever the actor's (`hold`), so a long one is held nearer its middle.
function attachTool(instance, tool, height, duration, rig, scale) {
  instance.mixer.setTime(duration * 0.27);
  instance.model.updateWorldMatrix(true, true);
  const hand = instance.model.getObjectByName(RIGS[rig]?.rightHand);
  const other = instance.model.getObjectByName(RIGS[rig]?.leftHand);
  if (!hand || !other) throw new Error('The character needs a supported pair of hand bones.');
  tool.addInstance();
  const item = tool.instances[0].pivot;
  item.removeFromParent();
  item.position.set(0, 0, 0);
  item.quaternion.identity();
  item.scale.setScalar(1);
  const { shaft, front, butt, length, tip: edge } = inferTool(item);
  item.scale.setScalar(scale);
  const tip = new THREE.Object3D();
  tip.position.copy(edge);
  item.add(tip);
  const frame = (y, z) => new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z);
  const y = hand.getWorldPosition(new THREE.Vector3()).sub(other.getWorldPosition(new THREE.Vector3())).normalize();
  const z = new THREE.Vector3(0, 0, 1).projectOnPlane(y).normalize();
  const turn = new THREE.Quaternion().setFromRotationMatrix(frame(y, z).multiply(frame(shaft, front).transpose()));
  const grip = new THREE.Group();
  grip.quaternion.copy(hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn));
  grip.add(item);
  const own = 1 / hand.getWorldScale(new THREE.Vector3()).x;
  const hold = actorScale => {
    const along = Math.max(length * GRIP.handle, length - (height * actorScale * GRIP.reach) / scale);
    grip.scale.setScalar(own / actorScale);
    item.position.copy(butt).addScaledVector(shaft, along).multiplyScalar(-scale);
  };
  hold(1);
  hand.add(grip);
  return { grip, tool: item, tip, hold };
}

export function createContactRig(
  { farmer: f, tree: t, tool: a, animations: u },
  { actorId = 'farmer', targetId = 'oak_tree', toolId, toolScale = 1, form = 'summer' },
) {
  const actorDef = byId.get(actorId),
    targetDef = byId.get(targetId),
    toolDef = byId.get(toolId);
  if (!actorDef?.actions || !RIGS[actorDef.rig])
    throw new Error('The pilot supports rigged Quaternius and Mixamo humanoids.');
  if (!toolDef) throw new Error('This action needs a tool from the catalog.');
  const clip = retarget(
    u.animations.find(a => a.name === 'TreeChopping_Loop'),
    describeRig(u, 'ue', 'A_TPose'),
    describeSubject(f, actorDef),
  );
  clip.name = 'chop';
  const farmer = new Subject(actorDef, f, [clip]);
  const tree = new Subject(targetDef, t, [], form);
  const tool = new Subject(toolDef, a);
  farmer.addInstance();
  tree.addInstance();
  const actor = farmer.instances[0],
    target = tree.instances[0].pivot;
  actor.actions.chop.setEffectiveWeight(1);
  const held = attachTool(actor, tool, farmer.size.y, clip.duration, actorDef.rig, toolScale);
  const root = new THREE.Group();
  root.add(farmer.root, tree.root);
  const rig = { root, farmer, tree, actor, target, actorId, targetId, ...held, duration: clip.duration };
  rig.pose = time => {
    actor.mixer.setTime(time % clip.duration);
    root.updateMatrixWorld(true);
  };
  rig.pose(0);
  rig.dispose = () => {
    held.grip.removeFromParent();
    farmer.dispose();
    tree.dispose();
    tool.dispose();
  };
  return rig;
}

// Samples the retargeted clip with the tool attached, in the actor's frame. The strike is its greatest
// forward reach on a downswing.
export function sampleSwing(rig, samples = 120) {
  const pivot = rig.actor.pivot,
    saved = { p: pivot.position.clone(), q: pivot.quaternion.clone() };
  pivot.position.set(0, 0, 0);
  pivot.quaternion.identity();
  const result = [];
  for (let i = 0; i < samples; i++) {
    const time = (rig.duration * i) / samples;
    rig.pose(time);
    result.push({
      time,
      tip: rig.tip.getWorldPosition(new THREE.Vector3()),
      feet: ['leftFoot', 'rightFoot'].map(side =>
        rig.actor.model.getObjectByName(RIGS[rig.farmer.def.rig][side]).getWorldPosition(new THREE.Vector3()),
      ),
    });
  }
  pivot.position.copy(saved.p);
  pivot.quaternion.copy(saved.q);
  rig.pose(0);
  return result;
}

export function findStrike(swing, actorHeight) {
  const candidates = swing.filter(
    (s, i) =>
      i > 0 && s.tip.y < swing[i - 1].tip.y && s.tip.y > actorHeight * 0.25 && s.tip.y < actorHeight && s.tip.z > 0.1,
  );
  if (!candidates.length) throw new Error('No forward downswing found in the reachable trunk band.');
  return candidates.reduce((best, s) => (s.tip.z > best.tip.z ? s : best));
}

function surfaceContact(target, trunk, height, normal) {
  const origin = trunk.center.clone();
  origin.y = height;
  const reach = trunk.height * 3;
  origin.addScaledVector(normal, reach);
  const ray = new THREE.Raycaster(origin, normal.clone().negate(), 0, reach * 2);
  const hits = ray.intersectObject(target, true);
  return hits.find(hit => solidMaterial(hit.object, hit.face.materialIndex))?.point ?? null;
}

export function placeContactRig(
  rig,
  method,
  {
    treeScale = 1,
    actorScale = 1,
    treeYaw = 0,
    approach = treeYaw + Math.PI / 2,
    treeX = 0,
    treeZ = 0,
    obstacles = [],
  } = {},
) {
  if (![treeScale, actorScale, treeYaw, treeX, treeZ].every(Number.isFinite) || !(treeScale > 0 && actorScale > 0))
    throw new Error('Transforms must be finite and scales positive.');
  rig.target.position.set(treeX, 0, treeZ);
  rig.target.rotation.y = treeYaw;
  rig.target.scale.setScalar(treeScale);
  rig.actor.pivot.scale.setScalar(actorScale);
  rig.hold(actorScale);
  rig.root.updateMatrixWorld(true);
  const trunk = inferTrunk(rig.target),
    swing = sampleSwing(rig);
  const strike = findStrike(swing, rig.farmer.size.y * actorScale);
  // First the side of someone who comes facing `approach`.
  let normal = new THREE.Vector3(0, 0, -1).applyAxisAngle(UP, approach);
  let yaw = Math.atan2(-normal.x, -normal.z);
  let contact = surfaceContact(rig.target, trunk, strike.tip.y, normal);
  if (!contact && method !== 'fit') throw new Error('The swing height has no reachable wood surface.');
  let standing;
  if (method === 'default') {
    const width = rig.farmer.size.y * 0.35 * actorScale;
    const treeWidth = rig.tree.size.x * treeScale;
    const gap = 0.6 + 0.3 * Math.max(Math.min(width, 3), Math.min(treeWidth, 3));
    standing = new THREE.Vector3(treeX, 0, treeZ).addScaledVector(normal, (width + treeWidth) / 2 + gap);
  } else if (method === 'manual') {
    standing = MANUAL_STAND.clone().applyMatrix4(rig.target.matrixWorld);
    standing.y = 0;
  } else if (method === 'fit') {
    const bodyRadius = rig.farmer.size.y * 0.175 * actorScale;
    // Search alternate standing sides when the preferred side is blocked.
    // This checks the final stance only; it is not a walking-path planner.
    const candidates = [
      0,
      Math.PI / 4,
      -Math.PI / 4,
      Math.PI / 2,
      -Math.PI / 2,
      Math.PI * 0.75,
      -Math.PI * 0.75,
      Math.PI,
    ]
      .map(turn => {
        const n = normal.clone().applyAxisAngle(UP, turn),
          y = Math.atan2(-n.x, -n.z);
        const c = surfaceContact(rig.target, trunk, strike.tip.y, n);
        if (!c) return null;
        const p = c.clone().sub(strike.tip.clone().applyAxisAngle(UP, y));
        p.y = 0;
        const clearance = Math.hypot(p.x - trunk.center.x, p.z - trunk.center.z) - trunk.radius - bodyRadius;
        const collision = stanceCollision(p, bodyRadius, rig.farmer.size.y * actorScale, obstacles);
        return { p, y, c, n, valid: clearance >= 0.04 && !collision };
      })
      .filter(Boolean);
    const selected = candidates.find(c => c.valid) ?? candidates[0];
    if (!selected) throw new Error('No wood surface was reachable from any standing side.');
    standing = selected.p;
    yaw = selected.y;
    contact = selected.c;
    normal = selected.n;
  } else throw new Error('Unknown placement method: ' + method);
  rig.actor.pivot.position.copy(standing);
  rig.actor.pivot.rotation.set(0, yaw, 0);
  rig.pose(strike.time);
  const bodyRadius = rig.farmer.size.y * 0.175 * actorScale;
  const clearance = Math.hypot(standing.x - trunk.center.x, standing.z - trunk.center.z) - trunk.radius - bodyRadius;
  const collision = stanceCollision(standing, bodyRadius, rig.farmer.size.y * actorScale, obstacles);
  return {
    method,
    trunk,
    swing,
    strike,
    contact,
    standing,
    yaw,
    clearance,
    collision,
    feasible: clearance >= 0.04 && !collision,
  };
}

function stanceCollision(standing, radius, height, obstacles) {
  return obstacles.some(
    ({ min, max }) =>
      max[1] > standing.y &&
      min[1] < standing.y + height &&
      Math.hypot(
        standing.x - Math.max(min[0], Math.min(max[0], standing.x)),
        standing.z - Math.max(min[2], Math.min(max[2], standing.z)),
      ) <
        radius + 0.04,
  );
}

// Measured on the drawn mesh, not the cylinder the fit uses for clearance.
export function contactMetrics(rig, placement) {
  const { strike, contact, trunk } = placement;
  rig.pose(strike.time);
  const strikeError = rig.tip.getWorldPosition(new THREE.Vector3()).distanceTo(contact);
  const band = [0.0, -0.04, 0.04].map(offset => {
    rig.pose((strike.time + offset + rig.duration) % rig.duration);
    const tip = rig.tip.getWorldPosition(new THREE.Vector3());
    const normal = tip.clone().sub(trunk.center);
    normal.y = 0;
    normal.normalize();
    const surface = surfaceContact(rig.target, trunk, tip.y, normal);
    return surface
      ? {
          error: tip.distanceTo(surface),
          penetration: Math.max(
            0,
            surface.distanceTo(new THREE.Vector3(trunk.center.x, tip.y, trunk.center.z)) -
              Math.hypot(tip.x - trunk.center.x, tip.z - trunk.center.z),
          ),
        }
      : null;
  });
  let maxCycleTipPenetration = 0;
  for (let i = 0; i < 120; i++) {
    rig.pose((rig.duration * i) / 120);
    const tip = rig.tip.getWorldPosition(new THREE.Vector3());
    // A radial depth proxy is meaningful in the lower trunk, before branching.
    if (tip.y < trunk.bottom || tip.y > trunk.bottom + trunk.height * 0.25) continue;
    const normal = tip.clone().sub(trunk.center);
    normal.y = 0;
    normal.normalize();
    const surface = surfaceContact(rig.target, trunk, tip.y, normal);
    if (surface)
      maxCycleTipPenetration = Math.max(
        maxCycleTipPenetration,
        Math.max(
          0,
          Math.hypot(surface.x - trunk.center.x, surface.z - trunk.center.z) -
            Math.hypot(tip.x - trunk.center.x, tip.z - trunk.center.z),
        ),
      );
  }
  rig.pose(strike.time);
  return {
    strikeError,
    windowRms: band.every(Boolean) ? Math.sqrt(band.reduce((sum, s) => sum + s.error ** 2, 0) / band.length) : null,
    maxTipPenetration: band.every(Boolean) ? Math.max(...band.map(s => s.penetration)) : null,
    maxCycleTipPenetration,
    bodyClearance: placement.clearance,
    obstacleCollision: placement.collision,
    feasible: placement.feasible,
    strikeTime: strike.time,
  };
}
