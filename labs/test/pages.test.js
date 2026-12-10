import test from 'node:test';
import assert from 'node:assert/strict';
import { byId, settings } from '../../shared/catalog/index.js';
import { STORIES } from '../specs/pages.js';
import { gradePage } from '../specs/page-grade.js';

test('every page expects things the catalog has', () => {
  const places = new Set(settings.map(s => s.id)),
    pages = STORIES.flat();
  assert.ok(pages.length >= 30);
  assert.equal(new Set(pages.map(p => p.text)).size, pages.length);
  for (const p of pages) {
    const models = [
      ...Object.keys(p.cast ?? {}).flatMap(ids => ids.split('|')),
      ...(p.not ?? []),
      ...(p.does ? [p.does[0], p.does[2], p.does[3]].filter(Boolean) : []),
      ...Object.entries(p.holds ?? {}).flat(),
    ];
    for (const id of models) assert.ok(byId.has(id), id);
    for (const id of p.place ?? []) assert.ok(places.has(id), id);
  }
});

test('a page is graded by its cast, place, light, weather, action and what is held', () => {
  const plan = {
      setting: 'taiga',
      subjects: [
        { id: 'girl', count: 1 },
        { id: 'apple', count: 5 },
      ],
      lighting: { sky: { light: 0.2, dark: 0.8 } },
      precipitation: { rain: 0, snow: 0.6, hail: 0, lightning: 1 },
    },
    work = { status: 'ready', intent: { actorId: 'girl', action: 'pick_up', targetId: 'apple' } },
    drawn = { steps: [{ sentence: 'x', work }], plan, holding: { apple: 'girl' }, error: null },
    right = {
      cast: { 'girl|boy': 1, apple: [4, 6] },
      not: ['wolf'],
      place: ['taiga'],
      sky: ['dark'],
      weather: ['snow'],
      does: ['girl', ['pick_up'], 'apple'],
      holds: { apple: 'girl' },
    };
  assert.ok(gradePage(right, drawn).every(c => c.pass));
  for (const wrong of [
    { cast: { apple: 4 } },
    { cast: { wolf: 1 } },
    { not: ['girl'] },
    { place: ['coast'] },
    { sky: ['light'] },
    { weather: ['rain'] },
    { dry: true },
    { does: ['girl', ['give'], 'apple'] },
    { holds: { apple: 'wolf' } },
  ])
    assert.equal(gradePage(wrong, drawn).filter(c => !c.pass).length, 1, JSON.stringify(wrong));
  const stopped = { ...drawn, steps: [{ sentence: 'x', work: { status: 'blocked', reason: 'no' } }] };
  assert.equal(gradePage({}, stopped)[0].pass, false);
});
