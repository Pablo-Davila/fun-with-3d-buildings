import { crownExtent, crownProfile, species } from 'threejs-trees';

/*
 * The ground plants keep off so the camera sees the cast (place.js). view: where the shot stands (local x, y,
 * z); extent: how far the cast reaches from the origin; top: how high (local y).
 *
 * Trunks are thin but crowns spread (an oak's reaches 7–8 m), so each plant keeps off by its crown's reach at
 * the height the line of sight passes. Low shots pass under the crowns.
 */

// threejs-trees widens a crown's profile by up to 1 + ENVELOPE × its irregularity, and puts leaves up to
// LEAF_REACH leaf sizes past its twigs.
const ENVELOPE = 0.78,
  LEAF_REACH = 1;
// Crown reach is tabled every STEP metres of height, up to the tallest plant.
const STEP = 0.5;
const tables = new Map();

/*
 * How far (metres from the trunk's axis) a plant's crown reaches at or below `height` metres above its base,
 * at any size it grows. 0 below the crown, and for rocks or no name.
 */
export function crownReach(name, height) {
  const params = species[name];
  if (!params || !(height > 0)) return 0;
  let table = tables.get(name);
  if (!table) {
    const [least, largest] = params.scaleRange ?? [1, 1];
    const scales = [0, 0.25, 0.5, 0.75, 1].map(k => least + (largest - least) * k);
    // Palms, bamboo, reeds and cacti spread their leaves round the top of the stem instead.
    const crowned = params.kind === 'colonization';
    const leaf = params.leafSize ?? 0;
    const { bottom, height: span } = crowned
      ? crownExtent(params)
      : { bottom: Math.max(0, params.height - leaf), height: Math.min(params.height, leaf) };
    const widest =
      (crowned ? params.crownRadius * (1 + ENVELOPE * (params.crownIrregularity ?? 0)) : 0) + LEAF_REACH * leaf;
    table = [];
    let most = 0;
    for (let y = 0; y <= params.height * largest + STEP; y += STEP) {
      // The crown's profile at each size (a smaller copy's starts lower).
      for (const scale of scales)
        for (let k = 0; k <= 4; k++) {
          const t = ((y - (STEP * k) / 4) / scale - bottom) / span;
          if (t >= 0 && t <= 1)
            most = Math.max(most, scale * widest * (crowned ? crownProfile(params.crownShape, t) : 1));
        }
      table.push(most);
    }
    tables.set(name, table);
  }
  return table[Math.min(table.length - 1, Math.ceil(height / STEP))];
}

/*
 * How far (x, z) is outside the view of the cast, for the plant `name` whose base is at `ground`: its
 * distance from the line between the cast and the camera, less the cast's reach and its crown's. Negative
 * inside.
 */
export function fromView(name, x, z, ground, { view, extent, top }) {
  const length = Math.hypot(view.x, view.z);
  const t = length > 0 ? Math.min(1, Math.max(0, (x * view.x + z * view.z) / (length * length))) : 0;
  const distance = Math.hypot(x - t * view.x, z - t * view.z);
  // The line of sight's highest point within a crown's reach either way counts.
  const spread = length > 0 ? crownReach(name, Infinity) / length : 1;
  const height = top + (view.y - top) * (view.y > top ? Math.min(1, t + spread) : Math.max(0, t - spread)) - ground;
  return distance - extent - crownReach(name, height);
}

/*
 * How far (x, z) is outside the ground a following shot sweeps: the view carried along the followed
 * traveller's lane (`sweep`: its middle relative to the subject, heading dx, dz, and `length` each way).
 * Infinity with no sweep.
 */
export function fromSweep(name, x, z, ground, { sweep, view, extent }) {
  if (!sweep) return Infinity;
  const margin = extent + crownReach(name, view.y - ground);
  const qx = x - sweep.x,
    qz = z - sweep.z,
    L = sweep.length,
    det = view.x * sweep.dz - view.z * sweep.dx;
  if (Math.abs(det) > 1e-6) {
    const along = (qx * sweep.dz - qz * sweep.dx) / det,
      across = (view.x * qz - view.z * qx) / det;
    if (along >= 0 && along <= 1 && Math.abs(across) <= L) return -margin;
  }
  const [ax, az, bx, bz] = [-L * sweep.dx, -L * sweep.dz, L * sweep.dx, L * sweep.dz];
  return (
    Math.min(
      toSegment(qx, qz, ax, az, bx, bz),
      toSegment(qx, qz, ax + view.x, az + view.z, bx + view.x, bz + view.z),
      toSegment(qx, qz, ax, az, ax + view.x, az + view.z),
      toSegment(qx, qz, bx, bz, bx + view.x, bz + view.z),
    ) - margin
  );
}

function toSegment(x, z, ax, az, bx, bz) {
  const ex = bx - ax,
    ez = bz - az,
    length = ex * ex + ez * ez;
  const t = length > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / length)) : 0;
  return Math.hypot(x - ax - t * ex, z - az - t * ez);
}
