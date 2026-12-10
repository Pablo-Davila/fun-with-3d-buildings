import test from 'node:test';
import assert from 'node:assert/strict';
import { bindCharacterRoles } from '../shared/character-identity.js';
import { continueScene } from '../client/app/sentence-loop.js';
test('a returning name uses its original model even after leaving the cast', () => {
  const result = bindCharacterRoles({ princess: 'anna', ice_queen: 'elsa' }, ['noblewoman', 'farmer'], {
    'noblewoman.character': { choice: 'anna' },
    'farmer.character': { choice: 'farmer' },
  });
  assert.deepEqual(result.aliases, { noblewoman: 'princess' });
  assert.equal(result.roles.princess, 'anna');
  assert.equal(result.roles.farmer, 'farmer');
  const scene = continueScene(
    { subjects: [{ id: 'noblewoman' }, { id: 'farmer' }] },
    { subjects: [{ id: 'princess' }, { id: 'farmer' }] },
    {},
    { aliases: result.aliases },
  );
  assert.deepEqual(
    scene.subjects.map(p => p.id),
    ['farmer', 'princess'],
  );
});
test('two named people stay distinct, while duplicate stand-ins do not occupy extra seats', () => {
  const result = bindCharacterRoles({ princess: 'anna', ice_queen: 'elsa' }, ['princess', 'noblewoman', 'ice_queen'], {
    'princess.character': { choice: 'anna' },
    'noblewoman.character': { choice: 'anna' },
    'ice_queen.character': { choice: 'elsa' },
  });
  assert.deepEqual(result.aliases, { noblewoman: 'princess' });
  assert.deepEqual(result.roles, { princess: 'anna', ice_queen: 'elsa' });
});

test('a carrier mistakenly named after its rider cannot alias into that rider', () => {
  const result = bindCharacterRoles({ princess: 'anna', farmer: 'farmer' }, ['horse', 'lumberjack'], {
    'horse.character': { choice: 'anna' },
    'lumberjack.character': { choice: 'farmer' },
  });
  assert.deepEqual(result.aliases, { lumberjack: 'farmer' });
  assert.equal(result.roles.horse, undefined);
  assert.equal(result.roles.princess, 'anna');
});
