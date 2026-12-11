import { byId } from './catalog/index.js';
// Timeline data is a result of interpreting a revision, never part of its identity.
export const sameStoryRevision = (a, b) =>
  Boolean(
    a &&
    b &&
    a.text === b.text &&
    a.index === b.index &&
    a.generation === b.generation &&
    Boolean(a.newScene) === Boolean(b.newScene),
  );
// What completed actions have established (who holds, sits on or stands on what), rather than what the text
// implies. An item's first holder may be unknown.
export function createSequenceState() {
  const items = new Map(),
    seated = new Map(),
    completed = [];
  return {
    establishHolding(scene, answers, work) {
      if (work?.status !== 'none') return;
      if (work.uses?.tool) items.set(work.uses.tool, { holder: work.uses.actorId });
      const present = new Set(scene.subjects.map(p => p.id));
      for (const p of scene.subjects) {
        const id = answers[p.id + '.holding']?.choice;
        if (!id || id === 'none' || id === work.uses?.tool || !present.has(id)) continue;
        const known = items.get(id);
        if (known?.holder && known.holder !== p.id)
          throw Error(`${id} is held by ${known.holder}; it must be given to ${p.id} first.`);
        items.set(id, { holder: p.id });
      }
    },
    // Someone who takes up a tool puts down what else they hold: returns those objects.
    free(work) {
      const { tool, actorId } = work?.uses ?? (work?.status === 'ready' ? work.intent : {});
      if (!tool) return [];
      const others = [...items].filter(([id, { holder }]) => holder === actorId && id !== tool).map(([id]) => id);
      for (const id of others) items.delete(id);
      return others;
    },
    validate(work) {
      if (work?.status !== 'ready') return;
      const { profile, actorId, targetId } = work.intent,
        item = items.get(targetId);
      if (!['grasp', 'carry', 'give', 'throw'].includes(profile) || !item) return;
      if (item.holder && item.holder !== actorId)
        throw Error(`${targetId} is held by ${item.holder}; it must be given to ${actorId} first.`);
      if (['give', 'throw'].includes(profile) && !item.holder)
        throw Error(`${actorId} must pick up ${targetId} before ${work.intent.action}.`);
    },
    complete(work, sentence, scene) {
      if (sentence && ['ready', 'control', 'none'].includes(work?.status)) completed.push(sentence);
      for (const p of scene?.subjects ?? []) if ((p.clips?.sit_ground ?? 0) > 0.5) seated.set(p.id, 'ground');
      const i = work?.intent;
      if (!i) return;
      if (work.status === 'control') {
        for (const id of i.actors ?? [i.actorId]) {
          seated.delete(id);
          if (['mount', 'ride'].includes(i.action)) {
            items.set(id, { holder: null, support: i.targetId });
            if (byId.get(i.targetId)?.passengers?.pose === 'straddle') seated.set(id, i.targetId);
          }
          if (i.action === 'dismount') items.delete(id);
          if (i.action === 'put_down') items.delete(i.targetId);
        }
        return;
      }
      if (work.status !== 'ready' || i.profile === 'world') return;
      if (i.profile === 'support') seated.set(i.actorId, i.targetId);
      else if (i.actorId) seated.delete(i.actorId);
      if (i.tool && scene?.subjects.some(p => p.id === i.tool)) items.set(i.tool, { holder: i.actorId });
      if (i.profile === 'grasp') items.set(i.targetId, { holder: i.actorId });
      if (i.profile === 'carry')
        items.set(i.targetId, i.destination ? { holder: null, support: i.destination } : { holder: i.actorId });
      if (i.profile === 'give') items.set(i.targetId, { holder: i.destination ?? null });
      if (i.profile === 'throw') items.set(i.targetId, { holder: null });
    },
    restore(world = {}, history = []) {
      items.clear();
      seated.clear();
      completed.length = 0;
      for (const [id, holder] of Object.entries(world.holding ?? {})) items.set(id, { holder });
      for (const [id, support] of Object.entries(world.supported ?? {})) items.set(id, { holder: null, support });
      for (const [id, support] of Object.entries(world.seated ?? {})) seated.set(id, support);
      completed.push(...history);
    },
    get holding() {
      return Object.fromEntries([...items].filter(([, i]) => i.holder).map(([id, i]) => [id, i.holder]));
    },
    get completed() {
      return completed.slice(-48);
    },
    snapshot(plan) {
      return {
        setting: plan?.setting ?? null,
        present: (plan?.subjects ?? []).map(s => s.id),
        holding: this.holding,
        seated: Object.fromEntries(seated),
        supported: Object.fromEntries([...items].filter(([, i]) => i.support).map(([id, i]) => [id, i.support])),
      };
    },
    clear() {
      items.clear();
      seated.clear();
      completed.length = 0;
    },
  };
}

// The words of a text, as the browser's word segmenter finds them: punctuation and spacing are not words.
const WORDS = new Intl.Segmenter('en', { granularity: 'word' });
const words = text => [...WORDS.segment(text)].filter(part => part.isWordLike).map(part => part.segment);
// Whether `after` goes on from `before`: it starts with all of its words.
export function extendsSource(before, after) {
  const a = words(before),
    b = words(after);
  return a.length > 0 && a.length <= b.length && a.every((word, i) => word === b[i]);
}

// The text of `after` from its first word past those of `before`, which it goes on from: the words just written.
export function addedText(before, after) {
  let skip = words(before).length;
  if (!skip) return after.trim();
  for (const part of WORDS.segment(after)) if (part.isWordLike && skip-- === 0) return after.slice(part.index).trim();
  return '';
}

// Which steps of a page have played in this session. A correction starts the page afresh.
export function createPageProgress() {
  const pages = new Map();
  return {
    // `added`: the text has words its steps were not yet made from. `since`: steps played after `source`, by a run cut
    // short. A correction (words whose steps have played, changed rather than added to) starts the page afresh;
    // words only tried, which played nothing (a draft that broke off), are not held against the next text. What a
    // correction undoes stays on stage until a step of the page plays, so until then every run starts from the
    // page's start (`restore`), even when the run that found the correction was cut short.
    begin(index, text, checkpoint) {
      let page = pages.get(index);
      const revised = Boolean(
        page && ((page.played && !extendsSource(page.played, text)) || page.sceneBreak !== checkpoint?.sceneBreak),
      );
      const baseline = page?.checkpoint ?? checkpoint;
      if (!page || revised) {
        page = {
          request: text,
          played: '',
          source: '',
          completed: [],
          settled: 0,
          checkpoint: baseline,
          sceneBreak: checkpoint?.sceneBreak,
          undoing: revised,
        };
        pages.set(index, page);
      }
      page.request = text;
      return {
        restore: page.undoing ? baseline : null,
        added: words(text).length > words(page.source).length,
        source: page.source,
        since: page.completed.slice(page.settled),
        completed: [...page.completed],
      };
    },
    complete(index, sentence) {
      const page = pages.get(index);
      page.completed.push(sentence);
      page.played = page.request;
      page.undoing = false;
    },
    finish(index, text) {
      const page = pages.get(index);
      Object.assign(page, { source: text, played: text, settled: page.completed.length });
    },
    clear() {
      pages.clear();
    },
  };
}
