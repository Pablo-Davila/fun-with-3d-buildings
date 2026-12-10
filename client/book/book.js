import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  Fn,
  uniform,
  float,
  vec2,
  vec3,
  uv,
  positionLocal,
  sin,
  cos,
  select,
  mix,
  smoothstep,
  fract,
  length,
  texture,
  PI,
} from 'three/tsl';

/*
 * The storybook pages turn in (turn.js). Sizes are in the book's units: a page is 1 deep and `aspect` wide,
 * the proportions of its picture. Open, a cover holds a block of pages on each side, curving up from the
 * spine, with leaves on top.
 *
 * A leaf is a fine sheet bent in its shader. It turns about the spine, its outer edge leading and the corner
 * nearer the reader lifting first, and never passes through the pages under it (`rest`: 1 lies along their
 * curve, 0 flat). Its front shows a picture or paper, its back paper. Going back is the mirror image.
 */
export const PAPER = new THREE.Color(0xf4ecdc);
const BLOCK = 0.18; // how high each block of pages stands (its top leaf's height)
const UNDER = 0.004; // how far the block's own top lies under its top leaf, so they never overlap
const GUTTER = { width: 0.3, dip: 0.09 }; // how far from the spine the pages dip into it, and how deep
const FALL = 0.03; // how far the pages fall from there to their outer edge
const ROUND = 0.025; // radius of the blocks' edges and the leaves' outer corners
const COVER = { margin: 0.05, thickness: 0.04, color: 0x5a2622 };
const EDGES = { light: 0xe9dfcb, dark: 0xcdbfa7, lines: 300 };
export const LEAVES = 3; // most leaves turned at once (moving several pages)
export const LAYER = 0.0015; // height between leaves lying on each other
const HIGHEST = LAYER * (LEAVES + 1); // a leaf's layer counts from here on the left

// How far a page `width` wide lies below its block's top, `s` from the spine (the same in JS and TSL).
const dropAt = (s, width) => {
  const g = 1 - Math.min(1, s / GUTTER.width),
    f = Math.max(0, (s - GUTTER.width) / (width - GUTTER.width));
  return GUTTER.dip * g * g + FALL * f * f;
};
const dropNode = (s, width) => {
  const g = s.div(GUTTER.width).clamp(0, 1).oneMinus(),
    f = s.sub(GUTTER.width).div(width.sub(GUTTER.width)).clamp(0, 1);
  return g.mul(g).mul(GUTTER.dip).add(f.mul(f).mul(FALL));
};
// TSL smootherstep of a value clamped to 0–1.
const smoother = t => {
  const c = t.clamp(0, 1);
  return c
    .mul(c)
    .mul(c)
    .mul(c.mul(c.mul(6).sub(15)).add(10));
};
// When each part of a leaf turns, as shares of the turn: the spine from `spine` to the end; the outer edge
// from `start` to `end`, each [far corner, near corner].
const TURN = { spine: 0.35, start: [0.3, 0], end: [0.94, 0.78] };
// A leaf's angle from the right-hand page, `s` along it, `progress` (0–1) through turning left; near: 0 at
// its far edge, 1 at its near one.
const angleAt = (s, near, progress, width) => {
  const start = mix(TURN.start[0], TURN.start[1], near),
    end = mix(TURN.end[0], TURN.end[1], near);
  const base = PI.mul(smoother(progress.sub(TURN.spine).div(1 - TURN.spine)));
  const tip = PI.mul(smoother(progress.sub(start).div(end.sub(start))));
  return { base, bend: tip.sub(base).div(width), at: base.add(tip.sub(base).mul(s.div(width))) };
};

