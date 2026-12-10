// Edits `npm run assets` makes to a model, from its catalog entry: trimNames, crop, paint and recolor.
import sharp from 'sharp';

// Sketchfab's exporter appends the node's index to every name ("mixamorig:Hips_01",
// "upper_arm.L_050"); the rig maps name bones without it.
export function trimSketchfabNames(document) {
  for (const node of document.getRoot().listNodes()) node.setName(node.getName().replace(/_\d+$/, ''));
}

// Drops triangles whose middle is outside `box` ({ x: [min, max], y, z }, the mesh's units; a missing axis
// keeps all).
export function cropMeshes(document, box) {
  for (const mesh of document.getRoot().listMeshes())
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute('POSITION'),
        indices = primitive.getIndices();
      if (!indices) throw new Error('crop: a primitive without indices');
      const kept = [],
        at = new Array(3),
        triangle = [0, 0, 0];
      for (let i = 0; i < indices.getCount(); i += 3) {
        for (let k = 0; k < 3; k++) triangle[k] = indices.getScalar(i + k);
        const middle = [0, 1, 2].map(
          axis => triangle.reduce((sum, v) => sum + position.getElement(v, at)[axis], 0) / 3,
        );
        if (['x', 'y', 'z'].every((axis, a) => !box[axis] || (middle[a] >= box[axis][0] && middle[a] <= box[axis][1])))
          kept.push(...triangle);
      }
      indices.setArray(new Uint32Array(kept));
    }
}

const linear = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const hexRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

// `paint`: { material name: '#rrggbb' } sets a flat-colored material's base color (sRGB).
export function paintMaterials(document, paint) {
  for (const [name, hex] of Object.entries(paint)) {
    const material = document
      .getRoot()
      .listMaterials()
      .find(m => m.getName() === name);
    if (!material) throw new Error(`paint: no material ${name}`);
    material.setBaseColorFactor([...hexRgb(hex).map(linear), material.getBaseColorFactor()[3]]);
  }
}

function hsl([r, g, b]) {
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function rgb([h, s, l]) {
  const c = (1 - Math.abs(2 * l - 1)) * s,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [r + m, g + m, b + m];
}
const within = (value, [lo, hi]) => (lo <= hi ? value >= lo && value <= hi : value >= lo || value <= hi); // hue ranges may wrap past 360

// recolor: { material: [{ where: { hue: [°, °], sat: [0–1, 0–1], light: [0–1, 0–1] }, color, contrast }] }.
// Texels inside `where` take `color`'s hue and saturation; their lightness keeps its variation (× `contrast`,
// default 1), so folds and strands stay. The first matching rule wins.
export async function recolorTextures(document, recolor) {
  for (const [name, rules] of Object.entries(recolor)) {
    const material = document
      .getRoot()
      .listMaterials()
      .find(m => m.getName() === name);
    const texture = material?.getBaseColorTexture();
    if (!texture) throw new Error(`recolor: no textured material ${name}`);
    const { data, info } = await sharp(Buffer.from(texture.getImage()))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const texels = data.length / 4,
      colors = new Float32Array(texels * 3),
      rule = new Int8Array(texels).fill(-1);
    const sums = rules.map(() => [0, 0]);
    for (let i = 0; i < texels; i++) {
      const c = hsl([data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255]);
      colors.set(c, i * 3);
      const r = rules.findIndex(
        ({ where = {} }) =>
          (!where.hue || within(c[0], where.hue)) &&
          (!where.sat || within(c[1], where.sat)) &&
          (!where.light || within(c[2], where.light)),
      );
      if (r < 0) continue;
      rule[i] = r;
      sums[r][0] += c[2];
      sums[r][1]++;
    }
    const targets = rules.map(({ color, contrast = 1 }, r) => ({
      color: hsl(hexRgb(color)),
      contrast,
      mean: sums[r][1] ? sums[r][0] / sums[r][1] : 0,
    }));
    for (let i = 0; i < texels; i++) {
      if (rule[i] < 0) continue;
      const {
        color: [h, s, l],
        contrast,
        mean,
      } = targets[rule[i]];
      const out = rgb([h, s, Math.min(1, Math.max(0, l + (colors[i * 3 + 2] - mean) * contrast))]);
      for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.round(out[k] * 255);
    }
    texture.setImage(await sharp(data, { raw: info }).png().toBuffer()).setMimeType('image/png');
    console.log(
      `recolor ${name}: ${sums.map(([, n], r) => `${rules[r].color} ${((100 * n) / texels).toFixed(1)}%`).join(', ')}`,
    );
  }
}
