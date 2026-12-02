# Geometry and animation fitting

The contact lab reuses a real, retargeted chopping clip and an existing axe. It does not generate an animation, infer intent from images, or move individual joints to solve contact.

## Choosing a provisional impact frame

1. Attach the axe rigidly to the right hand. Calibrate its grip once at 27% of the clip; use the same attachment for all methods.
2. Sample the tip trajectory at 120 evenly spaced times in the character's base frame.
3. Keep samples whose tip moves downward relative to the preceding sample, whose height is strictly between 25% and 90% of actor height, and whose forward coordinate is greater than 0.1 m.
4. Choose the eligible sample with the greatest forward reach. Reject clips with no eligible sample.

For the reference farmer the selected sample is approximately 0.234 seconds into a 0.967-second clip, or 24.2% of its cycle. This is a heuristic proposal, not an independently verified impact annotation. Different tools or actions need different phase rules. Picking up requires a grasp interval; sitting requires a stable support interval; a handover requires synchronized giver and receiver contact intervals.

## Fitting the final stance

Estimate a trunk cross-section at 14% of tree height by intersecting actual triangles with a horizontal plane. Exclude foliage using material-name heuristics. Raycast the wood at the proposed impact height. Try eight standing directions, orienting the actor toward the tree and solving its ground-plane translation so the sampled axe tip meets the raycast point. Select the first side that satisfies body-clearance and obstacle proxies.

The existing implementation checks final stance feasibility when choosing a side. It does not rank candidates by whole-cycle penetration, solve a walking path, constrain the second hand or adjust the body pose.

## What the current experiment measures

`npm run interactions:evaluate` bridges eight applicable cases from the 436-case suite to the chopping fitter. It runs default spacing, one reused authored oak work point, and geometry + animation fit on identical inputs. It skips walking-start/identity-policy variants and all other interaction types with an explicit unsupported reason. Complete interactions remain unmeasured.

| Method | Placement passes | Mean strike gap |
|---|---:|---:|
| Default spacing | 0 / 8 | 332.95 cm |
| Reused manual oak point | 2 / 8 | 59.62 cm |
| Geometry + animation fit | 7 / 8 | Approximately zero |

The combined character/tree/scale/transform case fails the fit criterion: its marked strike gap is effectively zero, but lower-trunk cycle tip penetration reaches approximately **7.53 cm**, above the 3 cm limit. This failure is retained and reproduced with the actual assets in an automated test. It illustrates the difference between a fitting residual and motion quality. The original 21-case contact lab remains a separate development stress experiment; its 20 feasible positives pass the fitter and its all-blocked negative is rejected.

The placement criteria require a strike gap at most 5 cm, cycle tip-depth proxy at most 3 cm, and a feasible stance (at least 4 cm body clearance and no obstacle overlap). These are geometric proxies. Full axe-volume collision, off-hand grip, ground contact, independent impact timing, approach paths, task completion and visual plausibility remain unmeasured. A fitted zero gap follows from the construction and is not independent evidence of generalisation.

## Extending to the other families

Keep common machinery for scene transforms, animation sampling, candidate poses and reporting. Supply action-specific regions and phases: seat/pelvis support for sitting, surface/feet support for standing, hand/grip frames for pickup, interior/rim geometry for insertion, hinge/handle frames for doors, and multiple simultaneous grip constraints for handovers or shared carrying. Those cases need separate solvers/controllers and independent geometric annotations before they can receive real scores.

The next fitting change to investigate is to score feasible candidate stances over the full cycle, then consider orientation or phase adjustment when none passes. Compare that change against these frozen results rather than redefining the failing case or relaxing its threshold.

## Proposed use during live storytelling

This section describes future orchestration, not current runtime capabilities.
Interpret stable story updates into structured beats with actor, action, target,
tool/item, prerequisites and completion conditions. Resolve those roles to stable
scene-instance IDs, then select a supported interaction profile. A profile declares
contact types, motion candidates, active contact intervals, target regions, grip
frames, geometric constraints and cancellation rules. It does not promise that
one impact heuristic will work for every verb.

For “the farmer walks to the tree and chops it,” the plan approaches a reachable
work point, starts the chopping motion, checks the strike interval and finishes
or loops as directed. For “she picks up an apple,” a pickup profile approaches,
reaches its grip frame, attaches the apple at grasp, and carries it afterward.
Sitting instead requires sustained pelvis/seat and foot support; opening a door
requires hand/handle tracking along a moving hinge.

Cache sampled trajectories by character, tool, clip and retargeting configuration.
Use those samples to find a feasible phase and placement for the current target;
target height and geometry may reject the default proposal. Recompute placement
when a target moves or changes size, without restarting the action every time the
user adds words. Preserve the current beat using stable IDs and explicit phases
(queued, approaching, acting, completed, cancelled, blocked). New story beats can
queue after completion, redirect a moving goal or explicitly cancel an active
action. Unsupported or infeasible beats produce an explicit status, rather than
playing an unrelated motion and claiming success.

The language model selects supported semantic actions and roles. The geometric
solver controls feasibility and placement; the animation controller controls
transitions, attachment and timing. Evaluation observes their trajectories and
state changes independently. Approach/follow are currently integrated in the
story demo; the remaining profiles and beat orchestration still need implementation.
