# To do

## Doors and drawers that open (generic articulation)

Some props have separate moving parts but nothing moves them: the refrigerator (`doorLeft`, `doorRight`), the bookcase (`BookCase_LeftDoor`, `BookCase_RightDoor`) and the desk (`Desk_Drawer1`–`4`). Make them open with one generic mechanism rather than per-asset code:

1. **Find joints once, offline** in `npm run assets`: for each separate part, its joint type (hinge or slide), axis, pivot and range, saved as data next to the asset. Start with geometry rules (a thin upright panel at the front is a door hinged on its outer edge; a box inside the body is a drawer that slides forward) and check the results by eye. Later, an articulation model (e.g. Articulate-Anything, Articulate AnyMesh) can replace the rules without changing anything below.
2. **One runtime feature**: rotate or slide each part by a 0–1 value.
3. **One generic Jev question**, asked only for on-stage subjects with joints and built from the part name: "Is the refrigerator's left door open?"

Limits: it needs parts that are separate in the file (single-mesh models would first need automatic part segmentation, e.g. Articulate AnyMesh), and it covers opening and closing only, not actions like eating a cake slice by slice.

## Smaller items

- The wristwatch has separate hands (`Hour_hand1`, `Minute_hand1`, `Second_hand1`): give it a `clock` entry so it shows the real time like the wall clock.
- No asset uses `toggle`, `colors`, `variants`, `glass` or `swim` any more, nor the Poly Haven and Khronos model downloads. Decide whether to keep that code for future assets or delete it.
