/*
 * Which way one thing faces relative to another. The same few relations serve everything: Jev's answer for
 * any sentence (questions.js facingQuestions) and the contact an action needs (interaction-profiles.js).
 *   toward  turned to it: looks at, talks to, waves at, reaches for
 *   with    the same way it faces: sits on, rides, walks beside
 *   away    its back to it: flees, ignores
 *   front   turned to the side it is used from: opens
 */

// Closer than this (metres across the ground), one has no direction from the other: it is on or in it.
const SAME_SPOT = 0.25;

// The yaw of one at `from` ({ x, z, yaw }) that faces `to` ({ x, z, yaw }) that way.
export function facingYaw(how, from, to) {
  if (how === 'with') return to.yaw;
  if (how === 'front') return to.yaw + Math.PI;
  const dx = to.x - from.x,
    dz = to.z - from.z;
  if (Math.hypot(dx, dz) < SAME_SPOT) return from.yaw;
  return Math.atan2(dx, dz) + (how === 'away' ? Math.PI : 0);
}

// The turn from one yaw to another, the short way round.
export const turnBetween = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
