import { three, quaternius, pixiv, MIXAMO } from './sources.js';

/*
 * Every human character uses the shared humanoid action library (`actions`), so
 * any of them can walk, sit, dance, cry, fight, fish… `rig` names its skeleton
 * convention for retargeting; `rest` is a clip holding the T-pose, when the
 * file's own bind pose is not one.
 */
const outfit = (id, file, label, describe, size = 1.75) => ({
  id, source: quaternius(file), look: 'stylized', rig: 'quaternius', actions: 'humanoid', size, travel: 'line',
  label, describe: `low-poly ${describe}`,
});

export default {
  people: [
    { id: 'anime_girl', source: pixiv('VRM1_Constraint_Twist_Sample.vrm'), look: 'stylized', vrm: true, rig: 'vrm', single: true, reacts: true,
      actions: 'humanoid', size: 1.6, travel: 'line',
      label: 'anime-style girl', describe: 'anime-style young woman with long brown hair and an expressive face (happy, sad, angry, surprised…)',
      emotions: { happy: { happy: 1 }, sad: { sad: 1 }, angry: { angry: 1 }, surprised: { surprised: 1 }, fear: { surprised: .5, sad: .6 }, disgust: { angry: .6, sad: .3 }, contempt: { angry: .35, relaxed: .5 } },
      blink: ['blink'] },
    { id: 'soldier', source: three('Soldier.glb', MIXAMO), look: 'photoreal', rig: 'mixamo', rest: 'TPose', actions: 'humanoid', yaw: Math.PI,
      label: 'man in tactical gear', describe: 'realistic adult man in a dark tactical soldier outfit with a helmet visor', size: 1.8, travel: 'line' },
    { id: 'dancer', source: three('Michelle.glb', MIXAMO), look: 'photoreal', rig: 'mixamo', rest: 'TPose', actions: 'humanoid',
      label: 'young woman', describe: 'realistic young woman in casual clothes, a crop top and yellow pants', size: 1.7, travel: 'line' },
    { id: 'mannequin', source: three('Xbot.glb', MIXAMO), look: 'stylized', rig: 'mixamo', actions: 'humanoid', size: 1.8, travel: 'line',
      label: 'mannequin figure', describe: 'smooth pale pink faceless humanoid mannequin or test dummy',
      gestures: { agree: 'nodding yes', headShake: 'shaking its head no', sad_pose: 'slumped, sad posture', sneak_pose: 'crouched, sneaking' } },
    { id: 'robot', source: three('RobotExpressive/RobotExpressive.glb', 'Tomás Laulhé (CC0), modifications by Don McCurdy (CC0)'), look: 'stylized',
      label: 'cartoon robot', describe: 'cartoon robot whose face shows emotions', size: 1.5, travel: 'line',
      clips: {
        Idle: { describe: 'standing idle' }, Walking: { describe: 'walking', speed: 1.3 }, Running: { describe: 'running', speed: 3.5 },
        Dance: { describe: 'dancing' }, Sitting: { describe: 'sitting down' }, Jump: { describe: 'jumping' }, Wave: { describe: 'waving hello' },
        Punch: { describe: 'punching' }, Yes: { describe: 'nodding yes' }, No: { describe: 'shaking head no' },
        ThumbsUp: { describe: 'giving a thumbs up' }, Death: { describe: 'collapsing, falling down dead', once: true },
      },
      emotions: { angry: { Angry: 1 }, surprised: { Surprised: 1 }, fear: { Surprised: .6, Sad: .4 }, sad: { Sad: 1 }, disgust: { Angry: .5, Sad: .3 }, contempt: { Angry: .4 } } },
    outfit('casual_man', 'modular_men/Casual.glb', 'man in casual clothes', 'man in a t-shirt and jeans'),
    outfit('businessman', 'modular_men/Suit.glb', 'man in a suit', 'businessman in a suit and tie'),
    outfit('farmer', 'modular_men/Farmer.glb', 'farmer', 'farmer in overalls and a straw hat'),
    outfit('king', 'modular_men/King.glb', 'king', 'king with a crown and a royal robe'),
    outfit('astronaut', 'modular_men/Spacesuit.glb', 'astronaut', 'astronaut in a white spacesuit'),
    outfit('police_officer', 'modular_men/Swat.glb', 'SWAT police officer', 'police officer in black SWAT gear'),
    outfit('construction_worker', 'modular_men/Worker.glb', 'construction worker', 'construction worker in a hard hat and safety vest'),
    outfit('explorer', 'modular_men/Adventurer.glb', 'explorer', 'adventurer or explorer with a backpack'),
    outfit('casual_woman', 'modular_women/Casual.glb', 'woman in casual clothes', 'woman in casual clothes', 1.65),
    outfit('businesswoman', 'modular_women/Suit.glb', 'woman in a suit', 'businesswoman in a suit', 1.65),
    outfit('noblewoman', 'modular_women/Medieval.glb', 'medieval woman', 'medieval woman in a long dress', 1.65),
    outfit('witch', 'modular_women/Witch.glb', 'witch', 'witch with a pointed hat', 1.65),
    outfit('scifi_woman', 'modular_women/SciFi.glb', 'sci-fi woman', 'futuristic woman in a sci-fi outfit', 1.65),
    outfit('female_soldier', 'modular_women/Soldier.glb', 'female soldier', 'woman soldier in camouflage', 1.65),
  ],
};
