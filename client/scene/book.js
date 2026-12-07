import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Fn, uniform, float, vec2, vec3, uv, positionLocal, sin, cos, select, mix, smoothstep, fract, length, texture, PI } from 'three/tsl';

/*
 * The storybook pages turn in (turn.js). It is made from its pages: each is 1 deep and `aspect`
 * wide in the book's own units (its picture's proportions), and the rest is sized round them. Lying
 * open, a soft-edged cover holds a thick block of pages on each side, rounded at its edges, whose
 * top rises from the spine in a rounded curve and falls a little to its outer edge; on each block
 * lies its top leaf, its outer corners rounded, and the leaves that turn lie on those.
 *
 * A leaf is a finely divided sheet bent in its shader. Turning, it rotates about the spine while it
 * bends (its outer edge leads the spine, lifting from the corner nearer the reader first), never through the pages under
 * it, so lying open it lies along their curve (`rest`; 0 lies them flat, as a page looked at
 * straight on is). Its front shows a picture (or paper), its back paper, each darker as it turns
 * from the light or lies lower on its block. Going back, a leaf turns the other way (the mirror
 * image) from the left.
 */
export const PAPER = new THREE.Color(0xf4ecdc);
const BLOCK = .24;                                // how high each block of pages stands (its top leaf's height)
const UNDER = .004;                               // how far the block's own top lies under its top leaf, so they never overlap
const GUTTER = { width: .3, dip: .09 };           // how far from the spine the pages dip into it, and how deep
const FALL = .03;                                 // how far the pages fall from there to their outer edge
const ROUND = .025;                               // radius of the blocks' edges and the leaves' outer corners
const COVER = { margin: .05, thickness: .04, color: 0x5a2622 };
const EDGES = { light: 0xe9dfcb, dark: 0xcdbfa7, lines: 300 };
export const LEAVES = 3;                          // most leaves turned at once (moving several pages)
export const LAYER = .0015;                            // height between leaves lying on each other
const HIGHEST = LAYER * (LEAVES + 1);             // a leaf's layer counts from here on the left

// How far the pages lie below the top of their block `s` from the spine, on pages `width` wide:
// rising from the spine to the gutter's edge, falling gently from there (the same in JS and TSL).
const dropAt = (s, width) => {
  const g = 1 - Math.min(1, s / GUTTER.width), f = Math.max(0, (s - GUTTER.width) / (width - GUTTER.width));
  return GUTTER.dip * g * g + FALL * f * f;
};
const dropNode = (s, width) => {
  const g = s.div(GUTTER.width).clamp(0, 1).oneMinus(), f = s.sub(GUTTER.width).div(width.sub(GUTTER.width)).clamp(0, 1);
  return g.mul(g).mul(GUTTER.dip).add(f.mul(f).mul(FALL));
};
// TSL smootherstep of a value clamped to 0–1.
const smoother = t => { const c = t.clamp(0, 1); return c.mul(c).mul(c).mul(c.mul(c.mul(6).sub(15)).add(10)); };
// When each part of a leaf turns, as shares of the turn: its spine from `spine` to the end; its outer
// edge from `start` to `end`, from its far end to its near one (so the corner nearer the reader lifts
// first, the far corner last, and the outer edge always leads the spine).
const TURN = { spine: .35, start: [.3, 0], end: [.94, .78] };
// The angle a leaf `width` wide makes with the right-hand page `s` along it, `progress` (0–1)
// through turning to the left; `near` 0 at its far edge, 1 at its near one.
const angleAt = (s, near, progress, width) => {
  const start = mix(TURN.start[0], TURN.start[1], near), end = mix(TURN.end[0], TURN.end[1], near);
  const base = PI.mul(smoother(progress.sub(TURN.spine).div(1 - TURN.spine)));
  const tip = PI.mul(smoother(progress.sub(start).div(end.sub(start))));
  return { base, bend: tip.sub(base).div(width), at: base.add(tip.sub(base).mul(s.div(width))) };
};

