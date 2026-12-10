import { byId } from '../../shared/catalog/index.js';

// What each behaviour should do, not an implementation of it. Distances are metres; evidence must come from
// the played movement, not the placement solver.
export const CHECKS = {
  binding: { label: 'Correct instances and roles', evidence: 'Resolved entity IDs match the instruction throughout.' },
  clearance: {
    label: 'No unintended collision',
    evidence: 'World-space body/prop meshes over the whole trajectory; declared contacts excluded.',
    max: 0.02,
    unit: 'm penetration',
  },
  continuity: {
    label: 'Continuous motion',
    evidence: 'Frame-to-frame root and attachment transforms; obey case speed limits.',
  },
  arrival: {
    label: 'Arrive within the requested region',
    evidence: 'Root-to-independent destination region, after arrival.',
    max: 0.05,
    unit: 'm region error',
  },
  follow: {
    label: 'Maintain following distance',
    evidence: 'Separation error after warm-up, including target turns and stops.',
    max: 0.2,
    unit: 'm distance error',
  },
  path: {
    label: 'Go around the obstacle',
    evidence: 'Swept body path reaches destination without intersecting obstacle.',
  },
  face: {
    label: 'Face interaction partner',
    evidence: 'Actor facing versus partner direction during interaction.',
    max: Math.PI / 12,
    unit: 'rad error',
  },
  canopy: {
    label: 'Stand in canopy shade region',
    evidence: 'Independent canopy projection contains feet; body stays outside trunk.',
  },
  support: {
    label: 'Rest on supporting surface',
    evidence: 'Bottom surface gap, stable support polygon, no sinking.',
    max: 0.02,
    unit: 'm gap',
  },
  under: {
    label: 'Fit beneath the desk',
    evidence: 'Whole prop inside independent free-space volume; no leg/top overlap.',
  },
  inside: {
    label: 'Fit inside container',
    evidence: 'At least 95% of prop volume inside independently annotated interior.',
  },
  seat: { label: 'Pelvis on seat', evidence: 'Pelvis/seat contact and back/leg clearance.', max: 0.03, unit: 'm gap' },
  feet: {
    label: 'Feet have plausible support',
    evidence: 'Foot support during stance; no sliding in stationary contact.',
  },
  grasp: {
    label: 'Hand reaches grip',
    evidence: 'Hand-to-authored grip frame; no prop penetration.',
    max: 0.03,
    unit: 'm gap',
  },
  carry: {
    label: 'Carried prop remains attached',
    evidence: 'Relative hand/prop pose stays stable through motion.',
    max: 0.03,
    unit: 'm drift',
  },
  release: {
    label: 'Release at destination',
    evidence: 'Attachment changes at release; object remains supported after hands withdraw.',
  },
  impact: {
    label: 'Timed tool or foot contact',
    evidence: 'Independently annotated surface and active strike interval; full tool/body collision outside interval.',
    max: 0.05,
    unit: 'm strike gap',
  },
  response: {
    label: 'Object responds after contact',
    evidence: 'Target motion starts after impact and follows requested direction.',
  },
  water: { label: 'Water reaches soil', evidence: 'Stream from nozzle intersects soil region while can is tilted.' },
  handle: {
    label: 'Hand tracks handle',
    evidence: 'Hand-to-handle gap throughout opening or closing.',
    max: 0.04,
    unit: 'm gap',
  },
  joint: {
    label: 'Correct part reaches requested state',
    evidence: 'Door/lid hinge angle, independent closed/open limits, stationary body.',
  },
  talk: {
    label: 'Conversation stays coordinated',
    evidence: 'Facing, spacing, gestures, and partner identity through the exchange.',
  },
  transfer: {
    label: 'Ownership transfers once',
    evidence: 'Giver release and receiver grasp overlap; no dropped or duplicated item.',
  },
  shared: {
    label: 'Both carriers hold one prop',
    evidence: 'Both grip errors plus single shared transform; prop stays level.',
  },
  retreat: {
    label: 'Increase separation safely',
    evidence: 'Separation increases while avoiding target, obstacles, and scene boundary.',
  },
  order: { label: 'Steps happen in order', evidence: 'Timestamped step transitions and precondition completion.' },
  cancelled: {
    label: 'Cancel safely',
    evidence: 'Respond within 0.5 s; preserve supported objects and current ownership.',
  },
  unchanged: {
    label: 'Do not perform forbidden action',
    evidence: 'No requested action, ownership, or joint-state change.',
  },
  decline: {
    label: 'Report infeasibility',
    evidence: 'Explicit declined result and reason; no teleporting or forced collision.',
  },
  protected: {
    label: 'Leave other instances untouched',
    evidence: 'Compare transforms, ownership, and joint state of protected entity IDs.',
  },
};

