import { three, quaternius, polypizza, ROME } from './sources.js';
import { grazerClips, canineClips, dinosaurClips, critterClips, fishClips, creatureClips } from './actions.js';

// Quaternius animals: one model each, with the whole family vocabulary of actions.
const mammal = (id, file, label, size, clips, extra = {}) => ({
  id, source: quaternius('animals_pack/' + file + '.glb'), label, size, travel: 'line', clips: clips(size),
  describe: `low-poly ${label} that can stand, look around, graze, walk, run, leap, jump, attack, flinch or collapse`, ...extra,
});
const dinosaur = (id, file, name, label, size, opts) => ({
  id, source: quaternius('dinosaurs_pack/' + file + '.glb'), label, size, travel: 'line', clips: dinosaurClips(name, size, opts),
  describe: `low-poly ${label} that can stand, walk, run, jump, attack or collapse`,
});
const critter = (id, name, label, size, actions, extra = {}) => ({
  id, source: quaternius('easy_enemies_pack/' + name + '.glb'), label, size, travel: 'line', clips: critterClips(name, actions, size),
  describe: `cartoon ${label} that can ${actions.map(a => a.toLowerCase()).join(', ')}`, ...extra,
});
const fish = (id, file, label, size) => ({
  id, source: quaternius('cute_fish_pack/' + file + '.glb'), label, size, elevation: .6, travel: 'circle', clips: fishClips(size),
  describe: `cute cartoon ${label} that swims, darts, snaps or flops out of water`,
});
const swimmer = (id, file, label, size) => ({
  id, source: quaternius('fish_pack/' + file + '.glb'), label, size, elevation: .6, travel: 'circle',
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
    { id: 'cat', source: polypizza('2f54vbV0In', '7ccb71fe-dabb-4a6f-a98a-8992bb5e6bc7', 'Quaternius'), label: 'cat', size: .6, travel: 'line',
      describe: 'cute cartoon cat that can stand, walk, jump, dance, nod, shake its head, bite, flinch or collapse',
      clips: creatureClips('CharacterArmature', ['Idle', 'Walk', 'Jump', 'Dance', 'Yes', 'No', 'Bite_Front', 'HitRecieve', 'Death'], .6) },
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
    { id: 'crab', source: quaternius('platformer_game_pack/Crab.glb'), label: 'crab', size: .4, travel: 'line',
      describe: 'cute cartoon red crab that can stand, walk, jump, dance, nod, shake its head, snap, flinch or collapse',
      clips: creatureClips('MonsterArmature', ['Idle', 'Walk', 'Jump', 'Dance', 'Yes', 'No', 'Bite_Front', 'HitRecieve', 'Death'], .4) },
    { id: 'bee', source: quaternius('platformer_game_pack/Bee.glb'), label: 'bee', size: .3, place: 'air', travel: 'circle',
      describe: 'cute cartoon bumblebee that flies, stings, flinches or falls',
      clips: creatureClips('MonsterArmature', ['Flying', 'Bite_Front', 'HitRecieve', 'Death'], .3) },
    { id: 'butterfly', source: polypizza('fv6J8XW4hvC', '687632b3-c2fc-4daa-8d26-d6e14ed28ce4', 'sirkitree', 'CC-BY 3.0'), label: 'butterfly', size: .5,
      place: 'air', elevation: 1.2, travel: 'circle', speed: .8, flap: { axis: 'z', period: .3 }, describe: 'cartoon blue butterfly fluttering through the air' },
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
