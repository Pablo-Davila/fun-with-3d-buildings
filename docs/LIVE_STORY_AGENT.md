# Lightweight live story planner and executor

Open `/client/scene/agent-lab.html` after restarting `npm start` to load the new
server question definitions. The existing main story demo and profile lab remain
separate. This is a one-current-interaction prototype, not a general story planner.

The prototype now also reads registered object-state capabilities. Tree posture
can be standing or fallen. A fallen goal tips the existing mesh away from the
actor, stops an existing axe swing and preserves the outcome on later updates.
The adapter uses a flat-ground correction, not fracture or impact physics. Use
`npm run dev` for automatic server reload on future question-definition changes.
An explicitly labelled offline fall preview works without a Jev request.

## What Jev decides

The agent page sends `work: true` to the existing `/api/scene` endpoint. Only this
opt-in path adds three typed questions for supported humanoids:

- **Action:** none, chop, pick up, sit, or unsupported.
- **Target:** the catalog instance being acted on, such as the apple or tree.
- **Pickup support:** ground, wooden crate, coffee table, or unsupported. This is what the item
  rests on before pickup, not another mandatory participant in every action.

For “a farmer picks up an apple from a wooden crate,” the actor is the farmer,
the target is the apple and its initial support is the crate. For chopping,
the target is a tree and the tool adapter supplies the existing axe. For sitting,
the target chair itself supplies the seat region. People write ordinary sentences;
the model extracts the roles.

The server reuses upstream's story-aware scene/presence/detail pipeline and its
conditional scenery-detail requests. Work questions are added to subject details.
There is no separate agent service, agent SDK or model request per animation frame.

## Typed tools and boundaries

`compileWorkPlan` checks the action vocabulary, actor rig, one-instance bindings,
target category/form, positive transforms and supported pickup surface. The plan
selects an existing contact profile; it never supplies JavaScript, arbitrary file
paths or unchecked scene transforms.

The executor loads only the needed models and animation source, creates a profile
rig, fits it and checks the existing component result. Only passing components
are mounted and animated. Failing fits remain blocked with their measured gap,
ground-support or cycle-depth feedback. This is a local tool execution loop;
there is no automatic second LLM call trying to talk around a failed constraint.

The model can choose and compose supported semantics. Creating a new interaction
profile or motion still needs offline validation. This implementation does not
infer arbitrary new grips, solve IK, repair a failed pose or plan the approach walk.

## Updates while typing

Typing pauses current execution and advances a revision counter. A 500 ms debounce
starts interpretation; only one request is in flight and at most the latest
pending text is retained. Stale model replies and stale asset loads are discarded.
Repeated semantic plans keep the rig and elapsed time; a pace change adjusts speed
without restarting. Changes in target, size or tree form require a new fit.

Pickup plays once and remains held. Strike and seated-loop profiles repeat.
Cancellation freezes the last safe pose and preserves a held item. A different
profile is blocked while a prop is held because cross-action ownership/release
is not implemented. Clear scene explicitly resets the experiment. Unsupported
actions, multiple active work actors, missing targets and failed asset tools
produce explicit statuses rather than playing an unrelated motion.

## Current scope and validation

Supported examples: farmer chopping an oak; farmer picking up an apple from a
normal-size coffee table; mannequin sitting on a wooden chair. Ground and crate
apples should be blocked by the current pickup profile's vertical reach check. These are
expected proxy outcomes, not evidence of whole-body physical realism.

The page renders the active interaction and its necessary props, not all Jev
bystanders or setting effects. Occupancy inference, object-history tracking across
different profiles, approach paths, queues of narrative beats, novel action
discovery and full story success remain unimplemented/unmeasured.

Automated tests exercise the typed planner, the mocked Jev one/two-request pipeline,
stale asynchronous results, idempotent updates, cancellation, held-object protection,
failed fits/tools, and one-shot versus looping playback. Existing profile tests use
actual models, rigs and clips. A running server started before these changes must
be restarted before real Jev planning can be tested; the page detects its capability
version and disables live input until the new backend is available.
