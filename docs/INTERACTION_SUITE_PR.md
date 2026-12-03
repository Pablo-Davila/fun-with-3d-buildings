# Add story interactions and evaluation labs

Characters previously played animations independently, so suitable clips could
miss their targets and unrelated arrivals could separate an established pair.
This change adds approach/follow and preserves participant layout during same-page
updates. Separate opt-in labs fit existing clips to geometry, execute a validated
interaction and inspect object states and sequential-story outcomes.

## Changes

- Approach a participant and stop beside it, or follow a moving participant.
  Continuing bindings preserve both home positions and movement path lengths
  when unrelated objects arrive or leave. Explicit relocation, cancellation,
  rebinding and switching story pages release those anchors.
- Three-method chopping comparison: default spacing, a reused authored work
  point, and geometry plus animation fitting. The fitter samples existing motion
  and fits the character root; it does not generate poses or solve joint IK.
- Strike, grasp and ground-supported sitting profiles, with real-asset tests,
  contact-phase selection, one-shot attachment and explicit fit rejection.
- Optional Jev work/action/target/support questions, typed plan validation,
  stale-response protection, idempotent updates and cancellation. This lab
  executes one interaction at a time; normal story pages retain upstream's
  page/context/scenery request pipeline.
- Registered object-state fields, including standing/fallen tree posture, with a
  procedural tipping adapter and persistence through repeated descriptions.
- A 436-case interaction specification across eight families, a 21-situation
  contact comparison, 18 profile fixtures, and 28 scene specifications containing
  17 sequential stories and 48 beats. Inspectors show roles, object fields,
  execution parameters, expected outcomes and observed evidence. JSON/CSV and
  browser reports are reproducible offline.

## Upstream integration

Reconciled with upstream main at `74e5e47`. Preserves its saved story pages,
intro screen, asset gallery, scenery system, dependencies and WebGPU/TSL rendering.
Labs use the current renderer. Fixtures reference current assets/forms and a real
Mixamo mannequin rig. The existing crate fixtures remain in the evaluation even
though the replacement crate is unreachable by the fixed pickup pose. An explicit
coffee-table fixture and support adapter preserve a reachable pickup example.

## Validation and measured limits

- `npm test`: 183 automated tests pass, including current upstream tests and
  real-asset controller/geometry regressions. A passing test run includes tests
  that deliberately verify failed experimental outcomes.
- `npm run interactions:audit`: 436 valid specifications, 34 required model
  assets present, 61 missing motion references exposed by replacement assets.
- `npm run interactions:evaluate`: eight chopping components, three methods;
  default 0/8, historical manual point 0/8, fitted 8/8. All 428 other component
  scenarios remain unsupported by this particular evaluator.
- `npm run contact:probe -- --write`: fitted 20/20 feasible positives, with the
  all-blocked negative rejected. This is a separate stress experiment.
- `npm run profiles:probe`: 36 executions over 18 fixtures; fitted strike 2/2,
  grasp 1/7, ground-supported seating 2/6 positive cases; three expected declines.
- `npm run scenes:evaluate`: 33 executed beats, 25 pass their declared component
  checks, eight fail, 15 unsupported. There are 22 achieved component goals;
  passing safety/invalid-action rejections are not counted as achieved actions.
- Browser smoke checks on the merged server: chopping comparison, reachable
  coffee-table pickup/playback, completed offline tree fall, scene inspector and
  upstream storybook start screen. No browser errors observed on the checked
  pages. The integration server has no API key: live Jev accuracy is unmeasured.
- `git diff --check`: clean.

Six scene beats fail on unreachable crate pickups. Two further retained failures
show a completed fall replaying when its tree form changes and a removed tree
remaining rendered. Unsupported features include concurrent work, duplicate-instance
bindings, carry/release, human/door articulation and paired contact. General
obstacle avoidance is not implemented, so a chase can still cross a tree.

These are visible development fixtures and geometric/bone proxies, including
residuals that are zero by construction. They do not establish held-out
language generalisation, full collision safety, independently annotated impact
timing, grip realism or complete-story success. Offline scene execution uses
authored gold fields, not Jev's answers. Real Jev field checks are optional and
reported separately after the response, without sending gold bindings as hints.

## Reproduce

Run `npm ci`, the commands above, and `npm start`. Open:

- `/client/scene/contact-lab.html`
- `/client/scene/profile-lab.html`
- `/client/scene/agent-lab.html`
- `/client/scene/interaction-suite.html`
- `/client/scene/scene-eval.html`

No additional dependencies or assets beyond current upstream are introduced.
