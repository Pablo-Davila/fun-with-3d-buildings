# Story interaction test set

32 base interactions, 436 expanded cases, eight families. All 34 required model assets are local.

## How an interaction is built

Resolve instances → choose target regions and grip/hinge frames → approach → fit existing motion to geometry → adapt additional joints if needed → animate contact/state changes → measure the complete trajectory.

A contact fit moves/turns the character so an existing animation reaches the target. It does not create new body poses. Handovers, shared carrying and door handles need more than one contact constraint, so they need pose adaptation or IK.

## Coverage

| Family | Interaction | Existing motion / part | Remaining work |
|---|---|---|---|
| navigation | Approach a stationary animal | walk, idle | Existing controller; full-suite run still needed |
| navigation | Follow a moving animal | walk, idle | Existing controller; full-suite run still needed |
| navigation | Approach around an obstacle | walk | path_planning |
| navigation | Two characters meet | walk, walk | meeting_coordination |
| spatial | Stand under a canopy | idle | canopy_region |
| spatial | Place a prop on a table | Static models suffice | support_surface |
| spatial | Fit a crate beneath a desk | Static models suffice | underside_region |
| spatial | Fit an object inside a basket | Static models suffice | container_interior |
| support | Sit on wooden chair | walk, sit | seat_alignment |
| support | Sit on sofa | walk, sit | seat_alignment |
| support | Sit on bar stool | walk, sit | seat_alignment |
| support | Stand on a crate | idle | standing_support |
| handling | Pick up a loose object | walk, pick_up | grasp_attachment |
| handling | Carry a prop to a destination | carry | carry_attachment |
| handling | Put down a held object | pick_up | grasp_attachment, supported_release; Controlled lowering and hand withdrawal; pickup is only a starting pose. |
| handling | Put a held object into a container | pick_up | grasp_attachment, interior_release; Reach and release must adapt to container rim and depth. |
| tools | Chop a tree with an axe | walk, chop | work_at, tool_grip, impact_contact |
| tools | Hit a crate with a hammer | mine | work_at, tool_grip, impact_contact; Mining is a candidate motion, not an exact hammer strike. |
| tools | Water a plant | water_plants | work_at, tool_grip, water_stream |
| tools | Kick a loose crate | kick | impact_contact, object_response |
| articulation | Open a refrigerator | animation_0 (static/missing) | handle_reach, joint_binding; Hand reach and handle tracking need adaptation. |
| articulation | Close a refrigerator | animation_0 (static/missing) | handle_reach, joint_binding; Reverse door motion with synchronized hand tracking. |
| articulation | Open a chest lid | treasure_chest_lid (missing) | handle_reach, lid_hinge; Replacement chest has no validated lid binding; hinge, limits and reach need authoring. |
| articulation | Open a cabinet door | modern_wooden_cabinet_path_l (static/missing), modern_wooden_cabinet_door_l (missing) | handle_reach, door_hinge; Replacement cabinet lacks the original door clip and node; author and validate a door/hinge binding. |
| social | Talk face to face | talk, talk | partner_alignment |
| social | Hand an object to another character | carry, carry | transfer_grasp; No dedicated handover clip. Adapt both arm poses and synchronize release. |
| social | Carry one crate together | carry, carry | shared_object, grasp_attachment; Shared carrying needs two grip poses, one prop transform, and synchronized steps. |
| social | Move away from an approaching animal | run | flee_coordination |
| sequence | Walk up, then chop | walk, chop | sequence, work_at, tool_grip, impact_contact |
| sequence | Pick up, carry, and put down | pick_up, carry | sequence, grasp_attachment, supported_release; Controlled placement needs pose adaptation. |
| sequence | Open, insert, and close | animation_0 (static/missing), pick_up | sequence, handle_reach, joint_binding, interior_release; Reach, release, and door sweep must be coordinated. |
| sequence | Stop following on instruction | walk, idle | sequence |

## Variations and evaluation

Asset substitutions, size changes, rotation/translation, initial positions, duplicate target instances, compound transformations, negation, cancellation, removed targets, unreachable targets, occupied seats, busy hands and already-satisfied states. Variations apply only where meaningful. The existing contact comparison additionally covers blocked standing positions.

Checks use independent geometry/contact annotations and time-series evidence. Correct binding, collision safety, temporal continuity, task outcome and protected objects are evaluated separately. Missing evidence is unmeasured; missing controllers are unsupported. No score is inferred from asset availability.

Use development cases for iteration. Freeze validation cases before comparing methods; they are currently visible and should not be called a held-out benchmark. Review or annotate ambiguous geometry (seat, interior, handle, hinge, tool grip) before a real execution run.

- This is a development/validation specification, not a held-out benchmark.
- Motion tracks and model availability are audited from local files. Interaction trajectories are not executed by this exporter.
- Shared humanoid clips require retargeting and contact-specific pose adaptation. A matching clip name is not a complete interaction.
- Geometry + animation fit chooses a root position and orientation for one contact; multi-contact, grasp, articulation and shared objects require additional controllers.
- Numeric tolerances are proposed acceptance criteria, not calibrated perceptual quality thresholds.
- The existing chopping lab measures geometric proxies; independent annotations and whole-motion collision/grip checks remain necessary.

Run `npm run interactions:audit` to regenerate JSON, CSV, this overview and browser audit data. Run `npm test` for validators, evidence gating, actual asset audits and existing motion/contact tests.