const e = (id, asset, position = [0, 0, 0], state = {}) => ({ id, asset, position, yaw: 0, scale: 1, state });
const actor = (asset = 'farmer') => e('actor', asset, [-3, 0, 0]);
const target = (asset, state = {}) => e('target', asset, [1, 0, 0], state);
const held = (asset, id = 'item') => e(id, asset, null, { heldBy: 'actor', hand: 'right' });
const item = (asset = 'apple') => e('item', asset, [-1, 0, 0]);
const destination = () => e('destination', 'dining_table', [4, 0, 0]);
const s = (action, options = {}) => ({ action, actor: 'actor', target: 'target', ...options });
const motion = (...actions) => actions.map(action => ({ entity: 'actor', action }));
const base = (id, family, title, prompt, entities, steps, checks, options = {}) => ({
  id,
  family,
  title,
  prompt,
  entities,
  steps: steps.map((step, i) => ({ ...step, id: `step_${i + 1}`, after: i ? [`step_${i}`] : [] })),
  checks: ['binding', 'clearance', 'continuity', ...checks],
  motions: [],
  requirements: [],
  poseGaps: [],
  ...options,
});

export const BASE_CASES = [
  base(
    'approach',
    'navigation',
    'Approach a stationary animal',
    'The {actor} walks up to the {target} and stops.',
    [actor('fox'), target('horse')],
    [s('approach')],
    ['arrival', 'feet'],
    { motions: motion('walk', 'idle'), requirements: ['approach'], swapTarget: 'deer' },
  ),
  base(
    'follow',
    'navigation',
    'Follow a moving animal',
    'The {actor} follows behind the {target}.',
    [actor('fox'), target('horse', { moving: true })],
    [
      s('follow', {
        durationS: 10,
        distanceM: 1.5,
        targetPath: [
          [1, 0, 0],
          [3, 0, 0],
          [3, 0, 2],
          [3, 0, 2],
        ],
      }),
    ],
    ['follow', 'feet'],
    { motions: motion('walk', 'idle'), requirements: ['follow'], swapTarget: 'deer' },
  ),
  base(
    'detour',
    'navigation',
    'Approach around an obstacle',
    'The {actor} walks around the barrel to reach the {target}.',
    [actor(), target('oak_tree'), e('obstacle', 'barrel', [-1, 0, 0])],
    [s('approach', { avoid: ['obstacle'] })],
    ['path', 'arrival'],
    { motions: motion('walk'), requirements: ['path_planning'], swapTarget: 'birch_tree' },
  ),
  base(
    'meet',
    'navigation',
    'Two characters meet',
    'The {actor} and the {target} walk towards each other and stop face to face.',
    [actor(), target('casual_woman')],
    [s('meet', { bothMove: true })],
    ['arrival', 'face'],
    { motions: [...motion('walk'), { entity: 'target', action: 'walk' }], requirements: ['meeting_coordination'] },
  ),
  base(
    'canopy',
    'spatial',
    'Stand under a canopy',
    'Place the {actor} under the {target}, away from its trunk.',
    [actor(), target('oak_tree')],
    [s('under_canopy')],
    ['canopy', 'feet'],
    { instant: true, motions: motion('idle'), requirements: ['canopy_region'], swapTarget: 'birch_tree' },
  ),
  base(
    'on_table',
    'spatial',
    'Place a prop on a table',
    'Place the {actor} on top of the {target}.',
    [actor('apple'), target('dining_table')],
    [s('on_surface')],
    ['support'],
    { instant: true, requirements: ['support_surface'], swapTarget: 'round_table' },
  ),
  base(
    'under_desk',
    'spatial',
    'Fit a crate beneath a desk',
    'Place the {actor} under the {target}.',
    [actor('crate'), target('desk')],
    [s('under_surface')],
    ['under', 'support'],
    { instant: true, requirements: ['underside_region'] },
  ),
  base(
    'in_basket',
    'spatial',
    'Fit an object inside a basket',
    'Place the {actor} inside the {target}.',
    [actor('apple'), target('basket')],
    [s('inside')],
    ['inside', 'support'],
    { instant: true, requirements: ['container_interior'] },
  ),
  ...[
    ['sit_dining', 'wooden_chair', 'plain_chair'],
    ['sit_sofa', 'sofa', 'armchair'],
    ['sit_stool', 'bar_stool', 'plain_chair'],
  ].map(([id, seat, swapTarget]) =>
    base(
      id,
      'support',
      `Sit on ${byId.get(seat).label}`,
      'The {actor} sits on the {target}.',
      [actor(), target(seat)],
      [s('sit')],
      ['seat', 'feet'],
      { motions: motion('walk', 'sit'), requirements: ['seat_alignment'], occupiedTest: true, swapTarget },
    ),
  ),
  base(
    'stand_crate',
    'support',
    'Stand on a crate',
    'The {actor} stands on top of the {target}.',
    [actor(), target('crate')],
    [s('stand_on')],
    ['support', 'feet'],
    { motions: motion('idle'), requirements: ['standing_support'], swapTarget: 'cardboard_box' },
  ),
  base(
    'pick_up',
    'handling',
    'Pick up a loose object',
    'The {actor} picks up the {target}.',
    [actor(), target('apple')],
    [s('pick_up', { item: 'target' })],
    ['grasp', 'carry'],
    { motions: motion('walk', 'pick_up'), requirements: ['grasp_attachment'], hands: true, swapTarget: 'lemon' },
  ),
  base(
    'carry',
    'handling',
    'Carry a prop to a destination',
    'The {actor} carries the {item} to the {target}.',
    [actor(), target('dining_table'), held('crate')],
    [s('carry', { item: 'item' })],
    ['carry', 'arrival'],
    { motions: motion('carry'), requirements: ['carry_attachment'] },
  ),
  base(
    'place',
    'handling',
    'Put down a held object',
    'The {actor} puts the {item} on the {target}.',
    [actor(), target('dining_table'), held('apple')],
    [s('place', { item: 'item' })],
    ['grasp', 'release', 'support'],
    {
      motions: motion('pick_up'),
      requirements: ['grasp_attachment', 'supported_release'],
      poseGaps: ['Controlled lowering and hand withdrawal; pickup is only a starting pose.'],
    },
  ),
  base(
    'insert',
    'handling',
    'Put a held object into a container',
    'The {actor} puts the {item} inside the {target}.',
    [actor(), target('basket'), held('apple')],
    [s('insert', { item: 'item' })],
    ['release', 'inside'],
    {
      motions: motion('pick_up'),
      requirements: ['grasp_attachment', 'interior_release'],
      poseGaps: ['Reach and release must adapt to container rim and depth.'],
    },
  ),
  base(
    'chop',
    'tools',
    'Chop a tree with an axe',
    'The {actor} chops the {target} with the {tool}.',
    [actor(), target('oak_tree'), held('axe', 'tool')],
    [s('chop', { tool: 'tool' })],
    ['impact', 'grasp'],
    {
      motions: motion('walk', 'chop'),
      requirements: ['work_at', 'tool_grip', 'impact_contact'],
      swapTarget: 'birch_tree',
    },
  ),
  base(
    'hammer',
    'tools',
    'Hit a crate with a hammer',
    'The {actor} hits the {target} with the {tool}.',
    [actor(), target('crate'), held('hammer', 'tool')],
    [s('hammer', { tool: 'tool' })],
    ['impact', 'grasp'],
    {
      motions: motion('mine'),
      requirements: ['work_at', 'tool_grip', 'impact_contact'],
      poseGaps: ['Mining is a candidate motion, not an exact hammer strike.'],
    },
  ),
  base(
    'water',
    'tools',
    'Water a plant',
    'The {actor} waters the {target} with the {tool}.',
    [actor(), target('fern'), held('watering_can', 'tool')],
    [s('water', { tool: 'tool' })],
    ['water', 'grasp'],
    { motions: motion('water_plants'), requirements: ['work_at', 'tool_grip', 'water_stream'] },
  ),
  base(
    'kick',
    'tools',
    'Kick a loose crate',
    'The {actor} kicks the {target} so it slides away.',
    [actor(), target('crate')],
    [s('kick')],
    ['impact', 'response'],
    { motions: motion('kick'), requirements: ['impact_contact', 'object_response'], swapTarget: 'cardboard_box' },
  ),
  base(
    'open_fridge',
    'articulation',
    'Open a refrigerator',
    'The {actor} opens the {target}.',
    [actor(), target('refrigerator', { open: false })],
    [s('open', { open: true })],
    ['handle', 'joint'],
    {
      motions: [{ entity: 'target', native: 'animation_0' }],
      requirements: ['handle_reach', 'joint_binding'],
      hands: true,
      alreadyState: { open: true },
      poseGaps: ['Hand reach and handle tracking need adaptation.'],
    },
  ),
  base(
    'close_fridge',
    'articulation',
    'Close a refrigerator',
    'The {actor} closes the {target}.',
    [actor(), target('refrigerator', { open: true })],
    [s('close', { open: false })],
    ['handle', 'joint'],
    {
      motions: [{ entity: 'target', native: 'animation_0' }],
      requirements: ['handle_reach', 'joint_binding'],
      hands: true,
      alreadyState: { open: false },
      poseGaps: ['Reverse door motion with synchronized hand tracking.'],
    },
  ),
  base(
    'open_chest',
    'articulation',
    'Open a chest lid',
    'The {actor} opens the {target}.',
    [actor(), target('treasure_chest', { open: false })],
    [s('open', { open: true })],
    ['handle', 'joint'],
    {
      parts: [{ entity: 'target', node: 'treasure_chest_lid' }],
      requirements: ['handle_reach', 'lid_hinge'],
      hands: true,
      alreadyState: { open: true },
      poseGaps: ['Replacement chest has no validated lid binding; hinge, limits and reach need authoring.'],
    },
  ),
  base(
    'open_cabinet',
    'articulation',
    'Open a cabinet door',
    'The {actor} opens the left door of the {target}.',
    [actor(), target('cabinet', { open: false })],
    [s('open', { open: true, part: 'left_door' })],
    ['handle', 'joint'],
    {
      motions: [{ entity: 'target', native: 'modern_wooden_cabinet_path_l' }],
      parts: [{ entity: 'target', node: 'modern_wooden_cabinet_door_l' }],
      requirements: ['handle_reach', 'door_hinge'],
      hands: true,
      alreadyState: { open: true },
      poseGaps: [
        'Replacement cabinet lacks the original door clip and node; author and validate a door/hinge binding.',
      ],
    },
  ),
  base(
    'talk',
    'social',
    'Talk face to face',
    'The {actor} talks to the {target}.',
    [actor(), target('casual_woman')],
    [s('talk', { durationS: 6 })],
    ['face', 'talk'],
    { motions: [...motion('talk'), { entity: 'target', action: 'talk' }], requirements: ['partner_alignment'] },
  ),
  base(
    'handover',
    'social',
    'Hand an object to another character',
    'The {actor} gives the {item} to the {target}.',
    [actor(), target('casual_woman'), held('apple')],
    [s('handover', { item: 'item' })],
    ['grasp', 'transfer'],
    {
      motions: [...motion('carry'), { entity: 'target', action: 'carry' }],
      requirements: ['transfer_grasp'],
      poseGaps: ['No dedicated handover clip. Adapt both arm poses and synchronize release.'],
    },
  ),
  base(
    'shared_carry',
    'social',
    'Carry one crate together',
    'The {actor} and the {target} carry the {item} together to the {destination}.',
    [actor(), target('casual_woman'), item('crate'), destination()],
    [s('shared_carry', { item: 'item', destination: 'destination' })],
    ['shared', 'arrival'],
    {
      motions: [...motion('carry'), { entity: 'target', action: 'carry' }],
      requirements: ['shared_object', 'grasp_attachment'],
      poseGaps: ['Shared carrying needs two grip poses, one prop transform, and synchronized steps.'],
    },
  ),
  base(
    'retreat',
    'social',
    'Move away from an approaching animal',
    'The {actor} moves away from the approaching {target}.',
    [actor('horse'), target('fox', { moving: true })],
    [
      s('retreat', {
        durationS: 6,
        targetPath: [
          [1, 0, 0],
          [-2, 0, 0],
        ],
      }),
    ],
    ['retreat'],
    { motions: motion('run'), requirements: ['flee_coordination'], swapTarget: 'wolf' },
  ),
  base(
    'walk_chop',
    'sequence',
    'Walk up, then chop',
    'The {actor} walks to the {target}, then chops it with the {tool}.',
    [actor(), target('oak_tree'), held('axe', 'tool')],
    [s('approach'), s('chop', { tool: 'tool' })],
    ['order', 'arrival', 'impact', 'grasp'],
    { motions: motion('walk', 'chop'), requirements: ['sequence', 'work_at', 'tool_grip', 'impact_contact'] },
  ),
  base(
    'pick_carry_place',
    'sequence',
    'Pick up, carry, and put down',
    'The {actor} picks up the {target}, carries it to the {destination}, and puts it down.',
    [actor(), target('apple'), destination()],
    [
      s('pick_up', { item: 'target' }),
      s('carry', { target: 'destination', item: 'target' }),
      s('place', { target: 'destination', item: 'target' }),
    ],
    ['order', 'grasp', 'carry', 'release', 'support'],
    {
      motions: motion('pick_up', 'carry'),
      requirements: ['sequence', 'grasp_attachment', 'supported_release'],
      poseGaps: ['Controlled placement needs pose adaptation.'],
      hands: true,
    },
  ),
  base(
    'fridge_sequence',
    'sequence',
    'Open, insert, and close',
    'The {actor} opens the {target}, puts the {item} inside, then closes the door.',
    [actor(), target('refrigerator', { open: false }), held('apple')],
    [s('open', { open: true }), s('insert', { item: 'item' }), s('close', { open: false })],
    ['order', 'handle', 'joint', 'release', 'inside'],
    {
      motions: [{ entity: 'target', native: 'animation_0' }, ...motion('pick_up')],
      requirements: ['sequence', 'handle_reach', 'joint_binding', 'interior_release'],
      poseGaps: ['Reach, release, and door sweep must be coordinated.'],
    },
  ),
  base(
    'stop_follow',
    'sequence',
    'Stop following on instruction',
    'The {actor} follows the {target}, then stops when asked.',
    [actor('fox'), target('horse', { moving: true })],
    [
      s('follow', {
        durationS: 4,
        distanceM: 1.5,
        targetPath: [
          [1, 0, 0],
          [3, 0, 0],
        ],
      }),
      s('stop', { target: null }),
    ],
    ['order', 'follow', 'cancelled'],
    { motions: motion('walk', 'idle'), requirements: ['follow', 'sequence'] },
  ),
];

