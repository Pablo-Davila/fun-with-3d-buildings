# Scene and sequence evaluation

Open `/client/scene/scene-eval.html` on the existing demo server. This inspector
adds scene-level contracts to the earlier 436-case interaction catalogue and
18 concrete contact-profile fixtures. These are separate evaluations with
different denominators.

There are **28 scenes, 17 sequential scenes, and 48 story beats**. They include
chop → fall → persist, revision of a fall, seasonal changes, different rigs and
sizes, pace changes, cancellation, stale replies, pickup and ownership,
ground-supported sitting, unreachable/invalid requests, simultaneous actors,
two instances of one asset, a bird on a falling tree, pickup → carry → place,
open → insert → close, handover, shared carrying, sit → stand, removal,
approach → follow, and paired hugging.

## What each case specifies

| Layer | Authored fields | Who should supply or use them |
| --- | --- | --- |
| Participant | Stable instance ID, asset ID, scale, form, posture, open state, pose where relevant | Jev selects supported semantic fields; the scene manager must preserve identity |
| Interaction | Type, role bindings, optional tool/support/destination/receiver/partner | Jev binds story participants to a registered interaction |
| Semantic parameters | Pace, hand, repeat policy, support policy, distance, duration, dependency response | Jev selects declared choices; unsupported values must be reported |
| Execution contract | Profile, animation, contact anchors, phase rule, adjustable axes, error thresholds, required controller | Local asset and geometry tools resolve these; Jev does not invent transforms |
| Expected outcome | Object fields, ownership/support/container relations, rendered participants, completion or safe rejection, persistence | Evaluator compares these with observed execution |

`shared/scene-cases.js` contains the hand-written cases and 16 interaction
contracts. Object defaults plus a beat's field overrides define that beat's
desired snapshot. Omitted active lists mean all declared objects are active;
explicit lists model arrivals/removals. Prior beat overrides are not implicitly
carried into a later snapshot. Persistent state is stated explicitly.
Each beat also declares checks and any missing capabilities. A future relation
check stays **unmeasured** when there is no controller to produce that relation.

For example, `chop-fall-persist` binds `person → farmer`, `tree → oak_tree`,
and `axe → axe`. First, `chop` binds actor, target and tool. Its execution
contract selects a forward downswing contact sample, fits root X/Z/yaw, and
checks a 5 cm gap and 3 cm cycle tip-depth limit. Next, the desired tree posture
becomes `fallen`: the controller reuses the same rig, stops the swing, and tips
the tree. The final descriptive update must keep it down with one preparation.

## What runs now

`npm run scenes:evaluate` uses authored gold fields, `compileWorkPlan`, the
actual `createStoryAgent` controller, and the **same `prepareWork` adapter**
as the browser lab. It loads real local meshes, bones and clips, without
textures. It advances time deterministically and observes fitted rigs, poses,
attachment state, posture, preparation counts and playback rate.

| Offline result | Beats |
| --- | ---: |
| Executed through the current controller | 33 |
| Pass their declared checks | 25 |
| Fail their declared checks | 8 |
| Unsupported, not executed | 15 |

The 25 passing checks include two expected geometric safety rejections and
one invalid-action rejection. Those three do **not** achieve the requested
action. The remaining 22 pass their authored component goals, including
negative-action and persistence goals. These are beat counts, not full-scene
success rates.

Eight failed beats are retained:

- Six pickup beats fail because the replacement normal-size crate is outside
  the fixed clip's reachable contact band. These remain failed story goals;
  blocking the fit does not count as achieving a pickup. The separate profile
  lab includes a reachable coffee-table pickup.

- Changing a fallen oak to its leafless form creates a fresh upright rig and
  replays the fall. The final posture is correct; continuity is wrong.
- Removing the oak from the desired participants cancels work but leaves the
  previous tree rendered. A persistent scene manager must reconcile removal.

Fifteen beats require controllers or integration that the agent lab lacks.
Examples include cross-action carrying/release, paired contact, container
relations, support dependencies, concurrent actions and duplicate asset
instances. Approach/follow exist in the main demo, but are not integrated into
this lab's one-interaction executor. The replacement fridge is static and has no validated door-motion binding.
Human opening with handle tracking is not implemented. These are explicit
scope boundaries, not successful executions.

## Jev interpretation is a separate test

The offline run measures **zero real Jev interpretations and zero complete
scene executions**. It cannot establish language accuracy or generalisation.

The inspector's optional live button checks one selected scene. For each beat,
`shared/scene-live-evaluation.js` sends only growing story text, prior observed
asset IDs and `work: true` to `/api/scene`. Expected fields, case IDs, contracts
and desired role bindings are never sent as hints. The gold comparison runs
after the response. Changing scenes discards a late response and stops the
remaining requests. An in-flight request may still incur its normal API cost.

Live checks compare presence, unexpected assets, counts, scale, declared object
states and the currently exposed work/target/support fields. Unsupported
relations, duplicate-instance bindings and missing answers remain partial or
unmeasured. This does not measure animation execution, contact timing, full
scene coherence or every proposed semantic parameter. Scale expectations are
authored references, including subjective descriptions such as “large”; a
scale mismatch needs review rather than being treated as an objective language
error. The live results are displayed separately and do not overwrite offline
results. A configured version-2 backend is required; restart with `npm run dev`
if the inspector reports an older backend.

## Reproduce and extend

```sh
npm run scenes:evaluate
npm test
```

Generated data: `docs/SCENE_EVALUATION.json` and `shared/scene-results.js`.
The inspector can download the complete definitions, contracts and results.
The evaluator checks parameter support: for example, asking the current
right-hand pickup adapter for a left-hand grasp is unsupported rather than
silently falling back. New adapter implementations must add observations and
checks for the relevant relations before those cases can be scored.

The fixtures are visible development cases, not a held-out benchmark.
Geometry uses palm/pelvis/trunk and penetration proxies; no full tool-volume,
body collision, fracture, IK or visual-realism guarantee is implied. Passing
these checks is evidence for a bounded controller component, not a claim that
the entire story system generalises.

## Main-demo layout continuity

Five separate real-asset regressions in `test/layout-continuity.test.js` cover
the main demo's approach/follow layout. They are not added to the agent lab's
28-scene denominator. `client/scene/layout.js` is shared by those tests and the
live stage. When an established actor/target binding continues, unrelated scene
additions and removals preserve both participants' home positions and travel
loop lengths, including while the new asset is loading. A completed approach
remains completed. A new explicit target side/depth, a different binding or
cancellation releases the relevant anchors. Weak side/depth probability drift
does not count as an explicit placement edit.

The camera, setting, animation probabilities and asset sizes still follow the
latest interpreted plan. This is layout continuity for an existing movement
interaction, not a general persistent object graph or collision-aware placement
solver. The agent-lab continuity/removal failures above remain separate.
