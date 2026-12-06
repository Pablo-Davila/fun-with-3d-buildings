import { crownExtent, crownProfile, species } from 'threejs-trees';

/*
 * The ground the land's plants keep off so the camera sees the cast (place.js). The stage
 * hands over the view: where the shot stands (`view`, local x, y, z), how far the cast
 * reaches from the origin (`extent`) and how high it stands (`top`, local y). A plant may not
 * grow where its trunk or its crown would stand between the camera and the cast.
 *
 * A trunk is thin, but a crown spreads: an oak's reaches 7 m (8.4 m at its largest scale), so
 * a clearing measured from trunks alone still leaves leaves hanging over a raised camera's
 * line of sight, and a high shot could stand inside a crown. So each plant keeps off by its
 * own crown's reach at the heights the line of sight passes near it (low shots pass under
 * the crowns and keep the clearing they had).
 */

// threejs-trees grows a crown inside its profile widened by up to 1 + ENVELOPE × its
// irregularity (the sum of its envelope's three waves at their largest) and puts leaves up
// to LEAF_REACH leaf sizes past its twigs.
const ENVELOPE = .78, LEAF_REACH = 1;
// Crown reach is tabled every STEP metres of height, up to the tallest plant.
const STEP = .5;
const tables = new Map();

/**
 * How far (metres, from the trunk's axis) a plant's crown reaches at or below `height`
 * metres above its base, on a copy of any size it grows at. 0 below the crown and for
 * plants threejs-trees doesn't grow from a description (rocks), or no name.
 */
export function crownReach(name, height) {
  const params = species[name];
  if (!params || !(height > 0)) return 0;
  let table = tables.get(name);
  if (!table) {
    const [least, largest] = params.scaleRange ?? [1, 1];
    const scales = [0, .25, .5, .75, 1].map(k => least + (largest - least) * k);
    // Plants that are not grown as a branching crown (palms, bamboo, reeds, cacti) spread
    // their leaves round the top of their stem: a band a leaf wide, from a leaf's length below the top.
    const crowned = params.kind === 'colonization';
    const leaf = params.leafSize ?? 0;
    const { bottom, height: span } = crowned ? crownExtent(params) : { bottom: Math.max(0, params.height - leaf), height: Math.min(params.height, leaf) };
    const widest = (crowned ? params.crownRadius * (1 + ENVELOPE * (params.crownIrregularity ?? 0)) : 0) + LEAF_REACH * leaf;
    table = [];
    let most = 0;
    for (let y = 0; y <= params.height * largest + STEP; y += STEP) {
      // The crown's profile at height y on copies of each size (a smaller copy's crown starts
      // lower), sampled across the step below it.
      for (const scale of scales) for (let k = 0; k <= 4; k++) {
        const t = ((y - STEP * k / 4) / scale - bottom) / span;
        if (t >= 0 && t <= 1) most = Math.max(most, scale * widest * (crowned ? crownProfile(params.crownShape, t) : 1));
      }
      table.push(most);
    }
    tables.set(name, table);
  }
  return table[Math.min(table.length - 1, Math.ceil(height / STEP))];
}

/**
 * How far (x, z) is outside the view of the cast for the plant `name` whose base stands at
 * `ground` (local y): its distance from the ground between the cast (the origin) and the
 * shot's spot, less the cast's reach and the plant's crown reach at the height the line of
 * sight has there. Negative inside.
 */
export function fromView(name, x, z, ground, { view, extent, top }) {
  const length = Math.hypot(view.x, view.z);
  const t = length > 0 ? Math.min(1, Math.max(0, (x * view.x + z * view.z) / (length * length))) : 0;
  const distance = Math.hypot(x - t * view.x, z - t * view.z);
  // The line of sight runs from the cast's top to the camera. A crown spreads round its trunk,
  // so the line's highest point within a crown's reach either way along it counts.
  const spread = length > 0 ? crownReach(name, Infinity) / length : 1;
  const height = top + (view.y - top) * (view.y > top ? Math.min(1, t + spread) : Math.max(0, t - spread)) - ground;
  return distance - extent - crownReach(name, height);
}

/**
 * How far (x, z) is outside the ground a following shot sweeps: the view carried along the
 * followed traveller's lane (`sweep`: its middle relative to the followed subject, its
 * heading dx, dz and `length` each way), as wide as the cast reaches and the plant's crown
 * reaches at the camera's height. Infinity with no sweep.
 */
export function fromSweep(name, x, z, ground, { sweep, view, extent }) {
  if (!sweep) return Infinity;
  const margin = extent + crownReach(name, view.y - ground);
  const qx = x - sweep.x, qz = z - sweep.z, L = sweep.length, det = view.x * sweep.dz - view.z * sweep.dx;
  if (Math.abs(det) > 1e-6) {
    const along = (qx * sweep.dz - qz * sweep.dx) / det, across = (view.x * qz - view.z * qx) / det;
    if (along >= 0 && along <= 1 && Math.abs(across) <= L) return -margin;
  }
  const [ax, az, bx, bz] = [-L * sweep.dx, -L * sweep.dz, L * sweep.dx, L * sweep.dz];
  return Math.min(toSegment(qx, qz, ax, az, bx, bz), toSegment(qx, qz, ax + view.x, az + view.z, bx + view.x, bz + view.z),
    toSegment(qx, qz, ax, az, ax + view.x, az + view.z), toSegment(qx, qz, bx, bz, bx + view.x, bz + view.z)) - margin;
}

function toSegment(x, z, ax, az, bx, bz) {
  const ex = bx - ax, ez = bz - az, length = ex * ex + ez * ez;
  const t = length > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / length)) : 0;
  return Math.hypot(x - ax - t * ex, z - az - t * ez);
}
