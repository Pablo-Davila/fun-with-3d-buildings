# Frozen demo: ordered actions and scene continuity

For the current six-page **Pencil** rehearsal, short inputs and observed failures, see [FROZEN_REHEARSAL.md](FROZEN_REHEARSAL.md). The notes below describe the earlier sequencing baseline; the linked rehearsal contains the current boarding, navigation and saved-timeline results.

The existing `/api/expand` → sequential `/api/scene` pipeline now sends achieved
holding/seating facts and completed events to the expander. It still uses one
expansion request per accepted page revision, rather than an LLM/Jev feedback loop.
The debug sequence includes the achieved world facts after each completed action.

## Script review

| Page | Authored events | Necessary transitions | Integration boundary |
|---|---|---|---|
| 1 | Anna sits in the city and picks up an apple. | Stand before the kneeling pickup; name the initial apple surface. | A useful rehearsal prompt is “Anna sits on a wooden chair in the city. Anna stands up. Anna picks up an apple from a coffee table.” |
| 2 | Anna gives the apple to Elsa beside a campfire in snowy mountains. Elsa throws it and kicks Anna. | Change location; retain Anna’s apple; approach; transfer ownership; stand before throwing/kicking if seated. | Handover → receiver throw is covered with real farmer/witch stand-ins. A seated receiver and kicking a humanoid still need visual checks on the actual rigs. |
| 3 | Elsa runs to a sailboat. The boat sails on a stormy night. | Beach setup → approach → ocean/night shot. | A sailing boat is available. Boarding, passenger placement and riding poses are separate from sentence expansion. |
| 4 | Elsa enters a forest. A snowstorm hits. She casts a spell and makes a snowman. | Forest setup → weather change → spell → snowman reveal. | Add only the appended reveal when the spell has already played. The snowman must be registered in the catalog; magic remains a clip plus a staged appearance, not simulated creation. |
| 5 | Anna finds a man chopping a tree. They mount a horse and ride away. | Approach → stop chopping → release axe → approach horse → mount → ride. | A separate transport controller now provides two horse seats and mount/ride/dismount. The Pencil rehearsal verifies both attachments, but tree collisions and pose quality remain flagged. |
| 6 | Elsa and Anna hug at sunset on a beach, with petals and fireflies. | Beach/lighting/effects setup → approach → hug. | Check the hug fit with the final character assets. Petals/fireflies are concurrent atmosphere, not separate action beats. |

## Live editing

After “Elsa casts a magic spell.” finishes, extending it to “Elsa casts a magic
spell and makes a snowman.” plans only “and makes a snowman”. Completed events
remain context. Future objects are not sent to Jev in an earlier beat. Existing
cast/layout and body clips remain unchanged when only an unrelated object is added.

An append during playback queues its continuation and lets the accepted prefix
finish. A correction cancels remaining work and starts a new interpretation of
that page. Completed prerequisites survive a retry after a failed step.

## State boundaries

Completed pickup/give/throw actions update an in-memory ownership record. Known
ownership conflicts are rejected before playback. A measured hand-relative grip
keeps a prop attached after a fitted rig returns control to the ordinary scene.
An explicit location change replaces old scenery while retaining held props of
characters present at the destination. Weather/time changes alone preserve the
scene. A standalone action may still establish an initially held prop, as before.

Playback checkpoints are live-session data. Browsing saved pages or opening a
different story resets them; the existing storybook format is unchanged. This is
not durable animation-timeline replay. Smooth camera transitions and final asset contact quality remain open work. The newer rehearsal adds fitted hugs and stylized riding mechanics.

## Validation

Run `npm test`. The new checks cover real-model pickup → give → receiver throw,
ownership conflicts and release, hand-relative attachment through a rig handoff,
append-only spell/reveal checkpoints, retries, location cleanup, retained spell
animation, and resuming unrelated fitted actions. Model-provider responses are
mocked in unit tests; these do not establish live Jev language accuracy or final
Frozen-asset visual quality.
