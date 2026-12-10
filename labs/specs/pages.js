/*
 * Pages and what drawing each should come to, to compare before and after a change (npm run lab:pages). Jev and the
 * LLM see only the text. Each page of a story has its own expectations; any part may be left out:
 *
 *   cast    { model, or 'a|b' for any of several: how many (a number, or [least, most]) }
 *   not     models that must not be there
 *   place   settings that fit
 *   sky     skies that fit; weather: precipitation that must fall, and `dry` when none may
 *   does    [actor, actions that fit, target, destination], done in some step of the page; null for any
 *   holds   { object: holder } at the end
 *   lit     models that give off light at the end
 *
 * They are written from the text alone, and a check is only for what a reader would call wrong.
 */
const woods = ['deciduousForest', 'taiga', 'temperateRainforest', 'dryForest'];

export const STORIES = [
  // How many
  [{ text: 'Seven sheep graze in a meadow.', cast: { sheep: 7 }, place: ['grassland', 'alpineMeadow', 'steppe'] }],
  [{ text: 'A flock of flamingos flies over the sea at sunset.', cast: { flamingo: [4, 20] }, sky: ['sunset'] }],
  [
    { text: 'Three foxes play in the snow.', cast: { fox: 3 } },
    { text: 'Two more foxes arrive.', cast: { fox: 5 } },
    { text: 'One of the foxes lies down to sleep.', cast: { fox: 5 } },
  ],
  [{ text: 'A dozen apples lie beside a basket.', cast: { apple: 12, basket: 1 } }],
  [{ text: 'A king and his two horses wait by the castle.', cast: { king: 1, horse: 2, castle: 1 } }],

  [
    {
      text: 'A girl and her three dogs play in a garden.',
      cast: { girl: 1, 'husky|shiba|beagle|german_shepherd': 3 },
    },
  ],

  // Actions
  [
    {
      text: 'A farmer chops down an oak tree with an axe.',
      cast: { farmer: 1, oak_tree: 1 },
      does: ['farmer', ['chop'], 'oak_tree'],
    },
  ],
  [
    { text: 'A girl finds five apples and picks one up.', cast: { girl: 1, apple: 5 }, holds: { apple: 'girl' } },
    { text: 'She gives it to a horse.', does: ['girl', ['give'], 'apple', 'horse'] },
  ],
  [{ text: 'The farmer feeds his twelve sheep.', cast: { sheep: 12 }, does: ['farmer', ['use'], 'sheep'] }],
  [{ text: 'The witch feeds an apple to the fox.', does: ['witch', ['give'], 'apple', 'fox'] }],
  [{ text: 'A boy sits down on a wooden bench in the park.', cast: { boy: 1 }, does: ['boy', ['sit'], 'bench'] }],
  [
    {
      text: 'The footballer kicks a crate across the street.',
      does: ['footballer', ['kick'], 'crate'],
      place: ['city'],
    },
  ],
  [{ text: 'The princess hugs the soldier.', does: ['princess', ['hug'], 'soldier'] }],
  [{ text: 'The nurse opens the refrigerator.', does: ['nurse', ['open'], 'refrigerator'] }],
  [{ text: 'A chef waters the potted monstera.', does: ['chef', ['use'], 'monstera'] }],
  [
    {
      text: 'An explorer rides a horse through the desert.',
      does: ['explorer', ['ride', 'mount'], 'horse'],
      place: ['desert'],
    },
  ],
  [
    { text: 'The farmer rides his camel over the dunes.', does: ['farmer', ['ride', 'mount'], 'camel'] },
    {
      text: 'At night, a tractor drives past with its headlights on.',
      cast: { farmer: 1, camel: 1, tractor: 1 },
      sky: ['dark'],
      lit: ['tractor'],
    },
  ],
  [{ text: 'A girl rides a donkey to the village.', does: ['girl', ['ride', 'mount'], 'donkey'] }],
  [
    {
      text: 'The king boards his old sailing ship and sails out to sea.',
      does: ['king', ['ride', 'mount'], 'sailing_ship'],
    },
  ],
  [
    {
      text: 'A soldier and a farmer sail a viking longship across the ocean.',
      cast: { soldier: 1, farmer: 1, viking_ship: 1 },
      does: [null, ['ride', 'mount'], 'viking_ship'],
      place: ['deepOcean', 'coast'],
    },
  ],
  [{ text: 'A lumberjack carries a crate to the barrel.', does: ['lumberjack', ['carry'], 'crate'] }],
  [{ text: 'The boy throws a banana to the bull.', does: ['boy', ['throw', 'give'], 'banana', 'bull'] }],
  [{ text: 'The king pushes the treasure chest.', does: ['king', ['push'], 'treasure_chest'] }],

  // What gives off light
  [{ text: 'A tractor drives home at night with its headlights on.', lit: ['tractor'], sky: ['dark'] }],
  [{ text: 'An oil lamp burns on the dining table.', lit: ['oil_lamp'] }],

  // Places, light and weather, stated or inferred
  [
    {
      text: 'It snows on a wolf in a dark pine forest at night.',
      cast: { wolf: 1 },
      place: woods,
      sky: ['dark'],
      weather: ['snow'],
    },
  ],
  [
    {
      text: 'A camel walks slowly under the hot sun.',
      cast: { camel: 1 },
      place: ['desert', 'savanna', 'badlands'],
      dry: true,
    },
  ],
  [
    {
      text: 'A viking ship sails through a storm.',
      cast: { viking_ship: 1 },
      place: ['deepOcean', 'coast'],
      weather: ['rain'],
    },
  ],
  [{ text: 'A taxi waits at the traffic light.', cast: { taxi: 1 }, place: ['city'] }],
  [{ text: 'A snake slides between the vines.', cast: { snake: 1 }, place: ['jungle', 'temperateRainforest'] }],
  [{ text: 'A snowman stands alone.', cast: { snowman: 1 }, not: ['farmer', 'boy', 'girl'] }],
  [
    { text: 'A stag drinks from a river in the woods.', cast: { stag: 1 }, place: woods },
    { text: 'Night falls, and it starts to rain.', cast: { stag: 1 }, place: woods, sky: ['dark'], weather: ['rain'] },
    { text: 'In the morning, a girl finds its tracks on a beach.', cast: { girl: 1 }, place: ['coast'], dry: true },
  ],

  // Who is there
  [
    {
      text: 'A woman walks her dog.',
      cast: { 'casual_woman|businesswoman': 1, 'husky|shiba|beagle|german_shepherd': 1 },
    },
  ],
  [{ text: 'There is no wolf here, only a rabbit hole and a fox.', cast: { fox: 1 }, not: ['wolf'] }],
  [
    { text: 'Anna the witch meets Tom, a farmer.', cast: { witch: 1, farmer: 1 } },
    { text: 'He waves, and she laughs.', cast: { witch: 1, farmer: 1 } },
  ],
  [
    {
      text: 'An astronaut plays the guitar for a triceratops on a volcano.',
      cast: { astronaut: 1, triceratops: 1 },
      place: ['volcanic'],
    },
  ],
];
