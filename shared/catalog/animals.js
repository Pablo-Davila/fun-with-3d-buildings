import { three, quaternius, polypizza, ROME, rocketboxAnimal } from './sources.js';
import { grazerClips, canineClips, dinosaurClips, critterClips } from './actions.js';

// Quaternius animals: one model each, with the whole family vocabulary of actions.
const mammal = (id, file, label, size, clips, extra = {}) => ({
  id,
  source: quaternius('animals_pack/' + file + '.glb'),
  label,
  size,
  travel: 'line',
  clips: clips(size),
  describe: `low-poly ${label} that can stand, look around, graze, walk, run, leap, jump, attack, flinch or collapse`,
  ...extra,
});
// Microsoft Rocketbox animals playing Quaternius animals' clips. All four-legged Rocketbox animals share
// bones under their own prefix (horse_, cow_…), so one map pairs them with Quaternius's. tail: each animal's
// own tail map. necks: pigs and sheep have two neck bones, not three.
const quadrupedBones = (prefix, tail = {}, necks = 3) =>
  Object.fromEntries(
    [
      ['Pelvis', 'Back'],
      ['Spine', 'Torso'],
      ['Spine1', 'Torso2'],
      ['Spine2', 'Torso3'],
      ...['Neck', 'Neck1', 'Neck2'].slice(0, necks).map((bone, i) => [bone, `Neck${i + 1}`]),
      ['Head', 'Head'],
      ...['L', 'R'].flatMap(side => [
        [`${side}_UpperArm`, `FrontUpperLeg${side}`],
        [`${side}_Hand`, `FrontLowerLeg${side}`],
        [`${side}_Thigh`, `BackLeg${side}`],
        [`${side}_Calf`, `BackUpperLeg${side}`],
        [`${side}_Foot`, `BackLowerLeg${side}`],
      ]),
      ...Object.entries(tail),
    ].map(([bone, from]) => [prefix + bone, from]),
  );
// A horse's or donkey's tail is held straight out; it is aimed along the hanging one.
const HELD_TAIL = { Tail: ['Tail2', 'Tail4'], Tail1: ['Tail4', 'Tail5'], Tail2: ['Tail5', 'Tail6'], Tail3: 'Tail6' };
const HANGING_TAIL = { Tail: 'Tail2', Tail1: 'Tail4', Tail2: 'Tail5', Tail3: 'Tail6', Tail4: 'Tail7' };
// Camels hold their tails straight out too, and have one bone fewer.
const CAMEL_TAIL = { Tail: ['Tail2', 'Tail4'], Tail1: ['Tail4', 'Tail5'], Tail2: 'Tail5' };
const SHORT_TAIL = { Tail: 'Tail1' };
const DOG_TAIL = { Tail: 'Tail2', Tail1: 'Tail3', Tail2: 'Tail4', Tail3: 'Tail5' };
const ABILITIES = 'can stand, look around, graze, walk, run, leap, jump, attack, flinch or collapse';
/*
 * models: the Rocketbox model's name, or { form: [model name, what it looks like, its bones if different, its
 * seats if different] }.
 * from: the Quaternius animal whose clips it plays.
 */
