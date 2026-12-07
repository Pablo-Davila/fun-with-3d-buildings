/*
 * Shared action vocabularies. A creature family describes what each of its clips
 * shows once, so every member offers the same choices to Jev. Family speeds are
 * body lengths per second and become m/s through the subject's size; `once`
 * clips play through and hold their last frame.
 */
import { ual } from './sources.js';

// Picks the clips a model has from a family vocabulary; `rename` maps vocabulary
// names to a model's own spelling (Quaternius is not always consistent).
function family(vocabulary, prefix, names, size, rename = {}) {
  return Object.fromEntries(names.map(name => [prefix + (rename[name] ?? name), sized(vocabulary[name], size)]));
}
const sized = (spec, size) => spec.speed ? { ...spec, speed: spec.speed * size } : spec;

const QUADRUPED = {
  Idle: { describe: 'standing still' },
  Idle_2: { describe: 'standing, shifting and looking around' },
  Idle_Headlow: { describe: 'standing with its head lowered, sniffing' },
  Eating: { describe: 'eating or grazing' },
  Walk: { describe: 'walking', speed: .7 },
  Gallop: { describe: 'running fast', speed: 3.5 },
  Gallop_Jump: { describe: 'leaping while running', speed: 3.5 },
  Jump: { describe: 'jumping' },
  Attack: { describe: 'attacking, lunging or biting' },
  Attack_Headbutt: { describe: 'charging, headbutting' },
  Attack_Kick: { describe: 'kicking with its hind legs' },
  Hit: { describe: 'flinching as if hit' },
  Death: { describe: 'collapsing, dying', once: true },
};
const QUADRUPED_NAMES = Object.keys(QUADRUPED);
// Quaternius' animal pack: grazers headbutt and kick; dogs and foxes bite.
export const grazerClips = size => family(QUADRUPED, 'AnimalArmature|', QUADRUPED_NAMES.filter(n => n !== 'Attack'), size,
  { Jump: 'Jump_toIdle', Hit: 'Idle_HitReact_Left' });
export const canineClips = size => family(QUADRUPED, 'AnimalArmature|', QUADRUPED_NAMES.filter(n => !n.startsWith('Attack_')), size,
  { Jump: 'Jump_ToIdle', Hit: 'Idle_HitReact_Left', Idle_Headlow: 'Idle_2_HeadLow' });

const DINOSAUR = {
  Idle: { describe: 'standing, breathing' }, Walk: { describe: 'walking', speed: .25 }, Run: { describe: 'running', speed: .9 },
  Attack: { describe: 'attacking, roaring or biting' }, Jump: { describe: 'jumping' }, Death: { describe: 'collapsing, dying', once: true },
};
export const dinosaurClips = (name, size, { death = name } = {}) =>
  Object.fromEntries(Object.entries(DINOSAUR).map(([action, spec]) => [`Armature|${action === 'Death' ? death : name}_${action}`, sized(spec, size)]));

const CRITTER = {
  Idle: { describe: 'sitting still' }, Walk: { describe: 'crawling or walking', speed: 1 }, Run: { describe: 'scurrying fast', speed: 3 },
  Jump: { describe: 'jumping' }, Attack: { describe: 'attacking, striking' }, Death: { describe: 'dying', once: true },
  Flying: { describe: 'flying, buzzing', speed: 3 },
};
export const critterClips = (name, actions, size) => Object.fromEntries(actions.map(a => [`${name}Armature|${name}_${a}`, sized(CRITTER[a], size)]));

const FISH = {
  Swimming_Normal: { describe: 'swimming', speed: 1.5 },
  Swimming_Fast: { describe: 'swimming fast, darting', speed: 4 },
  Swimming_Impulse: { describe: 'swimming in short bursts', speed: 2 },
  Attack: { describe: 'snapping, attacking' },
  Out_Of_Water: { describe: 'flopping around out of water' },
  Death: { describe: 'dying, floating belly up', once: true },
};
export const fishClips = size => family(FISH, 'Fish_Armature|', Object.keys(FISH), size);

// Quaternius animated characters and monsters: clips are "<Armature>|<name>", with
// shared names across the packs (the two spellings of the hit reaction included).
const CREATURE = {
  Idle: { describe: 'standing idle' }, Walk: { describe: 'walking', speed: .8 }, Run: { describe: 'running', speed: 2.5 },
  Flying: { describe: 'flying', speed: 3 }, Jump: { describe: 'jumping' }, Dance: { describe: 'dancing' },
  Wave: { describe: 'waving hello' }, Yes: { describe: 'nodding yes' }, No: { describe: 'shaking its head no' },
  Punch: { describe: 'punching' }, Duck: { describe: 'ducking down' }, Bite_Front: { describe: 'biting, attacking' },
  HitReact: { describe: 'flinching as if hit' }, HitRecieve: { describe: 'flinching as if hit' },
  Death: { describe: 'collapsing, falling down', once: true },
  Idle_swordRight: { describe: 'standing ready with a sword' }, Run_swordAttack: { describe: 'charging with a sword', speed: 2 },
  swordAttackJump: { describe: 'leaping into a sword attack' },
};
export const creatureClips = (armature, names, size) => Object.fromEntries(names.map(name => [`${armature}|${name}`, sized(CREATURE[name], size)]));

