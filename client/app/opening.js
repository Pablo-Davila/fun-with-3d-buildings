/*
 * The opening: a line in the text bar fills as the models (half) and the stage (half) load. It then runs on round
 * the bar into a ring, and "Once upon a time…" types out in the box. Resolves once it has.
 */
import { modelFiles } from '../../shared/catalog/index.js';
import { download } from '../stage/subject.js';
import { framesSettle, wait } from '../book/pager.js';

const TYPING = [55, 110], // milliseconds between letters (least … most)
  RING_MS = 2200; // the ring's drawing
// The line's share of the bar's width; how quickly it catches up with what has loaded (per second).
const LOADING = { length: 0.3, pace: 4 };
// Longest wait (ms) for frames to settle once the stage is ready.
const OPENING_SETTLE = 8000;
const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export async function playOpening({ input, stageReady }) {
  const field = document.querySelector('#field'),
    ring = document.querySelector('#ring'),
    [track, ink] = ring.querySelectorAll('path');
  // The line, then on from its right end clockwise round the bar, inset by half the stroke.
  let line = 0,
    toEdge = 0,
    length = 0;
  const trace = () => {
    const { width, height } = field.getBoundingClientRect();
    const e = 0.75,
      w = width - e,
      h = height - e,
      r = parseFloat(getComputedStyle(input).borderTopLeftRadius) - e,
      mid = height / 2;
    line = LOADING.length * width;
    const start = (width - line) / 2;
    track.setAttribute('d', `M${start},${mid}H${start + line}`);
    const bend = Math.max(0, Math.min(r, h - r - mid));
    ink.setAttribute(
      'd',
      `M${start},${mid}H${w - bend}A${bend},${bend} 0 0 1 ${w},${mid + bend}V${h - r}A${r},${r} 0 0 1 ${w - r},${h}H${e + r}A${r},${r} 0 0 1 ${e},${h - r}V${e + r}A${r},${r} 0 0 1 ${e + r},${e}H${w - r}A${r},${r} 0 0 1 ${w},${e + r}V${mid + bend}`,
    );
    toEdge = w - bend - start + (Math.PI * bend) / 2;
    length = ink.getTotalLength();
  };
  const resized = new ResizeObserver(trace);
  resized.observe(field);
  trace();

  let files = 0,
    staged = 0;
  for (const { file } of modelFiles)
    download(file)
      .catch(() => {})
      .then(() => {
        files++;
      });
  Promise.all([stageReady, document.fonts.load('17px Kalam').catch(() => {})])
    .then(() => framesSettle(OPENING_SETTLE))
    .then(() => {
      staged = 1;
    });
  const loaded = () => (files / modelFiles.length + staged) / 2;
  await new Promise(resolve => {
    let shown = 0,
      last = performance.now();
    const frame = now => {
      const target = loaded();
      shown += (target - shown) * (1 - Math.exp((-LOADING.pace * (now - last)) / 1000));
      last = now;
      if (target === 1 && shown > 0.995) shown = 1;
      ink.style.strokeDasharray = `${shown * line} ${2 * length}`;
      ring.setAttribute('aria-valuenow', Math.round(shown * 100));
      if (shown === 1) resolve();
      else requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  resized.disconnect();

  // The stroke's head and tail along the path: the tail sets off just after the head and catches up.
  const keyframes = Array.from({ length: 41 }, (_, i) => {
    const t = i / 40,
      head = line + (length - line) * easeInOutCubic(t),
      tail = toEdge * easeInOutCubic(Math.min(1, Math.max(0, (t - 0.05) / 0.55)));
    return { strokeDasharray: `${head - tail} ${2 * length}`, strokeDashoffset: -tail };
  });
  await Promise.all([
    ink.animate(keyframes, { duration: RING_MS, fill: 'forwards' }).finished,
    track.animate([{ opacity: 1 }, { opacity: 0 }], { duration: RING_MS / 3, fill: 'forwards' }).finished,
  ]);
  const words = input.dataset.placeholder;
  for (let shown = 1; shown <= words.length; shown++) {
    input.placeholder = words.slice(0, shown) + '|';
    await wait(TYPING[0] + Math.random() * (TYPING[1] - TYPING[0]));
  }
  input.placeholder = words;
  await wait(300);
}
