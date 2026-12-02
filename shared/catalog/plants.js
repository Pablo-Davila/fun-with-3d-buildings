import { quaternius, polypizza } from './sources.js';

// Plants bend in the wind (`sway`; stiffer bends less). `forms` are one plant in
// different states (seasons); Jev picks the form, and each form is its own file.
const potted = (id, file, label, describe, size, stiffness = 1.2) =>
  ({ id, source: quaternius(`house_interior_pack/${file}.glb`), label, describe: 'low-poly ' + describe, size, sway: { stiffness } });
const tree = (id, label, file, forms, size, stiffness = 2.5) => {
  const list = Object.entries(forms).map(([form, [suffix, describe]]) => [form, { source: quaternius(`nature_pack/${file}${suffix}.glb`), describe }]);
  return list.length > 1
    ? { id, label, size, sway: { stiffness }, describe: `low-poly ${label}; ${Object.keys(forms).join(', ')} versions`, forms: Object.fromEntries(list) }
    : { id, label, size, sway: { stiffness }, describe: `low-poly ${label}, ${list[0][1].describe}`, source: list[0][1].source };
};
const SEASONS = { summer: ['_1', 'green summer leaves'], autumn: ['_Autumn_1', 'orange autumn leaves'], snow: ['_Snow_1', 'covered in snow'] };

export default {
  'plants/houseplants': [
    potted('snake_plant', 'Houseplant_4', 'snake plant', 'snake plant with tall upright leaves in a black pot', .9, 2),
    potted('leafy_houseplant', 'Houseplant_5', 'leafy houseplant', 'bushy leafy houseplant in a black pot', .8),
    potted('potted_cactus', 'Houseplant_2', 'potted cactus', 'round cactus in a black pot', .5, 4),
    potted('monstera', 'Houseplant_7', 'monstera', 'monstera plant with big split leaves in a pot', .9),
    potted('indoor_tree', 'Houseplant_8', 'small indoor tree', 'small bare indoor tree in a pot', 1.4, 2),
  ],
  'plants/garden': [
    { id: 'fern', source: polypizza('jqcanvH7D6', 'f94d836f-4eb4-4db0-aa53-3ecdddffa527', 'Quaternius'), label: 'fern', describe: 'low-poly green fern', size: .8, sway: { stiffness: .7 } },
    { id: 'flowers', source: quaternius('nature_pack/Flowers.glb'), label: 'flowers', describe: 'low-poly blue flowers on tall stems', size: .6, patch: 4, sway: { stiffness: .6 } },
    { id: 'grass', source: quaternius('nature_pack/Grass.glb'), label: 'grass tufts', describe: 'low-poly tufts of tall green grass', size: .6, patch: 14, sway: { stiffness: .5 } },
    tree('bush', 'round leafy bush', 'Bush', { summer: ['_1', 'green leaves'], snow: ['_Snow_1', 'covered in snow'] }, 1.6, 1.5),
    tree('berry_bush', 'berry bush', 'BushBerries', { summer: ['_1', 'with red berries'] }, 1.4, 1.5),
    tree('cactus', 'cactus', 'Cactus', { plain: ['_1', 'plain green cactus'], flowering: ['Flowers_2', 'cactus in flower'] }, 2, 6),
  ],
  'plants/trees': [
    tree('oak_tree', 'leafy broadleaf tree', 'CommonTree', { ...SEASONS, dead: ['_Dead_1', 'bare, dead branches'] }, 7),
    tree('birch_tree', 'birch tree', 'BirchTree', { ...SEASONS, dead: ['_Dead_1', 'bare, dead branches'] }, 8),
    tree('pine_tree', 'pine tree', 'PineTree', SEASONS, 9, 3),
    tree('palm_tree', 'palm tree', 'PalmTree', { summer: ['_1', 'tropical palm'] }, 8, 2),
  ],
};
