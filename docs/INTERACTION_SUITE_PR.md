# Add interaction profiles, live planner and scene sequence evaluation

Objects can play suitable animations while remaining too far apart to interact.
Add reproducible geometric placement comparisons and a broader interaction test
catalogue so contact quality, missing behaviour and missing evidence are visible.

## Changes

- Grounded approach/follow support using existing models and clips, with real-asset movement and interpretation tests. The commits separate movement support, the evaluation suite, and concrete profile experiments.
- Continuity for established movement interactions in the main demo: unrelated additions/removals preserve both participants' layout positions and existing travel-loop lengths. Explicit target side/depth changes, rebinding and cancellation release the relevant layout anchors. The same layout function runs in the browser and real-asset regression tests.
- A synchronized three-view chopping lab comparing default spacing, one reused authored oak work point, and geometry + animation fit across 21 stress situations.
- A test catalogue of 32 interactions across eight families, expanded to 436 cases with asset/rig substitutions, transforms, scale/start-state changes, instance distractors, cancellation, removal and negative cases.
- Offline audits of the 35 required local model assets, decoded motion tracks and named movable parts. Static cabinet tracks are flagged separately from usable motion.
- A browser inspector showing roles, ordered steps, expected outcomes, asset/pose/controller gaps, acceptance criteria and measured component results. JSON/CSV exports and generated results are included; generated files are marked in `.gitattributes`.
- Documentation of the action-specific impact heuristic and proposed live-story orchestration. These proposals are explicitly distinguished from implemented runtime capabilities.
- A separate strike/grasp/ground-supported seating profile lab with 17 concrete fixtures and 34 method executions. It measures contact phases, attachment mechanics and support proxies; it does not claim live-story orchestration.
- An opt-in live Jev planner prototype for one current interaction: typed semantic roles, local contact tools, fit validation and stateful playback. Its questions reuse the current request pipeline; normal scene requests are unchanged. Stale requests/loads are ignored, repeated plans do not restart playback, and a held prop cannot be silently discarded by switching profiles.
- Shared asset-state capability metadata for forms, native toggles and tree posture. A procedural tree adapter tips the existing mesh away from the character, stops an existing axe swing and preserves the fallen result. A labelled offline preview exercises it without Jev calls; general object/relationship graph execution remains a documented design.
- A scene-level evaluation inspector with 28 scenes, 17 sequential scenes and 48 story beats. Authored participant fields, instance IDs, interaction roles, semantic parameters, execution contracts and expected outcomes are inspectable and downloadable. The offline evaluator uses the same asset preparer and agent controller as the browser. Optional Jev field checks send only growing text and prior observed IDs, with gold comparison after the response.

## Results and scope

Eight applicable chopping component cases execute all three placement methods:
default passes 0/8, the reused manual point 2/8, and geometry + animation fit 7/8.
The combined character/tree/scale/transform case retains a failed fit result:
approximately 7.53 cm cycle tip penetration despite an effectively zero strike gap.
An actual-asset regression test reproduces the failure. The original contact-lab
stress run remains separate: fit passes its 20 feasible positives and rejects its
all-blocked negative.

In the separate profile experiment, fitted strike passes 1/2 positive fixtures,
grasp 4/6, and ground-supported seating 2/6; default spacing passes none. The three
expected negatives are declined without altering the target. The ground apple
misses the palm by about 24.9 cm; the stool exposes a ground-support mismatch.
The stool's footrest is not evaluated. Profile results are not added to the
436-case full-suite coverage count because they use separate fixtures and proxy checks.

The remaining 428 full-suite component cases are unsupported by the chopping
fitter. No complete full-suite interaction is scored. Unsupported, unmeasured,
failed and passed outcomes stay distinct. Zero fitted gap is expected by
construction; impact timing, full tool-volume collision, off-hand grip, approach
paths, independent contact annotations and visual quality need further evaluation.
The visible case splits are development/validation groups, not a held-out benchmark.

The new scene run executes 33 beats: 31 pass their component checks and two fail.
The passing checks include two expected geometric safety blocks and one invalid-action
rejection; those are not achieved story actions. Fifteen other beats remain
unsupported. The retained failures expose fall replay when changing a fallen
tree's form and a tree remaining rendered after removal. Offline gold inputs
measure neither Jev language accuracy nor complete scene success.

## Validation

- `npm test`: 178 tests pass, including real geometry/rig/motion tests, typed asset-state metadata, four real tree posture tests, chop-to-fall persistence, scene sequence execution, semantic grading, stale live-result handling and the known penetration/continuity/removal failures. Five main-demo layout tests cover completed/in-progress approaches, background arrival/removal, delayed loading, explicit relocation, probability drift, rebinding/cancellation and moving-target path continuity.
- `npm run scenes:evaluate`: 48 beats, 33 controller executions, 31 pass checks, two retained failures and 15 unsupported; no Jev calls.
- `npm run interactions:audit`: all required model/motion references found; static tracks remain explicit.
- `npm run interactions:evaluate`: 24 method executions over eight component cases, zero execution errors.
- `npm run contact:probe -- --write`: 63 method executions over the 21 original contact situations.
- `npm run profiles:probe`: 34 method executions over 17 fixtures; zero execution errors.
- `git diff --check`: passes.
- Browser checks: result table, combined failure, family/variation filtering, unsupported statuses and empty search; no console errors in the updated inspector.
- Live planner browser startup: detects the older backend and disables requests until restart; no console errors. The Jev request path is tested with mocked answers and execution with actual assets. Real live Jev planning still needs a restarted backend and is not yet validated.
- Browser tree-state preview: the offline fixture completes the fall and remains down, with no console errors. Real Jev object-state selection still requires a restarted version-2 backend.
- Browser scene inspector: checked the timeline, expected versus observed fields, continuity failure, unsupported fridge sequence and backend-version guard; no console errors. Real Jev evaluation remains unmeasured until the running server is restarted.
- Browser main-demo regression: used actual Jev responses for “A fox walks up to a horse and stops beside it”, then appended “An oak tree is in the background.” The animals remain together and the tree appears behind them; no console errors. Camera framing and setting can still change independently.

No new dependencies or asset downloads are required. The evaluations run offline
without Jev API calls.

The optional live planner uses Jev calls while typing. Restart with `npm run dev` to load
its new opt-in question definitions, then open `/client/scene/agent-lab.html`.

## Review and reproduce

Run `npm start`, then open `/client/scene/contact-lab.html` or
`/client/scene/interaction-suite.html` or `/client/scene/profile-lab.html` or
`/client/scene/scene-eval.html`. Review the hand-written definitions,
fitter, evaluator and tests first; generated JSON/CSV/browser data can be
regenerated with the audit and evaluation commands above.
