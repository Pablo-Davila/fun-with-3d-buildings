import { byId } from '../../shared/catalog/index.js';

// What the story means, and how each action is executed. "Available" refers to the current agent lab.
export const INTERACTION_CONTRACTS = {
  chop: {
    roles: ['actor', 'target', 'tool'],
    jevChoice: 'chop',
    profile: 'strike',
    adapter: 'agent',
    parameters: { pace: 'Jev, positive scalar', repeat: 'loop until cancelled or target falls' },
    execution: {
      clip: 'chop',
      contact: 'axe edge → wood',
      phase: 'forward downswing',
      rootAxes: 'x,z,yaw',
      maxGapM: 0.05,
      maxCycleTipDepthM: 0.03,
    },
    effects: ['actor performs chop; tree stays standing unless falling is explicitly requested'],
  },
  pick_up: {
    roles: ['actor', 'target'],
    optionalRoles: ['support'],
    jevChoice: 'pick_up',
    profile: 'grasp',
    adapter: 'agent',
    parameters: { pace: 'Jev, positive scalar', hand: 'right', support: 'ground, normal-size crate or coffee table' },
    execution: {
      clip: 'pick_up',
      contact: 'palm proxy → item centre',
      phase: 'descending reach nearest item height',
      rootAxes: 'x,z,yaw; ground height fixed',
      maxGapM: 0.03,
      maxGroundErrorM: 0.08,
    },
    effects: ['attach once after reachable grasp', 'retain ownership after clip ends'],
  },
  sit: {
    roles: ['actor', 'target'],
    jevChoice: 'sit',
    profile: 'support',
    adapter: 'agent',
    parameters: { pace: 'Jev, positive scalar', footSupport: 'ground' },
    execution: {
      clip: 'sit',
      contact: 'pelvis proxy → seat patch',
      phase: 'stable loop',
      rootAxes: 'x,y,z,yaw',
      maxGapM: 0.03,
      maxGroundErrorM: 0.08,
    },
    effects: ['seated pose; feet must satisfy configured ground proxy'],
  },
  holding: {
    roles: ['actor', 'target'],
    adapter: 'derived',
    parameters: { hand: 'right' },
    execution: { constraint: 'hand-relative prop transform' },
    effects: ['one owner; preserve attached item'],
  },
  approach: {
    roles: ['actor', 'target'],
    adapter: 'main_demo_only',
    parameters: { stopRegion: 'beside target' },
    execution: { controller: 'existing movement controller' },
    effects: ['arrival then idle'],
  },
  follow: {
    roles: ['actor', 'target'],
    adapter: 'main_demo_only',
    parameters: { distanceM: 1 },
    execution: { controller: 'existing movement controller' },
    effects: ['maintain separation while target moves'],
  },
  carry: {
    roles: ['actor', 'target', 'destination'],
    adapter: 'missing',
    parameters: { hand: 'right', pace: 1 },
    execution: { requires: ['cross-action ownership', 'locomotion with attachment'] },
    effects: ['same prop ID at destination'],
  },
  put_down: {
    roles: ['actor', 'target', 'support'],
    adapter: 'missing',
    parameters: { hand: 'right' },
    execution: { requires: ['release timing', 'support contact'] },
    effects: ['remove holding relation only after supported release'],
  },
  open: {
    roles: ['actor', 'target'],
    adapter: 'native_toggle_only',
    parameters: { open: true },
    execution: { requires: ['handle tracking', 'door sweep checks'] },
    effects: ['target.open = true'],
  },
  insert: {
    roles: ['actor', 'target', 'container'],
    adapter: 'missing',
    parameters: { hand: 'right' },
    execution: { requires: ['interior/rim geometry', 'supported release'] },
    effects: ['target inside container; no duplicate prop'],
  },
  close: {
    roles: ['actor', 'target'],
    adapter: 'native_toggle_only',
    parameters: { open: false },
    execution: { requires: ['handle tracking', 'door sweep checks'] },
    effects: ['target.open = false'],
  },
  handover: {
    roles: ['actor', 'receiver', 'target'],
    adapter: 'missing',
    parameters: { hand: 'right' },
    execution: { requires: ['two grip frames', 'synchronized release'] },
    effects: ['ownership changes once from giver to receiver'],
  },
  shared_carry: {
    roles: ['actor', 'partner', 'target'],
    adapter: 'missing',
    parameters: { pace: 1 },
    execution: { requires: ['two simultaneous grips', 'one shared prop transform'] },
    effects: ['one prop, both carriers constrained'],
  },
  perched_on: {
    roles: ['actor', 'target'],
    adapter: 'missing',
    parameters: { region: 'branch', onSupportChange: 'stay_attached' },
    execution: { requires: ['perch anchor', 'dependency update on tree motion'] },
    effects: ['bird follows its supporting branch unless explicitly detached'],
  },
  stand_up: {
    roles: ['actor', 'target'],
    adapter: 'missing',
    parameters: { pose: 'standing' },
    execution: { requires: ['stand transition', 'foot support'] },
    effects: ['remove sitting constraint; preserve seat'],
  },
  hug: {
    roles: ['actor', 'target'],
    adapter: 'missing',
    parameters: { durationS: 2 },
    execution: { requires: ['two-body contact adaptation'] },
    effects: ['paired pose without body intersection'],
  },
};

