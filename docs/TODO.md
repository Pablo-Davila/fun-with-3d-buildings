# To do

## Bugs

Seen on 2026-12-09; all happen on the code from before the cleanup too.

- **A bench can be filmed from behind.** "A girl sits on a bench in a park and then waves at a dog.": the first view shows the girl's back. May share a cause with "Going back to a page can film it from behind" below.
- **Plant shaders don't compile ahead (for Pablo).** `precompile` in `place.js` fails for the threejs-trees materials (bark, leaves, rock): "Async render pipeline creation failed … Color target has no corresponding fragment stage output" for `targets[1]`, the scene pass's `emissive` output. The plants still draw; only the first-frame saving is lost.
- **Walking up to someone in a fitted interaction may aim at the wrong spot.** `updateInteractions` (`movement.js`) asks for `positionOf`, the position the reader sees, but the stage never passes it, so it uses the hidden model's position. Found by reading the code, not seen on a page.
- **Going back to a page can film it from behind.** Draw "A fox walks up to a horse in a meadow.", add "At night, it starts to snow.", then show page 1 again: the camera stands in front of the fox, behind the horse, which turns see-through. Likely cause: the camera faces the main subject's front, and by then the fox has already turned to the horse.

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
- **Held objects.** Some float slightly off the hand (watering can) or pass through the legs (the princess's books, the witch's broom). Let the palm meet the object's real surface, and keep held objects clear of the legs.
- **Wristwatch.** It has separate hands; give it a `clock` entry like the wall clock's.
- **Campfire friends.** "Three friends sit around a campfire" casts the friends weakly and seats them in a cluster, not around the fire.
- **Frame rate.** Outdoors, terrain and water cost the most; a snowy forest runs at about 6 fps. Each impostor bake draws its 64 views in one go, and shadow shaders aren't compiled ahead.

## Computer vision ideas

- **Camera from renders.** Render a few candidate views offscreen and score each by how much of the main subject shows (ID mask), cropping and occlusion. Keep Jev's choice when the scores are close.
- **Text–image match.** Use CLIP similarity between page text and render to pick between candidate scenes.
- **Evaluation set.** About 30 pages with expected outcomes, scored by CLIP and yes/no VQA checks ("is there a fox?") before and after each change.
- **Missing assets.** Use image-to-3D (e.g. TripoSR) for things the catalog lacks.
- **Tried and removed:** automatic exposure (2026-12-04): it lifted dark scenes too much.
