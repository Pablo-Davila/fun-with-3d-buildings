// Converts a Gaussian splat PLY (as exported by Nerfstudio, gsplat or the original 3DGS code)
// into a compact .spz (gzip, version 2) that three.js's SPZLoader reads, placed for the stage:
// metres, y up, the origin on the floor where the cast stands. Splats that are nearly clear,
// outside the crop box or larger than `largest` (floaters) are dropped, and colour keeps only
// its base term (no view-dependent spherical harmonics), so a 700 MB capture fits in tens of MB.
//
// place: {
//   x, y: where the stage's x (across) and y (up) axes point in the capture's own coordinates
//     (z follows, x × y, so the capture is never mirrored);
//   origin: the capture point that becomes the stage's origin (on the floor);
//   scale: metres per capture unit;
//   crop: { min: [x, y, z], max: [x, y, z] } in stage metres;
//   opacity: the least opacity kept (0–1); largest: the largest splat kept, in metres.
// }
import { gzipSync } from 'node:zlib';
import { Matrix4, Quaternion, Vector3 } from 'three';

const MAGIC = 0x5053474e,
  VERSION = 2,
  FRACTIONAL_BITS = 12;

function readPly(buffer) {
  const end = buffer.indexOf('end_header\n');
  if (end < 0) throw Error('Not a PLY file');
  const header = buffer.subarray(0, end).toString();
  if (!header.includes('format binary_little_endian')) throw Error('Only binary little-endian PLY splats are read');
  const count = Number(header.match(/element vertex (\d+)/)?.[1]);
  const names = [...header.matchAll(/property (\w+) (\w+)/g)].map(([, type, name]) => {
    if (type !== 'float') throw Error(`PLY property ${name} is ${type}; only float splats are read`);
    return name;
  });
  const start = end + 'end_header\n'.length;
  const data = new Float32Array(
    buffer.buffer.slice(buffer.byteOffset + start, buffer.byteOffset + start + count * names.length * 4),
  );
  const at = Object.fromEntries(names.map((name, i) => [name, i]));
  for (const name of ['x', 'y', 'z', 'opacity', 'f_dc_0', 'scale_0', 'rot_0'])
    if (!(name in at)) throw Error(`PLY splat has no ${name}`);
  return { count, stride: names.length, data, at };
}

const sigmoid = x => 1 / (1 + Math.exp(-x));
const byte = v => Math.max(0, Math.min(255, Math.round(v)));

export function splatToSpz(buffer, place) {
  const { count, stride, data, at } = readPly(buffer);
  const x = new Vector3(...place.x).normalize(),
    y = new Vector3(...place.y).normalize();
  y.sub(x.clone().multiplyScalar(y.dot(x))).normalize();
  const z = new Vector3().crossVectors(x, y);
  // Stage from capture: rows are the stage axes in capture coordinates.
  const turn = new Matrix4().set(x.x, x.y, x.z, 0, y.x, y.y, y.z, 0, z.x, z.y, z.z, 0, 0, 0, 0, 1);
  const turnQ = new Quaternion().setFromRotationMatrix(turn);
  const origin = new Vector3(...place.origin),
    scale = place.scale,
    logScale = Math.log(scale);
  const { min, max } = place.crop,
    least = place.opacity ?? 0.3,
    largest = Math.log(place.largest ?? Infinity);

  const kept = [],
    p = new Vector3();
  for (let i = 0; i < count; i++) {
    const o = i * stride;
    if (sigmoid(data[o + at.opacity]) < least) continue;
    if (Math.max(data[o + at.scale_0], data[o + at.scale_1], data[o + at.scale_2]) + logScale > largest) continue;
    p.set(data[o + at.x], data[o + at.y], data[o + at.z])
      .sub(origin)
      .applyMatrix4(turn)
      .multiplyScalar(scale);
    if (p.x < min[0] || p.y < min[1] || p.z < min[2] || p.x > max[0] || p.y > max[1] || p.z > max[2]) continue;
    kept.push(i, p.x, p.y, p.z);
  }
  const n = kept.length / 4;
  const out = Buffer.alloc(16 + n * (9 + 1 + 3 + 3 + 3));
  out.writeUInt32LE(MAGIC, 0);
  out.writeUInt32LE(VERSION, 4);
  out.writeUInt32LE(n, 8);
  out.writeUInt8(0, 12);
  out.writeUInt8(FRACTIONAL_BITS, 13);
  out.writeUInt8(0, 14);
  out.writeUInt8(0, 15);
  const positions = 16,
    alphas = positions + n * 9,
    colors = alphas + n,
    scales = colors + n * 3,
    rotations = scales + n * 3;
  const fixed = 1 << FRACTIONAL_BITS,
    q = new Quaternion();
  for (let k = 0; k < n; k++) {
    const i = kept[k * 4],
      o = i * stride;
    for (let a = 0; a < 3; a++) {
      const v = Math.round(kept[k * 4 + 1 + a] * fixed);
      out.writeIntLE(Math.max(-8388608, Math.min(8388607, v)), positions + k * 9 + a * 3, 3);
    }
    out[alphas + k] = byte(sigmoid(data[o + at.opacity]) * 255);
    for (let c = 0; c < 3; c++) {
      // SPZ stores the base colour term scaled by 0.15 about mid-grey.
      out[colors + k * 3 + c] = byte((data[o + at['f_dc_' + c]] * 0.15 + 0.5) * 255);
      out[scales + k * 3 + c] = byte((data[o + at['scale_' + c]] + logScale + 10) * 16);
    }
    // PLY rotations are w, x, y, z; turned into stage space, then stored as x, y, z with w ≥ 0.
    q.set(data[o + at.rot_1], data[o + at.rot_2], data[o + at.rot_3], data[o + at.rot_0])
      .normalize()
      .premultiply(turnQ);
    if (q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    out[rotations + k * 3] = byte((q.x + 1) * 127.5);
    out[rotations + k * 3 + 1] = byte((q.y + 1) * 127.5);
    out[rotations + k * 3 + 2] = byte((q.z + 1) * 127.5);
  }
  return { spz: gzipSync(out, { level: 9 }), count: n, of: count };
}