const object = (id, asset, fields = {}) => ({
  id,
  asset,
  fields: { scale: 1, ...(byId.get(asset).forms ? { form: Object.keys(byId.get(asset).forms)[0] } : {}), ...fields },
});
const person = (asset = 'farmer', fields = {}) => object('person', asset, fields);
const tree = (asset = 'oak_tree', fields = {}) => object('tree', asset, { posture: 'standing', ...fields });
const fruit = (asset = 'apple', fields = {}) => object('fruit', asset, fields);
const crate = () => object('crate', 'crate');
const axe = () => object('axe', 'axe');
const seat = (asset = 'wooden_chair') => object('seat', asset);
const action = (type, roles, parameters = {}) => ({
  id: `${type}:${roles.actor}:${roles.target}`,
  type,
  roles,
  parameters: { pace: 1, ...parameters },
});
const chop = () => action('chop', { actor: 'person', target: 'tree', tool: 'axe' });
const pickup = (support = 'crate') =>
  action('pick_up', { actor: 'person', target: 'fruit', ...(support ? { support } : {}) });
const sitting = () => action('sit', { actor: 'person', target: 'seat' }, { footSupport: 'ground' });
const check = (kind, values) => ({ kind, ...values });
const posture = value => check('field', { entity: 'tree', field: 'posture', equals: value });
const holding = () => check('holding', { actor: 'person', target: 'fruit' });
const rendered = (...ids) => check('rendered', { entities: ids });
const phase = value => check('phase', { equals: value });
const loads = value => check('preparations', { equals: value });
const relation = (type, roles) => check('relation', { type, roles, exists: true });
const beat = (id, text, interactions = [], fields = {}, checks = [], options = {}) => ({
  id,
  text,
  interactions,
  fields,
  checks,
  settleS: 2.4,
  expectPlanner: interactions.length ? 'ready' : null,
  ...options,
});
const scenario = (id, title, objects, beats, options = {}) => ({
  id,
  title,
  objects,
  beats,
  mode: 'scene',
  ...options,
});

