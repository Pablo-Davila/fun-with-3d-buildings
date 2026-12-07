// Pinned download locations for every asset source; scripts/fetch-assets.js reads `url`.
const KHRONOS = 'https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/e124e8d8d7330a5372bc2b4d00d39a4a9d7997ea/Models/';
const THREE_MODELS = 'https://raw.githubusercontent.com/mrdoob/three.js/r180/examples/models/gltf/';
const QUATERNIUS = 'https://raw.githubusercontent.com/trebeljahr/quaternius-showcase/0128ca510d653bb04d6d1e4885bd8890b5050b4f/public/glb/';
const PMNDRS = 'https://raw.githubusercontent.com/pmndrs/market-assets/c9cfa0236a012093edd5affe200808752375bd90/files/models/';
const KAYKIT = 'https://raw.githubusercontent.com/KayKit-Game-Assets/';
const TILAK = 'https://raw.githubusercontent.com/tilakpatell/tilakverse-assets/85064399bbdacc0e8cc50807179490314bc4ff1c/quaternius/';

export const MIXAMO = 'Mixamo (mixamo.com), as redistributed in the three.js examples';
export const ROME = 'mirada for ro.me, as redistributed in the three.js examples';

// Khronos sample assets carry per-asset legal metadata, read when credits are written.
export const khronos = name => ({ url: KHRONOS + name + '/glTF-Binary/' + name + '.glb', page: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/' + name, metadata: KHRONOS + name + '/metadata.json' });
export const three = (file, credit) => ({ url: THREE_MODELS + file, page: 'https://github.com/mrdoob/three.js/tree/r180/examples/models/gltf', credit });
export const polyhaven = (id, res = '1k') => ({ polyhaven: id, res, page: 'https://polyhaven.com/a/' + id });
export const quaternius = path => ({ url: QUATERNIUS + path, page: 'https://quaternius.com', credit: 'Quaternius (quaternius.com), CC0 1.0' });
export const kenney = name => ({ url: PMNDRS + name + '/model.gltf', page: 'https://kenney.nl', credit: 'Kenney (kenney.nl), CC0 1.0, via the pmndrs market' });
export const ual = path => ({ url: TILAK + path, page: 'https://quaternius.com/packs/universalanimationlibrary.html', credit: 'Quaternius Universal Animation Library, CC0 1.0' });
// Poly Pizza hosts single models from many authors; `page` is the model's id on poly.pizza, `file` its static .glb id.
export const polypizza = (page, file, author, licence = 'CC0 1.0') =>
  ({ url: `https://static.poly.pizza/${file}.glb`, page: 'https://poly.pizza/m/' + page, credit: `${author}, ${licence}, via Poly Pizza` });
// Several Poly Pizza models from one bundle, merged into one file (shapes of one plant).
export const polypizzaSet = (bundle, files, author, licence = 'CC0 1.0') => ({
  url: `https://static.poly.pizza/${files[0]}.glb`, merge: files.slice(1).map(file => `https://static.poly.pizza/${file}.glb`),
  page: 'https://poly.pizza/bundle/' + bundle, credit: `${author}, ${licence}, via Poly Pizza`,
});
// Kenney packs come as one zip from kenney.nl, downloaded by hand into assets/downloads/
// (the site blocks scripts); scripts/fetch-assets.js extracts the files the catalog names.
// A model downloaded by hand into assets/downloads/ (the site wants a sign-in). `more`:
// { materialsFrom: the downloaded file a rigged .fbx was made from, whose materials it takes }.
export const downloaded = (file, page, credit, more = {}) => ({ downloaded: file, page, credit, ...more });
export const kenneyPack = (pack, path) => ({ zip: `kenney_${pack}.zip`, entry: path, page: 'https://kenney.nl/assets/' + pack, credit: 'Kenney (kenney.nl), CC0 1.0' });
// KayKit packs on Kay Lousberg's GitHub: each model is a .gltf with its own buffer and the
// pack's one gradient atlas texture, fetched alongside it.
const KAYKIT_PACKS = {
  furniture: { repo: 'KayKit-Furniture-Bits-1.0', commit: '96d5930a8dbdb363409bbc2d3341718b00e17c9c', dir: 'addons/kaykit_furniture_bits/Assets/gltf/', texture: 'furniturebits_texture.png', page: 'https://kaylousberg.itch.io/furniture-bits' },
  city: { repo: 'KayKit-City-Builder-Bits-1.0', commit: '63976910ca04d16f0fc531b9c614244be8128713', dir: 'addons/kaykit_city_builder_bits/Assets/gltf/', texture: 'citybits_texture.png', page: 'https://kaylousberg.itch.io/city-builder-bits' },
  restaurant: { repo: 'KayKit-Restaurant-Bits-1.0', commit: '153c8a7535b48237854cb54ff6890679f8c574d1', dir: 'addons/kaykit_restaurant_bits/Assets/gltf/', texture: 'restaurantbits_texture.png', page: 'https://kaylousberg.itch.io/restaurant-bits' },
};
export const kaykit = (pack, name) => {
  const { repo, commit, dir, texture, page } = KAYKIT_PACKS[pack];
  const base = `${KAYKIT}${repo}/${commit}/${dir}`;
  return { url: base + name + '.gltf', include: { [name + '.bin']: { url: base + name + '.bin' }, [texture]: { url: base + texture } }, page, credit: 'Kay Lousberg (KayKit), CC0 1.0' };
};
// Microsoft Rocketbox avatars and animals (MIT): a rigged FBX each, its textures beside it; converted by scripts/fbx-to-gltf.js.
const ROCKETBOX = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/0943055db6ec570bcef9f2c8b41c9e5467c808f9/Assets/';
const rocketboxModel = (path, credit) => {
  const fbx = `${ROCKETBOX}${path}/Export/${path.split('/').pop()}.fbx`;
  return { fbx, textures: `${ROCKETBOX}${path}/Textures/`, url: fbx, page: 'https://github.com/microsoft/Microsoft-Rocketbox', credit };
};
export const rocketbox = path => rocketboxModel('Avatars/' + path, 'Microsoft Rocketbox avatars, MIT License');
// An animal is published without clips: `clipsFrom` names a model whose clips it takes
// ({ source, bones: { its bone: that model's bone } }, the root first; see scripts/retarget-clips.js).
export const rocketboxAnimal = (name, { source, bones }) => ({
  ...rocketboxModel('Animals/' + name, `Microsoft Rocketbox animals, MIT License; animation from ${source.credit}`),
  clipsFrom: { url: source.url, bones },
});
