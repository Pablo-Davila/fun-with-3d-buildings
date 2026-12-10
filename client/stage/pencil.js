import * as THREE from 'three/webgpu';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import {
  Fn,
  uv,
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
// The 3×3 neighbourhood with its Sobel weights across (x) and down (y).
const KERNEL = [-1, 0, 1].flatMap(x =>
  [-1, 0, 1].map(y => ({ x, y, across: x * (2 - Math.abs(y)), down: y * (2 - Math.abs(x)) })),
);

// surface, depth: the scene pass's targets. stride: CSS pixels to screen pixels.
export function pencilDrawing(shown, { surface, depth, camera, stride }) {
  const map = convertToTexture(shown);
  const shapes = gaussianBlur(map, null, SHAPES.blur).getTextureNode(),
    details = gaussianBlur(map, null, DETAILS.blur).getTextureNode();
  const inverseProjection = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.projectionMatrixInverse);
  return Fn(() => {
    // The cast's fine width anywhere within a scenery stroke of it, so both sides of its outline stay fine.
    const reach = vec2(stride.mul(WIDTH.scenery)).div(screenSize);
    const castAt = (x, y) => surface.sample(uv().add(vec2(x, y).mul(reach))).x;
    const cast = max(castAt(0, 0), castAt(-1, 0), castAt(1, 0), castAt(0, -1), castAt(0, 1)).clamp(0, 1);
    const width = mix(WIDTH.scenery, WIDTH.cast, cast).toVar();
    const step = vec2(stride.mul(width)).div(screenSize).toVar();
    const pixel = screenCoordinate.floor();
    const grain = hash(pixel.x.add(pixel.y.mul(65536)))
      .mul(2)
      .sub(1)
      .mul(GRAIN);
    const at = (x, y) => uv().add(vec2(x, y).mul(step));
    const value = (x, y) => surface.sample(at(x, y)).w.abs().mul(WEIGHT).mul(grain);
    const taps = KERNEL.map(k => ({ ...k, value: value(k.x, k.y).toVar() }));
    const gx = add(...taps.map(t => t.value.mul(t.across))),
      gy = add(...taps.map(t => t.value.mul(t.down)));
    // A stroke where the brightness changes fastest along its own direction.
    const here = uv();
    const edges = (soft, edge) => {
      const bright = p => luminance(soft.sample(p).rgb);
      const slope = p =>
        vec2(
          bright(p.add(vec2(step.x, 0))).sub(bright(p.sub(vec2(step.x, 0)))),
          bright(p.add(vec2(0, step.y))).sub(bright(p.sub(vec2(0, step.y)))),
        ).div(width.mul(2));
      const change = slope(here).toVar(),
        steep = change.length().toVar();
      const along = change.div(steep.max(1e-6)).mul(step);
      const middle = steep
        .greaterThanEqual(slope(here.add(along)).length())
        .and(steep.greaterThanEqual(slope(here.sub(along)).length()));
      return select(middle, smoothstep(...edge, steep), 0);
    };
    const outline = max(edges(shapes, SHAPES.edge), edges(details, DETAILS.edge));
    // How near a point is, less its neighbours' average: 0 across a flat surface, so only jumps and folds
    // remain.
    const near = (x, y) => {
      const p = at(x, y);
      return getViewPosition(p, depth.sample(p).r, inverseProjection).z.negate().reciprocal();
    };
    // Fades with distance: toward the horizon the waves' many close jumps would fill the water in.
    const centre = near(0, 0).toVar();
    const bend = add(near(-1, 0), near(1, 0), near(0, -1), near(0, 1)).sub(centre.mul(4)).abs();
    const fold = smoothstep(...DEPTH, bend.div(centre)).mul(smoothstep(...FAR_FOLDS, centre.reciprocal()).oneMinus());
    const stroke = max(outline, smoothstep(0.01, 0.03, gx.mul(gx).add(gy.mul(gy)).clamp(0, 1)), fold);
    const picture = map.sample(uv()).rgb.toVar();
    const shade = mix(GRAPHITE, PAPER, luminance(picture).clamp(0, 1));
    return vec4(mix(mix(shade, LINE, stroke), picture, surface.sample(uv()).y), 1);
  })();
}
