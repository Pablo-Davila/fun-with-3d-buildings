import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

// three's Draco decoder needs a browser, so Draco-compressed files are decompressed here first.
let io;
async function withoutDraco(bytes) {
  io ??= new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  const document = await io.readBinary(new Uint8Array(bytes));
  for (const extension of document.getRoot().listExtensionsUsed())
    if (extension.extensionName === 'KHR_draco_mesh_compression') extension.dispose();
  return Buffer.from(await io.writeBinary(document));
}

// Real geometry, rigs and tracks; omit texture decoding in Node, retaining
// material names/groups so geometric measurements use the same mesh parts.
export async function loadModel(file) {
  let original = await readFile(new URL('../../assets/models/' + file, import.meta.url));
  if (original.includes('KHR_draco_mesh_compression')) original = await withoutDraco(original);
  const jsonLength = original.readUInt32LE(12);
  const json = JSON.parse(original.subarray(20, 20 + jsonLength));
  if (json.materials) json.materials = json.materials.map(m => ({ name: m.name }));
  const content = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([content, Buffer.alloc((4 - (content.length % 4)) % 4, 32)]);
  const bytes = Buffer.concat([original.subarray(0, 20), padded, original.subarray(20 + jsonLength)]);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(padded.length, 12);
  return new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}
