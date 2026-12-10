/*
 * The catalog: everything the composer can show. Category modules hold the data; this index flattens them,
 * derives file paths from the category and gives human characters the shared action library.
 *
 * Subject fields. Those marked * are applied when `npm run assets` builds the file.
 *
 * What Jev reads
 *   label      short noun phrase used inside questions
 *   describe   what the model is and how it can move; leave out states Jev controls (mood)
 *   forms      { name: { source, describe } }: one subject in different states, a file each
 *
 * Size and placing
 *   size       longest real dimension in metres (omit when the file is metric)
 *   place      'ground' (default) | 'air' (flies) | 'hang' (wall or ceiling height)
 *   elevation  metres above the ground, instead of the height `place` implies
 *   axes       { forward, up }: the source's own axes ('+y', '-x' …) when not standing and facing +z
 *   yaw        radians that then turn it to face the camera
 *   patch      plants scattered per counted patch (ground cover)
 *   shapes     node names of alternative shapes in the file (tree variants); copies vary. A form may list its own
 *   footrest   { height, reach }: where seated feet rest, metres above the floor and in front of the seat's centre
 *
 * Movement
 *   clips      animations Jev chooses from: { describe, speed (m/s at normal pace), once }
 *   actions    'humanoid': also every clip of the humanoid library, retargeted
 *   rig, rest  skeleton convention ('mixamo' | 'ue' | 'quaternius' | 'biped'), and its T-pose clip, or 'A-pose'
 *   stance     share (0–1) of the library clips' standing leg spread kept (default 0.4, client/stage/retarget.js)
 *   stride     share (0–1) of the library walks' leg swing and speed kept
 *   travel     'line' | 'circle' (a wandering loop); `speed` m/s when no clip sets it
 *   spin       { nodes, axis, ask, rps }: parts that spin while the answer is yes
 *   rock       { axis, degrees, period, ask }: rocks while the answer is yes
 *   wheels     { nodes, axis, radius }: nodes (what their names start with) that roll with travel speed
 *   clock      { hour, minute, second, axis, up }: hands showing the time; axis: the dial's facing, up: its 12 o'clock
 *   flap       { axis, period }: folds and opens along an axis (butterfly wings)
 *   bob        floats, riding the sea's waves
 *   passengers { pose, seats, motion }: riders' pose ('straddle' | 'stand') and spots ([x, y, z], metres at its
 *              size), and its own clip while ridden. A form may list its own `seats`, as many
 *   sway       { stiffness, rigid }: wind bends it; materials in `rigid` (bark) don't flutter
 *
 * Materials
 *   glow       material names that shine when it gives off light; without them, light comes from near the top
 *   flames     material names that lick and flicker while it gives off light
 *   glass      material names drawn as clear glass
 *   cutout     blended textures drawn as cutouts, so the see-through sea doesn't cover them (sails) *
 *   twoSided   material names drawn from both sides (sails, flags) *
 *   recolor    { material: [{ where: { hue, sat, light }, color, contrast }] }: repaints parts of a texture *
 *
 * The file
 *   source     where scripts/fetch-assets.js downloads it (sources.js)
 *   drop       node names removed from the source *
 *   simplify   share of the triangles kept *
 *   trimNames  drops the `_<index>` Sketchfab appends to node names *
 *   reparent   { bone: new parent }: skeleton fixes (people.js) *
 *   addPart    { source, materials, at, scale }: adds another model's parts (a flame) *
 */
import settingGroups from './settings.js';
import sceneryModels from './scenery.js';
import animals from './animals.js';
import people from './people.js';
import plants from './plants.js';
import vehicles from './vehicles.js';
import objects from './objects.js';
import { HUMANOID_ACTIONS, HUMANOID_SOURCES } from './actions.js';
import { quaternius, kenneyPack } from './sources.js';

export { HUMANOID_ACTIONS, HUMANOID_SOURCES };

// Humanoid rigs the contact fits (sit, grasp, strike, carry) are measured for.
export const CONTACT_RIGS = ['quaternius', 'mixamo', 'biped'];

// The generic word for each category, used when the text names no specific model.
export const CATEGORIES = {
  'animals/mammals': 'animal (mammal)',
  'animals/dinosaurs': 'dinosaur',
  'animals/critters': 'small creature (frog, rat, snake, spider or insect)',
  'animals/birds': 'bird',
  'people/men': 'man or boy',
  'people/women': 'woman or girl',
  'plants/houseplants': 'houseplant or potted plant',
  'plants/garden': 'outdoor plant, grass or flowers',
  'plants/trees': 'tree',
  'vehicles/cars': 'car or truck',
  'vehicles/boats': 'boat or ship',
  'objects/furniture/seating': 'chair, sofa or other seat',
  'objects/furniture/tables': 'table or desk',
  'objects/furniture/storage': 'cabinet, shelf or nightstand',
  'objects/furniture/beds': 'bed',
  'objects/lighting': 'lamp or light',
  'objects/timepieces': 'clock or watch',
  'objects/appliances': 'appliance',
  'objects/electronics': 'electronic device',
  'objects/kitchen': 'kitchenware or dish',
  'objects/food': 'food',
  'objects/decor': 'decoration, ornament or statue',
  'objects/tools': 'tool',
  'objects/containers': 'box, barrel, crate or basket',
  'objects/street': 'outdoor object',
  'objects/buildings': 'building, castle or tower',
};