const realistic = (id, models, label, size, from, bones, clips) => {
  const source = (name, own = bones) =>
    rocketboxAnimal(name, { source: quaternius('animals_pack/' + from + '.glb'), bones: own });
  return {
    id,
    label,
    size,
    travel: 'line',
    clips: clips(size),
    describe: `realistic ${label} that ${ABILITIES}`,
    ...(typeof models === 'string'
      ? { source: source(models) }
      : {
          forms: Object.fromEntries(
            Object.entries(models).map(([form, [name, describe, own, seats]]) => [
              form,
              { source: source(name, own), describe, ...(seats && { seats }) },
            ]),
          ),
        }),
  };
};
const dinosaur = (id, file, name, label, size, opts) => ({
  id,
  source: quaternius('dinosaurs_pack/' + file + '.glb'),
  label,
  size,
  travel: 'line',
  clips: dinosaurClips(name, size, opts),
  describe: `low-poly ${label} that can stand, walk, run, jump, attack or collapse`,
});
const critter = (id, name, label, size, actions, extra = {}) => ({
  id,
  source: quaternius('easy_enemies_pack/' + name + '.glb'),
  label,
  size,
  travel: 'line',
  clips: critterClips(name, actions, size),
  describe: `cartoon ${label} that can ${actions.map(a => a.toLowerCase()).join(', ')}`,
  ...extra,
});
export default {
  'animals/mammals': [
    mammal('fox', 'Fox', 'red fox', 0.9, canineClips),
    mammal('wolf', 'Wolf', 'grey wolf', 1.4, canineClips),
    mammal('husky', 'Husky', 'husky dog', 1.1, canineClips),
    mammal('shiba', 'ShibaInu', 'shiba inu dog', 0.8, canineClips),
    {
      ...realistic(
        'horse',
        {
          brown: ['Horse_Brown_01', 'dark brown horse'],
          light_brown: ['Horse_LightBrown_01', 'light brown horse'],
          saddled: ['Horse_Brown_Saddle_01', 'dark brown horse with a saddle and bridle'],
          saddled_light_brown: ['Horse_LightBrown_Saddle_01', 'light brown horse with a saddle and bridle'],
        },
        'horse',
        2.4,
        'Horse',
        quadrupedBones('horse_', HELD_TAIL),
        grazerClips,
      ),
      passengers: {
        pose: 'straddle',
        seats: [
          [0, 1.42, 0.15],
          [0, 1.42, -0.48],
        ],
        motion: 'AnimalArmature|Walk',
      },
    },
    realistic('deer', 'Deer_Roe_Tabby_01', 'roe deer (doe)', 1.2, 'Deer', quadrupedBones('roe_deer_'), grazerClips),
    mammal('stag', 'Stag', 'stag with antlers', 2, grazerClips),
    realistic(
      'cow',
      {
        black: ['Cow_Black_01', 'black and white cow'],
        brown: ['Cow_Brown_01', 'brown and white cow'],
      },
      'cow',
      2.4,
      'Cow',
      quadrupedBones('cow_', HANGING_TAIL),
      grazerClips,
    ),
    realistic(
      'bull',
      'Bull_Brown_01',
      'brown bull with horns',
      2.6,
      'Bull',
      quadrupedBones('bull_', HANGING_TAIL),
      grazerClips,
    ),
    mammal('alpaca', 'Alpaca', 'alpaca', 1.6, grazerClips),
    {
      ...realistic(
        'camel',
        {
          one_hump: ['Camel_OneHump_01', 'camel with one hump (dromedary)', quadrupedBones('dromedar_', CAMEL_TAIL)],
          two_humps: [
            'Camel_TwoHump_01',
            'camel with two humps (Bactrian)',
            quadrupedBones('camel_', CAMEL_TAIL),
            // Between the humps, then behind them.
            [
              [0, 2.12, -0.42],
              [0, 2.07, -1.1],
            ],
          ],
        },
        'camel',
        3.2,
        'Horse',
        null,
        grazerClips,
      ),
      // In front of the hump, then behind it.
      passengers: {
        pose: 'straddle',
        seats: [
          [0, 2.13, 0],
          [0, 2.05, -1.05],
        ],
        motion: 'AnimalArmature|Walk',
      },
    },
    realistic(
      'goat',
      { brown: ['Goat_Brown_01', 'brown goat'], white: ['Goat_White_01', 'white goat'] },
      'goat with horns',
      1.3,
      'Deer',
      quadrupedBones('goat_', SHORT_TAIL),
      grazerClips,
    ),
    realistic('pig', 'Pig_Pink_01', 'pink pig', 1.4, 'Cow', quadrupedBones('pig_', SHORT_TAIL, 2), grazerClips),
    realistic(
      'sheep',
      'Sheep_White_01',
      'white woolly sheep',
      1.25,
      'Cow',
      quadrupedBones('sheep_', SHORT_TAIL, 2),
      grazerClips,
    ),
    {
      ...realistic(
        'donkey',
        'Donkey_Grey_01',
        'grey donkey',
        1.9,
        'Donkey',
        quadrupedBones('donkey_', HELD_TAIL),
        grazerClips,
      ),
      passengers: {
        pose: 'straddle',
        seats: [
          [0, 1.04, -0.1],
          [0, 1.05, -0.6],
        ],
        motion: 'AnimalArmature|Walk',
      },
    },
    realistic('beagle', 'Dog_Beagle_01', 'beagle dog', 0.8, 'Husky', quadrupedBones('beagle_', DOG_TAIL), canineClips),
    realistic(
      'german_shepherd',
      'Dog_GermanShepard_01',
      'german shepherd dog',
      1.1,
      'Husky',
      quadrupedBones('dog_', DOG_TAIL),
      canineClips,
    ),
  ],
  'animals/dinosaurs': [
    dinosaur('trex', 'Trex', 'TRex', 'Tyrannosaurus rex', 9),
    dinosaur('velociraptor', 'Velociraptor', 'Velociraptor', 'velociraptor', 2),
    dinosaur('triceratops', 'Triceratops', 'Triceratops', 'triceratops', 7),
    dinosaur('stegosaurus', 'Stegosaurus', 'Stegosaurus', 'stegosaurus', 7),
    dinosaur('apatosaurus', 'Apatosaurus', 'Apatosaurus', 'long-necked apatosaurus (brontosaurus)', 18, {
      death: 'Stegosaurus',
    }),
    dinosaur('parasaurolophus', 'Parasaurolophus', 'Parasaurolophus', 'crested parasaurolophus', 8),
  ],
  'animals/critters': [
    critter('frog', 'Frog', 'green frog', 0.2, ['Idle', 'Jump', 'Attack', 'Death']),
    critter('rat', 'Rat', 'rat', 0.3, ['Idle', 'Walk', 'Run', 'Jump', 'Attack', 'Death']),
    critter('snake', 'Snake', 'snake', 0.6, ['Idle', 'Walk', 'Jump', 'Attack']),
    critter('spider', 'Spider', 'big spider', 0.12, ['Idle', 'Walk', 'Jump', 'Attack', 'Death']),
    // Small fliers keep the flying speed of a bigger model, so they still dart round the stage.
    critter('wasp', 'Wasp', 'wasp', 0.06, ['Flying', 'Attack', 'Death'], {
      place: 'air',
      travel: 'circle',
      clips: critterClips('Wasp', ['Flying', 'Attack', 'Death'], 0.15),
    }),
    {
      id: 'butterfly',
      source: polypizza('fv6J8XW4hvC', '687632b3-c2fc-4daa-8d26-d6e14ed28ce4', 'sirkitree', 'CC-BY 3.0'),
      label: 'butterfly',
      size: 0.12,
      axes: { forward: '+y', up: '+x' },
      place: 'air',
      elevation: 1.2,
      travel: 'circle',
      speed: 0.8,
      flap: { axis: 'x', period: 0.3 },
      describe: 'cartoon blue butterfly fluttering through the air',
    },
  ],
  'animals/birds': [
    {
      id: 'flamingo',
      source: three('Flamingo.glb', ROME),
      place: 'air',
      label: 'flamingo',
      size: 1.6,
      travel: 'circle',
      describe: 'low-poly pink flamingo, always flying with flapping wings',
      clips: { flamingo_flyA_: { describe: 'flying', speed: 5 } },
    },
    {
      id: 'parrot',
      source: three('Parrot.glb', ROME),
      place: 'air',
      label: 'parrot',
      size: 0.6,
      travel: 'circle',
      describe: 'low-poly colorful tropical parrot, always flying with flapping wings',
      clips: { parrot_A_: { describe: 'flying', speed: 4 } },
    },
    {
      id: 'stork',
      source: three('Stork.glb', ROME),
      place: 'air',
      label: 'stork',
      size: 1.8,
      travel: 'circle',
      describe: 'low-poly white stork, always flying with long slow wingbeats',
      clips: { storkFly_B_: { describe: 'flying', speed: 4.5 } },
    },
  ],
};
