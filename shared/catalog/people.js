import { three, quaternius, MIXAMO, rocketbox, downloaded } from './sources.js';

/*
 * Human characters share the humanoid action library (`actions`), so any of them can walk, sit, dance or
 * fish. See index.js for the fields. `npm run assets` re-hangs the women's thighs (`reparent`): hung off the
 * root, they stay behind when the hips move.
 */
const THIGHS_ON_HIPS = { UpperLegL: 'Hips', UpperLegR: 'Hips' };
const outfit = (id, file, label, describe, size = 1.75, more = {}) => ({
  id,
  source: quaternius(file),
  rig: 'quaternius',
  actions: 'humanoid',
  size,
  travel: 'line',
  label,
  describe: `low-poly ${describe}`,
  ...more,
});
const woman = (id, file, label, describe) => outfit(id, file, label, describe, 1.65, { reparent: THIGHS_ON_HIPS });

// Microsoft Rocketbox: realistic everyday people (Biped rig, A-pose bind, built TPose rest clip). Biped hangs
// the thighs off the spine, which would swing the legs whenever it bends.
const BIPED_THIGHS = { Bip_L_Thigh: 'Bip_Pelvis', Bip_R_Thigh: 'Bip_Pelvis' };
// One file each: the interaction fits (sitting, chopping) load a person's single file.
const avatar = (id, path, label, describe, size) => ({
  id,
  source: rocketbox(path),
  rig: 'biped',
  rest: 'TPose',
  actions: 'humanoid',
  reparent: BIPED_THIGHS,
  size,
  travel: 'line',
  label,
  describe: `realistic ${describe}`,
});

// Sketchfab characters (CC BY 4.0), downloaded by hand into assets/downloads/.
const sketchfab = (file, page, title, author) =>
  downloaded(file, 'https://sketchfab.com/3d-models/' + page, `"${title}" by ${author}, CC BY 4.0`);

// Its one texture holds skin, hair and dress, so the hair and dress are repainted by color.
const ruffleDress = (id, label, describe, hair, dress) => ({
  id,
  source: sketchfab(
    'rigged_female_fashion_character_in_ruffle_dress.glb',
    'rigged-female-fashion-character-in-ruffle-dress-8290d9dbb229407592e4a0209d4a3e12',
    'Rigged Female Fashion Character in Ruffle Dress',
    'florah',
  ),
  rig: 'mixamo',
  rest: 'A-pose',
  trimNames: true,
  simplify: 0.15,
  actions: 'humanoid',
  // Long legs make the library's stance wide and its steps long.
  stance: 0.3,
  stride: 0.5,
  size: 1.7,
  travel: 'line',
  label,
  describe,
  recolor: {
    'Material.001': [
      { where: { light: [0, 0.33], sat: [0.3, 1] }, color: hair, contrast: 0.6 },
      { where: { sat: [0, 0.38], light: [0.38, 0.8] }, color: dress },
    ],
  },
});

