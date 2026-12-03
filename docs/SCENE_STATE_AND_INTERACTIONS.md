# Objects, relationships and execution

Actor, target and support are semantic roles within certain interactions. They
are not a complete set of scene fields. A scalable story system needs object
records, typed relationships, and executable adapters, with desired state kept
separate from actual rendered state.

## Object records

Each stable instance has an ID separate from its asset ID, a transform, current
state and supported capabilities. Shared capability definitions apply to families
of assets: tree posture, appliance door state, appearance form, or character pose.
The catalog declares which definitions apply and which renderer adapter exists.
Jev chooses among the declared values. It does not invent executable fields.

The current implementation starts that registry in `shared/asset-state.js`:
tree posture (standing/fallen), existing catalog toggles (such as refrigerator
open/closed), and catalog forms (such as tree seasons). Normal toggle/form
execution remains in the main scene renderer. Tree posture is wired into the
agent prototype. Other capabilities remain proposed, not implemented.

## Relationships and interactions

Describe a connection with a type, participating instance IDs, roles, parameters,
preconditions and lifecycle phase. A binary relation such as `perched_on` links a
bird to a branch. An interaction need not be binary: chopping uses a character,
tree and axe; shared carrying uses two characters and one crate. Roles depend on
the interaction, rather than every interaction having the same three fields.

Each type maps to a reusable executor/profile. Its semantic parameters can include
speed, repetition or desired outcome; geometric details such as contact points,
grip frames, approach paths and phase timing are supplied by local tools.

Give facts one authoritative owner. A holding relationship defines ownership;
do not independently ask Jev for contradictory `held_by` and `holding` facts.
A sitting interaction writes the character's seated pose as an effect. Shared
preconditions and conflict checks prevent incompatible simultaneous actions.

## Live decision loop

1. Interpret stable text updates and identify the mentioned instances and candidate
   relationships. Ask only relevant capability/profile fields, not every possible
   object pair or every state in the catalog.
2. Produce a desired scene delta: add/update/remove objects, request state goals,
   and start/update/cancel interactions. Preserve stable instance and action IDs.
3. Validate the schema, available assets, role bindings, prerequisites, ownership,
   conflicts and registered executor support.
4. Plan ordered transitions, use geometry/animation tools, and commit validated
   changes to the actual scene. Keep achieved state persistent across text updates.
5. Record execution status and constraint failures. Re-evaluate dependent
   relationships when a participant changes state. A bird perched on a falling
   tree needs its attachment/behavior updated; that dependency handling is not yet
   implemented in the current prototype.

The model proposes semantics, the tools determine feasible motion, and the
executor reports what actually happened. Model output is not itself evidence
that a scene change succeeded. Bounded repair attempts can choose another
supported plan; missing executors must remain explicit rather than pretend success.

## Tree example and current limits

“A farmer chops an oak tree. The tree fell down.” requests a tree posture goal
in addition to an actor action. Chopping alone does not imply a fall. The new
tree adapter tips the existing mesh away from the character, corrects flat-ground
penetration and preserves the fallen state on repeated updates. When updating an
existing chop scene, it stops the chopping action and applies the result as a
durable tree pose. This is procedural rigid tipping, not fracture physics,
validated impacts or a general scheduler for arbitrary story beats.

The agent prototype still supports one active interaction/tree-state target and
single instances per participating asset. General multiple-instance identity,
cross-action object history, bird perching, all-pairs interaction types, queues,
path planning and novel state/profile discovery remain future work. The full
graph described above is the architecture to extend toward, not a claim that
those features already exist.

Restart with `npm run dev` to auto-reload server-side question changes, then reload
the browser. The planner page also has an explicitly labelled offline fall preview
for testing the procedural adapter without making a Jev request.
