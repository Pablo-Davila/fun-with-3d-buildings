# Six-page Pencil rehearsal and handoff

This branch integrates upstream `b60b688`, including its latest book pager, Pencil rendering and Anna/Elsa/snowman assets. All six pages below were exercised in the in-app browser on port 4181. The final accepted versions completed 32 expanded steps. There were retries and a page-five wording correction: this is not a claim of uninterrupted first-attempt success or polished animation.

## Try the story

Start the backend with existing credentials configured:

```sh
PORT=4181 node server/index.js
```

Open `http://127.0.0.1:4181/`, select Pencil and enter one page at a time. Wait for “N steps played” before saving the page and entering the next one. Use **New scene** for page 5, since another character group in the same forest can otherwise be interpreted as a continuation.

1. Anna, a princess, sits on a chair in the city. She stands up, walks to an apple and picks it up.
2. Elsa, the ice queen, sits beside a campfire in snowy mountains. Anna gives her the apple, and Elsa throws it and kicks Anna.
3. Elsa runs to a sailboat on the beach and climbs aboard. She sails out to sea through a stormy night.
4. Elsa runs into a forest during a huge snowstorm. She casts a spell and makes a snowman.
5. A farmer chops an oak tree beside Anna in the snowy forest. They stop, mount a horse, and ride away.
6. Anna dismounts and walks to Elsa on the beach at sunset, and they hug. Flower petals drift around them and fireflies glow.

## Observations

| Page | Steps | Total including requests | Observed behavior and limits |
|---|---:|---:|---|
| 1 | 4 | 20.8 s | Sit → stand → approach → pickup. Saved playback visibly runs all four scenes. Standing/pickup transitions remain stylized; feet may briefly overlap the chair. |
| 2 | 7 | 29.7 s | Seated Elsa → approach with apple → handoff → stand → throw → approach → finite kick. Campfire approach stall fixed; small contact/prop details remain subtle in Pencil. |
| 3 | 3 | 18.3 s | Approach → board → sail. Elsa stays at the stern; boat reports both onWater and onSea. Waves can obscure the hull. |
| 4 | 5 | 34.1 s | Dismount → forest movement/weather → spell → snowman appears. Final cast is Elsa and snowman, with no carrier attachment. Creation is a staged reveal. |
| 5 | 7 | 34.4 s | New scene excludes Elsa/snowman. Chop → stop → approach/mount each rider → shared ride. Bounded detours avoid stationary catalog obstacles. Expander omitted axe release, so farmer retains it. |
| 6 | 6 | 46.7 s | Dismount → beach walk → approach → hug → petals → fireflies. Fitted hug completes, faces the pair toward each other and stays held through effects. Framing remains distant and the pose is stylized. |

Expansion latency in these accepted versions was **3.8–5.2 s**, before sequential Jev interpretation and playback. The expander is one non-streaming request per accepted revision. These six development measurements are not latency guarantees.

An earlier page-five variant (“Elsewhere … Anna approaches him …”) finished six steps but omitted the chopping action entirely. The corrected wording above preserves chopping but still omits putting down the axe. These are language-coverage failures, not executor successes. Earlier final-page attempts also cast a wasp as a firefly proxy. Do not use step completion as the only quality metric.

## Implementation

- LLM expansion precedes sequential Jev calls; each action finishes before the next one is interpreted. Achieved holding, sitting and support facts accompany the next request.
- Durable character bindings prevent Anna or Elsa from changing models and reject aliases across people/animals. A horse cannot become the character named by its rider.
- Unrelated objects retain layout, camera angle and effects. Location cuts and the explicit New scene control replace old cast; old props are still queried for retention even when the new cast starts empty.
- Correcting a page restores its pre-page facts. Saved timeline arrays no longer collide with the legacy boolean planning flag; opening a saved page retains intermediary beats.
- Boat boarding and two horse seats use measured attachment points with mount/dismount interpolation. Existing legacy “on horse” placement remains compatible.
- Ground navigation detours around stationary catalog footprints and approaches a clear stopping point beside a target. It handles an initial overlap and approaches visible contact rigs instead of drifting hidden catalog copies. Fitted contacts, boats and passengers are excluded. This is not rigid-body physics or a general dynamic crowd solver.
- Finite hug/kick/throw actions stop at completion. Completed hugs persist through unrelated atmosphere beats and in saved plans.
- Horizontal page cards replace stacked history. The latest upstream 3D book-turn effect is retained. Record captures the scene with readable captions, without desktop access or microphone audio.

## Validation and evidence

Run the offline suite and production build:

```sh
node --test --test-concurrency=1 test/*.test.js
npm run build
```

The final run passed **300 tests**, with zero failures or skips; the production build and `git diff --check` passed. Tests cover real animation assets, handoff/throw ownership, finite hug retention, legacy and explicit passenger mounting, moving/turning boat attachment, corrections, scene cuts, target binding, object continuity, patch readiness and navigation clearance. They do not certify arbitrary story semantics, visual realism or universal collision avoidance.

`eval/frozen-pencil-observations.json` records accepted timings, limitations and the earlier rehearsal. `eval/frozen-story.json` contains original, alternative and short story inputs. Historical language/adapter traces live losslessly compressed under `eval/traces/`; `node scripts/story-rehearsal-summary.js` reads them. Their old failures remain diagnostic evidence, not current visual passes. `node scripts/story-rehearsal.js --short` invokes the real providers and asset adapters; it does not render or replace a browser check.

The unedited 6:06 recording captures page-one saved replay, live pages two through six, book turns, waiting and the page-five correction. It records the rendered scene and captions, not the browser controls or desktop. The capture is delivered separately and ignored by git.