export default {
  'people/men': [
    avatar('soldier', 'Professions/Military_Male_02', 'soldier', 'soldier in camouflage army fatigues and boots', 1.8),
    avatar(
      'casual_man',
      'Adults/Male_Adult_08',
      'man in casual clothes',
      'man or guy in a light blue shirt and jeans, for any everyday man or guy',
      1.78,
    ),
    avatar('businessman', 'Professions/Business_Male_02', 'man in a suit', 'businessman in a dark suit and tie', 1.8),
    avatar(
      'farmer',
      'Professions/Gardener_Male_01',
      'farmer or gardener',
      'farmer or gardener in brown work clothes, gloves and rubber boots',
      1.78,
    ),
    outfit('king', 'modular_men/King.glb', 'king', 'king with a crown and a royal robe'),
    outfit('astronaut', 'modular_men/Spacesuit.glb', 'astronaut', 'astronaut in a white spacesuit'),
    avatar(
      'police_officer',
      'Professions/Police_Male_03',
      'police officer',
      'police officer in a dark uniform and cap',
      1.8,
    ),
    avatar(
      'construction_worker',
      'Professions/Construction_Male_02',
      'construction worker',
      'construction worker in blue overalls and a white hard hat',
      1.8,
    ),
    outfit('explorer', 'modular_men/Adventurer.glb', 'explorer', 'adventurer or explorer with a backpack'),
    avatar('boy', 'Children/Male_Child_01', 'boy', 'boy in a blue sweatshirt and jeans, for any everyday boy', 1.4),
    avatar(
      'firefighter',
      'Professions/Fire_Male_01',
      'firefighter',
      'firefighter in a dark fireproof suit with reflective stripes and a helmet',
      1.8,
    ),
    avatar('doctor', 'Professions/Medical_Male_01', 'doctor', 'doctor in a white coat', 1.78),
    avatar(
      'paramedic',
      'Professions/Medical_Male_02',
      'paramedic',
      'paramedic or ambulance worker in a blue uniform with reflective stripes',
      1.8,
    ),
    avatar('pilot', 'Professions/Pilot_Male_01', 'airline pilot', 'airline pilot in a dark uniform and cap', 1.8),
    avatar(
      'lumberjack',
      'Professions/Delivery_Male_01',
      'man in a plaid shirt',
      'bearded man in a red plaid shirt and jeans, like a lumberjack',
      1.8,
    ),
    avatar('security_guard', 'Professions/Security_Male_01', 'security guard', 'security guard in a grey uniform', 1.8),
    avatar(
      'footballer',
      'Professions/Sports_Male_02',
      'football player',
      'football (soccer) player in a striped kit, shorts and socks',
      1.8,
    ),
  ],
  'people/women': [
    {
      id: 'dancer',
      source: three('Michelle.glb', MIXAMO),
      rig: 'mixamo',
      rest: 'TPose',
      actions: 'humanoid',
      label: 'young woman',
      describe: 'cartoon girl or young woman with headphones, a crop top and yellow pants',
      size: 1.7,
      travel: 'line',
    },
    avatar(
      'casual_woman',
      'Adults/Female_Adult_01',
      'woman in casual clothes',
      'woman in a pink blouse and jeans, for any everyday woman',
      1.68,
    ),
    avatar('girl', 'Children/Female_Child_01', 'girl', 'girl in a pink top and jeans, for any everyday girl', 1.4),
    avatar('businesswoman', 'Professions/Business_Female_01', 'woman in a suit', 'businesswoman in a black suit', 1.7),
    woman('noblewoman', 'modular_women/Medieval.glb', 'medieval woman', 'medieval woman in a long dress'),
    // Rigged on Mixamo: her Sketchfab file has no skeleton.
    {
      id: 'ice_queen',
      source: downloaded(
        'ruby.fbx',
        'https://sketchfab.com/3d-models/ruby-character-b931ac3a10ca4ae7a9bb5bf3ac04d93e',
        '"Ruby character" by dafna290, CC BY 4.0; rigged with Mixamo',
        { materialsFrom: 'ruby_character.glb' },
      ),
      rig: 'mixamo',
      rest: 'A-pose',
      actions: 'humanoid',
      stance: 0.3,
      stride: 0.5,
      size: 1.72,
      travel: 'line',
      simplify: 0.4,
      label: 'ice queen Elsa',
      describe:
        'snow queen: a young queen with ice magic, short wavy blonde hair and a long pale icy gown with lace and puffed sleeves',
    },
    ruffleDress(
      'princess',
      'princess Anna',
      "young princess with auburn hair in a dark green dress, such as a snow queen's younger sister",
      '#7a3318',
      '#2f5a3e',
    ),
    woman('witch', 'modular_women/Witch.glb', 'witch', 'witch, a woman with a pointed hat'),
    woman('scifi_woman', 'modular_women/SciFi.glb', 'sci-fi woman', 'futuristic woman in a sci-fi outfit'),
    avatar(
      'female_soldier',
      'Professions/Military_Female_01',
      'female soldier',
      'woman soldier in camouflage army fatigues and a helmet',
      1.7,
    ),
    avatar('nurse', 'Professions/Medical_Female_01', 'nurse', 'nurse in white scrubs', 1.68),
    avatar('chef', 'Professions/Chef_Female_01', 'chef', 'chef or cook in a white chef jacket and hat', 1.68),
  ],
};
