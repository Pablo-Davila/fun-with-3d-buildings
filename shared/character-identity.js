import { byId } from './catalog/index.js';
// Keeps the first model given a character's name bound to it for the whole story, even while they are away.
export function bindCharacterRoles(known, ids, answers) {
  const roles = { ...known },
    byName = new Map(Object.entries(known ?? {}).map(([id, name]) => [name, id])),
    aliases = {};
  for (const id of ids) {
    const name = answers[id + '.character']?.choice;
    if (!name || name === 'none') continue;
    const bound = byName.get(name);
    if (bound && bound !== id) {
      // A model naming a rider must not collapse the horse into that person.
      const kind = value => byId.get(value)?.category.split('/')[0];
      if (kind(bound) !== kind(id)) continue;
      aliases[id] = bound;
    } else {
      roles[id] = name;
      byName.set(name, id);
    }
  }
  return { roles, aliases };
}