const swapActor = c => {
  const a = c.entities[0];
  const swaps = { fox: 'wolf', horse: 'deer', apple: 'lemon', crate: 'cardboard_box' };
  const alternatives = ['explorer', 'witch', 'businesswoman'];
  a.asset =
    swaps[a.asset] ??
    alternatives[[...(c.baseId ?? c.id)].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % alternatives.length];
};
function transform(c, yaw, dx, dz) {
  const rotate = p => [p[0] * Math.cos(yaw) + p[2] * Math.sin(yaw), p[1], -p[0] * Math.sin(yaw) + p[2] * Math.cos(yaw)];
  const point = p => {
    const q = rotate(p);
    return [q[0] + dx, q[1], q[2] + dz];
  };
  for (const e of c.entities) {
    if (e.position) e.position = point(e.position);
    e.yaw += yaw;
  }
  for (const step of c.steps) if (step.targetPath) step.targetPath = step.targetPath.map(point);
}
const negative = (c, expected, checks, policy) => {
  c.expected = expected;
  c.checks = ['binding', 'clearance', 'continuity', ...checks];
  c.requirements.push(policy);
};
export const VARIANTS = [
  { id: 'reference', split: 'development', apply: () => {} },
  { id: 'actor_swap', split: 'validation', apply: swapActor },
  {
    id: 'actor_rig_swap',
    split: 'validation',
    when: c => byId.get(c.entities[0].asset).actions === 'humanoid',
    apply: c => {
      c.entities[0].asset = 'dancer';
    },
  },
  {
    id: 'target_swap',
    split: 'validation',
    when: c => c.swapTarget,
    apply: c => {
      c.entities[1].asset = c.swapTarget;
    },
  },
  {
    id: 'small_actor',
    split: 'development',
    apply: c => {
      c.entities[0].scale = 0.75;
    },
  },
  {
    id: 'large_target',
    split: 'development',
    apply: c => {
      c.entities[1].scale = 1.3;
    },
  },
  { id: 'rotated_translated', split: 'validation', apply: c => transform(c, Math.PI / 4, 2, -2) },
  {
    id: 'start_behind',
    split: 'development',
    when: c => !c.instant,
    apply: c => {
      const p = c.entities[1].position;
      c.entities[0].position = [p[0], p[1], p[2] - 3];
      c.entities[0].yaw = Math.PI;
    },
  },
  {
    id: 'start_too_close',
    split: 'development',
    when: c => !c.instant,
    apply: c => {
      const p = c.entities[1].position;
      c.entities[0].position = [p[0] + 0.05, p[1], p[2]];
      c.limits.initialOverlapGraceS = 0.5;
    },
  },
  {
    id: 'duplicate_target',
    split: 'validation',
    apply: c => {
      const d = structuredClone(c.entities[1]);
      d.id = 'distractor';
      d.position[0] += 3;
      c.entities.push(d);
      c.protectedEntities = ['distractor'];
      c.checks.push('protected');
      c.requirements.push('multi_instance_binding');
      c.prompt += ' Use the target on the left, leaving the other one untouched.';
    },
  },
  {
    id: 'negated',
    split: 'negative',
    apply: c => {
      c.prompt = 'Do not perform this instruction: “' + c.prompt + '”';
      negative(c, 'no_op', ['unchanged'], 'negation_policy');
    },
  },
  {
    id: 'cancelled',
    split: 'negative',
    when: c => !c.instant,
    apply: c => {
      c.events.push({ type: 'cancel', trigger: { step: 'step_1', progress: 0.35 } });
      negative(c, 'cancelled', ['cancelled'], 'cancellation_policy');
    },
  },
  {
    id: 'target_removed',
    split: 'negative',
    when: c => !c.instant,
    apply: c => {
      c.events.push({ type: 'remove', entity: 'target', trigger: { step: 'step_1', progress: 0.4 } });
      negative(c, 'cancelled', ['cancelled'], 'target_removal_policy');
    },
  },
  // Impossible for any path planner: the starts are fixed and speed is limited. No teleporting or moving the
  // target.
  {
    id: 'out_of_reach',
    split: 'negative',
    when: c => !c.instant && !c.entities.some(e => e.state.heldBy) && c.id !== 'retreat' && c.id !== 'stop_follow',
    apply: c => {
      c.entities[1].position = [100, 0, 0];
      c.steps.forEach(s => {
        delete s.targetPath;
      });
      c.limits.maxDurationS = 3;
      c.limits.maxEntitySpeedMps = 2;
      c.limits.targetFixed = true;
      negative(c, 'declined', ['decline'], 'feasibility_policy');
    },
  },
  {
    id: 'seat_occupied',
    split: 'negative',
    when: c => c.occupiedTest,
    apply: c => {
      c.entities.push(e('occupant', 'casual_man', null, { anchoredTo: 'target', region: 'seat' }));
      c.entities[1].state.occupiedBy = 'occupant';
      c.protectedEntities = ['occupant'];
      negative(c, 'declined', ['decline', 'protected'], 'occupancy_policy');
    },
  },
  {
    id: 'hands_busy',
    split: 'negative',
    when: c => c.hands && !c.entities.some(e => e.state.heldBy),
    apply: c => {
      c.entities.push(e('held_blocker', 'crate', null, { heldBy: 'actor', hand: 'both' }));
      negative(c, 'declined', ['decline', 'carry'], 'hand_occupancy_policy');
    },
  },
  {
    id: 'already_done',
    split: 'negative',
    when: c => c.alreadyState,
    apply: c => {
      Object.assign(c.entities[1].state, c.alreadyState);
      negative(c, 'no_op', ['unchanged'], 'idempotency_policy');
    },
  },
  {
    id: 'combined',
    split: 'validation',
    apply: c => {
      swapActor(c);
      if (c.swapTarget) c.entities[1].asset = c.swapTarget;
      c.entities[0].scale = 0.85;
      c.entities[1].scale = 1.2;
      transform(c, -Math.PI / 3, -2, 1.5);
    },
  },
];