function createLeaf(geometry, shared) {
  const leaf = {
    progress: uniform(0),     // 0 lying on the right … 1 on the left
    back: uniform(0),         // 1: turning back (mirrored), lying on the left at progress 0
    layer: uniform(0),        // height above the block on the right; on the left, HIGHEST less it
    picture: texture(shared.placeholder),
    hasPicture: uniform(0),
    group: new THREE.Group(),
  };
  const width = shared.width, rest = shared.rest;
  const position = Fn(() => {
    const s = positionLocal.x.mul(width), near = positionLocal.z.add(.5);
    const { base, bend, at } = angleAt(s, near, leaf.progress, width);
    // Along a curve whose angle changes evenly (by `bend` per unit) from `base` at the spine.
    const curved = bend.abs().greaterThan(1e-3);
    const safe = select(curved, bend, 1);
    const x = select(curved, sin(at).sub(sin(base)).div(safe), s.mul(cos(base)));
    const y = select(curved, cos(base).sub(cos(at)).div(safe), s.mul(sin(base)));
    // Hinged at the bottom of the gutter, it never goes through the pages under it, so lying open
    // it lies along their curve, and turning it lifts off them.
    const hinge = float(BLOCK).sub(rest.mul(GUTTER.dip));
    const under = float(BLOCK).sub(dropNode(x.abs(), width).mul(rest));
    const side = cos(at).oneMinus().mul(.5);
    const layer = mix(leaf.layer, float(HIGHEST).sub(leaf.layer), side);
    return vec3(mix(x, x.negate(), leaf.back), y.add(hinge).max(under).add(layer), positionLocal.z);
  })();
  // How far up its front faces where a point of it is (from its uv; mirrored, going back, its front
  // is the other side), for its shading; lying open, it darkens where it lies lower (into the gutter most).
  const s = uv().x.mul(width);
  const facing = () => cos(angleAt(s, uv().y.oneMinus(), leaf.progress, width).at).mul(leaf.back.mul(-2).add(1));
  const low = mix(1, smoothstep(0, GUTTER.dip, dropNode(s, width)).mul(-.2).add(1), rest);
  const shadeOf = up => mix(.74, 1, up.mul(.5).add(.5).clamp(0, 1)).mul(low);
  // Its outer corners are rounded (cut away; its corners at the spine stay square).
  const corner = vec2(s.sub(width.sub(ROUND)).max(0), uv().y.sub(.5).abs().sub(.5 - ROUND).max(0));
  const paper = vec3(PAPER.r, PAPER.g, PAPER.b);
  const front = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  front.colorNode = select(leaf.hasPicture.greaterThan(.5), leaf.picture.rgb, paper).mul(shadeOf(facing()));
  const rear = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  rear.colorNode = paper.mul(shadeOf(facing().negate()));
  const [face] = [front, rear].map(material => {
    Object.assign(material, { positionNode: position, opacityNode: select(length(corner).greaterThan(ROUND), 0, 1), alphaTest: .5 });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;   // the shader moves it beyond its geometry's bounds
    leaf.group.add(mesh);
    return mesh;
  });
  // What the leaf shows on its front: a picture (a canvas, as wide as the page), drawn already in the
  // stage's drawing style (so its effects leave it be: post.js), or paper.
  leaf.print = canvas => {
    face.userData.drawn = Boolean(canvas);
    leaf.texture?.dispose();
    leaf.texture = canvas ? Object.assign(new THREE.CanvasTexture(canvas), { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 }) : null;
    leaf.picture.value = leaf.texture ?? shared.placeholder;
    leaf.hasPicture.value = canvas ? 1 : 0;
  };
  // Lays it open on the right (progress 0) or left (1), going forward or back, `layer` up the stack.
  leaf.lay = ({ progress = 0, back = false, layer = 0 }) => {
    leaf.progress.value = progress;
    leaf.back.value = back ? 1 : 0;
    leaf.layer.value = layer;
  };
  // How high above its block it lies open (on the right or left).
  leaf.height = () => leaf.progress.value > .5 ? HIGHEST - leaf.layer.value : leaf.layer.value;
  return leaf;
}

export function createBook() {
  const group = new THREE.Group();
  const shared = { placeholder: new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1), width: uniform(1), rest: uniform(1) };
  shared.placeholder.needsUpdate = true;

  // The pages' edges: fine lines along each block's sides.
  const edges = new THREE.MeshStandardNodeMaterial({ roughness: .95, side: THREE.DoubleSide });
  edges.colorNode = mix(vec3(...new THREE.Color(EDGES.light).toArray()), vec3(...new THREE.Color(EDGES.dark).toArray()), smoothstep(.45, .8, fract(positionLocal.y.mul(EDGES.lines))));
  const blocks = [new THREE.Mesh(undefined, edges), new THREE.Mesh(undefined, edges)];
  blocks[1].scale.x = -1;
  const cover = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ color: COVER.color, roughness: .65 }));
  group.add(cover, ...blocks);

  const geometry = new THREE.PlaneGeometry(1, 1, 64, 16).rotateX(-Math.PI / 2).translate(.5, 0, 0);
  // The top leaf of each side, and the leaves that turn (hidden until they do).
  const pages = { right: createLeaf(geometry, shared), left: createLeaf(geometry, shared) };
  pages.left.lay({ progress: 1, layer: HIGHEST });
  const leaves = Array.from({ length: LEAVES }, () => createLeaf(geometry, shared));
  for (const leaf of [pages.right, pages.left, ...leaves]) group.add(leaf.group);

  const book = {
    group, pages, leaves,
    rest: shared.rest,
    top: BLOCK,
    get width() { return shared.width.value; },
    // The open book's whole size: across both pages and cover, and from its far edge to its near one.
    get spread() { return { width: 2 * (book.width + COVER.margin), depth: 1 + 2 * COVER.margin }; },
    // Pages `aspect` wide: the blocks and cover are made again round them.
    setAspect(aspect) {
      if (cover.geometry && Math.abs(aspect - book.width) < 1e-3) return;
      shared.width.value = aspect;
      // Its profile (across from the spine, and up), inset by the rounding the bevel adds back round it.
      const shape = new THREE.Shape().moveTo(ROUND, ROUND).lineTo(aspect - ROUND, ROUND);
      for (let i = 0; i <= 48; i++) { const s = aspect - (aspect - ROUND) * i / 48; shape.lineTo(Math.min(s, aspect - ROUND), BLOCK - UNDER - ROUND - dropAt(s, aspect)); }
      const block = new THREE.ExtrudeGeometry(shape, { depth: 1 - 2 * ROUND, bevelThickness: ROUND, bevelSize: ROUND, bevelSegments: 5, curveSegments: 1 }).translate(0, 0, ROUND - .5);
      for (const mesh of blocks) { mesh.geometry?.dispose(); mesh.geometry = block; }
      cover.geometry?.dispose();
      const { width, depth } = book.spread;
      cover.geometry = new RoundedBoxGeometry(width, COVER.thickness, depth, 3, COVER.thickness / 2).translate(0, -COVER.thickness / 2, 0);
    },
    // The middle of the right-hand page lying flat, `height` above its block, in the book's own units.
    pageCentre: (height = 0) => new THREE.Vector3(book.width / 2, BLOCK + height, 0),
    // Lets go of every picture.
    clear() { for (const leaf of [pages.right, pages.left, ...leaves]) leaf.print(null); },
  };
  book.setAspect(16 / 9);
  for (const leaf of leaves) leaf.group.visible = false;
  return book;
}
