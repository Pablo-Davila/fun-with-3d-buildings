# To do

## Doors and drawers that open (generic articulation)

Some props have separate moving parts but nothing moves them: the refrigerator (`doorLeft`, `doorRight`), the bookcase (`BookCase_LeftDoor`, `BookCase_RightDoor`) and the desk (`Desk_Drawer1`–`4`). Make them open with one generic mechanism rather than per-asset code:

1. **Find joints once, offline** in `npm run assets`: for each separate part, its joint type (hinge or slide), axis, pivot and range, saved as data next to the asset. Start with geometry rules (a thin upright panel at the front is a door hinged on its outer edge; a box inside the body is a drawer that slides forward) and check the results by eye. Later, an articulation model (e.g. Articulate-Anything, Articulate AnyMesh) can replace the rules without changing anything below.
2. **One runtime feature**: rotate or slide each part by a 0–1 value.
3. **One generic Jev question**, asked only for on-stage subjects with joints and built from the part name: "Is the refrigerator's left door open?"

Limits: it needs parts that are separate in the file (single-mesh models would first need automatic part segmentation, e.g. Articulate AnyMesh), and it covers opening and closing only, not actions like eating a cake slice by slice.

## Camera in crowded places (open)

"A fox runs through the autumn forest" gives a grey, hazy view with the fox out of sight. Jev casts a patch of 8 oak trees that spreads about ±12 m, the running fox gets a lane in front of it, and a close, low camera from behind ends up among the trunks. Fading what blocks the view (per instance) and placing the background beyond the cast didn't fix it. To look at: where the camera ends up relative to the patch, and whether the fog or background blur is causing the haze. Possible fixes: keep patches out of the space between camera and subject, or choose the camera from a render of the scene.

## Campfire friends (open)

"Three friends sit around a campfire" casts `casual_man` only weakly (presence about 0.2, count 1–3 between runs), so Jev features the campfire. The friends sit on the ground in a cluster on one side, not around the fire. To look at: the people entries' `describe` for words like "friends"; something to sit on when the action needs it (we have `log`, `tree_stump`, `bench`) and sitting on it; subjects arranged around a centre ("sit around").

## Smaller items

- Background boats stand on the sand at the beach; things that float could sit on the sea when there is one (asset data, e.g. `floats`).
- Background models stay round the stage centre, so a walker followed by the camera walks away from them.

- Seated people's arms bob quickly: the library's `GroundSit_Idle_Loop` (and `Sitting_Idle_Loop`) breathe every 1.3–1.7 s; a per-clip playback rate in `actions.js` would calm them.
- The wristwatch has separate hands (`Hour_hand1`, `Minute_hand1`, `Second_hand1`): give it a `clock` entry so it shows the real time like the wall clock.
- No asset uses `toggle`, `colors`, `variants`, `glass`, `swim`, `reacts` or VRM characters (`vrm`, `@pixiv/three-vrm`) any more, nor the Poly Haven and Khronos model downloads. Decide whether to keep that code for future assets or delete it.
