# To do

## Bugs

Seen on 2026-12-09.

- **Plant shaders don't compile ahead (for Pablo).** `precompile` in `place.js` fails for the threejs-trees materials (bark, leaves, rock): "Async render pipeline creation failed … Color target has no corresponding fragment stage output" for `targets[1]`, the scene pass's `emissive` output. The plants still draw; only the first-frame saving is lost.
- **Actors jump to what they act on.** In most contact actions (pick up, open, hug) the actor appears at the target instead of walking there. Only give walks, with code of its own (`addGive` in `profile-fit.js`), and `boundsOf` in `mounted-work.js` has a special case for it. One shared walk before every action would replace both.

## Langfuse: one trace per page

Today each API request is its own trace (with its Jev and LLM calls inside). Goal: one trace per drawn page, from start to finish:

1. Page text
2. Expansion into steps
3. For each step: its Jev calls, its plan (cast, place, action, actor, target, status), how it played (duration, fit, held objects)
4. The end: done, failed or cancelled

Prototyped, then set aside during the cleanup:

- The browser picks a trace id per page and sends it with every request (`X-Trace` header).
- The server attaches its spans to that id (`parentSpanContext`).
- The browser posts each step's plan and result to a small `/api/trace` route.
- A story's id is the Langfuse session.

## Examples

The start screen has no examples. To add some, choose demo pages, record each one's real Jev output once (its steps, and every answer for each step), and replay that recording, so an example looks exactly as Jev drew it and works without a key.

## Unused catalog features

No asset uses `toggle`, `colors`, `glass`, `single`, `paint`, `crop` or `keep` (`shared/catalog/index.js`). Review each, then keep or delete it. `toggle` (a model's own open animation) may help with doors and drawers (below).

## Art style: replace the blocky low-poly models

Target: medium-detail stylized models, like Quaternius's [Ultimate Stylized Nature](https://poly.pizza/bundle/Ultimate-Stylized-Nature-Pack-zyIyYd9yGr). Every replacement must meet [ADDING-ASSETS.md](ADDING-ASSETS.md). Keep the id when the meaning is the same (saved stories refer to ids), and retune `describe` with `npm run probe`.

- **Done:** trees, flowers, fern.
- **Still old:** `cactus`, the houseplants, and the Kenney vehicles and objects (not reviewed yet).
- **People and animals:** no free, redistributable, medium-detail animated set found yet. Paid packs usually forbid publishing the files.

## Doors and drawers that open

The refrigerator, bookcase and desk have separate door and drawer parts that nothing moves. One generic mechanism:

1. **Find joints offline** in `npm run assets`: each part's type (hinge or slide), axis, pivot and range, saved next to the asset. Start with geometry rules; an articulation model (e.g. Articulate-Anything) can replace them later.
2. **Move parts at runtime** by a 0–1 value.
3. **Ask Jev** one question per part of an on-stage subject: "Is the refrigerator's left door open?"

It covers opening and closing only, and needs parts that are separate in the file.

## Smaller items

- **Clean up the README.**
- **Seated arms bob too fast.** The library's sitting idles breathe every 1.3–1.7 s; add a per-clip playback rate in `actions.js`.
- **Wristwatch.** It has separate hands; give it a `clock` entry like the wall clock's.
- **Campfire friends.** "Three friends sit around a campfire" casts the friends weakly and seats them in a cluster, not around the fire.
- **Frame rate.** Outdoors, terrain and water cost the most; a snowy forest runs at about 6 fps. Each impostor bake draws its 64 views in one go, and shadow shaders aren't compiled ahead.

## Computer vision ideas

- **Text–image match.** Use CLIP similarity between page text and render to pick between candidate scenes.
- **Evaluation set.** About 30 pages with expected outcomes, scored by CLIP and yes/no VQA checks ("is there a fox?") before and after each change.
- **Missing assets.** Use image-to-3D (e.g. TripoSR) for things the catalog lacks.
- **Tried and removed:** automatic exposure (2026-12-04): it lifted dark scenes too much.
