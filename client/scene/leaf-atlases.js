import * as THREE from 'three/webgpu';
import { species } from 'threejs-trees';

/*
 * The plants' leaf textures, drawn ahead of time. threejs-trees draws each leaf shape's
 * atlas (four leaf pictures and their mipmaps) pixel by pixel on the main thread the first
 * time a plant with that shape grows: 0.2 s for broad leaves and 0.7 s for needles, each one
 * frame the page stands still. `npm run atlases` (scripts/leaf-atlases.js) draws them with
 * the installed threejs-trees into assets/textures/leaves/, and the stage loads them while the
 * start screen shows, so a place's plants grow without that pause. A test checks the files
 * still match what threejs-trees draws.
 *
 * threejs-trees takes a ready atlas only through its asset library hook, which dresses
 * "colonization" trees (every species with broad leaves or needles), so only those two shapes
 * are drawn ahead; palms, ferns and grass blades still draw their own on first use.
 */
export const LEAF_SHAPES = ['broad', 'needle'];
export const atlasUrl = shape => `/assets/textures/leaves/${shape}.bin`;

// File layout, gzipped: the atlas width (uint32, little-endian), then each mip level's
// RGBA bytes from the full size down to 1×1, as threejs-trees' drawLeafAtlas returns them.
export function encodeAtlas({ data, size, mipmaps }) {
  const header = new Uint8Array(4);
  new DataView(header.buffer).setUint32(0, size, true);
  return [header, data, ...mipmaps.map(m => m.data)];
}
export function decodeAtlas(bytes) {
  const size = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
  const levels = [];
  for (let s = size, offset = 4; s >= 1; s >>= 1) {
    levels.push({ data: bytes.subarray(offset, offset + s * s * 4), width: s, height: s });
    offset += s * s * 4;
  }
  if (levels.reduce((n, l) => n + l.data.length, 4) !== bytes.length) throw new Error('Leaf atlas has the wrong length');
  return levels;
}

// The texture as threejs-trees makes its own (getLeafTexture).
function atlasTexture(levels) {
  const tex = new THREE.DataTexture(levels[0].data, levels[0].width, levels[0].height, THREE.RGBAFormat);
  tex.mipmaps = levels;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

async function loadAtlas(shape) {
  const response = await fetch(atlasUrl(shape));
  if (!response.ok) throw new Error(`${atlasUrl(shape)}: ${response.status}`);
  const unzipped = response.body.pipeThrough(new DecompressionStream('gzip'));
  return atlasTexture(decodeAtlas(new Uint8Array(await new Response(unzipped).arrayBuffer())));
}

/*
 * Loads the atlases and resolves to an asset library for createVegetationLayers' `assets`
 * (with `style: 'textured'`) that hands threejs-trees these leaves and nothing else: no
 * models, bark or ground, so every plant is generated and dressed as without one. A shape
 * that fails to load is left to threejs-trees to draw.
 */
export async function loadLeafLibrary() {
  const textures = Object.fromEntries(await Promise.all(LEAF_SHAPES.map(shape => loadAtlas(shape).then(
    tex => [shape, tex], error => { console.warn('Leaf atlas not loaded; threejs-trees draws it', error); return [shape, null]; }))));
  const shapeOf = name => species[name]?.leafShape === 'none' ? 'broad' : species[name]?.leafShape;
  return {
    hasModel: () => false,
    model: async () => null,
    bark: async () => null,
    ground: async () => null,
    leaves: async name => textures[shapeOf(name)] ? { color: textures[shapeOf(name)] } : null,
  };
}
