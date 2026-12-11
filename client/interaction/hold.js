import * as THREE from 'three';

const V = () => new THREE.Vector3();

// Shares of the holder's height: from the wrist to the palm, and how far round an object a hand closes.
const PALM = 0.025,
  CLOSE = 0.06;
// How one end of an object is held: the shaft leaves the fist by the thumb, leaning this much toward the knuckles;
// the hand is this share of its length up it, or higher if it would reach farther past the hand than this share of
// the holder's height.
const SWING = { lean: 0.8, handle: 0.3, reach: 0.33 };
// Held head down, it leaves the fist by the little finger, the hand at least this share of its length up
// it and the head this share of the holder's height below.
const DOWN = { handle: 0.1, reach: 0.5 };

// The mesh in the root's own frame, whatever its place and size are now.
function vertices(root) {
  const points = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const own = new THREE.Matrix4();
    for (let node = mesh; node !== root; node = node.parent) {
      node.updateMatrix();
      own.premultiply(node.matrix);
    }
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++)
      points.push(mesh.getVertexPosition(i, V()).applyMatrix4(own));
  });
  return points;
}
const boxOf = points => new THREE.Box3().setFromPoints(points);
const middle = points => points.reduce((sum, p) => sum.add(p), V()).divideScalar(points.length);
const axis = (k, sign) => V().setComponent(k, sign);

// How an object is swung, read from its mesh in its own frame: the shaft runs along its longest side from the
// slimmer end (the butt), and it works with what is farthest out from the shaft at the other end (the tip, on its
// `front`).
export function inferTool(root) {
  const points = vertices(root),
    box = boxOf(points),
    size = box.getSize(V()).toArray(),
    long = size.indexOf(Math.max(...size)),
    length = size[long],
    across = [0, 1, 2].filter(k => k !== long),
    low = box.min.getComponent(long),
    high = box.max.getComponent(long);
  const lowEnd = share => points.filter(p => p.getComponent(long) - low <= length * share),
    highEnd = share => points.filter(p => high - p.getComponent(long) <= length * share);
  const girth = part => {
    const s = boxOf(part).getSize(V());
    return Math.hypot(...across.map(k => s.getComponent(k)));
  };
  const upright = girth(lowEnd(0.25)) <= girth(highEnd(0.25)),
    [handle, head] = upright ? [lowEnd(0.45), highEnd(0.25)] : [highEnd(0.45), lowEnd(0.25)];
  const butt = boxOf(handle)
    .getCenter(V())
    .setComponent(long, upright ? low : high);
  const reach = front => Math.max(...head.map(p => p.clone().sub(butt).dot(front)));
  const front = across
    .flatMap(k => [axis(k, 1), axis(k, -1)])
    .reduce((best, way) => (reach(way) > reach(best) + 1e-6 ? way : best));
  const edge = head.filter(p => p.clone().sub(butt).dot(front) >= reach(front) - 0.003);
  return { shaft: axis(long, upright ? 1 : -1), front, butt, length, tip: middle(edge) };
}

// How an object held by one end lies on the ground: on its side, its shaft level along its own z and the flat of
// its head facing up. `turn` and then `shift` put it there in its own frame; `width` is how wide it lies across.
export function lyingPose(root) {
  const { shaft, front } = inferTool(root),
    side = shaft.clone().cross(front),
    turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(front, side, shaft).transpose()),
    box = boxOf(vertices(root).map(p => p.applyQuaternion(turn))),
    center = box.getCenter(V());
  return { turn, shift: V().set(-center.x, -box.min.y, -center.z), width: box.max.x - box.min.x };
}

// How an object is held as it stands: pointing `out` with what reaches farthest from its foot (a spout, its `tip`),
// and held by the side away from that (`back`, its points).
export function inferStanding(root) {
  const points = vertices(root),
    { min, max } = boxOf(points),
    foot = boxOf(points.filter(p => p.y - min.y <= (max.y - min.y) * 0.1)).getCenter(V());
  const reach = way => Math.max(...points.map(p => p.clone().sub(foot).dot(way)));
  const out = [axis(2, 1), axis(2, -1), axis(0, 1), axis(0, -1)].reduce((best, way) =>
    reach(way) > reach(best) + 0.005 ? way : best,
  );
  const far = reach(out),
    near = -reach(out.clone().negate()),
    along = p => p.clone().sub(foot).dot(out);
  const tip = middle(points.filter(p => along(p) >= far - 0.01));
  return { out, foot, points, along, near, depth: far - near, tip };
}