// Kinds the text may leave unstated: "a friend" is shown as one of `kinds`, picked at random (interpret.js
// pickUnstated).
export const UNSTATED = {
  people: {
    word: 'person',
    aspect: 'gender',
    examples: 'a friend, a kid, a teacher',
    kinds: ['people/men', 'people/women'],
  },
};

export const settings = Object.entries(settingGroups).flatMap(([category, list]) =>
  list.map(s => ({ ...s, category })),
);

const library = Object.fromEntries(
  Object.entries(HUMANOID_ACTIONS).map(([key, spec]) => [key, { ...spec, library: 'humanoid' }]),
);
// A shorter stride covers less ground, so its clips' speeds shrink too.
const strided = (stride = 1) =>
  stride === 1
    ? library
    : Object.fromEntries(
        Object.entries(library).map(([key, spec]) => [
          key,
          spec.speed ? { ...spec, speed: spec.speed * stride } : spec,
        ]),
      );
export const subjects = [animals, people, plants, vehicles, objects].flatMap(module =>
  Object.entries(module).flatMap(([category, list]) =>
    list.map(def => ({
      ...def,
      category,
      file: def.forms ? undefined : `${category}/${def.id}.glb`,
      forms:
        def.forms &&
        Object.fromEntries(
          Object.entries(def.forms).map(([form, spec]) => [
            form,
            { ...spec, file: `${category}/${def.id}.${form}.glb` },
          ]),
        ),
      clips: def.actions === 'humanoid' ? strided(def.stride) : def.clips,
    })),
  ),
);

// The clips a model can go somewhere with, and the one it stands still in.
export const gaitsOf = def => Object.keys(def.clips ?? {}).filter(c => def.clips[c].speed > 0 && !def.clips[c].once);
export const idleOf = def =>
  Object.keys(def.clips ?? {}).find(c => {
    const { speed, once, describe } = def.clips[c];
    return !speed && !once && /standing|idle|still/i.test(describe);
  });

// Whether a catalog field naming materials names this one. Blender numbers its copies ("window.004"): they count
// as the same material.
export const lists = (names, { name = '' }) =>
  Boolean(names?.some(n => n === name || n === name.replace(/\.\d+$/, '')));

// The file of a subject's form (its first form when none or an unknown one is named).
export const fileOf = (def, form) => (def.forms ? (def.forms[form] ?? Object.values(def.forms)[0]).file : def.file);

// Models the interface shows by itself, never offered to Jev: the start screen's book.
export const UI_MODELS = {
  storybook: {
    label: 'Open storybook (start screen)',
    file: 'ui/storybook.glb',
    source: quaternius('rpg_items_pack/Book2_Open.glb'),
  },
};

// Scenery models (sky, distant land, falling particles), placed by the stage rather than cast.
export const scenery = Object.fromEntries(
  Object.entries(sceneryModels).map(([id, def]) => [id, { ...def, id, file: `scenery/${id}.glb` }]),
);

// Every downloadable model file: subjects, each form, scenery, interface models and animation sources.
export const modelFiles = [
  ...subjects.flatMap(s =>
    s.forms
      ? Object.values(s.forms).map(f => ({ subject: s, file: f.file, source: f.source, shapes: f.shapes }))
      : [{ subject: s, file: s.file, source: s.source, shapes: s.shapes }],
  ),
  ...Object.values(scenery).map(s => ({ subject: s, file: s.file, source: s.source })),
  ...Object.values(UI_MODELS).map(m => ({ subject: m, file: m.file, source: m.source })),
  ...Object.values(HUMANOID_SOURCES)
    .filter(s => s.file)
    .map(s => ({ library: s, file: s.file, source: s.source })),
];

// Particle sprites (Kenney Particle Pack, white on transparent; tinted per effect).
const PARTICLE_SPRITES = ['circle_05', 'light_01', 'magic_02', 'smoke_01', 'spark_05', 'star_06', 'trace_01'];
export const textures = {
  ...Object.fromEntries(
    PARTICLE_SPRITES.map(name => [
      name,
      { file: `particles/${name}.png`, source: kenneyPack('particle-pack', `PNG (Transparent)/${name}.png`) },
    ]),
  ),
};

export const byId = new Map([...settings, ...subjects].map(item => [item.id, item]));
