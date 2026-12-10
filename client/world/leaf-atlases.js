import * as THREE from 'three/webgpu';
import { species } from 'threejs-trees';

/*
 * Leaf textures drawn ahead of time. threejs-trees draws a leaf shape's atlas on the main thread the first
 * time it grows: 0.2 s for broad leaves, 0.7 s for needles. `npm run atlases` draws them into
 * assets/textures/leaves/ instead, and the stage loads them behind the start screen. A test checks that they
 * match the installed threejs-trees.
 *
 * Only these two shapes: threejs-trees takes ready atlases only for "colonization" trees. Palms, ferns and
 * grass still draw their own.
 */
export const LEAF_SHAPES = ['broad', 'needle'];
export const atlasUrl = shape => `/assets/textures/leaves/${shape}.bin`;

// The file, gzipped: the width (uint32, little-endian), then each mip level's RGBA bytes, largest first.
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
  if (levels.reduce((n, l) => n + l.data.length, 4) !== bytes.length)
    throw new Error('Leaf atlas has the wrong length');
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
 * Loads the atlases as an asset library for createVegetationLayers' `assets` (with `style: 'textured'`)
 * holding these leaves and nothing else. threejs-trees draws any shape that fails to load.
 */
export async function loadLeafLibrary() {
  const textures = Object.fromEntries(
    await Promise.all(
      LEAF_SHAPES.map(shape =>
        loadAtlas(shape).then(
          tex => [shape, tex],
          error => {
            console.warn('Leaf atlas not loaded; threejs-trees draws it', error);
            return [shape, null];
          },
        ),
      ),
    ),
  );
  const shapeOf = name => (species[name]?.leafShape === 'none' ? 'broad' : species[name]?.leafShape);
  return {
    hasModel: () => false,
    model: async () => null,
    bark: async () => null,
    ground: async () => null,
    leaves: async name => (textures[shapeOf(name)] ? { color: textures[shapeOf(name)] } : null),
  };
}
