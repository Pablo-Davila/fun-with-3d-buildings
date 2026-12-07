/*
 * Reads a rigged FBX character (Microsoft Rocketbox, or one rigged on Mixamo) into a glTF-Transform document:
 * three.js parses the FBX, GLTFExporter writes it, and the TGA textures each material
 * names (in the avatar's Textures folder) are decoded, shrunk and attached.
 * Biped bone names lose their Bip01/Bip02 number so every avatar shares one rig,
 * and a person gets a one-frame `TPose` clip that raises the upper arms from the
 * file's A-pose bind pose, as the humanoid retargeting expects of a rest clip.
 * A model published without clips (the Rocketbox animals) can take another model's
 * clips (`clipsFrom`: its .glb and a bone map), baked onto its bones by retarget-clips.js.
 */
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { resolveObjectURL } from 'node:buffer';
import { bakeClips } from './retarget-clips.js';

// GLTFExporter reads its output blobs with FileReader, which Node lacks.
globalThis.FileReader ??= class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(buffer => { this.result = buffer; this.onloadend?.(); }); }
  readAsDataURL(blob) {
    blob.arrayBuffer().then(buffer => { this.result = `data:${blob.type};base64,` + Buffer.from(buffer).toString('base64'); this.onloadend?.(); });
  }
};

const TEXTURE_SIZE = 1024;

function parseFbx(bytes) {
  // Textures are attached afterwards from the TGA files, so the FBX's own references are not loaded.
  const load = THREE.TextureLoader.prototype.load;
  THREE.TextureLoader.prototype.load = url => Object.assign(new THREE.Texture(), { userData: { file: url.split(/[\\/]/).pop() } });
  try { return new FBXLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), ''); }
  finally { THREE.TextureLoader.prototype.load = load; }
}

// A clip holding the bind pose with both upper arms turned to point straight out sideways.
function tPose(root) {
  root.updateMatrixWorld(true);
  const tracks = ['Bip_L_UpperArm', 'Bip_R_UpperArm'].map(name => {
    const arm = root.getObjectByName(name), elbow = arm.getObjectByName(name.replace('UpperArm', 'Forearm'));
    const from = elbow.getWorldPosition(new THREE.Vector3()).sub(arm.getWorldPosition(new THREE.Vector3())).normalize();
    const to = new THREE.Vector3(Math.sign(from.x), 0, 0);
    const world = new THREE.Quaternion().setFromUnitVectors(from, to).multiply(arm.getWorldQuaternion(new THREE.Quaternion()));
    const local = arm.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world);
    return new THREE.QuaternionKeyframeTrack(name + '.quaternion', [0], local.toArray());
  });
  return new THREE.AnimationClip('TPose', 0, tracks);
}

// A texture the FBX embeds (as Mixamo's do) is a blob URL FBXLoader made of its bytes,
// flipped to match the FBX's bottom-up texture coordinates; any other is a TGA file beside the model.
async function texture(document, download, url, { alpha }) {
  let image;
  if (url.startsWith('blob:')) image = sharp(Buffer.from(await resolveObjectURL(url).arrayBuffer())).flip();
  else {
    const tga = new TGALoader().parse(new Uint8Array(await download(url)).buffer);
    image = sharp(Buffer.from(tga.data.buffer), { raw: { width: tga.width, height: tga.height, channels: 4 } });
    // TGALoader keeps the file's bottom-up row order and asks three.js to flip it.
    if (tga.flipY) image = image.flip();
  }
  image = image.resize(TEXTURE_SIZE, TEXTURE_SIZE, { fit: 'inside' });
  const bytes = alpha ? await image.png().toBuffer() : await image.removeAlpha().jpeg({ quality: 88 }).toBuffer();
  return document.createTexture(url.startsWith('blob:') ? '' : url.split('/').pop()).setImage(bytes).setMimeType(alpha ? 'image/png' : 'image/jpeg');
}

// The other model's scene and clips, read without its textures (Node has no image decoder).
async function readClipSource(url, { download, io }) {
  const document = await io.readBinary(await download(url));
  for (const texture of document.getRoot().listTextures()) texture.dispose();
  const bytes = await io.writeBinary(document);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
}

export async function readFbx({ fbx, textures, clipsFrom }, { download, io }) {
  const root = parseFbx(await download(fbx));
  root.traverse(node => { if (node.isBone) node.name = node.name.replace(/^Bip0\d/, 'Bip'); });
  const clips = clipsFrom ? bakeClips(root, await readClipSource(clipsFrom.url, { download, io }), clipsFrom.bones)
    : root.getObjectByName('Bip_L_UpperArm') ? [tPose(root)] : [];
  // The exporter writes plain materials; their maps are attached below from the files the FBX names.
  const maps = {};
  root.traverse(node => {
    if (!node.isMesh) return;
    const plain = material => {
      maps[material.name] = { color: material.map?.userData.file, normal: material.normalMap?.userData.file };
      return new THREE.MeshStandardMaterial({ name: material.name, roughness: .8, transparent: material.transparent });
    };
    node.material = Array.isArray(node.material) ? node.material.map(plain) : plain(node.material);
  });
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: clips });
  const document = await io.readBinary(new Uint8Array(glb));
  for (const material of document.getRoot().listMaterials()) {
    const { color, normal } = maps[material.getName()], alpha = material.getAlphaMode() === 'BLEND';
    if (color) material.setBaseColorTexture(await texture(document, download, color.startsWith('blob:') ? color : textures + color, { alpha }));
    if (alpha) material.setAlphaMode('MASK').setAlphaCutoff(.5);
    else if (normal) material.setNormalTexture(await texture(document, download, normal.startsWith('blob:') ? normal : textures + normal, { alpha: false }));
  }
  return document;
}
