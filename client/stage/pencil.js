import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  uv,
  float,
  vec2,
  vec3,
  vec4,
  add,
  max,
  mix,
  select,
  luminance,
  smoothstep,
  uniform,
  screenSize,
  screenCoordinate,
  convertToTexture,
  getViewPosition,
  hash,
  rtt,
} from 'three/tsl';

/*
 * Pencil drawing: the picture redrawn on paper, shaded in graphite, with strokes along its edges and
 * scribbles across its surfaces. A TSL port of Maya Nedeljković Batić's pencil-lines
 * (github.com/mayacoda/pencil-lines, MIT License, Copyright (c) 2022 Maya Nedeljkovich Batić), using
 * three.js's hash for noise and without the wobble.
 *
 * Strokes come from three kinds of edge:
 * - Brightness, softened first so specks merge, drawn only where it changes fastest (one thin stroke).
 * - The way surfaces face (Sobel), times a per-pixel noise that breaks them into scribbles.
 * - Jumps in depth: outlines, a wave's crest. Measured in 1 / distance, which is even across a flat surface.
 */
// Colours as shown on screen (sRGB), so their channels are used as given.
const shownColour = hex => vec3(...new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace).toArray());
const PAPER = shownColour(0xf4efe4); // the brightest parts of the picture
const GRAPHITE = shownColour(0x5b5a60); // the darkest
const LINE = shownColour(0x29101a); // strokes (a dark plum)
const GRAIN = 4.5; // scribble strength on the facing
const WEIGHT = 0.3; // share of the facing in its edges
// Brightness edges at two scales: main shapes in a strongly softened picture, and small sharp things (rain,
// thin parts) in a lightly softened one, where they stand out strongly. blur: screen pixels; edge: the change
// per CSS pixel where strokes start and are full.
const SHAPES = { blur: 3, edge: [0.006, 0.02] };
const DETAILS = { blur: 1, edge: [0.05, 0.1] };
// CSS pixels between edge samples (strokes are about twice as thick): finer on the cast than the scenery.
const WIDTH = { cast: 7 / 24, scenery: 7 / 12 };
const FAR_FOLDS = [100, 300]; // metres from the camera over which depth strokes fade out
const DEPTH = [0.03, 0.1]; // change in nearness across a stroke's width, as a share of it: where depth strokes start and are full
// The 3×3 neighbourhood round a point, without the point itself, with its Sobel weights across (x) and down (y).
const KERNEL = [-1, 0, 1]
  .flatMap(x => [-1, 0, 1].map(y => ({ x, y, across: x * (2 - Math.abs(y)), down: y * (2 - Math.abs(x)) })))
  .filter(({ x, y }) => x || y);

// A Gaussian blur's weights from its middle outward, as three.js's GaussianBlurNode gives them for `sigma`.
function gaussian(sigma) {
  const radius = 3 + 2 * sigma,
    spread = radius / 3,
    weights = Array.from({ length: radius }, (_, i) => Math.exp((-0.5 * i * i) / (spread * spread))),
    sum = weights.reduce((total, w, i) => total + (i ? 2 * w : w), 0);
  return weights.map(w => w / sum);
}

/*
 * The picture's brightness blurred at both scales in one pass along `direction`, as a texture: x the shapes', y the
 * details'. `read(p)` gives the two values to blur at p.
 */
function blurBoth(read, direction) {
  const weights = [gaussian(SHAPES.blur), gaussian(DETAILS.blur)];
  return rtt(
    Fn(() => {
      const texel = vec2(...direction).div(screenSize);
      const sum = vec2(read(uv())).mul(vec2(weights[0][0], weights[1][0])).toVar();
      for (let i = 1; i < weights[0].length; i++) {
        const both = vec2(read(uv().add(texel.mul(i)))).add(read(uv().sub(texel.mul(i))));
        sum.addAssign(both.mul(vec2(weights[0][i], weights[1][i] ?? 0)));
      }
      return vec4(sum, 0, 1);
    })(),
    null,
    null,
    { format: THREE.RGFormat, depthBuffer: false },
  );
}

