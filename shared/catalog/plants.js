import { khronos, polyhaven, quaternius } from './sources.js';

// Plants bend in the wind (`sway`; stiffer bends less). `forms` are one plant in
// different states (seasons); Jev picks the form, and each form is its own file.
const ph = (id, source, label, describe, more = {}) => ({ id, source, look: 'photoreal', label, describe: 'realistic ' + describe, sway: { stiffness: 1 }, ...more });
const tree = (id, label, file, forms, size, stiffness = 2.5) => {
  const list = Object.entries(forms).map(([form, [suffix, describe]]) => [form, { source: quaternius(`nature_pack/${file}${suffix}.glb`), describe }]);
  return list.length > 1
    ? { id, look: 'stylized', label, size, sway: { stiffness }, describe: `low-poly ${label}; ${Object.keys(forms).join(', ')} versions`, forms: Object.fromEntries(list) }
    : { id, look: 'stylized', label, size, sway: { stiffness }, describe: `low-poly ${label}, ${list[0][1].describe}`, source: list[0][1].source };
};
const SEASONS = { summer: ['_1', 'green summer leaves'], autumn: ['_Autumn_1', 'orange autumn leaves'], snow: ['_Snow_1', 'covered in snow'] };

export default {
  'plants/houseplants': [
    ph('tall_houseplant', polyhaven('potted_plant_01'), 'tall potted houseplant', 'tall leafy houseplant in a pot with pebbles', { size: 1.35 }),
    ph('bushy_houseplant', polyhaven('potted_plant_02'), 'bushy potted plant', 'bushy green plant in a round pot', { size: .84, sway: { stiffness: 1.2 } }),
    ph('small_potted_plant', polyhaven('potted_plant_04'), 'small potted succulent', 'small tabletop succulent in a little pot', { size: .27, sway: { stiffness: 2 } }),
    ph('calathea', polyhaven('calathea_orbifolia_01'), 'calathea plant', 'calathea plant with large round striped leaves', { keep: ['calathea_orbifolia_01_a'] }),
    ph('anthurium', polyhaven('anthurium_botany_01'), 'anthurium', 'anthurium plant with glossy heart-shaped leaves and red flowers', { keep: ['anthurium_botany_01_a'] }),
    ph('money_tree', polyhaven('pachira_aquatica_01'), 'money tree', 'small indoor tree with a braided trunk and palm-like leaves',
      { keep: ['pachira_aquatica_01_bark_a', 'pachira_aquatica_01_leaves_a'], sway: { stiffness: .9 } }),
    ph('vase_flowers', khronos('GlassVaseFlowers'), 'flowers in a glass vase', 'bouquet of flowers in a clear glass vase', { size: .45, sway: { stiffness: 1.5 } }),
    { id: 'caladium', source: khronos('DiffuseTransmissionPlant'), look: 'photoreal', label: 'caladium plant', size: .75,
      describe: 'realistic caladium with pink-veined heart-shaped leaves in a round terracotta pot, visited by a fluttering moth',
      clips: { animation_0: { describe: 'moth fluttering' } } },
  ],
  'plants/garden': [
    ph('fern', polyhaven('fern_02'), 'fern', 'wild green fern with long fronds', { keep: ['fern_02_a'], sway: { stiffness: .7 } }),
    ph('shrub', polyhaven('shrub_02'), 'wild bush', 'wild bush with thin branches and small leaves', { keep: ['shrub_02_a'], sway: { stiffness: 1.3 } }),
    ph('wildflowers', polyhaven('flower_gazania'), 'patch of wildflowers', 'cluster of orange and yellow daisy-like gazania flowers', { patch: 4, sway: { stiffness: .6 } }),
    ph('dandelions', polyhaven('dandelion_01'), 'dandelions', 'dandelion plants with yellow flowers and fluffy seed heads', { patch: 3, sway: { stiffness: .5 } }),
    ph('grass', polyhaven('grass_bermuda_01'), 'grass tufts', 'tufts of green and dry grass', { keep: ['grass_bermuda_01_medium_a'], patch: 14, sway: { stiffness: .5 } }),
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
