import { INTERACTION_PROFILES } from '../../shared/interaction-profiles.js';

// The /api/scene request for one step of a page, and the catalog models a fitted interaction draws itself.

export function storySceneBody(next, previous) {
  return {
    page: next.text,
    story: next.story,
    active: [...previous.active],
    setting: previous.setting,
    built: previous.build != null,
    work: true,
    roles: previous.roles ?? {},
    counts: previous.counts ?? {},
  };
}

// Whether a step's work is done by or to so many of a group, not all of it (groups.js).
export const singlesOut = work => work?.status === 'ready' || work?.intent?.action === 'put_down';

// The catalog models a fitted interaction draws itself, so the stage hides its own copies.
export function workParticipants(intent) {
  if (!intent) return [];
  if (intent.profile === 'world') return [intent.targetId];
  const ids = [intent.actorId];
  if (!INTERACTION_PROFILES[intent.profile]?.apart) ids.push(intent.targetId);
  if (intent.pedestal) ids.push(intent.pedestal);
  if (intent.tool) ids.push(intent.tool);
  // A carry or give draws its own copy of where the object goes; a kick, push or throw uses the one in the
  // scene.
  if ((intent.profile === 'carry' || intent.profile === 'give') && intent.destination) ids.push(intent.destination);
  for (const companion of intent.companions ?? []) ids.push(companion.actorId);
  return [...new Set(ids.filter(Boolean))];
}