/*
 * How an object (a catalog model's pivot) goes in a hand, whatever the object, the person and their animation.
 *   how    'swing': by one end, to work with the other; 'down': the same, its head to the ground; 'upright': as it
 *          stands
 *   tip    a node on the object where it works
 *   onGround   its head is kept on the ground as the hand moves, so `local` is for this moment only (`ground`: the
 *          ground's height in the world)
 *   local(hand, frame, height, scale, ground)   the object's matrix in the hand bone's frame. `frame`: the hand's own axes
 *          (gripFrame in retarget.js); `height`: the holder's; `scale`: the object's, which is never the holder's.
 */
export function createGrip(item, how) {
  const swing = how !== 'upright',
    down = how === 'down',
    shape = swing ? inferTool(item) : inferStanding(item),
    tip = new THREE.Object3D();
  tip.position.copy(shape.tip);
  const [up, out] = swing ? [shape.shaft, shape.front] : [axis(1, 1), shape.out];
  const basis = (y, z) => new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z);
  const own = basis(up, out).transpose();
  // The point of the object that is in the palm.
  function held(height, scale, toGround) {
    if (swing) {
      const { handle, reach } = down ? DOWN : SWING,
        past = toGround ?? height * reach,
        along = THREE.MathUtils.clamp(shape.length - past / scale, shape.length * handle, shape.length * 0.8);
      return shape.butt.clone().addScaledVector(up, along);
    }
    const depth = Math.min((height * CLOSE) / scale, shape.depth / 2),
      at = shape.near + depth,
      back = shape.points.filter(p => shape.along(p) <= at + 1e-6),
      box = boxOf(back.length ? back : shape.points),
      point = box.getCenter(V());
    return point.addScaledVector(out, at - shape.along(point));
  }
  return {
    tip,
    onGround: down,
    local(hand, { thumb, fingers }, height, scale = 1, ground = null) {
      hand.updateWorldMatrix(true, false);
      const unit = 1 / hand.getWorldScale(V()).x, // a metre, in the hand's frame
        palm = fingers.clone().multiplyScalar(height * PALM),
        y = swing
          ? thumb
              .clone()
              .multiplyScalar(down ? -1 : 1)
              .addScaledVector(fingers, SWING.lean)
              .normalize()
          : thumb.clone();
      const past = down && ground !== null ? reachGround(hand, palm, y, ground, scale) : undefined,
        ahead = fingers.clone().projectOnPlane(y),
        z = (ahead.lengthSq() > 1e-4 ? ahead : thumb.clone().projectOnPlane(y)).normalize(),
        rotation = new THREE.Quaternion().setFromRotationMatrix(basis(y, z).multiply(own)),
        at = palm.sub(held(height, scale, past).multiplyScalar(scale).applyQuaternion(rotation)).multiplyScalar(unit);
      return new THREE.Matrix4().compose(at, rotation, V().setScalar(scale * unit));
    },
  };
  // How far past the palm the head meets the ground, along `y` (in the hand's frame), which turns as steep as it must for
  // the object to be long enough. Undefined while it is swung up.
  function reachGround(hand, palm, y, ground, scale) {
    const turn = hand.getWorldQuaternion(new THREE.Quaternion()),
      drop = hand.getWorldPosition(V()).add(palm.clone().applyQuaternion(turn)).y - ground,
      way = y.clone().applyQuaternion(turn);
    if (way.y > -0.3 || drop <= 0) return undefined;
    const steep = Math.min(1, drop / (shape.length * scale * (1 - DOWN.handle)));
    if (-way.y < steep) {
      way.y = 0;
      way.setLength(Math.sqrt(1 - steep * steep)).y = -steep;
      y.copy(way).applyQuaternion(turn.invert());
    }
    return drop / -way.y;
  }
}

// Puts a rig's copy of an object in a person's hand, where it stays as they move. `take(height,
// ground)` does it for how tall they are and where the ground is now.
export function holdInRig(tool, { hand, frame, how, scale = 1 }) {
  if (!hand) throw new Error('The character needs a supported hand bone.');
  tool.addInstance();
  const item = tool.instances[0].pivot;
  item.removeFromParent();
  item.position.set(0, 0, 0);
  item.quaternion.identity();
  item.scale.setScalar(1);
  const grip = createGrip(item, how);
  item.add(grip.tip);
  hand.add(item);
  const take = (height, ground) => {
    grip.local(hand, frame, height, scale, ground).decompose(item.position, item.quaternion, item.scale);
    item.updateWorldMatrix(false, true);
  };
  return { tool: item, tip: grip.tip, onGround: grip.onGround, take };
}
