import * as THREE from 'three/webgpu';
import { TerrainGenerator } from 'three/addons/generators/TerrainGenerator.js';

/*
 * The land outdoors: one eroded mountain range (three.js TerrainGenerator), baked
 * once, that every outdoor scene sits in. The answers choose where in it the stage
 * lies (a valley floor, a hillside or a summit) and how much of its relief shows:
 * the hills answer near the stage, the mountains answer far off. Around the stage the
 * land is held level, so the cast and background models stand flat.
 */
const FLAT = 24;              // metres round the stage kept level
export const RADIUS = 1500;   // the land reaches almost to the horizon
const FIELD = { seed: 1, size: 4000, segments: 640, frequency: .0015, heightScale: 380, erosion: .7, valleyBias: 1.2 };
const RISE = [FLAT, FLAT + 80];  // over these metres the land rises out of the level stage...
const FAR = [150, 700];          // ...and over these the near relief gives way to the far
const SEARCH = 500, SEARCH_STEP = 20;  // where stage spots are looked for, round the range's middle
const SNOW_ALTITUDE = .62;      // share of the range's height above which peaks are snowy
const smooth = THREE.MathUtils.smoothstep;

let field = null;
function bake() {
  if (field) return field;
  field = new TerrainGenerator(FIELD);
  field.build();
  field.dispose();  // only the baked heights are kept
  field.material.dispose();
  field.span = field.maxY - field.minY;
  field.spots = findSpots(field);
  return field;
}

/*
 * The level spot in the range that best fits each answer: a valley floor is low and
 * enclosed, a summit high with the land falling away all round, a hillside half-way up
 * with ground rising on one side and falling on the other.
 */
function findSpots(f) {
  const best = {}, around = 12;
  const offer = (lie, score, spot) => { if (!best[lie] || score > best[lie].score) best[lie] = { ...spot, score }; };
  for (let x = -SEARCH; x <= SEARCH; x += SEARCH_STEP) {
    for (let z = -SEARCH; z <= SEARCH; z += SEARCH_STEP) {
      const h = f.sampleHeight(x, z), altitude = (h - f.minY) / f.span;
      // How steep the ground is just beyond the stage (0 = level) and the ground round about relative to here.
      let rough = 0, wide = 0, rise = 0, far = 0, lowest = Infinity, highest = -Infinity;
      for (let i = 0; i < around; i++) {
        const a = i / around * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
        const at = r => f.sampleHeight(x + s * r, z + c * r) - h;
        rough += Math.abs(at(RISE[1])) / RISE[1] / around;
        wide += Math.abs(at(200)) / 200 / around;
        const d = at(150) / f.span;
        rise += d / around; lowest = Math.min(lowest, d); highest = Math.max(highest, d);
        far += at(600) / f.span / around;
      }
      const spot = { x, z, h };
      // A valley floor is wide, with the mountains standing well back.
      offer('valley', 2 * far - 2 * altitude - 2 * wide - rough, spot);
      offer('summit', -2 * rise + altitude - .5 * rough, spot);
      offer('slope', 2 * Math.min(highest, -lowest) - Math.abs(altitude - .45) - .3 * rough, spot);
    }
  }
  return best;
}

export function createLand() {
  const f = bake();
  const shown = { lie: null, spot: null, near: 0, far: 0 };
  const relief = (x, z, spot) => f.sampleHeight(x + spot.x, z + spot.z) - spot.h;
  // How much of the relief shows at a distance r: none on the stage, the near
  // answer close by, the far one beyond.
  const shares = r => { const rise = smooth(r, RISE[0], RISE[1]), far = smooth(r, FAR[0], FAR[1]); return [rise * (1 - far), rise * far]; };
  return {
    field: f,
    radius: RADIUS,
    // The spot each answer puts the stage at.
    spot: lie => f.spots[lie] ?? f.spots.valley,
    // Height in metres at (x, z) with the stage at `spot` and the near and far relief scaled.
    elevation(x, z, { spot, near, far }) {
      if (!spot || (!near && !far)) return 0;
      const r = Math.hypot(x, z);
      if (r < RISE[0]) return 0;
      const [n, d] = shares(r);
      return relief(x, z, spot) * (n * near + d * far);
    },
    // Each point's relief, split into its near and far shares, for a mesh to raise by weights.
    shapes(positions, spot) {
      const count = positions.length / 3, near = new Float32Array(count), far = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const x = positions[i * 3], z = positions[i * 3 + 2], [n, d] = shares(Math.hypot(x, z));
        if (!n && !d) continue;
        const height = relief(x, z, spot);
        near[i] = height * n;
        far[i] = height * d;
      }
      return { near, far };
    },
    // Height above the stage where peaks turn snowy, for the given far relief.
    snowline: (spot, far) => Math.max(40, (f.minY + SNOW_ALTITUDE * f.span - spot.h) * Math.max(far, .05)),
    shown,
  };
}

// A ground disc of rings that widen with distance: fine near the stage, coarse far away.
export function discGeometry() {
  const rings = [0];
  for (let r = 2; r < RADIUS; r *= 1.05) rings.push(r);
  rings.push(RADIUS);
  const segments = 256, positions = [], index = [];
  for (let i = 0; i < rings.length; i++) {
    for (let j = 0; j < (i ? segments : 1); j++) {
      const a = j / segments * Math.PI * 2;
      positions.push(rings[i] * Math.cos(a), 0, rings[i] * Math.sin(a));
    }
  }
  const at = (i, j) => i ? 1 + (i - 1) * segments + (j % segments) : 0;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      if (!i) { index.push(0, at(1, j + 1), at(1, j)); continue; }
      index.push(at(i, j), at(i + 1, j + 1), at(i + 1, j), at(i, j), at(i, j + 1), at(i + 1, j + 1));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