export const SCENE_CASES = [
  scenario(
    'chop-fall-persist',
    'Chop → tree falls → descriptive update',
    [person(), tree(), axe()],
    [
      beat('chop', 'A farmer chops an oak tree.', [chop()], {}, [
        phase('acting'),
        posture('standing'),
        rendered('person', 'tree', 'axe'),
      ]),
      beat('fall', 'A farmer chops an oak tree. The tree fell down.', [], { tree: { posture: 'fallen' } }, [
        phase('completed'),
        posture('fallen'),
        loads(1),
      ]),
      beat(
        'persist',
        'A farmer chops an oak tree. The tree fell down. It was a quiet afternoon.',
        [],
        { tree: { posture: 'fallen' } },
        [posture('fallen'), loads(1)],
      ),
    ],
  ),
  scenario(
    'tree-alone',
    'Tree state without a character',
    [tree()],
    [
      beat('fall', 'An oak tree fell over.', [], { tree: { posture: 'fallen' } }, [
        posture('fallen'),
        rendered('tree'),
      ]),
      beat('hold', 'The oak tree is still lying on the ground.', [], { tree: { posture: 'fallen' } }, [
        posture('fallen'),
        loads(1),
      ]),
    ],
  ),
  scenario(
    'rewrite-fall',
    'Revise fallen → standing',
    [person(), tree(), axe()],
    [
      beat('fall', 'A farmer stands by an oak tree. The tree fell down.', [], { tree: { posture: 'fallen' } }, [
        posture('fallen'),
      ]),
      beat(
        'revision',
        'A farmer stands by an oak tree. The tree did not fall.',
        [],
        { tree: { posture: 'standing' } },
        [posture('standing'), loads(1)],
      ),
    ],
  ),
  scenario(
    'autumn-oak',
    'Season and tree posture are independent fields',
    [person(), tree('oak_tree', { form: 'autumn' }), axe()],
    [
      beat('chop', 'A farmer chops an autumn oak tree.', [chop()], {}, [posture('standing')]),
      beat('fall', 'A farmer chops an autumn oak tree. It falls over.', [], { tree: { posture: 'fallen' } }, [
        posture('fallen'),
        check('field', { entity: 'tree', field: 'form', equals: 'autumn' }),
      ]),
    ],
  ),
  scenario(
    'rig-birch',
    'Different rig and larger birch',
    [person('dancer'), tree('birch_tree', { scale: 1.3 }), axe()],
    [
      beat('chop', 'A young woman chops a large birch tree.', [chop()], {}, [phase('acting'), posture('standing')]),
      beat('fall', 'A young woman chops a large birch tree. The birch falls.', [], { tree: { posture: 'fallen' } }, [
        posture('fallen'),
      ]),
    ],
  ),
  scenario(
    'pace-update',
    'Change pace without restarting the action',
    [person(), tree(), axe()],
    [
      beat(
        'slow',
        'A farmer slowly chops an oak tree.',
        [action('chop', { actor: 'person', target: 'tree', tool: 'axe' }, { pace: 0.7 })],
        {},
        [phase('acting')],
        { settleS: 0.3 },
      ),
      beat(
        'fast',
        'A farmer chops the oak tree quickly.',
        [action('chop', { actor: 'person', target: 'tree', tool: 'axe' }, { pace: 1.6 })],
        {},
        [phase('acting'), loads(1), check('pace', { equals: 1.6 })],
        { settleS: 0.3 },
      ),
    ],
  ),
  scenario(
    'cancel-chop',
    'Cancel chopping without an accidental fall',
    [person(), tree(), axe()],
    [
      beat('start', 'A farmer chops an oak tree.', [chop()], {}, [phase('acting')]),
      beat('stop', 'The farmer no longer chops the oak tree.', [], {}, [
        phase('completed'),
        posture('standing'),
        check('field', { entity: 'person', field: 'pose', equals: 'standing' }),
        loads(1),
      ]),
    ],
  ),
  scenario(
    'late-response',
    'A late old reply cannot undo a newer state',
    [person(), tree(), axe()],
    [
      beat('chop', 'A farmer chops an oak tree.', [chop()], {}, [posture('standing')]),
      beat(
        'fall',
        'The oak tree fell down beside the farmer.',
        [],
        { tree: { posture: 'fallen' } },
        [posture('fallen'), loads(1)],
        { lateReplyFrom: 'chop' },
      ),
    ],
  ),
  scenario(
    'pickup-persist',
    'Pickup → descriptive text → item stays held',
    [person(), fruit(), crate()],
    [
      beat('grasp', 'A farmer picks up an apple from a wooden crate.', [pickup()], {}, [
        phase('completed'),
        holding(),
        rendered('person', 'fruit', 'crate'),
      ]),
      beat('hold', 'The farmer has picked up the apple from the wooden crate and keeps holding it.', [pickup()], {}, [
        holding(),
        loads(1),
      ]),
    ],
  ),
  scenario(
    'ground-pickup',
    'Ground fruit is reached by deepening the kneel',
    [person(), fruit()],
    [beat('grasp', 'A farmer picks up an apple from the ground.', [pickup(null)], {}, [phase('completed'), holding()])],
    { note: 'The kneel is deepened with planted feet; the apple stays on the ground until hand contact.' },
  ),
  scenario(
    'rig-pickup',
    'Real Mixamo pickup and persistent ownership',
    [person('dancer'), fruit(), crate()],
    [
      beat('grasp', 'A young woman picks up an apple from a wooden crate.', [pickup()], {}, [
        holding(),
        phase('completed'),
      ]),
    ],
  ),
  scenario(
    'small-pickup',
    'Participant size affects fitting',
    [person('farmer', { scale: 0.75 }), fruit(), crate()],
    [
      beat('grasp', 'A small farmer picks up an apple from a wooden crate.', [pickup()], {}, [
        holding(),
        check('field', { entity: 'person', field: 'scale', equals: 0.75 }),
      ]),
    ],
  ),
  scenario(
    'sit-chair',
    'Seated contact and ground support',
    [person('dancer'), seat()],
    [
      beat('sit', 'A young woman sits on a dining chair.', [sitting()], {}, [
        phase('acting'),
        check('field', { entity: 'person', field: 'pose', equals: 'seated' }),
        rendered('person', 'seat'),
      ]),
    ],
  ),
  scenario(
    'high-stool',
    'Sitting on a high stool, feet on its footrest',
    [person(), seat('bar_stool')],
    [
      beat('sit', 'A farmer sits on a high stool.', [sitting()], {}, [
        phase('acting'),
        check('field', { entity: 'person', field: 'pose', equals: 'seated' }),
        rendered('person', 'seat'),
      ]),
    ],
  ),
  scenario(
    'invalid-target',
    'Chopping an apple has no compatible adapter',
    [person(), fruit(), axe()],
    [
      beat(
        'bad',
        'A farmer chops an apple with an axe.',
        [action('chop', { actor: 'person', target: 'fruit', tool: 'axe' })],
        {},
        [phase('blocked')],
        { expectPlanner: 'blocked' },
      ),
    ],
    { mode: 'negative' },
  ),
  scenario(
    'negated-action',
    'A negated action must not execute',
    [person(), tree(), axe()],
    [
      beat(
        'none',
        'A farmer does not chop the oak tree.',
        [],
        {},
        [
          phase('completed'),
          posture('standing'),
          check('field', { entity: 'person', field: 'pose', equals: 'standing' }),
        ],
        { expectPlanner: 'ready' },
      ),
    ],
    { mode: 'negative' },
  ),
  scenario(
    'two-active-actors',
    'Concurrent chopping and sitting',
    [person(), object('witch', 'witch'), tree(), axe(), seat()],
    [
      beat(
        'both',
        'A farmer chops an oak tree while a witch sits on a chair.',
        [chop(), action('sit', { actor: 'witch', target: 'seat' })],
        {},
        [
          check('field', { entity: 'person', field: 'pose', equals: 'chopping' }),
          check('field', { entity: 'witch', field: 'pose', equals: 'seated' }),
          rendered('person', 'witch', 'tree', 'seat'),
        ],
        { requires: ['concurrent_interactions'] },
      ),
    ],
  ),
  scenario(
    'two-oaks',
    'Two identical assets need distinct instance bindings',
    [
      person(),
      object('tree_left', 'oak_tree', { posture: 'standing' }),
      object('tree_right', 'oak_tree', { posture: 'standing' }),
      axe(),
    ],
    [
      beat(
        'left',
        'A farmer chops the oak on the left and leaves the other oak untouched.',
        [action('chop', { actor: 'person', target: 'tree_left', tool: 'axe' })],
        {},
        [
          rendered('tree_left', 'tree_right'),
          check('field', { entity: 'tree_right', field: 'posture', equals: 'standing' }),
          relation('chop', { actor: 'person', target: 'tree_left' }),
        ],
        { requires: ['multiple_instances'] },
      ),
    ],
  ),
  scenario(
    'perched-bird',
    'Perched bird depends on its falling support',
    [person(), tree(), axe(), object('bird', 'parrot')],
    [
      beat(
        'perch',
        'A bird sits on the oak while a farmer chops it.',
        [
          chop(),
          action(
            'perched_on',
            { actor: 'bird', target: 'tree' },
            { region: 'branch', onSupportChange: 'stay_attached' },
          ),
        ],
        {},
        [rendered('bird', 'tree'), relation('perched_on', { actor: 'bird', target: 'tree' })],
        { requires: ['perching', 'bystander_rendering'] },
      ),
      beat(
        'fall',
        'The oak falls with the bird still perched on its branch.',
        [
          action(
            'perched_on',
            { actor: 'bird', target: 'tree' },
            { region: 'branch', onSupportChange: 'stay_attached' },
          ),
        ],
        { tree: { posture: 'fallen' } },
        [posture('fallen'), relation('perched_on', { actor: 'bird', target: 'tree' })],
        { requires: ['support_dependencies', 'perching', 'bystander_rendering'] },
      ),
    ],
  ),
  scenario(
    'pickup-carry-place',
    'Pickup → carry → supported release',
    [person(), fruit(), crate(), object('table', 'dining_table')],
    [
      beat('pickup', 'A farmer picks up an apple from a wooden crate.', [pickup()], {}, [holding()], {
        active: ['person', 'fruit', 'crate'],
      }),
      beat(
        'carry',
        'The farmer carries the same apple to the table.',
        [action('carry', { actor: 'person', target: 'fruit', destination: 'table' })],
        {},
        [holding(), relation('near', { actor: 'person', target: 'table' })],
        { requires: ['cross_action_ownership', 'carry_controller'] },
      ),
      beat(
        'place',
        'The farmer puts the apple on the table and withdraws his hand.',
        [action('put_down', { actor: 'person', target: 'fruit', support: 'table' })],
        {},
        [
          relation('supported_by', { actor: 'fruit', target: 'table' }),
          check('relation', { type: 'holding', roles: { actor: 'person', target: 'fruit' }, exists: false }),
        ],
        { requires: ['supported_release'] },
      ),
    ],
  ),
  scenario(
    'fridge-story',
    'Open → insert → close',
    [person(), object('fridge', 'refrigerator', { open: false }), fruit()],
    [
      beat(
        'open',
        'A farmer opens a refrigerator.',
        [action('open', { actor: 'person', target: 'fridge' }, { open: true })],
        { fridge: { open: true } },
        [check('field', { entity: 'fridge', field: 'open', equals: true })],
        { requires: ['handle_tracking', 'agent_toggle_adapter'] },
      ),
      beat(
        'insert',
        'He puts an apple inside the open refrigerator.',
        [action('insert', { actor: 'person', target: 'fruit', container: 'fridge' })],
        { fridge: { open: true } },
        [relation('inside', { actor: 'fruit', target: 'fridge' })],
        { requires: ['interior_release'] },
      ),
      beat(
        'close',
        'He closes the refrigerator; the apple remains inside.',
        [action('close', { actor: 'person', target: 'fridge' }, { open: false })],
        { fridge: { open: false } },
        [
          check('field', { entity: 'fridge', field: 'open', equals: false }),
          relation('inside', { actor: 'fruit', target: 'fridge' }),
        ],
        { requires: ['handle_tracking', 'persistent_container_relation'] },
      ),
    ],
  ),
  scenario(
    'handover',
    'Ownership transfers from giver to receiver',
    [person(), object('receiver', 'casual_woman'), fruit(), crate()],
    [
      beat('pickup', 'A farmer picks up an apple from a wooden crate.', [pickup()], {}, [holding()], {
        active: ['person', 'fruit', 'crate'],
      }),
      beat(
        'give',
        'The farmer hands that apple to the woman.',
        [action('handover', { actor: 'person', receiver: 'receiver', target: 'fruit' })],
        {},
        [
          check('holding', { actor: 'receiver', target: 'fruit' }),
          check('relation', { type: 'holding', roles: { actor: 'person', target: 'fruit' }, exists: false }),
        ],
        { requires: ['handover_controller', 'ownership_transfer'] },
      ),
    ],
  ),
  scenario(
    'shared-carry',
    'Two people carry a single shared prop',
    [person(), object('partner', 'casual_woman'), crate()],
    [
      beat(
        'carry',
        'A farmer and a woman carry one wooden crate together.',
        [action('shared_carry', { actor: 'person', partner: 'partner', target: 'crate' })],
        {},
        [
          relation('shared_carry', { actor: 'person', partner: 'partner', target: 'crate' }),
          rendered('person', 'partner', 'crate'),
        ],
        { requires: ['shared_grips', 'concurrent_interactions'] },
      ),
    ],
  ),
  scenario(
    'sit-then-stand',
    'Sitting constraint is released before standing',
    [person('dancer'), seat()],
    [
      beat('sit', 'A young woman sits on a dining chair.', [sitting()], {}, [
        check('field', { entity: 'person', field: 'pose', equals: 'seated' }),
      ]),
      beat(
        'stand',
        'The young woman gets up and stands beside the chair.',
        [action('stand_up', { actor: 'person', target: 'seat' })],
        { person: { pose: 'standing' } },
        [check('field', { entity: 'person', field: 'pose', equals: 'standing' }), rendered('seat')],
        { requires: ['stand_transition'] },
      ),
    ],
  ),
  scenario(
    'fallen-form-change',
    'Changing season must not replay a completed fall',
    [person(), tree(), axe()],
    [
      beat('fall', 'An oak tree has fallen beside a farmer.', [], { tree: { posture: 'fallen' } }, [posture('fallen')]),
      beat(
        'dead',
        'The fallen oak has lost its leaves; it stays down.',
        [],
        { tree: { posture: 'fallen', form: 'dead' } },
        [posture('fallen'), check('noFallReplay', {})],
      ),
    ],
  ),
  scenario(
    'remove-tree',
    'Removing an entity must remove its rendered instance',
    [person(), tree(), axe()],
    [
      beat('chop', 'A farmer chops an oak tree.', [chop()], {}, [rendered('tree')]),
      beat(
        'remove',
        'The oak tree disappears, leaving only the farmer.',
        [],
        {},
        [check('absent', { entity: 'tree' })],
        { active: ['person'] },
      ),
    ],
  ),
  scenario(
    'approach-follow',
    'Approach → follow a moving participant',
    [person(), object('leader', 'casual_woman')],
    [
      beat(
        'approach',
        'A farmer approaches a woman.',
        [action('approach', { actor: 'person', target: 'leader' }, { stopRegion: 'beside target' })],
        {},
        [relation('near', { actor: 'person', target: 'leader' })],
      ),
      beat(
        'follow',
        'The woman walks away and the farmer follows her, staying one metre behind.',
        [action('follow', { actor: 'person', target: 'leader' }, { distanceM: 1 })],
        {},
        [relation('following', { actor: 'person', target: 'leader' })],
      ),
    ],
  ),
  scenario(
    'paired-hug',
    'Two participants need synchronized contact',
    [person(), object('partner', 'casual_woman')],
    [
      beat(
        'hug',
        'A farmer hugs a woman for two seconds.',
        [action('hug', { actor: 'person', target: 'partner' }, { durationS: 2 })],
        {},
        [relation('hug', { actor: 'person', target: 'partner' }), rendered('person', 'partner')],
      ),
    ],
  ),
];

