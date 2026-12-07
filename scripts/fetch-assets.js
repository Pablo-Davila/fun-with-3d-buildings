// Downloads every catalog asset into assets/ (models nested by category), compresses
// models (Meshopt or Draco geometry, WebP textures), trims animation libraries to the
// clips the catalog uses, and writes assets/CREDITS.md and assets/credits.json.
// Existing files are kept unless --force is passed. Usage: npm run assets [-- --force]
import { mkdir, writeFile, readFile, access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { NodeIO, Logger } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, textureCompress, meshopt, draco, mergeDocuments, copyToDocument, unpartition, weld, simplify } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { trimSketchfabNames, cropMeshes, paintMaterials, recolorTextures } from './asset-edits.js';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import { Matrix4, Vector3, Quaternion } from 'three';
import { readFbx } from './fbx-to-gltf.js';
import { modelFiles, textures, HUMANOID_ACTIONS, HUMANOID_SOURCES } from '../shared/catalog/index.js';

const root = new URL('../assets/', import.meta.url);
const force = process.argv.includes('--force');
const headers = { 'User-Agent': 'jev-and-3d-asset-fetch' };
const exists = path => access(path).then(() => true, () => false);

async function download(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(url + ' returned HTTP ' + response.status);
  return Buffer.from(await response.arrayBuffer());
}
const json = async url => JSON.parse((await download(url)).toString());

// A file inside a hand-downloaded pack zip in assets/downloads/ (see kenneyPack in sources.js).
async function unzipEntry({ zip, entry, page }) {
  const path = new URL('downloads/' + zip, root);
  if (!await exists(path)) throw new Error(`download ${page} and save the zip as assets/downloads/${zip}`);
  const { stdout } = await promisify(execFile)('unzip', ['-p', fileURLToPath(path), '*' + entry], { encoding: 'buffer', maxBuffer: 1e8 });
  if (!stdout.length) throw new Error(`${entry} is not in ${zip}`);
  return stdout;
}

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;
const logger = new Logger(Logger.Verbosity.WARN);
const io = new NodeIO().setLogger(logger).registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