// surface, depth: the scene pass's targets. stride: CSS pixels to screen pixels.
export function pencilDrawing(shown, { surface, depth, camera, stride }) {
  const map = convertToTexture(shown);
  const across = blurBoth(p => vec2(luminance(map.sample(p).rgb)), [1, 0]);
  const soft = blurBoth(p => across.sample(p).xy, [0, 1]);
  const inverseProjection = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.projectionMatrixInverse);
  return Fn(() => {
    const here = uv(),
      own = surface.sample(here).toVar();
    // The cast's fine width anywhere within a scenery stroke of it, so both sides of its outline stay fine.
    const reach = vec2(stride.mul(WIDTH.scenery)).div(screenSize);
    const castAt = (x, y) => surface.sample(here.add(vec2(x, y).mul(reach))).x;
    const cast = max(own.x, castAt(-1, 0), castAt(1, 0), castAt(0, -1), castAt(0, 1)).clamp(0, 1);
    const width = mix(WIDTH.scenery, WIDTH.cast, cast).toVar();
    const step = vec2(stride.mul(width)).div(screenSize).toVar();
    const pixel = screenCoordinate.floor();
    const grain = hash(pixel.x.add(pixel.y.mul(65536)))
      .mul(2)
      .sub(1)
      .mul(GRAIN * WEIGHT);
    const at = (x, y) => here.add(vec2(x, y).mul(step));
    const taps = KERNEL.map(k => ({ ...k, value: surface.sample(at(k.x, k.y)).w.abs().toVar() }));
    const gx = add(...taps.map(t => t.value.mul(t.across))).mul(grain),
      gy = add(...taps.map(t => t.value.mul(t.down))).mul(grain);
    // A stroke where the brightness changes fastest along its own direction. Both scales' slopes come from the same
    // samples; only a slope steep enough to draw is compared with its neighbours'.
    const slopes = p => {
      const read = q => soft.sample(q).level(0).xy;
      const x = read(p.add(vec2(step.x, 0))).sub(read(p.sub(vec2(step.x, 0)))),
        y = read(p.add(vec2(0, step.y))).sub(read(p.sub(vec2(0, step.y))));
      return [vec2(x.x, y.x), vec2(x.y, y.y)].map(slope => slope.div(width.mul(2)));
    };
    const slope = (p, scale) => slopes(p)[scale].length();
    const edges = (change, scale, edge) => {
      const stroke = float(0).toVar(),
        steep = change.length().toVar();
      If(steep.greaterThan(edge[0]), () => {
        const along = change.div(steep).mul(step);
        const middle = steep
          .greaterThanEqual(slope(here.add(along), scale))
          .and(steep.greaterThanEqual(slope(here.sub(along), scale)));
        stroke.assign(select(middle, smoothstep(...edge, steep), 0));
      });
      return stroke;
    };
    const [shapes, details] = slopes(here).map(change => change.toVar());
    const outline = max(edges(shapes, 0, SHAPES.edge), edges(details, 1, DETAILS.edge));
    // How near a point is, less its neighbours' average: 0 across a flat surface, so only jumps and folds
    // remain. Fades with distance: toward the horizon the waves' many close jumps would fill the water in.
    const near = (x, y) => {
      const p = at(x, y);
      return getViewPosition(p, depth.sample(p).level(0).r, inverseProjection).z.negate().reciprocal();
    };
    const centre = near(0, 0).toVar(),
      fold = float(0).toVar();
    If(centre.reciprocal().lessThan(FAR_FOLDS[1]), () => {
      const bend = add(near(-1, 0), near(1, 0), near(0, -1), near(0, 1)).sub(centre.mul(4)).abs();
      fold.assign(smoothstep(...DEPTH, bend.div(centre)).mul(smoothstep(...FAR_FOLDS, centre.reciprocal()).oneMinus()));
    });
    const stroke = max(outline, smoothstep(0.01, 0.03, gx.mul(gx).add(gy.mul(gy)).clamp(0, 1)), fold);
    const picture = map.sample(here).rgb.toVar();
    const shade = mix(GRAPHITE, PAPER, luminance(picture).clamp(0, 1));
    return vec4(mix(mix(shade, LINE, stroke), picture, own.y), 1);
  })();
}
