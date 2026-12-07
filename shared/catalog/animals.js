import { three, quaternius, polypizza, ROME, rocketboxAnimal } from './sources.js';
import { grazerClips, canineClips, dinosaurClips, critterClips, fishClips, creatureClips } from './actions.js';

// Quaternius animals: one model each, with the whole family vocabulary of actions.
const mammal = (id, file, label, size, clips, extra = {}) => ({
  id, source: quaternius('animals_pack/' + file + '.glb'), label, size, travel: 'line', clips: clips(size),
  describe: `low-poly ${label} that can stand, look around, graze, walk, run, leap, jump, attack, flinch or collapse`, ...extra,
});
// Realistic Microsoft Rocketbox animals playing Quaternius animals' clips. Every
// Rocketbox four-legged animal has the same bones under its own prefix (horse_, cow_,
// dog_…), so one map pairs them with the Quaternius ones that turn them: the spine and
// head bone for bone; on the legs, the bones above the joints Quaternius bends (the upper
// foreleg, the front knee; the hip, stifle and hock). Tails differ: `tail` maps each
// animal's own (a bone mapped to [bone, the bone it points at] is first aimed along it,
// for a tail held straight out against one that hangs). Short-necked animals (pig, sheep)
// have two neck bones, not three: they follow the first two.
const quadrupedBones = (prefix, tail = {}, necks = 3) => Object.fromEntries([
  ['Pelvis', 'Back'], ['Spine', 'Torso'], ['Spine1', 'Torso2'], ['Spine2', 'Torso3'],
  ...['Neck', 'Neck1', 'Neck2'].slice(0, necks).map((bone, i) => [bone, `Neck${i + 1}`]), ['Head', 'Head'],
  ...['L', 'R'].flatMap(side => [
    [`${side}_UpperArm`, `FrontUpperLeg${side}`], [`${side}_Hand`, `FrontLowerLeg${side}`],
    [`${side}_Thigh`, `BackLeg${side}`], [`${side}_Calf`, `BackUpperLeg${side}`], [`${side}_Foot`, `BackLowerLeg${side}`],
  ]),
  ...Object.entries(tail),
].map(([bone, from]) => [prefix + bone, from]));
// A horse's or donkey's tail is held straight out; it is aimed along the hanging one.
const HELD_TAIL = { Tail: ['Tail2', 'Tail4'], Tail1: ['Tail4', 'Tail5'], Tail2: ['Tail5', 'Tail6'], Tail3: 'Tail6' };
const HANGING_TAIL = { Tail: 'Tail2', Tail1: 'Tail4', Tail2: 'Tail5', Tail3: 'Tail6', Tail4: 'Tail7' };
// Camels hold their tails straight out too, and have one bone fewer.
const CAMEL_TAIL = { Tail: ['Tail2', 'Tail4'], Tail1: ['Tail4', 'Tail5'], Tail2: 'Tail5' };
const SHORT_TAIL = { Tail: 'Tail1' };
const DOG_TAIL = { Tail: 'Tail2', Tail1: 'Tail3', Tail2: 'Tail4', Tail3: 'Tail5' };
const ABILITIES = 'can stand, look around, graze, walk, run, leap, jump, attack, flinch or collapse';
/*
 * models: the Rocketbox model's name, or { form: [model name, what that form looks like,
 * its bones when they differ] } for one animal in several looks. from: the Quaternius
 * animal whose clips it plays.
 */
const realistic = (id, models, label, size, from, bones, clips) => {
  const source = (name, own = bones) => rocketboxAnimal(name, { source: quaternius('animals_pack/' + from + '.glb'), bones: own });
  return {
    id, label, size, travel: 'line', clips: clips(size), describe: `realistic ${label} that ${ABILITIES}`,
    ...typeof models === 'string' ? { source: source(models) }
      : { forms: Object.fromEntries(Object.entries(models).map(([form, [name, describe, own]]) => [form, { source: source(name, own), describe }])) },
  };
};
const dinosaur = (id, file, name, label, size, opts) => ({
  id, source: quaternius('dinosaurs_pack/' + file + '.glb'), label, size, travel: 'line', clips: dinosaurClips(name, size, opts),
  describe: `low-poly ${label} that can stand, walk, run, jump, attack or collapse`,
});
const critter = (id, name, label, size, actions, extra = {}) => ({
  id, source: quaternius('easy_enemies_pack/' + name + '.glb'), label, size, travel: 'line', clips: critterClips(name, actions, size),
  describe: `cartoon ${label} that can ${actions.map(a => a.toLowerCase()).join(', ')}`, ...extra,
});
// Fish swim a wavy line: side to side, wider and longer for bigger fish.
const weave = size => ({ width: Math.max(.6, 2 * size), length: Math.max(4, 10 * size) });
const fish = (id, file, label, size) => ({
  id, source: quaternius('cute_fish_pack/' + file + '.glb'), label, size, elevation: .6, travel: 'line', weave: weave(size), clips: fishClips(size),
  describe: `cute cartoon ${label} that swims, darts, snaps or flops out of water`,
});
const swimmer = (id, file, label, size) => ({
  id, source: quaternius('fish_pack/' + file + '.glb'), label, size, elevation: .6, travel: 'line', weave: weave(size),
  clips: { 'Armature|Swim': { describe: 'swimming', speed: size } }, describe: `low-poly ${label} swimming`,
});

