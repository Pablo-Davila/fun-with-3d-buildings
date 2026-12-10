// Hand-written Jev answers for one sentence per interaction, so tests can check that each
// interaction compiles to a playable plan without asking Jev. Each names the models on stage
// (`present`) and one interaction: who does it, what to and how.
export const INTERACTIONS = [
  {
    text: 'A farmer chops an oak tree.',
    present: ['farmer', 'oak_tree', 'axe'],
    actor: 'farmer',
    action: 'chop',
    target: 'oak_tree',
    tool: 'axe',
  },
  {
    text: 'A farmer picks up an apple from a coffee table.',
    present: ['farmer', 'apple', 'coffee_table'],
    actor: 'farmer',
    action: 'pick_up',
    target: 'apple',
    support: 'coffee_table',
  },
  {
    text: 'A young woman sits on a wooden chair.',
    present: ['dancer', 'wooden_chair'],
    actor: 'dancer',
    action: 'sit',
    target: 'wooden_chair',
  },
  {
    text: 'A farmer picks up an apple from a coffee table and carries it to a wooden crate.',
    present: ['farmer', 'apple', 'coffee_table', 'crate'],
    actor: 'farmer',
    action: 'carry',
    target: 'apple',
    support: 'coffee_table',
    destination: 'crate',
  },
  {
    text: 'A farmer kicks a wooden crate.',
    present: ['farmer', 'crate'],
    actor: 'farmer',
    action: 'kick',
    target: 'crate',
  },
  {
    text: 'A farmer kicks a wooden crate far.',
    present: ['farmer', 'crate'],
    actor: 'farmer',
    action: 'kick',
    target: 'crate',
    distance: 3,
  },
  {
    text: 'A farmer throws an apple high.',
    present: ['farmer', 'apple'],
    actor: 'farmer',
    action: 'throw',
    target: 'apple',
    height: 'high',
  },
  {
    text: 'A farmer pushes a wooden crate to the left.',
    present: ['farmer', 'crate'],
    actor: 'farmer',
    action: 'push',
    target: 'crate',
    bearing: 'left',
  },
  {
    text: 'A farmer kicks a wooden crate toward a wooden chair.',
    present: ['farmer', 'crate', 'wooden_chair'],
    actor: 'farmer',
    action: 'kick',
    target: 'crate',
    destination: 'wooden_chair',
  },
  {
    text: 'A farmer waters a snake plant.',
    present: ['farmer', 'snake_plant'],
    actor: 'farmer',
    action: 'use',
    target: 'snake_plant',
    tool: 'watering_can',
    hold: 'upright',
    motion: 'water_plants',
  },
  {
    text: 'A farmer gives an apple to a witch.',
    present: ['farmer', 'apple', 'witch'],
    actor: 'farmer',
    action: 'give',
    target: 'apple',
    destination: 'witch',
  },
  {
    text: 'A farmer hugs a woman.',
    present: ['farmer', 'casual_woman'],
    actor: 'farmer',
    action: 'hug',
    target: 'casual_woman',
  },
  {
    text: 'A farmer opens a wooden crate.',
    present: ['farmer', 'crate'],
    actor: 'farmer',
    action: 'open',
    target: 'crate',
  },
  {
    text: 'A farmer punches a witch.',
    present: ['farmer', 'witch'],
    actor: 'farmer',
    action: 'punch',
    target: 'witch',
  },
];

const choice = value => ({ type: 'choice', choice: value, probabilities: { [value]: 1 } });

// Jev's answers for a sentence above, or null for any other text.
export function answersFor(text) {
  const fixture = INTERACTIONS.find(item => item.text === text);
  if (!fixture) return null;
  const answers = {};
  for (const id of fixture.present) answers[id + '.present'] = { type: 'noul', noul: 1 };
  answers[fixture.actor + '.work'] = choice(fixture.action);
  answers[fixture.actor + '.work_target'] = choice(fixture.target);
  if (fixture.tool) answers[fixture.actor + '.work_tool'] = choice(fixture.tool);
  if (fixture.hold) answers[fixture.actor + '.work_hold'] = choice(fixture.hold);
  if (fixture.motion) answers[fixture.actor + '.work_motion'] = choice(fixture.motion);
  if (fixture.support) answers[fixture.actor + '.work_support'] = choice(fixture.support);
  if (fixture.destination) answers[fixture.actor + '.work_destination'] = choice(fixture.destination);
  if (Number.isFinite(fixture.distance))
    answers[fixture.actor + '.work_distance'] = { type: 'score', score: fixture.distance };
  if (fixture.height) answers[fixture.actor + '.work_height'] = choice(fixture.height);
  if (fixture.bearing) answers[fixture.actor + '.work_bearing'] = choice(fixture.bearing);
  return answers;
}
