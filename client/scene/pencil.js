import * as THREE from 'three/webgpu';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { Fn, uv, vec2, vec3, vec4, add, max, mix, select, luminance, smoothstep, uniform, screenSize, screenCoordinate, convertToTexture, getViewPosition, hash } from 'three/tsl';

/*
 * Pencil drawing: the picture redrawn on paper, shaded in graphite by its brightness, with
 * pencil strokes along its edges and scribbles across surfaces. A TSL port of
 * Maya Nedeljković Batić's pencil-lines (github.com/mayacoda/pencil-lines, MIT License,
 * Copyright (c) 2022 Maya Nedeljkovich Batić), with its noise texture replaced by three.js's
 * hash, and without its wobble, so strokes sit on the edges they follow.
 *
 * It works on the picture as shown (tone-mapped, sRGB). Edges are found in the picture's
 * brightness, softened first so that specks merge, and drawn only along the middle of each
 * edge (where the change is steepest), so a soft edge (a cloud's) gives one thin stroke as a
 * sharp one does; and (Sobel) in the way surfaces face (`surface`.w, unsigned), scaled by a
 * noise that changes every pixel, which breaks its edges into scribbles. Where one surface
 * passes in front of another (an outline, a wave's crest over the water behind it), the depth
 * jumps: strokes are drawn there too, found in how near each point is (1 / distance, which
 * changes evenly across any flat surface, so only the jumps and folds stand out). What shows a
 * drawing already (`surface`.y 1: a page's picture) is left as shown; strokes still outline it.
 */
// Colours as shown on screen (sRGB), so their channels are used as given.
const shownColour = hex => vec3(...new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace).toArray());
const PAPER = shownColour(0xf4efe4);      // the brightest parts of the picture
const GRAPHITE = shownColour(0x5b5a60);   // the darkest
const LINE = shownColour(0x29101a);       // strokes (a dark plum)
const GRAIN = 4.5;                        // scribble strength on the facing
const WEIGHT = .3;                        // share of the facing in its edges
// Brightness edges are found at two scales: the main shapes in the picture softened a lot, and
// sharp small things (rain, thin parts) in it softened a little, but only where they stand out
// strongly, so faint fine texture (ripples on the sea) is left undrawn.
// Screen pixels it is softened by, and the change in brightness per CSS pixel where strokes start and are full.
const SHAPES = { blur: 3, edge: [.006, .02] };
const DETAILS = { blur: 1, edge: [.05, .1] };
// CSS pixels between the edge finder's samples (strokes are about twice as thick): finer on the
// cast (story models, `surface`.x 1) than on the scenery around them.
const WIDTH = { cast: 7 / 24, scenery: 7 / 12 };
const FAR_FOLDS = [100, 300];             // metres from the camera over which depth strokes fade out
const DEPTH = [.03, .1];                  // change in nearness across a stroke's width, as a share of it: where depth strokes start and are full
// The 3×3 neighbourhood with its Sobel weights across (x) and down (y).
const KERNEL = [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => ({ x, y, across: x * (2 - Math.abs(y)), down: y * (2 - Math.abs(x)) })));

// surface, depth: the scene pass's targets; camera: the scene camera; stride: CSS pixels to
// screen pixels, so a stroke is as thick on any display.
export function pencilDrawing(shown, { surface, depth, camera, stride }) {
  const map = convertToTexture(shown);
  const shapes = gaussianBlur(map, null, SHAPES.blur).getTextureNode(), details = gaussianBlur(map, null, DETAILS.blur).getTextureNode();
  const inverseProjection = uniform(new THREE.Matrix4()).onRenderUpdate(() => camera.projectionMatrixInverse);
  return Fn(() => {
    // The cast's fine width wherever the cast is within a scenery stroke's reach, so its
    // outlines (drawn on both sides of them) stay fine.
    const reach = vec2(stride.mul(WIDTH.scenery)).div(screenSize);
    const castAt = (x, y) => surface.sample(uv().add(vec2(x, y).mul(reach))).x;
    const cast = max(castAt(0, 0), castAt(-1, 0), castAt(1, 0), castAt(0, -1), castAt(0, 1)).clamp(0, 1);
    const width = mix(WIDTH.scenery, WIDTH.cast, cast).toVar();
    const step = vec2(stride.mul(width)).div(screenSize).toVar();
    const pixel = screenCoordinate.floor();
    const grain = hash(pixel.x.add(pixel.y.mul(65536))).mul(2).sub(1).mul(GRAIN);
    const at = (x, y) => uv().add(vec2(x, y).mul(step));
    const value = (x, y) => surface.sample(at(x, y)).w.abs().mul(WEIGHT).mul(grain);
    const taps = KERNEL.map(k => ({ ...k, value: value(k.x, k.y).toVar() }));
    const gx = add(...taps.map(t => t.value.mul(t.across))), gy = add(...taps.map(t => t.value.mul(t.down)));
    // A softened picture's change in brightness per CSS pixel; a stroke where it is steepest
    // along its own direction.
    const here = uv();
    const edges = (soft, edge) => {
      const bright = p => luminance(soft.sample(p).rgb);
      const slope = p => vec2(bright(p.add(vec2(step.x, 0))).sub(bright(p.sub(vec2(step.x, 0)))),
        bright(p.add(vec2(0, step.y))).sub(bright(p.sub(vec2(0, step.y))))).div(width.mul(2));
      const change = slope(here).toVar(), steep = change.length().toVar();
      const along = change.div(steep.max(1e-6)).mul(step);
      const middle = steep.greaterThanEqual(slope(here.add(along)).length()).and(steep.greaterThanEqual(slope(here.sub(along)).length()));
      return select(middle, smoothstep(...edge, steep), 0);
    };
    const outline = max(edges(shapes, SHAPES.edge), edges(details, DETAILS.edge));
    // How near each point is; across a flat surface it changes evenly, so the difference from
    // its neighbours' average is 0 there, and only depth's jumps and folds remain.
    const near = (x, y) => {
      const p = at(x, y);
      return getViewPosition(p, depth.sample(p).r, inverseProjection).z.negate().reciprocal();
    };
    // Far off they fade: toward the horizon every wave hides the trough behind it, and so many
    // jumps a few pixels apart would fill the water in.
    const centre = near(0, 0).toVar();
    const bend = add(near(-1, 0), near(1, 0), near(0, -1), near(0, 1)).sub(centre.mul(4)).abs();
    const fold = smoothstep(...DEPTH, bend.div(centre)).mul(smoothstep(...FAR_FOLDS, centre.reciprocal()).oneMinus());
    const stroke = max(outline, smoothstep(.01, .03, gx.mul(gx).add(gy.mul(gy)).clamp(0, 1)), fold);
    const picture = map.sample(uv()).rgb.toVar();
    const shade = mix(GRAPHITE, PAPER, luminance(picture).clamp(0, 1));
    return vec4(mix(mix(shade, LINE, stroke), picture, surface.sample(uv()).y), 1);
  })();
}