export default {
  'animals/mammals': [
    mammal('fox', 'Fox', 'red fox', .9, canineClips),
    mammal('wolf', 'Wolf', 'grey wolf', 1.4, canineClips),
    mammal('husky', 'Husky', 'husky dog', 1.1, canineClips),
    mammal('shiba', 'ShibaInu', 'shiba inu dog', .8, canineClips),
    {...realistic('horse', {
      brown: ['Horse_Brown_01', 'dark brown horse'], light_brown: ['Horse_LightBrown_01', 'light brown horse'],
      saddled: ['Horse_Brown_Saddle_01', 'dark brown horse with a saddle and bridle'], saddled_light_brown: ['Horse_LightBrown_Saddle_01', 'light brown horse with a saddle and bridle'],
    }, 'horse', 2.4, 'Horse', quadrupedBones('horse_', HELD_TAIL), grazerClips),
      passengers:{pose:'straddle',seats:[[0,1.42,.15],[0,1.42,-.48]],motion:'AnimalArmature|Walk'}},
    realistic('deer', 'Deer_Roe_Tabby_01', 'roe deer (doe)', 1.2, 'Deer', quadrupedBones('roe_deer_'), grazerClips),
    mammal('stag', 'Stag', 'stag with antlers', 2, grazerClips),
    realistic('cow', {
      black: ['Cow_Black_01', 'black and white cow'], brown: ['Cow_Brown_01', 'brown and white cow'],
    }, 'cow', 2.4, 'Cow', quadrupedBones('cow_', HANGING_TAIL), grazerClips),
    realistic('bull', 'Bull_Brown_01', 'brown bull with horns', 2.6, 'Bull', quadrupedBones('bull_', HANGING_TAIL), grazerClips),
    mammal('alpaca', 'Alpaca', 'alpaca', 1.6, grazerClips),
    realistic('camel', {
      one_hump: ['Camel_OneHump_01', 'camel with one hump (dromedary)', quadrupedBones('dromedar_', CAMEL_TAIL)],
      two_humps: ['Camel_TwoHump_01', 'camel with two humps (Bactrian)', quadrupedBones('camel_', CAMEL_TAIL)],
    }, 'camel', 3.2, 'Horse', null, grazerClips),
    realistic('goat', { brown: ['Goat_Brown_01', 'brown goat'], white: ['Goat_White_01', 'white goat'] }, 'goat with horns', 1.3, 'Deer', quadrupedBones('goat_', SHORT_TAIL), grazerClips),
    realistic('pig', 'Pig_Pink_01', 'pink pig', 1.4, 'Cow', quadrupedBones('pig_', SHORT_TAIL, 2), grazerClips),
    realistic('sheep', 'Sheep_White_01', 'white woolly sheep', 1.25, 'Cow', quadrupedBones('sheep_', SHORT_TAIL, 2), grazerClips),
    realistic('donkey', 'Donkey_Grey_01', 'grey donkey', 1.9, 'Donkey', quadrupedBones('donkey_', HELD_TAIL), grazerClips),
    realistic('beagle', 'Dog_Beagle_01', 'beagle dog', .8, 'Husky', quadrupedBones('beagle_', DOG_TAIL), canineClips),
    realistic('german_shepherd', 'Dog_GermanShepard_01', 'german shepherd dog', 1.1, 'Husky', quadrupedBones('dog_', DOG_TAIL), canineClips),
  ],
  'animals/dinosaurs': [
    dinosaur('trex', 'Trex', 'TRex', 'Tyrannosaurus rex', 9),
    dinosaur('velociraptor', 'Velociraptor', 'Velociraptor', 'velociraptor', 2),
    dinosaur('triceratops', 'Triceratops', 'Triceratops', 'triceratops', 7),
    dinosaur('stegosaurus', 'Stegosaurus', 'Stegosaurus', 'stegosaurus', 7),
    dinosaur('apatosaurus', 'Apatosaurus', 'Apatosaurus', 'long-necked apatosaurus (brontosaurus)', 18, { death: 'Stegosaurus' }),
    dinosaur('parasaurolophus', 'Parasaurolophus', 'Parasaurolophus', 'crested parasaurolophus', 8),
  ],
  'animals/critters': [
    critter('frog', 'Frog', 'green frog', .2, ['Idle', 'Jump', 'Attack', 'Death']),
    critter('rat', 'Rat', 'rat', .3, ['Idle', 'Walk', 'Run', 'Jump', 'Attack', 'Death']),
    critter('snake', 'Snake', 'snake', .6, ['Idle', 'Walk', 'Jump', 'Attack']),
    critter('spider', 'Spider', 'big spider', .12, ['Idle', 'Walk', 'Jump', 'Attack', 'Death']),
    // Small fliers keep the flying speed of a bigger model, so they still dart round the stage.
    critter('wasp', 'Wasp', 'wasp', .06, ['Flying', 'Attack', 'Death'], { place: 'air', travel: 'circle', clips: critterClips('Wasp', ['Flying', 'Attack', 'Death'], .15) }),
    { id: 'crab', source: quaternius('platformer_game_pack/Crab.glb'), label: 'crab', size: .4, travel: 'line',
      describe: 'cute cartoon red crab that can stand, walk, jump, dance, nod, shake its head, snap, flinch or collapse',
      clips: creatureClips('MonsterArmature', ['Idle', 'Walk', 'Jump', 'Dance', 'Yes', 'No', 'Bite_Front', 'HitRecieve', 'Death'], .4) },
    { id: 'bee', source: quaternius('platformer_game_pack/Bee.glb'), label: 'bee', size: .06, place: 'air', travel: 'circle',
      describe: 'cute cartoon bumblebee that flies, stings, flinches or falls',
      clips: creatureClips('MonsterArmature', ['Flying', 'Bite_Front', 'HitRecieve', 'Death'], .3) },
    { id: 'butterfly', source: polypizza('fv6J8XW4hvC', '687632b3-c2fc-4daa-8d26-d6e14ed28ce4', 'sirkitree', 'CC-BY 3.0'), label: 'butterfly', size: .12, axes: { forward: '+y', up: '+x' },
      place: 'air', elevation: 1.2, travel: 'circle', speed: .8, flap: { axis: 'x', period: .3 }, describe: 'cartoon blue butterfly fluttering through the air' },
  ],
  'animals/birds': [
    { id: 'flamingo', source: three('Flamingo.glb', ROME), place: 'air', label: 'flamingo', size: 1.6, travel: 'circle',
      describe: 'low-poly pink flamingo, always flying with flapping wings', clips: { flamingo_flyA_: { describe: 'flying', speed: 5 } } },
    { id: 'parrot', source: three('Parrot.glb', ROME), place: 'air', label: 'parrot', size: .6, travel: 'circle',
      describe: 'low-poly colorful tropical parrot, always flying with flapping wings', clips: { parrot_A_: { describe: 'flying', speed: 4 } } },
    { id: 'stork', source: three('Stork.glb', ROME), place: 'air', label: 'stork', size: 1.8, travel: 'circle',
      describe: 'low-poly white stork, always flying with long slow wingbeats', clips: { storkFly_B_: { describe: 'flying', speed: 4.5 } } },
  ],
  'animals/sea': [
    { id: 'anemone', source: polypizza('5mWGVL6VgMd', 'c6ffcde1-2142-42b3-af6f-178df67318bf', 'Poly by Google', 'CC-BY 3.0'), label: 'sea anemone', size: .5,
      describe: 'low-poly pink sea anemone with swaying tentacles', sway: { stiffness: .8 } },
    fish('clownfish', 'Clownfish', 'clownfish', .25),
    fish('goldfish', 'Goldfish', 'goldfish', .2),
    fish('koi', 'Koi', 'koi carp', .6),
    fish('pufferfish', 'Puffer', 'pufferfish', .3),
    fish('swordfish', 'Swordfish', 'swordfish', 2.5),
    fish('shark', 'Shark', 'shark', 3.5),
    swimmer('dolphin', 'Dolphin', 'dolphin', 2.5),
    swimmer('whale', 'Whale', 'whale', 14),
    swimmer('manta_ray', 'Manta_ray', 'manta ray', 4),
  ],
};