// Poly Haven serves glTF as a .gltf file plus separate buffers and textures.
async function readPolyHaven({ polyhaven, res }, cutout) {
  const files = await json('https://api.polyhaven.com/files/' + polyhaven);
  const document = await readGltf(files.gltf[res].gltf);
  if (cutout && files.Alpha) await addCutout(document, files.Alpha[res]);
  return document;
}
// A .gltf with its buffers and images, either listed in `include` or embedded as data URIs.
async function readGltf(entry) {
  const dir = await mkdtemp(join(tmpdir(), 'jev-and-3d-'));
  try {
    const main = join(dir, 'model.gltf');
    await writeFile(main, await download(entry.url));
    for (const [path, include] of Object.entries(entry.include ?? {})) {
      await mkdir(dirname(join(dir, path)), { recursive: true });
      await writeFile(join(dir, path), await download(include.url));
    }
    return await io.read(main);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

// Poly Haven ships foliage alpha as a separate map that its glTF omits; merge it into
// the base color's alpha channel and mark the materials as cutouts so leaves have shape.
async function addCutout(document, alpha) {
  const mask = await download((alpha.png ?? alpha.jpg).url);
  for (const material of document.getRoot().listMaterials()) {
    const texture = material.getBaseColorTexture();
    if (!texture) continue;
    const { width, height } = await sharp(texture.getImage()).metadata();
    const channel = await sharp(mask).resize(width, height).greyscale().raw().toBuffer();
    // Two passes: sharp runs removeAlpha after joinChannel within one pipeline.
    const rgb = await sharp(texture.getImage()).removeAlpha().png().toBuffer();
    texture.setImage(await sharp(rgb).joinChannel(channel, { raw: { width, height, channels: 1 } }).png().toBuffer()).setMimeType('image/png');
    material.setAlphaMode('MASK').setAlphaCutoff(.5);
  }
}

// Drops every node that neither is, contains nor sits inside a kept node.
function keepNodes(document, names) {
  const contains = node => names.includes(node.getName()) || node.listChildren().some(contains);
  const trim = node => { if (!contains(node)) node.dispose(); else if (!names.includes(node.getName())) node.listChildren().forEach(trim); };
  for (const scene of document.getRoot().listScenes()) scene.listChildren().forEach(trim);
}

// Foliage (or sails) drawn as blended cards sorts wrongly, casts no shadow and is covered by the
// see-through sea; as cutouts (alpha-tested) they draw in any order and cast shaped shadows.
function cutoutFoliage(document) {
  for (const material of document.getRoot().listMaterials())
    if (material.getAlphaMode() === 'BLEND' && material.getBaseColorTexture()) material.setAlphaMode('MASK').setAlphaCutoff(.5);
}

// Names as three.js stores them (PropertyBinding drops '.', ':', '/', '[', ']'): "UpperLeg.L" is UpperLegL.
const cleanName = name => name.replace(/\s/g, '_').replace(/[[\].:/]/g, '');
// Only skeleton joints: a mesh node may share a bone's name ("Body").
const joints = document => [...new Set(document.getRoot().listSkins().flatMap(skin => skin.listJoints()))];
// Renames bones ({ old: new }, in order); animations and skins point at nodes, not names, so the file's own clips still play.
function renameBones(document, map) {
  for (const [from, to] of Object.entries(map)) {
    const node = joints(document).find(n => cleanName(n.getName()) === from);
    if (!node) throw new Error(`rename: no ${from} in the file`);
    node.setName(to);
  }
}
// Re-hangs bones the file attaches to the wrong parent (`reparent`: { bone: new
// parent }), each staying where it rests, so skinning (inverse bind matrices are in
// world space) is unchanged. The bone's own keyframes were made for the old parent
// and go; the catalog animates these characters with the shared humanoid library.
function reparentBones(document, map) {
  const nodes = new Map(joints(document).map(node => [cleanName(node.getName()), node]));
  for (const [name, parentName] of Object.entries(map)) {
    const node = nodes.get(name), parent = nodes.get(parentName);
    if (!node || !parent) throw new Error(`reparent: no ${node ? parentName : name} in the file`);
    const local = new Matrix4().fromArray(parent.getWorldMatrix()).invert().multiply(new Matrix4().fromArray(node.getWorldMatrix()));
    parent.addChild(node);
    const t = new Vector3(), r = new Quaternion(), s = new Vector3();
    local.decompose(t, r, s);
    node.setTranslation(t.toArray()).setRotation(r.toArray()).setScale(s.toArray());
    for (const animation of document.getRoot().listAnimations())
      for (const channel of animation.listChannels()) if (channel.getTargetNode() === node) { channel.getSampler().dispose(); channel.dispose(); }
  }
}

// An animation library keeps only the clips the catalog uses (plus its rest pose),
// and only what retargeting reads: body bone rotations and the hips' movement
// (finger motion is half the data and barely visible). Meshes go.
const FINGER = /index|middle|ring|pinky|thumb/i;
function trimLibrary(document, key, rest) {
  const used = new Set([rest, ...Object.values(HUMANOID_ACTIONS).filter(a => a.from === key).map(a => a.clip)]);
  for (const animation of document.getRoot().listAnimations()) {
    // Disposing an animation leaves its samplers (and their keyframes) alive, so they go first.
    if (!used.has(animation.getName())) { animation.listSamplers().forEach(x => x.dispose()); animation.dispose(); continue; }
    for (const channel of animation.listChannels()) {
      const name = channel.getTargetNode()?.getName() ?? '', path = channel.getTargetPath();
      const keep = path === 'rotation' ? !FINGER.test(name) || animation.getName() === rest : path === 'translation' && name === 'pelvis';
      if (!keep) { channel.getSampler().dispose(); channel.dispose(); }
    }
  }
  for (const node of document.getRoot().listNodes()) node.setMesh(null).setSkin(null);
}

const readOne = url => url.endsWith('.gltf') ? readGltf({ url }) : download(url).then(bytes => io.readBinary(bytes));
// Adds the parts of another model drawn with `materials` (a flame from another fire) to this
// one's scene, moved by `at` ([x, y, z], in this model's units) and scaled by `scale`.
async function addPart(document, { source, materials, at = [0, 0, 0], scale = 1 }) {
  const part = await readSource(source);
  for (const mesh of part.getRoot().listMeshes())
    for (const primitive of mesh.listPrimitives()) if (!materials.includes(primitive.getMaterial()?.getName())) primitive.dispose();
  for (const node of part.getRoot().listNodes()) if (node.getMesh() && !node.getMesh().listPrimitives().length) node.setMesh(null);
  const [partScene] = part.getRoot().listScenes(), holder = part.createNode('added_' + materials.join('_')).setTranslation(at).setScale([scale, scale, scale]);
  partScene.listChildren().forEach(node => holder.addChild(node));
  partScene.addChild(holder);
  await part.transform(prune());
  mergeDocuments(document, part);
  const [scene, ...others] = document.getRoot().listScenes();
  for (const other of others) { other.listChildren().forEach(node => scene.addChild(node)); other.dispose(); }
  await document.transform(unpartition());
}

// Gives an FBX conversion the materials of the model it came from (normal and roughness maps,
// cut-out hair), matched by name (Mixamo appends "mat"). The FBX's texture coordinates run
// bottom-up, so they are turned to glTF's top-down to fit those textures.
function takeMaterials(document, original) {
  const byName = new Map(original.getRoot().listMaterials().map(m => [m.getName(), m]));
  const copies = copyToDocument(document, original, [...byName.values()]);
  for (const mesh of document.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
    const old = primitive.getMaterial(), from = byName.get(old?.getName().replace(/mat$/, ''));
    if (!from) throw new Error(`materialsFrom: no material ${old?.getName()}`);
    primitive.setMaterial(copies.get(from));
    for (const uv of primitive.listSemantics().filter(s => s.startsWith('TEXCOORD')).map(s => primitive.getAttribute(s))) {
      const values = uv.getArray().slice();
      for (let i = 1; i < values.length; i += 2) values[i] = 1 - values[i];
      uv.setArray(values);
    }
    old.dispose();
  }
}

// A source with `merge` files gets their models added to its own scene.
async function readSource(source, cutout) {
  if (source.polyhaven) return readPolyHaven(source, cutout);
  if (source.fbx) return readFbx(source, { download, io });
  if (source.downloaded) {
    const path = new URL('downloads/' + source.downloaded, root);
    if (!await exists(path)) throw new Error(`download ${source.page} and save it as assets/downloads/${source.downloaded}`);
    // A rigged FBX (from Mixamo) carries its textures inside, or takes the full materials of
    // the model it was rigged from.
    if (source.downloaded.endsWith('.fbx')) {
      const document = await readFbx({ fbx: path.href }, { download: url => readFile(new URL(url)), io });
      if (source.materialsFrom) takeMaterials(document, await io.readBinary(await readFile(new URL('downloads/' + source.materialsFrom, root))));
      return document;
    }
    return io.readBinary(await readFile(path));
  }
  // A .gltf whose buffers and images are listed in `include` (KayKit) is read with them.
  const document = source.include ? await readGltf(source) : await readOne(source.url);
  for (const url of source.merge ?? []) {
    mergeDocuments(document, await readOne(url));
    const [scene, ...others] = document.getRoot().listScenes();
    for (const other of others) { other.listChildren().forEach(node => scene.addChild(node)); other.dispose(); }
  }
  // Each merged file brings its own buffer; a .glb holds one.
  if (source.merge) await document.transform(unpartition());
  return document;
}

async function buildModel({ file, source, subject = {}, library, shapes }) {
  const target = new URL('models/' + file, root);
  if (!force && await exists(target)) return;
  await mkdir(new URL('.', target), { recursive: true });
  // VRM extensions (expressions, spring bones, MToon) are unknown to glTF-Transform, so VRM files are kept as published.
  if (subject.vrm) { await writeFile(target, await download(source.url)); return console.log('model', file); }
  const document = await readSource(source, Boolean(subject.sway));
  document.setLogger(logger);
  if (subject.addPart) await addPart(document, subject.addPart);
  // A multi-model file keeps the named nodes, or else the subject's shapes.
  if (subject.keep ?? shapes) keepNodes(document, subject.keep ?? shapes);
  for (const node of document.getRoot().listNodes()) if (subject.drop?.includes(node.getName())) node.dispose();
  if (subject.sway || subject.cutout) cutoutFoliage(document);
  for (const material of document.getRoot().listMaterials()) if (subject.twoSided?.includes(material.getName())) material.setDoubleSided(true);
  if (subject.trimNames) trimSketchfabNames(document);
  if (subject.crop) cropMeshes(document, subject.crop);
  if (subject.paint) paintMaterials(document, subject.paint);
  if (subject.recolor) await recolorTextures(document, subject.recolor);
  // A heavy source keeps `simplify` of its triangles (meshoptimizer), its silhouette first.
  if (subject.simplify) await document.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: subject.simplify, error: .01 }));
  if (subject.rename) renameBones(document, subject.rename);
  if (subject.reparent) reparentBones(document, subject.reparent);
  if (library) trimLibrary(document, Object.keys(HUMANOID_SOURCES).find(k => HUMANOID_SOURCES[k] === library), library.rest);
  // textureCompress below leaves KTX2 textures as they are, and the app has no KTX2 loader.
  if (document.getRoot().listExtensionsUsed().some(e => e.extensionName === 'KHR_texture_basisu')) throw new Error(`${file}: the source has KTX2 textures, which the app does not load; use a source with PNG, JPEG or WebP textures`);
  // Geometry is re-encoded below, so a Draco-compressed source drops its Draco first.
  document.getRoot().listExtensionsUsed().find(e => e.extensionName === 'KHR_draco_mesh_compression')?.dispose();
  // Meshopt quantization re-centres each mesh into its node transform, which moves the
  // pivots of parts the app rotates (clock hands, wheels, fan blades); those models use
  // Draco, which dequantizes inside the decoder. An already-quantized source is not
  // quantized again (that breaks morph targets).
  const quantized = document.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_meshopt_compression');
  const pivots = subject.clock || subject.wheels || subject.spin;
  const geometry = quantized ? [] : pivots ? [draco()] : [meshopt({ encoder: MeshoptEncoder, level: 'medium' })];
  await document.transform(dedup(), prune({ keepLeaves: Boolean(library) }), resample({ tolerance: library ? 1e-3 : 1e-4 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [2048, 2048] }), ...geometry);
  await writeFile(target, await io.writeBinary(document));
  console.log('model', file);
}

