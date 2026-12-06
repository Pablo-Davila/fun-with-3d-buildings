// Draws the plants' leaf atlases with the installed threejs-trees into assets/textures/leaves/
// (see client/scene/leaf-atlases.js). Run it again after updating threejs-trees; npm test
// fails while the files differ from what it draws.
import { mkdir, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { drawLeafAtlas } from 'threejs-trees';
import { LEAF_SHAPES, atlasUrl, encodeAtlas } from '../client/scene/leaf-atlases.js';

const root = fileURLToPath(new URL('../', import.meta.url));
for (const shape of LEAF_SHAPES) {
  const file = root + atlasUrl(shape).slice(1);
  await mkdir(new URL('.', 'file://' + file), { recursive: true });
  const bytes = gzipSync(Buffer.concat(encodeAtlas(drawLeafAtlas(shape))), { level: 9 });
  await writeFile(file, bytes);
  console.log(`${atlasUrl(shape)}: ${Math.round(bytes.length / 1024)} KB`);
}