function createLeaf(geometry, shared) {
  const leaf = {
    progress: uniform(0), // 0 lying on the right … 1 on the left
    back: uniform(0), // 1: turning back (mirrored), lying on the left at progress 0
    layer: uniform(0), // height above the block on the right; on the left, HIGHEST less it
    picture: texture(shared.placeholder),
    hasPicture: uniform(0),
    group: new THREE.Group(),
  };
  const width = shared.width,
    rest = shared.rest;
  const position = Fn(() => {
    const s = positionLocal.x.mul(width),
      near = positionLocal.z.add(0.5);
    const { base, bend, at } = angleAt(s, near, leaf.progress, width);
    // Along a curve whose angle changes evenly (by `bend` per unit) from `base` at the spine.
    const curved = bend.abs().greaterThan(1e-3);
    const safe = select(curved, bend, 1);
    const x = select(curved, sin(at).sub(sin(base)).div(safe), s.mul(cos(base)));
    const y = select(curved, cos(base).sub(cos(at)).div(safe), s.mul(sin(base)));
    // Hinged at the bottom of the gutter, so it lies along the pages under it and lifts off them.
    const hinge = float(BLOCK).sub(rest.mul(GUTTER.dip));
    const under = float(BLOCK).sub(dropNode(x.abs(), width).mul(rest));
    const side = cos(at).oneMinus().mul(0.5);
    const layer = mix(leaf.layer, float(HIGHEST).sub(leaf.layer), side);
    return vec3(mix(x, x.negate(), leaf.back), y.add(hinge).max(under).add(layer), positionLocal.z);
  })();
  // For shading: how far up its front faces here. Lying open, it darkens toward the gutter.
  const s = uv().x.mul(width);
  const facing = () => cos(angleAt(s, uv().y.oneMinus(), leaf.progress, width).at).mul(leaf.back.mul(-2).add(1));
  const low = mix(1, smoothstep(0, GUTTER.dip, dropNode(s, width)).mul(-0.2).add(1), rest);
  const shadeOf = up => mix(0.74, 1, up.mul(0.5).add(0.5).clamp(0, 1)).mul(low);
  // Its outer corners are rounded (cut away; its corners at the spine stay square).
  const corner = vec2(
    s.sub(width.sub(ROUND)).max(0),
    uv()
      .y.sub(0.5)
      .abs()
      .sub(0.5 - ROUND)
      .max(0),
  );
  const paper = vec3(PAPER.r, PAPER.g, PAPER.b);
  const front = new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  front.colorNode = select(leaf.hasPicture.greaterThan(0.5), leaf.picture.rgb, paper).mul(shadeOf(facing()));
  const rear = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  rear.colorNode = paper.mul(shadeOf(facing().negate()));
  const [face] = [front, rear].map(material => {
    Object.assign(material, {
      positionNode: position,
      opacityNode: select(length(corner).greaterThan(ROUND), 0, 1),
      alphaTest: 0.5,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; // the shader moves it beyond its geometry's bounds
    leaf.group.add(mesh);
    return mesh;
  });
  // Shows a picture (a canvas already in the drawing style: post.js leaves it alone) or paper.
  leaf.print = canvas => {
    face.userData.drawn = Boolean(canvas);
    leaf.texture?.dispose();
    leaf.texture = canvas
      ? Object.assign(new THREE.CanvasTexture(canvas), { colorSpace: THREE.SRGBColorSpace, anisotropy: 4 })
      : null;
    leaf.picture.value = leaf.texture ?? shared.placeholder;
    leaf.hasPicture.value = canvas ? 1 : 0;
  };
  // Lays it open on the right (progress 0) or left (1), `layer` up the stack.
  leaf.lay = ({ progress = 0, back = false, layer = 0 }) => {
    leaf.progress.value = progress;
    leaf.back.value = back ? 1 : 0;
    leaf.layer.value = layer;
  };
  // How high above its block it lies open (on the right or left).
  leaf.height = () => (leaf.progress.value > 0.5 ? HIGHEST - leaf.layer.value : leaf.layer.value);
  return leaf;
}

export function createBook() {
  const group = new THREE.Group();
  const shared = {
    placeholder: new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1),
    width: uniform(1),
    rest: uniform(1),
  };
  shared.placeholder.needsUpdate = true;

  // The pages' edges: fine lines along each block's sides.
  const edges = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  edges.colorNode = mix(
    vec3(...new THREE.Color(EDGES.light).toArray()),
    vec3(...new THREE.Color(EDGES.dark).toArray()),
    smoothstep(0.45, 0.8, fract(positionLocal.y.mul(EDGES.lines))),
  );
  const blocks = [new THREE.Mesh(undefined, edges), new THREE.Mesh(undefined, edges)];
  blocks[1].scale.x = -1;
  const cover = new THREE.Mesh(undefined, new THREE.MeshStandardMaterial({ color: COVER.color, roughness: 0.65 }));
  group.add(cover, ...blocks);

  const geometry = new THREE.PlaneGeometry(1, 1, 64, 16).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  // The top leaf of each side, and the leaves that turn (hidden until they do).
  const pages = { right: createLeaf(geometry, shared), left: createLeaf(geometry, shared) };
  pages.left.lay({ progress: 1, layer: HIGHEST });
  const leaves = Array.from({ length: LEAVES }, () => createLeaf(geometry, shared));
  for (const leaf of [pages.right, pages.left, ...leaves]) group.add(leaf.group);

  const book = {
    group,
    pages,
    leaves,
    rest: shared.rest,
    top: BLOCK,
    get width() {
      return shared.width.value;
    },
    // The open book's whole size, cover included.
    get spread() {
      return { width: 2 * (book.width + COVER.margin), depth: 1 + 2 * COVER.margin };
    },
    // Pages `aspect` wide: the blocks and cover are made again round them.
    setAspect(aspect) {
      if (cover.geometry && Math.abs(aspect - book.width) < 1e-3) return;
      shared.width.value = aspect;
      // Its profile, inset by the rounding the bevel adds back.
      const shape = new THREE.Shape().moveTo(ROUND, ROUND).lineTo(aspect - ROUND, ROUND);
      for (let i = 0; i <= 48; i++) {
        const s = aspect - ((aspect - ROUND) * i) / 48;
        shape.lineTo(Math.min(s, aspect - ROUND), BLOCK - UNDER - ROUND - dropAt(s, aspect));
      }
      const block = new THREE.ExtrudeGeometry(shape, {
        depth: 1 - 2 * ROUND,
        bevelThickness: ROUND,
        bevelSize: ROUND,
        bevelSegments: 5,
        curveSegments: 1,
      }).translate(0, 0, ROUND - 0.5);
      for (const mesh of blocks) {
        mesh.geometry?.dispose();
        mesh.geometry = block;
      }
      cover.geometry?.dispose();
      const { width, depth } = book.spread;
      cover.geometry = new RoundedBoxGeometry(width, COVER.thickness, depth, 3, COVER.thickness / 2).translate(
        0,
        -COVER.thickness / 2,
        0,
      );
    },
    // The middle of the right-hand page lying flat, `height` above its block.
    pageCentre: (height = 0) => new THREE.Vector3(book.width / 2, BLOCK + height, 0),
    // Lets go of every picture.
    clear() {
      for (const leaf of [pages.right, pages.left, ...leaves]) leaf.print(null);
    },
  };
  book.setAspect(16 / 9);
  for (const leaf of leaves) leaf.group.visible = false;
  return book;
}