/*
 * Humanoid action library: every human character (any supported rig) can do
 * all of these; clips are retargeted from their source rig at load time.
 * Sources are built into assets/animations/ keeping only the clips used here.
 */
export const HUMANOID_SOURCES = {
  ual1: { file: 'animations/humanoid_ual1.glb', source: ual('universal-animation-library/Unreal-Godot/UAL1.glb'), rig: 'ue', rest: 'A_TPose' },
  ual2: { file: 'animations/humanoid_ual2.glb', source: ual('universal-animation-library-2/Unreal-Godot/UAL2.glb'), rig: 'ue', rest: 'A_TPose' },
  dancer: { subject: 'dancer', rig: 'mixamo', rest: 'TPose' },
};
const a = (from, clip, describe, more = {}) => ({ from, clip, describe, ...more });
export const HUMANOID_ACTIONS = {
  idle: a('ual1', 'Idle_Loop', 'standing idle'),
  look_around: a('ual1', 'Idle_LookAround_Loop', 'looking around'),
  talk: a('ual1', 'Idle_Talking_Loop', 'talking, gesturing'),
  phone: a('ual2', 'Idle_TalkingPhone_Loop', 'talking on the phone'),
  fold_arms: a('ual2', 'Idle_FoldArms_Loop', 'standing with arms folded'),
  tired: a('ual1', 'Idle_Tired_Loop', 'tired, catching their breath'),
  walk: a('ual1', 'Walk_Loop', 'walking', { speed: 1.3 }),
  walk_formal: a('ual1', 'Walk_Formal_Loop', 'walking upright and elegantly', { speed: 1.2 }),
  carry: a('ual2', 'Walk_Carry_Loop', 'walking while carrying something', { speed: 1.1 }),
  jog: a('ual1', 'Jog_Fwd_Loop', 'jogging', { speed: 3 }),
  sprint: a('ual1', 'Sprint_Loop', 'sprinting', { speed: 6 }),
  sneak: a('ual1', 'Crouch_Fwd_Loop', 'sneaking, crouch-walking', { speed: 1 }),
  crawl: a('ual1', 'Crawl_Fwd_Loop', 'crawling on hands and knees', { speed: .5 }),
  zombie_walk: a('ual2', 'Zombie_Walk_Fwd_Loop', 'shambling like a zombie', { speed: .7 }),
  swim: a('ual1', 'Swim_Fwd_Loop', 'swimming', { speed: 1 }),
  jump: a('ual2', 'NinjaJump_Idle_Loop', 'jumping up and down'),
  backflip: a('ual1', 'BackFlip', 'doing a backflip'),
  dance: a('ual1', 'Dance_Loop', 'dancing'),
  samba: a('dancer', 'SambaDance', 'dancing samba'),
  celebrate: a('ual1', 'Celebration', 'cheering, celebrating'),
  cry: a('ual1', 'Crying', 'crying'),
  surprise: a('ual2', 'Surprise', 'startled, surprised'),
  nod: a('ual2', 'Yes', 'nodding yes'),
  shake_head: a('ual2', 'Idle_No_Loop', 'shaking head no'),
  drink: a('ual1', 'Drink', 'drinking'),
  eat: a('ual2', 'Consume', 'eating'),
  sit: a('ual1', 'Sitting_Idle_Loop', 'sitting on a chair'),
  sit_talk: a('ual1', 'Sitting_Talking_Loop', 'sitting and talking'),
  sit_ground: a('ual1', 'GroundSit_Idle_Loop', 'sitting on the ground'),
  punch: a('ual1', 'Punch_Cross', 'punching'),
  kick: a('ual1', 'Kick', 'kicking'),
  fight: a('ual2', 'Melee_Combo', 'brawling, throwing a combo of punches'),
  spell: a('ual1', 'Spell_Simple_Shoot', 'casting a magic spell'),
  throw: a('ual2', 'OverhandThrow', 'throwing something'),
  give: a('ual1', 'Interact', 'handing something to someone'),
  hug: a('ual1', 'Idle_Loop', 'holding someone close'),
  open: a('ual1', 'Push_Loop', 'opening or closing something'),
  push: a('ual1', 'Push_Loop', 'pushing something heavy'),
  pick_up: a('ual1', 'PickUp_Kneeling', 'kneeling to pick something up'),
  fix: a('ual1', 'Fixing_Kneeling', 'kneeling, fixing or repairing something'),
  mine: a('ual2', 'Mining_Loop', 'digging or mining with a pick'),
  chop: a('ual2', 'TreeChopping_Loop', 'chopping wood with an axe'),
  water_plants: a('ual2', 'Farm_Watering', 'watering plants'),
  plant_seeds: a('ual2', 'Farm_PlantSeed', 'planting seeds'),
  fish: a('ual2', 'Fish_Cast_Idle_Loop', 'fishing with a rod'),
  drive: a('ual1', 'Driving_Loop', 'sitting and steering, driving'),
  lantern: a('ual2', 'Idle_Lantern_Loop', 'holding up a lantern'),
  hit: a('ual1', 'Hit_Chest', 'getting hit, recoiling', { once: true, recover: true }),
  roll: a('ual1', 'Roll', 'rolling on the ground'),
  death: a('ual1', 'Death01', 'collapsing, dying', { once: true }),
};