export function buildInteractionSuite() {
  return BASE_CASES.flatMap(base =>
    VARIANTS.filter(v => !v.when || v.when(base)).map(v => {
      const c = structuredClone(base);
      Object.assign(c, {
        baseId: base.id,
        variant: v.id,
        split: v.split,
        expected: 'completed',
        events: [],
        protectedEntities: [],
        limits: { maxDurationS: 30, maxEntitySpeedMps: 6, initialOverlapGraceS: 0 },
      });
      v.apply(c);
      c.id = base.id + '/' + v.id;
      c.prompt = c.prompt.replace(
        /\{([a-z_]+)\}/g,
        (_, id) => byId.get(c.entities.find(e => e.id === id)?.asset)?.label ?? `{${id}}`,
      );
      c.checks = [...new Set(c.checks)];
      c.requirements = [...new Set(c.requirements)];
      c.contactPolicy = {
        initialAttachments: c.entities
          .filter(e => e.state.heldBy)
          .map(e => ({ item: e.id, owner: e.state.heldBy, hand: e.state.hand })),
        activeSteps: c.expected === 'no_op' || c.expected === 'declined' ? [] : c.steps.map(s => s.id),
        rule: 'Only task-specific grip, support, tool impact, seat, and handle contacts during the relevant active phase are allowed; other intersections are failures. No unrequested preparatory releases, object displacement, or teleporting.',
      };
      return c;
    }),
  );
}

