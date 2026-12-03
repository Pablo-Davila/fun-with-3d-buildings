import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Real geometry, rigs and tracks; omit texture decoding in Node, retaining
// material names/groups so geometric measurements use the same mesh parts.
export async function loadModel(file) {
  const original = await readFile(new URL('../../assets/models/' + file, import.meta.url));
  const jsonLength = original.readUInt32LE(12);
  const json = JSON.parse(original.subarray(20, 20 + jsonLength));
  if (json.materials) json.materials = json.materials.map(m => ({ name: m.name }));
  const content = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([content, Buffer.alloc((4 - content.length % 4) % 4, 32)]);
  const bytes = Buffer.concat([original.subarray(0, 20), padded, original.subarray(20 + jsonLength)]);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(padded.length, 12);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}