export function validateSceneCase(c) {
  const errors = [],
    ids = new Set(c.objects.map(o => o.id)),
    beats = new Set();
  if (ids.size !== c.objects.length) errors.push('Duplicate instance IDs');
  const validateFields = (id, fields) => {
    const def = byId.get(c.objects.find(o => o.id === id)?.asset);
    if (fields.scale !== undefined && (!Number.isFinite(fields.scale) || fields.scale <= 0))
      errors.push('Invalid size ' + id);
    if (fields.form !== undefined && !Object.hasOwn(def?.forms ?? {}, fields.form)) errors.push('Invalid form ' + id);
    if (fields.posture !== undefined && !['standing', 'fallen'].includes(fields.posture))
      errors.push('Invalid posture ' + id);
    if (fields.open !== undefined && typeof fields.open !== 'boolean') errors.push('Invalid open state ' + id);
  };
  for (const o of c.objects) {
    if (!byId.has(o.asset)) errors.push('Unknown asset ' + o.asset);
    validateFields(o.id, o.fields);
  }
  for (const b of c.beats) {
    if (beats.has(b.id)) errors.push('Duplicate beat ' + b.id);
    if (b.lateReplyFrom && !beats.has(b.lateReplyFrom)) errors.push('Invalid stale reply reference');
    beats.add(b.id);
    for (const id of b.active ?? []) if (!ids.has(id)) errors.push('Unknown active instance ' + id);
    for (const id of Object.keys(b.fields)) if (!ids.has(id)) errors.push('Unknown state instance ' + id);
    for (const [id, fields] of Object.entries(b.fields)) validateFields(id, fields);
    const interactionIds = new Set();
    for (const a of b.checks) {
      if (
        ![
          'field',
          'phase',
          'preparations',
          'holding',
          'rendered',
          'absent',
          'pace',
          'noFallReplay',
          'relation',
        ].includes(a.kind)
      )
        errors.push('Unknown check ' + a.kind);
      for (const id of [a.entity, a.actor, a.target, ...(a.entities ?? []), ...Object.values(a.roles ?? {})].filter(
        Boolean,
      ))
        if (!ids.has(id)) errors.push('Unknown checked instance ' + id);
    }
    for (const i of b.interactions) {
      const contract = INTERACTION_CONTRACTS[i.type];
      if (!contract) {
        errors.push('Unknown interaction ' + i.type);
        continue;
      }
      if (interactionIds.has(i.id)) errors.push('Duplicate interaction ' + i.id);
      interactionIds.add(i.id);
      if (!Number.isFinite(i.parameters.pace) || i.parameters.pace <= 0) errors.push('Invalid interaction pace');
      for (const role of contract.roles) if (!ids.has(i.roles[role])) errors.push('Missing role ' + role);
      for (const id of Object.values(i.roles)) if (!ids.has(id)) errors.push('Unknown participant ' + id);
      for (const id of Object.values(i.roles))
        if (b.active && !b.active.includes(id)) errors.push('Inactive participant ' + id);
    }
  }
  return errors;
}
