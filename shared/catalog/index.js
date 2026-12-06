/*
 * The catalog: everything the composer can show, organised by category path
 * ("animals/mammals", "objects/furniture/seating"). Category modules hold pure
 * data; this index flattens them, derives file paths from the category, gives
 * human characters the shared action library, and names the generic word each
 * category answers to ("a chair" → objects/furniture/seating).
 *
 * Subject fields
 *   label     short noun phrase used inside Jev questions
 *   describe  what the model is and how it can move (Jev reads this); leave out
 *             states Jev controls (mood, color), or matching requests score lower
 *   source    where scripts/fetch-assets.js downloads it (see sources.js)
 *   size      longest real-world dimension in metres (omit when the file is metric)
 *   place     'ground' (default) | 'air' (flies) | 'hang' (wall/ceiling height)
 *   elevation metres above the ground, overriding the height `place` implies
 *   yaw       radians that turn the model to face the camera
 *   axes      { forward, up }: the source's own forward and up axes ('+y', '-x' …) when it is not built
 *             standing up facing +z; it is turned to, before `yaw`
 *   clips     animations Jev blends by probability: { describe, speed (m/s at normal pace), once }
 *   actions   'humanoid': also every clip of the humanoid library, retargeted
 *   rig, rest skeleton convention ('mixamo' | 'ue' | 'quaternius' | 'biped' | 'vrm') and T-pose clip, or 'A-pose' when bound with arms down
 *   stance    share (0–1) of the library clips' standing leg spread kept: a narrower stance
 *   stride    share (0–1) of the library's walks' and runs' leg swing (and speed) kept: shorter steps
 *   gestures  additive animations layered on the clips
 *   travel    'line' | 'circle': moves through the scene (a long line from where it stands, or a
 *             wandering loop round the stage); `speed` m/s when no clip sets it
 *   weave     { width, length }: metres a line traveller swings side to side, and along it per swing (fish)
 *   colors    material-name prefixes Jev may tint
 *   variants  KHR_materials_variants names with descriptions
 *   forms     { name: { source, describe } }: one subject in different states, a file each
 *   toggle    { clip, ask }: an authored animation scrubbed open/closed by a yes/no answer
 *   glow      material names that shine when Jev says the subject gives off light (bulbs,
 *             flames); without them the light shines from near the top
 *   flames    material names of flames: they lick and flicker while the subject gives off light
 *   spin      { nodes, axis, ask, rps }: parts that spin while the answer is yes
 *   rock      { axis, degrees, period, ask }: the whole subject rocks while the answer is yes
 *   bob       floats: rides the sea's waves (boats)
 *   flap      { axis, period }: the model folds and opens along an axis of the upright model (butterfly wings)
 *   wheels    { prefix, axis, radius }: nodes that roll with travel speed
 *   clock     { hour, minute, second, axis, up }: hands that show the real time; axis
 *             is the dial's facing direction and up its 12 o'clock, in model space
 *   glass     material names to render as clear glass (sources that ship it opaque)
 *   cutout    its blended textured materials drawn as cutouts (alpha-tested), so the see-through
 *             sea doesn't draw over them (sails); plants with `sway` always are
 *   trimNames drop the `_<index>` Sketchfab's exporter appends to node names (bones), when built
 *   crop      { x, y, z: [min, max] }: keeps the triangles inside the box (one model of several in a file)
 *   paint     { material: '#rrggbb' }: new base colors for flat-colored materials, when built
 *   recolor   { material: [{ where: { hue, sat, light }, color, contrast }] }: repaints the parts
 *             of a material's texture picked out by their color (hair, a dress), when built
 *   simplify  share of the triangles a heavy source keeps, when built
 *   twoSided  material names drawn from both sides (single-sheet sails, flags); set when
 *             `npm run assets` builds the file
 *   sway      { stiffness, rigid }: wind bends the mesh (plants); higher stiffness bends less;
 *             materials named in `rigid` (bark, trunks) bend but don't flutter like leaves
 *   swim      the body undulates like a fish
 *   emotions  emotion -> { morph or VRM expression: weight }; Jev's emotion distribution blends them
 *   reacts    also shown for a personal message, wearing its recipient's reaction
 *   blink     expression or morph names pulsed every few seconds
 *   vrm       a VRM humanoid (three-vrm): expressions, spring bones; one instance
 *   single    at most one on stage
 *   keep      node names kept from a multi-model source file
 *   drop      node names removed from the source file (a ground or water plane it ships with)
 *   rename, reparent  { bone: new name } / { bone: new parent bone }: skeleton fixes
 *   addPart   { source, materials, at, scale }: adds another model's parts drawn with those materials
 *             (a flame from another fire), moved by `at` [x, y, z] and scaled, before the file is sized
 *             applied when `npm run assets` builds the file (see people.js)
 *   footrest  { height, reach }: metres (at catalog size) above the floor and in front
 *             of the seat's centre where seated feet rest (a bar stool's rung)
 *   shapes    node names of one model's alternative shapes in its file (tree variants); each
 *             copy shows one, so copies vary. A form may list its own
 *   patch     plants scattered per counted patch (ground cover)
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

// The generic word for each category, used when the text names no specific model.
// Humanoid rigs the contact fits (sit, grasp, strike, carry) are measured for.
export const CONTACT_RIGS = ['quaternius', 'mixamo', 'biped'];

export const CATEGORIES = {
  'animals/mammals': 'animal (mammal)', 'animals/dinosaurs': 'dinosaur',
  'animals/critters': 'small creature (frog, rat, crab, snake, spider or insect)', 'animals/birds': 'bird',
  'animals/sea': 'fish or sea creature',
  'people/men': 'man or boy', 'people/women': 'woman or girl', 'people/others': 'robot, mannequin or other figure that is not a real person',
  'plants/houseplants': 'houseplant or potted plant', 'plants/garden': 'outdoor plant, grass or flowers', 'plants/trees': 'tree',
  'vehicles/cars': 'car or truck', 'vehicles/boats': 'boat or ship',
  'objects/furniture/seating': 'chair, sofa or other seat', 'objects/furniture/tables': 'table or desk',
  'objects/furniture/storage': 'cabinet, shelf or nightstand', 'objects/furniture/beds': 'bed',
  'objects/lighting': 'lamp or light', 'objects/timepieces': 'clock or watch', 'objects/appliances': 'appliance',
  'objects/electronics': 'electronic device', 'objects/kitchen': 'kitchenware or dish', 'objects/food': 'food',
  'objects/decor': 'decoration, ornament or statue', 'objects/tools': 'tool', 'objects/containers': 'box, barrel, crate or basket',
  'objects/street': 'outdoor object', 'objects/buildings': 'building, castle or tower',
};

// Kinds the text may leave unstated: someone whose gender it doesn't give ("a friend") is
// shown as one of `kinds` picked at random (server/scene-decision.js), as the category
// questions of those kinds count only someone the text gives as that kind.
export const UNSTATED = {
  people: { word: 'person', aspect: 'gender', examples: 'a friend, a kid, a teacher', kinds: ['people/men', 'people/women'] },
};

export const settings = Object.entries(settingGroups).flatMap(([category, list]) => list.map(s => ({ ...s, category })));

const library = Object.fromEntries(Object.entries(HUMANOID_ACTIONS).map(([key, spec]) => [key, { ...spec, library: 'humanoid' }]));
// A shorter stride covers less ground per step, so the travelling clips' speeds shrink with it.
const strided = (stride = 1) => stride === 1 ? library
  : Object.fromEntries(Object.entries(library).map(([key, spec]) => [key, spec.speed ? { ...spec, speed: spec.speed * stride } : spec]));
export const subjects = [animals, people, plants, vehicles, objects].flatMap(module => Object.entries(module).flatMap(([category, list]) =>
  list.map(def => ({
    ...def, category,
    file: def.forms ? undefined : `${category}/${def.id}.${def.vrm ? 'vrm' : 'glb'}`,
    forms: def.forms && Object.fromEntries(Object.entries(def.forms).map(([form, spec]) => [form, { ...spec, file: `${category}/${def.id}.${form}.glb` }])),
    clips: def.actions === 'humanoid' ? { ...strided(def.stride), ...def.clips } : def.clips,
  }))));

// The file of a subject's form (its first form when none or an unknown one is named).
export const fileOf = (def, form) => def.forms ? (def.forms[form] ?? Object.values(def.forms)[0]).file : def.file;

// Models the interface shows by itself, never offered to Jev: the start screen's book.
export const UI_MODELS = {
  storybook: { label: 'Open storybook (start screen)', file: 'ui/storybook.glb', source: quaternius('rpg_items_pack/Book2_Open.glb') },
};

// Scenery models (sky, distant land, falling particles), placed by the stage rather than cast.
export const scenery = Object.fromEntries(Object.entries(sceneryModels).map(([id, def]) => [id, { ...def, id, file: `scenery/${id}.glb` }]));

// Every downloadable model file: subjects, each form, scenery, interface models and animation sources.
export const modelFiles = [
  ...subjects.flatMap(s => s.forms ? Object.values(s.forms).map(f => ({ subject: s, file: f.file, source: f.source, shapes: f.shapes })) : [{ subject: s, file: s.file, source: s.source, shapes: s.shapes }]),
  ...Object.values(scenery).map(s => ({ subject: s, file: s.file, source: s.source })),
  ...Object.values(UI_MODELS).map(m => ({ subject: m, file: m.file, source: m.source })),
  ...Object.values(HUMANOID_SOURCES).filter(s => s.file).map(s => ({ library: s, file: s.file, source: s.source })),
];

// Particle sprites (Kenney Particle Pack, white on transparent; tinted per effect).
export const PARTICLE_SPRITES = ['circle_05', 'light_01', 'magic_02', 'smoke_01', 'spark_05', 'star_06', 'trace_01'];
export const textures = {
  ...Object.fromEntries(PARTICLE_SPRITES.map(name => [name, { file: `particles/${name}.png`, source: kenneyPack('particle-pack', `PNG (Transparent)/${name}.png`) }])),
};

export const byId = new Map([...settings, ...subjects].map(item => [item.id, item]));
