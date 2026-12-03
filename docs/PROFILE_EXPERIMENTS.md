# Concrete interaction profiles

Run `npm run profiles:probe`, then `npm start` and open
`/client/scene/profile-lab.html`. All models and source clips are existing assets.
The experiments are isolated from the live story parser and use declared roles
and initial state. They do not implement the complete story planner.

| Profile | Example fixtures | Phase and fitting rule | Additional measured proxy |
|---|---|---|---|
| Strike | Farmer/oak; explorer/birch with changed sizes and transform | Existing maximum-forward-downswing rule, fit root X/Z/yaw | Whole-cycle lower-trunk tip penetration and stance clearance |
| Grasp | Apple on ground/crate/coffee table, lemon, mannequin, small actor, transformed scene | Descending palm nearest fruit height in 20–60% of pickup clip; fit X/Z/yaw with ground-fixed root | Hand-relative attachment drift; nearest foot/ground error |
| Support | Dining/school chair, sofa, stool, different characters/rigs/transforms | Align pelvis underside proxy to broad upward-facing mesh patch; fit root X/Y/Z/yaw | Both foot/ground errors across seated loop |

The grasp phase changes with object height: 27.5% of the clip for the farmer's
apple on the coffee table and 48.3% for an apple on the ground. The ground fruit
has about 25.2 cm vertical error. The replacement normal-size crate also fails
with a 7.5 cm gap at the earliest permitted phase (20%). The solver leaves the character on the
ground and refuses to attach unreachable fruit; it does not fabricate a deeper
reach. It needs a different motion or pose adaptation/IK.

For grasping, the contact marker is the midpoint of the wrist and middle-finger
proximal bone. The target is the prop bounding-box centre. A successful reach
preserves the full hand-relative prop transform from the selected contact frame
onward. Scrubbing/replaying resets the fixture before that frame. This shows
contact/attachment mechanics, not finger wrapping or a production pickup/carry
state machine. No final carry or release is implemented.

For seating, upward triangles are clustered by height and the largest broad
patch is selected. The pelvis anchor is 6% of actor height below its hip bone;
the sole proxy is 4% of actor height below each foot bone. Contact gap must be
at most 3 cm; foot/ground error must be at most 8 cm across the sampled loop.
These provisional geometric/bone offsets and tolerances were fixed before the
profile probe and are not independent anatomy/contact annotations. A perfect
pelvis fit can still fail because feet float, a retargeted pose differs, or the
seat heuristic identifies an unsuitable patch. Feet are measured against the
floor, or against the seat's catalog `footrest` (height above the floor and reach
in front of the seat's centre) when it has one: the high stool's feet rest on its
rung. A seat whose top is its only upward patch (the ottoman) is found by
retrying the patch search with the top surface included.
Two-bone leg IK now bends or stretches each leg of a chain rig (upper leg → lower
leg → foot) so the foot reaches the floor, keeping the clip's knee plane and foot
rotation; a foot out of reach stays where the stretched leg leaves it. Because IK
can pull any foot down, the fit also requires both thighs to run forward from the
hips (forward ≥ 0.6, downward ≤ 0.7 of the thigh direction): on the high stool
a stretched leg hanging down fails that. Rigs whose legs do not form a chain are
not fitted and fail; the source files that broke it (the women's thighs on the
root; the soldier's and knight's pelvis named `Body`, feet on the root) are fixed
at build time by the catalog's `rename`/`reparent`, and a test keeps every
humanoid's legs chained. `npm run sit:matrix` fits all 180 character × seat pairs. No back/seat collision or sit-down transition is solved.

## Current results

18 fixtures and 36 method executions, using the current upstream asset catalog.
The coffee-table fixture is an explicit reachable positive added during integration;
the six failed grasp fixtures are retained. Earlier results on replaced models
are not transferable to these assets.

| Profile | Default positive passes | Fitted positive passes | Expected declines per method |
|---|---:|---:|---:|
| Strike | 0/2 | 2/2 | 0 |
| Grasp | 0/7 | 1/7 | 2 |
| Support | 0/6 | 6/6 | 1 |

The three negatives are declared busy hands, an occupied seat and oversized fruit
(longest prop dimension greater than 12% of actor height for this one-hand profile).
They freeze in idle, do not attach the prop and do not alter its transform.
The fixture provides occupancy state; no vision-based occupancy detection is claimed.

Every method/fixture pair is reproduced with actual models, skeletons and motion
tracks in `test/profile-fit.test.js`. Additional tests check phase selection with
height, no snap at attachment, full relative-transform stability, deterministic
scrubbing, rigid-transform invariance, explicit negatives, unreachable crate
fruit and feet on the stool's footrest. A quality failure remains in the report;
it is not silently removed or counted as a successful interaction.

These are visible development experiments. Gap residuals, seat alignment and
attachment drift are partly zero by construction; full prop/body collision,
grip realism, independent semantic regions, approach paths, language binding,
cross-action transitions and story persistence remain unmeasured.
