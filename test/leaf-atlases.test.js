import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { drawLeafAtlas, species } from 'threejs-trees';
import { LEAF_SHAPES, atlasUrl, decodeAtlas } from '../client/world/leaf-atlases.js';

test('the leaf atlases drawn ahead match what threejs-trees draws (else run npm run atlases)', async () => {
  for (const shape of LEAF_SHAPES) {
    const levels = decodeAtlas(gunzipSync(await readFile(new URL('..' + atlasUrl(shape), import.meta.url))));
    const drawn = drawLeafAtlas(shape);
    const expected = [{ data: drawn.data, size: drawn.size }, ...drawn.mipmaps];
    assert.equal(levels.length, expected.length, shape);
    levels.forEach((level, i) => {
      assert.equal(level.width, expected[i].size, `${shape} level ${i}`);
      assert.ok(Buffer.from(level.data).equals(Buffer.from(expected[i].data)), `${shape} level ${i} differs`);
    });
  }
});

test('every species dressed from the asset library has a leaf shape drawn ahead', () => {
  // threejs-trees dresses only colonization trees from the library; 'none' uses the broad atlas.
  for (const [name, s] of Object.entries(species))
    if (s.kind === 'colonization')
      assert.ok(LEAF_SHAPES.includes(s.leafShape === 'none' ? 'broad' : s.leafShape), name);
});