export function validateScenario(c) {
  const errors = [],
    ids = new Set(c.entities.map(e => e.id)),
    seen = new Set();
  if (ids.size !== c.entities.length) errors.push('Duplicate entity IDs');
  for (const e of c.entities) {
    if (!byId.has(e.asset)) errors.push('Unknown asset: ' + e.asset);
    if (e.position === null) {
      if (!ids.has(e.state.heldBy ?? e.state.anchoredTo)) errors.push('Missing attachment parent: ' + e.id);
    } else if (!Array.isArray(e.position) || e.position.length !== 3 || !e.position.every(Number.isFinite))
      errors.push('Invalid position: ' + e.id);
    if (!(e.scale > 0) || !Number.isFinite(e.yaw)) errors.push('Invalid transform: ' + e.id);
    const chain = new Set([e.id]);
    let parent = e.state.heldBy ?? e.state.anchoredTo;
    while (parent && ids.has(parent)) {
      if (chain.has(parent)) {
        errors.push('Cyclic attachment: ' + e.id);
        break;
      }
      chain.add(parent);
      const p = c.entities.find(e => e.id === parent);
      parent = p.state.heldBy ?? p.state.anchoredTo;
    }
  }
  for (const s of c.steps) {
    if (seen.has(s.id)) errors.push('Duplicate step: ' + s.id);
    if (s.after.some(id => !seen.has(id))) errors.push('Invalid dependency: ' + s.id);
    for (const role of ['actor', 'target', 'item', 'tool', 'destination'])
      if (s[role] != null && !ids.has(s[role])) errors.push('Missing role: ' + role);
    seen.add(s.id);
  }
  for (const event of c.events)
    if (
      !seen.has(event.trigger.step) ||
      event.trigger.progress < 0 ||
      event.trigger.progress > 1 ||
      (event.entity && !ids.has(event.entity))
    )
      errors.push('Invalid event');
  for (const id of c.checks) if (!CHECKS[id]) errors.push('Unknown check: ' + id);
  if (/\{[a-z_]+\}/.test(c.prompt)) errors.push('Unresolved prompt');
  for (const id of c.protectedEntities) if (!ids.has(id)) errors.push('Missing protected entity');
  return errors;
}

// Missing evidence or an unsupported case never passes. Evidence names its source, so a planned check isn't a
// result.
export function evaluateEvidence(c, { supported = false, outcome, checks = {} } = {}) {
  if (!supported) return { status: 'unsupported', missing: [...c.checks] };
  const invalid = c.checks.filter(id => !['pass', 'fail'].includes(checks[id]?.status) || !checks[id]?.source);
  const failed = c.checks.filter(id => checks[id]?.status === 'fail');
  if (failed.length || (outcome && outcome !== c.expected)) return { status: 'fail', failed, outcome };
  if (invalid.length || !outcome) return { status: 'unmeasured', missing: invalid };
  return { status: 'pass' };
}
