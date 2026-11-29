import { khronos, three, quaternius, ROME } from './sources.js';
import { grazerClips, canineClips, dinosaurClips, critterClips, fishClips } from './actions.js';

// Quaternius animals: one model each, with the whole family vocabulary of actions.
const mammal = (id, file, label, size, clips, extra = {}) => ({
  id, source: quaternius('animals_pack/' + file + '.glb'), look: 'stylized', label, size, travel: 'line', clips: clips(size),
  describe: `low-poly ${label} that can stand, look around, graze, walk, run, leap, jump, attack, flinch or collapse`, ...extra,
});
const dinosaur = (id, file, name, label, size, opts) => ({
  id, source: quaternius('dinosaurs_pack/' + file + '.glb'), look: 'stylized', label, size, travel: 'line', clips: dinosaurClips(name, size, opts),
  describe: `low-poly ${label} that can stand, walk, run, jump, attack or collapse`,
});
const critter = (id, name, label, size, actions, extra = {}) => ({
  id, source: quaternius('easy_enemies_pack/' + name + '.glb'), look: 'stylized', label, size, travel: 'line', clips: critterClips(name, actions, size),
  describe: `cartoon ${label} that can ${actions.map(a => a.toLowerCase()).join(', ')}`, ...extra,
});
const fish = (id, file, label, size) => ({
  id, source: quaternius('cute_fish_pack/' + file + '.glb'), look: 'stylized', label, size, elevation: .6, travel: 'circle', clips: fishClips(size),
  describe: `cute cartoon ${label} that swims, darts, snaps or flops out of water`,
});
const swimmer = (id, file, label, size) => ({
  id, source: quaternius('fish_pack/' + file + '.glb'), look: 'stylized', label, size, elevation: .6, travel: 'circle',
  clips: { 'Armature|Swim': { describe: 'swimming', speed: size } }, describe: `low-poly ${label} swimming`,
});

export default {
  'animals/mammals': [
    mammal('fox', 'Fox', 'red fox', .9, canineClips),
    mammal('wolf', 'Wolf', 'grey wolf', 1.4, canineClips),
    mammal('husky', 'Husky', 'husky dog', 1.1, canineClips),
    mammal('shiba', 'ShibaInu', 'shiba inu dog', .8, canineClips),
    mammal('horse', 'Horse', 'brown horse', 2.4, grazerClips),
    mammal('deer', 'Deer', 'deer (doe)', 1.7, grazerClips),
    mammal('stag', 'Stag', 'stag with antlers', 2, grazerClips),
    mammal('cow', 'Cow', 'brown and white cow', 2.4, grazerClips),
    mammal('bull', 'Bull', 'bull with horns', 2.6, grazerClips),
    mammal('alpaca', 'Alpaca', 'alpaca', 1.6, grazerClips),
    mammal('donkey', 'Donkey', 'donkey', 1.9, grazerClips),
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
    critter('spider', 'Spider', 'big spider', .3, ['Idle', 'Walk', 'Jump', 'Attack', 'Death']),
    critter('wasp', 'Wasp', 'wasp', .15, ['Flying', 'Attack', 'Death'], { place: 'air', travel: 'circle' }),
  ],
  'animals/birds': [
    { id: 'flamingo', source: three('Flamingo.glb', ROME), look: 'stylized', place: 'air', label: 'flamingo', size: 1.6, travel: 'circle',
      describe: 'low-poly pink flamingo, always flying with flapping wings', clips: { flamingo_flyA_: { describe: 'flying', speed: 5 } } },
    { id: 'parrot', source: three('Parrot.glb', ROME), look: 'stylized', place: 'air', label: 'parrot', size: .6, travel: 'circle',
      describe: 'low-poly colorful tropical parrot, always flying with flapping wings', clips: { parrot_A_: { describe: 'flying', speed: 4 } } },
    { id: 'stork', source: three('Stork.glb', ROME), look: 'stylized', place: 'air', label: 'stork', size: 1.8, travel: 'circle',
      describe: 'low-poly white stork, always flying with long slow wingbeats', clips: { storkFly_B_: { describe: 'flying', speed: 4.5 } } },
  ],
  'animals/sea': [
    { id: 'barramundi', source: khronos('BarramundiFish'), look: 'photoreal', label: 'barramundi fish', size: .9, elevation: .5, travel: 'circle', swim: true,
      describe: 'realistic silver barramundi fish that swims with a waving body' },
    { id: 'anemone', source: khronos('ScatterAnemone'), look: 'photoreal', label: 'sea anemone', size: .5,
      describe: 'realistic sea anemone with waving tentacles and small glowing fish', clips: { animation_0: { describe: 'tentacles waving' } } },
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