// Runs `task` over `items`, a few at a time.
async function pool(items, size, task) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await task(queue.shift()); }));
}

async function credit(source = {}) {
  if (source.metadata) {
    const { legal } = await json(source.metadata);
    return legal.map(l => `© ${l.year} ${l.owner}, ${l.license} (${l.what})`).join('; ');
  }
  if (source.polyhaven) {
    const info = await json('https://api.polyhaven.com/info/' + source.polyhaven);
    return 'Poly Haven, CC0. Authors: ' + Object.keys(info.authors).join(', ');
  }
  return source.credit;
}

await Promise.all(['models', 'textures'].map(dir => mkdir(new URL(dir, root), { recursive: true })));
await pool(modelFiles, 4, async entry => {
  try { await buildModel(entry); } catch (error) { console.error('FAILED', entry.file, error.message); process.exitCode = 1; }
});
// Particle sprites are shrunk to 128 px: they are drawn small and blurred anyway.
for (const { file, source } of Object.values(textures)) {
  const target = new URL('textures/' + file, root);
  if (!force && await exists(target)) continue;
  try {
    await mkdir(new URL('.', target), { recursive: true });
    const bytes = source.zip ? await sharp(await unzipEntry(source)).resize(128, 128).png().toBuffer() : await download(source.url);
    await writeFile(target, bytes);
    console.log('texture', file);
  } catch (error) { console.error('FAILED', file, error.message); process.exitCode = 1; }
}

// Credits for every file, keyed by its path under assets/; docs/ASSETS.md is built from credits.json.
const credits = {};
await pool(modelFiles, 6, async ({ file, source, subject, library }) => {
  credits['models/' + file] = { label: subject?.label ?? 'humanoid animation library', credit: await credit(source), page: source.page };
});
for (const { file, source } of Object.values(textures)) credits['textures/' + file] = { label: file, credit: source.credit, page: source.page ?? source.url };
const sorted = Object.fromEntries(Object.entries(credits).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(new URL('credits.json', root), JSON.stringify(sorted, null, 1) + '\n');
const lines = ['# Asset credits', '', 'Generated by `npm run assets` from shared/catalog/.', ''];
for (const [path, { label, credit, page }] of Object.entries(sorted)) lines.push(`- **${label}** (\`${path}\`): ${credit}. ${page}`);
await writeFile(new URL('CREDITS.md', root), lines.join('\n') + '\n');
console.log('credits written');
