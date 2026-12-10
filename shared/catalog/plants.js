import { quaternius, polypizza, polypizzaSet } from './sources.js';

// Outdoor plants come from Quaternius's Ultimate Stylized Nature pack and Stylized Nature MegaKit. Each file
// holds several `shapes`, so rows of them vary; `forms` are seasons, a file each.
const potted = (id, file, label, describe, size, stiffness = 1.2) => ({
  id,
  source: quaternius(`house_interior_pack/${file}.glb`),
  label,
  describe: 'low-poly ' + describe,
  size,
  sway: { stiffness },
});
const nature = (page, file) => polypizza(page, file, 'Quaternius');
const numbered = (name, count) => Array.from({ length: count }, (_, i) => `${name}_${i + 1}`);
const TREES = nature('etFGNvsiFv', '53a83125-e16a-4024-b8f6-1e72679c7ddf');
const MAPLES = nature('iGFtQd0PJO', 'cdfcf39f-f8c7-44a6-bb3f-82afe42fc141');
const DEAD = nature('26H2UlEtWA', '2c85ff04-7223-4ead-93eb-0f171d3bd6c5');

export default {
  'plants/houseplants': [
    potted('snake_plant', 'Houseplant_4', 'snake plant', 'snake plant with tall upright leaves in a black pot', 0.9, 2),
    potted('leafy_houseplant', 'Houseplant_5', 'leafy houseplant', 'bushy leafy houseplant in a black pot', 0.8),
    potted('potted_cactus', 'Houseplant_2', 'potted cactus', 'round cactus in a black pot', 0.5, 4),
    potted('monstera', 'Houseplant_7', 'monstera', 'monstera plant with big split leaves in a pot', 0.9),
    potted('indoor_tree', 'Houseplant_8', 'small indoor tree', 'small bare indoor tree in a pot', 1.4, 2),
  ],
  'plants/garden': [
    {
      id: 'fern',
      source: nature('jqcanvH7D6', 'f94d836f-4eb4-4db0-aa53-3ecdddffa527'),
      label: 'fern',
      describe: 'green fern',
      size: 0.8,
      sway: { stiffness: 0.7 },
    },
    {
      id: 'flowers',
      source: nature('NBUxHir6FJ', 'c25cb5dc-3cd3-470c-a08c-045af0c0fe3d'),
      shapes: numbered('Flower', 5).map(name => name + '_Clump'),
      label: 'flowers',
      describe: 'clumps of small colourful wildflowers',
      patch: 4,
      sway: { stiffness: 0.6 },
    },
    {
      id: 'cactus',
      label: 'cactus',
      describe: 'low-poly cactus; plain, flowering versions',
      size: 2,
      sway: { stiffness: 6 },
      forms: {
        plain: { source: quaternius('nature_pack/Cactus_1.glb'), describe: 'plain green cactus' },
        flowering: { source: quaternius('nature_pack/CactusFlowers_2.glb'), describe: 'cactus in flower' },
      },
    },
  ],
  'plants/trees': [
    {
      id: 'oak_tree',
      label: 'broadleaf tree',
      describe: 'broadleaf tree (oak, maple, any ordinary tree); leafy summer, red autumn and bare dead versions',
      sway: { stiffness: 2.5, rigid: ['NormalTree_Bark', 'MapleTree_Bark'] },
      forms: {
        summer: { source: TREES, shapes: numbered('NormalTree', 5), describe: 'fresh green leaves' },
        autumn: { source: MAPLES, shapes: numbered('MapleTree', 5), describe: 'red and orange autumn leaves' },
        dead: { source: DEAD, shapes: numbered('DeadTree', 5), describe: 'bare, dead branches' },
      },
    },
    {
      id: 'birch_tree',
      source: nature('R7qMWzb7nk', '457b2397-4bfb-41c4-862d-82d1592b2a5f'),
      shapes: numbered('BirchTree', 5),
      label: 'birch tree',
      describe: 'birch tree with a white trunk and yellow-green leaves',
      sway: { stiffness: 2.5, rigid: ['BirchTree_Bark'] },
    },
    {
      id: 'pine_tree',
      source: polypizzaSet(
        'Stylized-Nature-MegaKit-T34GZFA0fm',
        [
          '3fc02c15-0e5e-4757-a553-2d065e3d0f44',
          '712aaefa-ae7f-4cb3-8834-a1b8860df3b2',
          '082c2026-56af-4e3f-bea7-9ae5de71101f',
          'c55b8641-4679-4a85-8bd8-2a20e79abecd',
          'be462d46-2e48-401e-8da9-2f4d9bc9df0c',
        ],
        'Quaternius',
      ),
      shapes: numbered('Pine', 5),
      label: 'pine tree',
      describe: 'tall dark-green evergreen pine tree',
      sway: { stiffness: 3, rigid: ['Bark_NormalTree'] },
    },
    {
      id: 'palm_tree',
      source: nature('VYslw9DEi6', '88fb0209-5e1e-4cb0-9d11-112e6140ab13'),
      shapes: numbered('PalmTree', 5),
      label: 'palm tree',
      describe: 'tropical palm tree',
      sway: { stiffness: 2, rigid: ['PalmTree_Trunk'] },
    },
  ],
};
