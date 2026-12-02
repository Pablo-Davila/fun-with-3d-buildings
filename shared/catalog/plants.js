import { quaternius, polypizza, polypizzaSet } from './sources.js';

// Plants bend in the wind (`sway`; stiffer bends less). `forms` are one plant in
// different states (seasons); Jev picks the form, and each form is its own file.
// Outdoor plants come from Quaternius's Ultimate Stylized Nature pack and Stylized
// Nature MegaKit; each file holds several shapes of a plant (`shapes`), so rows of
// them vary. Sizes are the files' own (metres).
const potted = (id, file, label, describe, size, stiffness = 1.2) =>
  ({ id, source: quaternius(`house_interior_pack/${file}.glb`), label, describe: 'low-poly ' + describe, size, sway: { stiffness } });
const nature = (page, file) => polypizza(page, file, 'Quaternius');
const numbered = (name, count) => Array.from({ length: count }, (_, i) => `${name}_${i + 1}`);
const TREES = nature('etFGNvsiFv', '53a83125-e16a-4024-b8f6-1e72679c7ddf');
const MAPLES = nature('iGFtQd0PJO', 'cdfcf39f-f8c7-44a6-bb3f-82afe42fc141');
const DEAD = nature('26H2UlEtWA', '2c85ff04-7223-4ead-93eb-0f171d3bd6c5');
const BUSHES = nature('J2h3HrO356', '11bcb3a1-5901-402c-9863-75988b9e21d8');

export default {
  'plants/houseplants': [
    potted('snake_plant', 'Houseplant_4', 'snake plant', 'snake plant with tall upright leaves in a black pot', .9, 2),
    potted('leafy_houseplant', 'Houseplant_5', 'leafy houseplant', 'bushy leafy houseplant in a black pot', .8),
    potted('potted_cactus', 'Houseplant_2', 'potted cactus', 'round cactus in a black pot', .5, 4),
    potted('monstera', 'Houseplant_7', 'monstera', 'monstera plant with big split leaves in a pot', .9),
    potted('indoor_tree', 'Houseplant_8', 'small indoor tree', 'small bare indoor tree in a pot', 1.4, 2),
  ],
  'plants/garden': [
    { id: 'fern', source: nature('jqcanvH7D6', 'f94d836f-4eb4-4db0-aa53-3ecdddffa527'), label: 'fern', describe: 'green fern', size: .8, sway: { stiffness: .7 } },
    { id: 'flowers', source: nature('NBUxHir6FJ', 'c25cb5dc-3cd3-470c-a08c-045af0c0fe3d'), shapes: numbered('Flower', 5).map(name => name + '_Clump'), label: 'flowers', describe: 'clumps of small colourful wildflowers', patch: 4, sway: { stiffness: .6 } },
    { id: 'grass', source: nature('UGTOzcO3P2', '99357ca2-6364-4990-8d4c-9bc5a1a5e859'), shapes: ['Grass_Large_Extruded', 'Grass_Small'], label: 'grass tufts', describe: 'tufts of tall green grass', patch: 14, sway: { stiffness: .5 } },
    { id: 'bush', label: 'round leafy bush', describe: 'round leafy bush; plain and flowering versions', sway: { stiffness: 1.5 },
      forms: { plain: { source: BUSHES, shapes: ['Bush'], describe: 'green leaves' }, flowering: { source: BUSHES, shapes: ['Bush_Flowers'], describe: 'dotted with pink flowers' } } },
    { id: 'berry_bush', source: quaternius('nature_pack/BushBerries_1.glb'), label: 'berry bush', describe: 'low-poly berry bush with red berries', size: 1.4, sway: { stiffness: 1.5 } },
    { id: 'cactus', label: 'cactus', describe: 'low-poly cactus; plain, flowering versions', size: 2, sway: { stiffness: 6 },
      forms: { plain: { source: quaternius('nature_pack/Cactus_1.glb'), describe: 'plain green cactus' }, flowering: { source: quaternius('nature_pack/CactusFlowers_2.glb'), describe: 'cactus in flower' } } },
  ],
  'plants/trees': [
    { id: 'oak_tree', label: 'broadleaf tree', describe: 'broadleaf tree (oak, maple, any ordinary tree); leafy summer, red autumn and bare dead versions', sway: { stiffness: 2.5 },
      forms: {
        summer: { source: TREES, shapes: numbered('NormalTree', 5), describe: 'fresh green leaves' },
        autumn: { source: MAPLES, shapes: numbered('MapleTree', 5), describe: 'red and orange autumn leaves' },
        dead: { source: DEAD, shapes: numbered('DeadTree', 5), describe: 'bare, dead branches' },
      } },
    { id: 'birch_tree', source: nature('R7qMWzb7nk', '457b2397-4bfb-41c4-862d-82d1592b2a5f'), shapes: numbered('BirchTree', 5), label: 'birch tree', describe: 'birch tree with a white trunk and yellow-green leaves', sway: { stiffness: 2.5 } },
    { id: 'pine_tree', source: polypizzaSet('Stylized-Nature-MegaKit-T34GZFA0fm', ['3fc02c15-0e5e-4757-a553-2d065e3d0f44', '712aaefa-ae7f-4cb3-8834-a1b8860df3b2', '082c2026-56af-4e3f-bea7-9ae5de71101f', 'c55b8641-4679-4a85-8bd8-2a20e79abecd', 'be462d46-2e48-401e-8da9-2f4d9bc9df0c'], 'Quaternius'),
      shapes: numbered('Pine', 5), label: 'pine tree', describe: 'tall dark-green evergreen pine tree', sway: { stiffness: 3 } },
    { id: 'palm_tree', source: nature('VYslw9DEi6', '88fb0209-5e1e-4cb0-9d11-112e6140ab13'), shapes: numbered('PalmTree', 5), label: 'palm tree', describe: 'tropical palm tree', sway: { stiffness: 2 } },
  ],
};
