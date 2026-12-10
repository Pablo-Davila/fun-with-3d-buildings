import { facingYaw } from '../../shared/facing.js';

/*
 * The side a scene is seen from. Every azimuth round it is scored by how much of each subject shows, how far
 * its face is turned to the camera, and how near the azimuth is to the picture's front. So one subject is seen
 * from about its front, two facing each other from the side, and nobody from behind another, whatever they are
 * doing. It is plain arithmetic on boxes: no rendering, and only when the scene changes (framing.js).
 */
const STEPS = 72;
// The share of a subject's worth that is its face being seen: what lives, and anything else (its front).
const FACE = { living: 0.8, thing: 0.2 };
// What staying at the picture's front is worth, and how much more when the text says which way the main
// subject faces in the picture.
const FRONT = 0.2,
  STATED = 1;
// How much better another view must be to leave the present one.
export const BETTER = 0.12;

// How much of a face shows from `turn` off its front: 1 from the front, 0.75 from the side, 0 from behind. So
// two seen from the side beat one seen well.
const faceSeen = turn => 1 - ((1 - Math.cos(turn)) / 2) ** 2;

/*
 * views: what to see, each { x, y, z (its middle), yaw, width, height, depth (its box, turned by yaw), yaws (the
 * ways it faces, none if it has no front), living, weight }. Returns score(azimuth).
 */
export function scoreViews(views, { front = 0, stated = 0 } = {}) {
  const total = views.reduce((sum, v) => sum + v.weight, 0) || 1;
  return azimuth => {
    const sin = Math.sin(azimuth),
      cos = Math.cos(azimuth);
    const seen = views.map(v => ({
      v,
      across: v.x * cos - v.z * sin,
      near: v.x * sin + v.z * cos,
      half: (Math.abs(v.width * Math.cos(azimuth - v.yaw)) + Math.abs(v.depth * Math.sin(azimuth - v.yaw))) / 2 || 1e-3,
    }));
    let score = (FRONT + STATED * stated) * Math.cos(azimuth - front);
    for (const a of seen) {
      let shows = 1;
      for (const b of seen)
        if (b !== a && b.near > a.near) {
          const wide = Math.min(a.across + a.half, b.across + b.half) - Math.max(a.across - a.half, b.across - b.half),
            high =
              Math.min(a.v.y + a.v.height / 2, b.v.y + b.v.height / 2) -
              Math.max(a.v.y - a.v.height / 2, b.v.y - b.v.height / 2);
          if (wide > 0 && high > 0) shows *= 1 - Math.min(1, wide / (2 * a.half)) * Math.min(1, high / a.v.height);
        }
      const share = a.v.yaws.length ? (a.v.living ? FACE.living : FACE.thing) : 0;
      const face = a.v.yaws.reduce((sum, yaw) => sum + faceSeen(azimuth - yaw), 0) / (a.v.yaws.length || 1);
      score += (a.v.weight / total) * shows * (1 - share + share * face);
    }
    return score;
  };
}

// The best azimuth, or `present` unless another is clearly better.
export function chooseView(views, { front = 0, stated = 0, present = null } = {}) {
  const score = scoreViews(views, { front, stated });
  let best = front,
    most = score(front);
  for (let n = 1; n < STEPS; n++) {
    const azimuth = front + (n * 2 * Math.PI) / STEPS,
      value = score(azimuth);
    if (value > most + 1e-9) {
      most = value;
      best = azimuth;
    }
  }
  return present !== null && score(present) + BETTER >= most ? present : best;
}

// Where one walking up to another will stand: at its near side, turned to it.
export function arrival(from, to, gap) {
  return behind({ ...to, yaw: facingYaw('toward', from, to) }, gap);
}

// Where one following another goes: behind it, the same way.
export const behind = ({ x, z, yaw }, gap) => ({ x: x - Math.sin(yaw) * gap, z: z - Math.cos(yaw) * gap, yaw });
