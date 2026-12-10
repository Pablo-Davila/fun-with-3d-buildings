/*
 * Shared action vocabularies: a creature family describes its clips once, so every member offers Jev the same
 * choices. Family speeds are body lengths per second; `once` clips hold their last frame.
 */
import { ual } from './sources.js';

// The clips a model has from a family vocabulary; `rename` maps names to the model's own spelling.
function family(vocabulary, prefix, names, size, rename = {}) {
  return Object.fromEntries(names.map(name => [prefix + (rename[name] ?? name), sized(vocabulary[name], size)]));
}
// A clip whose speed is scaled by `size` (a body length, or a share of the stride).
export const sized = (spec, size) => (spec.speed ? { ...spec, speed: spec.speed * size } : spec);

const QUADRUPED = {
  Idle: { describe: 'standing still' },
  Idle_2: { describe: 'standing, shifting and looking around' },
  Idle_Headlow: { describe: 'standing with its head lowered, sniffing' },
  Eating: { describe: 'eating or grazing' },
  Walk: { describe: 'walking', speed: 0.7 },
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
export const grazerClips = size =>
  family(
    QUADRUPED,
    'AnimalArmature|',
    QUADRUPED_NAMES.filter(n => n !== 'Attack'),
    size,
    { Jump: 'Jump_toIdle', Hit: 'Idle_HitReact_Left' },
  );
export const canineClips = size =>
  family(
    QUADRUPED,
    'AnimalArmature|',
    QUADRUPED_NAMES.filter(n => !n.startsWith('Attack_')),
    size,
    { Jump: 'Jump_ToIdle', Hit: 'Idle_HitReact_Left', Idle_Headlow: 'Idle_2_HeadLow' },
  );

const DINOSAUR = {
  Idle: { describe: 'standing, breathing' },
  Walk: { describe: 'walking', speed: 0.25 },
  Run: { describe: 'running', speed: 0.9 },
  Attack: { describe: 'attacking, roaring or biting' },
  Jump: { describe: 'jumping' },
  Death: { describe: 'collapsing, dying', once: true },
};
export const dinosaurClips = (name, size, { death = name } = {}) =>
  Object.fromEntries(
    Object.entries(DINOSAUR).map(([action, spec]) => [
      `Armature|${action === 'Death' ? death : name}_${action}`,
      sized(spec, size),
    ]),
  );

const CRITTER = {
  Idle: { describe: 'sitting still' },
  Walk: { describe: 'crawling or walking', speed: 1 },
  Run: { describe: 'scurrying fast', speed: 3 },
  Jump: { describe: 'jumping' },
  Attack: { describe: 'attacking, striking' },
  Death: { describe: 'dying', once: true },
  Flying: { describe: 'flying, buzzing', speed: 3 },
};
export const critterClips = (name, actions, size) =>
  Object.fromEntries(actions.map(a => [`${name}Armature|${name}_${a}`, sized(CRITTER[a], size)]));

/*
 * The humanoid library: every human character can do all of these, retargeted at load. The files in
 * assets/animations/ keep only the clips used here. `bend`: the share (0–1) of a clip's back bend kept. `hands`: work
 * done standing or kneeling at something, or with something in hand. `lower`: the action that does the same to something lower than this one reaches.
 */
export const HUMANOID_SOURCES = {
  ual1: {
    file: 'animations/humanoid_ual1.glb',
    source: ual('universal-animation-library/Unreal-Godot/UAL1.glb'),
    rig: 'ue',
    rest: 'A_TPose',
  },
  ual2: {
    file: 'animations/humanoid_ual2.glb',
    source: ual('universal-animation-library-2/Unreal-Godot/UAL2.glb'),
    rig: 'ue',
    rest: 'A_TPose',
  },
  dancer: { subject: 'dancer', rig: 'mixamo', rest: 'TPose' },
};
const a = (from, clip, describe, more = {}) => ({ from, clip, describe, ...more });
export const HUMANOID_ACTIONS = {
  idle: a('ual1', 'Idle_Loop', 'standing idle'),
  look_around: a('ual1', 'Idle_LookAround_Loop', 'looking around, arms down', { hands: true }),
  talk: a('ual1', 'Idle_Talking_Loop', 'talking, gesturing', { hands: true }),
  phone: a('ual2', 'Idle_TalkingPhone_Loop', 'talking on the phone', { hands: true }),
  fold_arms: a('ual2', 'Idle_FoldArms_Loop', 'standing with arms folded'),
  tired: a('ual1', 'Idle_Tired_Loop', 'tired, catching their breath'),
  walk: a('ual1', 'Walk_Loop', 'walking', { speed: 1.3 }),
  walk_formal: a('ual1', 'Walk_Formal_Loop', 'walking upright and elegantly', { speed: 1.2 }),
  carry: a('ual2', 'Walk_Carry_Loop', 'walking while carrying something', { speed: 1.1 }),
  jog: a('ual1', 'Jog_Fwd_Loop', 'jogging', { speed: 3 }),
  sprint: a('ual1', 'Sprint_Loop', 'sprinting', { speed: 6 }),
  sneak: a('ual1', 'Crouch_Fwd_Loop', 'sneaking, crouch-walking', { speed: 1 }),
  crawl: a('ual1', 'Crawl_Fwd_Loop', 'crawling on hands and knees', { speed: 0.5 }),
  zombie_walk: a('ual2', 'Zombie_Walk_Fwd_Loop', 'shambling like a zombie', { speed: 0.7 }),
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
  drink: a('ual1', 'Drink', 'drinking', { hands: true }),
  eat: a('ual2', 'Consume', 'eating', { hands: true }),
  sit: a('ual1', 'Sitting_Idle_Loop', 'sitting on a chair'),
  sit_talk: a('ual1', 'Sitting_Talking_Loop', 'sitting and talking'),
  sit_ground: a('ual1', 'GroundSit_Idle_Loop', 'sitting on the ground'),
  punch: a('ual1', 'Punch_Cross', 'punching'),
  kick: a('ual1', 'Kick', 'kicking'),
  fight: a('ual2', 'Melee_Combo', 'brawling, throwing a combo of punches'),
  spell: a('ual1', 'Spell_Simple_Shoot', 'casting a magic spell', { hands: true }),
  throw: a('ual2', 'OverhandThrow', 'throwing something'),
  give: a('ual1', 'Interact', 'handing something to someone'),
  hug: a('ual1', 'Idle_Loop', 'holding someone close'),
  open: a('ual1', 'Push_Loop', 'opening or closing something'),
  push: a('ual1', 'Push_Loop', 'pushing something heavy'),
  pick_up: a('ual1', 'PickUp_Kneeling', 'kneeling to pick something up', { bend: 0.35 }),
  fix: a('ual1', 'Fixing_Kneeling', 'kneeling, fixing or repairing something', { hands: true }),
  mine: a('ual2', 'Mining_Loop', 'swinging a tool down hard: digging, mining, smashing', { hands: true }),
  chop: a('ual2', 'TreeChopping_Loop', 'swinging a tool sideways: chopping wood with an axe', {
    hands: true,
    lower: 'mine',
  }),
  water_plants: a('ual2', 'Farm_Watering', 'watering plants, sweeping one hand from side to side', { hands: true }),
  plant_seeds: a('ual2', 'Farm_PlantSeed', 'planting seeds', { hands: true }),
  fish: a('ual2', 'Fish_Cast_Idle_Loop', 'fishing with a rod', { hands: true }),
  drive: a('ual1', 'Driving_Loop', 'sitting and steering, driving'),
  lantern: a('ual2', 'Idle_Lantern_Loop', 'holding something up in front of them, to see by it or through it', {
    hands: true,
  }),
  hit: a('ual1', 'Hit_Chest', 'getting hit, recoiling', { once: true, recover: true }),
  roll: a('ual1', 'Roll', 'rolling on the ground'),
  death: a('ual1', 'Death01', 'collapsing, dying', { once: true }),
};
