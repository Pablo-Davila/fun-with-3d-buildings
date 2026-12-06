// The story page asks for the same opt-in work questions as the agent lab,
// then hides the catalog copies that the fitted rig replaces.

export function storySceneBody(next, previous) {
  return {
    page: next.text,
    story: next.story,
    active: [...previous.active],
    setting: previous.setting,
    built: previous.build != null,
    work: true,
    roles: previous.roles ?? {},
  };
}

// Catalog ids drawn again inside the fitted rig. The loose axe is part of the
// chop rig, so the separate axe model has to stay hidden too.
export function workParticipants(intent) {
  if (!intent || intent.profile === 'world') return [];
  const ids = [intent.actorId, intent.targetId];
  if (intent.pedestal) ids.push(intent.pedestal);
  if (intent.profile === 'strike') ids.push('axe');
  // A carry builds its own copy of the place the object is set on. A kick, push or throw
  // moves toward the model already in the scene, so that model stays visible.
  if ((intent.profile === 'carry' || intent.profile === 'give') && intent.destination) ids.push(intent.destination);
  for (const companion of intent.companions ?? []) ids.push(companion.actorId);
  return [...new Set(ids.filter(Boolean))];
}

const choice = value => ({ type: 'choice', choice: value, probabilities: { [value]: 1 } });

// Exact sentences that can run from her validated profiles when no API key is configured.
export const WORK_FIXTURES = [
  { text: 'A farmer chops an oak tree.', present: ['farmer', 'oak_tree', 'axe'], actor: 'farmer', action: 'chop', target: 'oak_tree' },
  { text: 'A farmer picks up an apple from a coffee table.', present: ['farmer', 'apple', 'coffee_table'], actor: 'farmer', action: 'pick_up', target: 'apple', support: 'coffee_table' },
  { text: 'A mannequin sits on a wooden chair.', present: ['mannequin', 'wooden_chair'], actor: 'mannequin', action: 'sit', target: 'wooden_chair' },
  { text: 'A farmer picks up an apple from a coffee table and carries it to a wooden crate.', present: ['farmer', 'apple', 'coffee_table', 'crate'], actor: 'farmer', action: 'carry', target: 'apple', support: 'coffee_table', destination: 'crate' },
  { text: 'A farmer kicks a wooden crate.', present: ['farmer', 'crate'], actor: 'farmer', action: 'kick', target: 'crate', camera: 'right' },
  { text: 'A farmer kicks a wooden crate far.', present: ['farmer', 'crate'], actor: 'farmer', action: 'kick', target: 'crate', distance: 3, camera: 'right' },
  { text: 'A farmer throws an apple high.', present: ['farmer', 'apple'], actor: 'farmer', action: 'throw', target: 'apple', height: 'high', camera: 'right' },
  { text: 'A farmer pushes a wooden crate to the left.', present: ['farmer', 'crate'], actor: 'farmer', action: 'push', target: 'crate', bearing: 'left', camera: 'right' },
  { text: 'A farmer kicks a wooden crate toward a wooden chair.', present: ['farmer', 'crate', 'wooden_chair'], actor: 'farmer', action: 'kick', target: 'crate', destination: 'wooden_chair', camera: 'right' },
  { text: 'A farmer waters a snake plant.', present: ['farmer', 'snake_plant'], actor: 'farmer', action: 'water', target: 'snake_plant' },
  { text: 'A farmer gives an apple to a witch.', present: ['farmer', 'apple', 'witch'], actor: 'farmer', action: 'give', target: 'apple', destination: 'witch' },
  { text: 'A farmer hugs a woman.', present: ['farmer', 'casual_woman'], actor: 'farmer', action: 'hug', target: 'casual_woman' },
  { text: 'A farmer opens a wooden crate.', present: ['farmer', 'crate'], actor: 'farmer', action: 'open', target: 'crate' },
  { text: 'A farmer punches a witch.', present: ['farmer', 'witch'], actor: 'farmer', action: 'punch', target: 'witch' },
];

export function fixtureFor(text) {
  const fixture = WORK_FIXTURES.find(item => item.text === text.trim());
  if (!fixture) return null;
  const answers = {};
  for (const id of fixture.present) answers[id + '.present'] = { type: 'noul', noul: 1 };
  answers[fixture.actor + '.work'] = choice(fixture.action);
  answers[fixture.actor + '.work_target'] = choice(fixture.target);
  if (fixture.support) answers[fixture.actor + '.work_support'] = choice(fixture.support);
  if (fixture.destination) answers[fixture.actor + '.work_destination'] = choice(fixture.destination);
  if (Number.isFinite(fixture.distance)) answers[fixture.actor + '.work_distance'] = { type: 'score', score: fixture.distance };
  if (fixture.height) answers[fixture.actor + '.work_height'] = choice(fixture.height);
  if (fixture.bearing) answers[fixture.actor + '.work_bearing'] = choice(fixture.bearing);
  if (fixture.camera) answers['scene.camera.side'] = choice(fixture.camera);
  return { text: fixture.text, answers };
}
