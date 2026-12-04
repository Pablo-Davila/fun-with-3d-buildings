# To do

## Sky (none outdoors yet)

three.js's SkyMesh was removed: lighting the models from it washed their colours out. Outdoors the fog colour fills the background until a new sky is in. Candidate: [@takram/three-atmosphere](https://github.com/takram-design-engineering/three-geospatial) (Bruneton precomputed scattering; sky, sun, moon, stars, aerial perspective and sky light). Its WebGPU/TSL version (`@takram/three-atmosphere/webgpu`, three ≥ 0.182) is still being rewritten; see the WebGPU Storybook linked from the [Storybook README](https://takram-design-engineering.github.io/three-geospatial/). Check the look, license, what the WebGPU version covers, and that it works with the camera near the ground. The `scene.sky.clouds` answer is kept for it.

## Art style: replace the blocky low-poly models (assets)

Target look: medium-detail stylized models, like Quaternius's [Ultimate Stylized Nature](https://poly.pizza/bundle/Ultimate-Stylized-Nature-Pack-zyIyYd9yGr) and [Stylized Nature MegaKit](https://poly.pizza/bundle/Stylized-Nature-MegaKit-T34GZFA0fm): textured bark, leafy cut-out foliage, softer shapes. Not the flat, blocky low-poly of the old Quaternius nature pack or Kenney. Every replacement still has to meet docs/ADDING-ASSETS.md (stylized, animated or clearly needed, licensed for redistribution in this public repo). Keep the id when the meaning is the same (saved stories refer to ids), delete the old file, and retune `describe` with `npm run probe`.

- **Done:** trees, flowers, fern. The land's plants come from its biome (threejs-trees, place.js); catalog plants are cast only when the page is about one. Files with several variants list them in `shapes`, so copies differ; `polypizzaSet()` merges single files into one.
- **Plants still old:** `cactus` and the houseplants. Snow on the land's plants comes from threejs-trees' snow input.
- **People (no match found yet):** the current Quaternius people are a matching, clothed set. Searched: Sketchfab CC-BY (each character in a different style, many franchise characters), [Open Source Avatars](https://github.com/toxsam/open-source-avatars) (CC0 VRM, but novelty mascots such as a carrot or a pig lord), Quaternius [Universal Base Characters](https://quaternius.com/packs/universalbasecharacters.html) (CC0, ~13k triangles and compatible with our animation library, but unclothed bases; free outfits are fantasy only). Paid packs usually forbid publishing the files in a public repo. Options: make the main characters in VRoid Studio (free, ours to publish, VRM already supported, anime look), or base bodies plus fantasy outfits for fantasy characters only.
- **Animals (no match found yet):** free animated sets (Quaternius included) are all the old low-poly style; medium-detail animated packs found so far are paid.
- **Vehicles and objects:** not reviewed. The Kenney models (cars, kitchen, food, appliances) are the blockiest.

## Doors and drawers that open (generic articulation)

Some props have separate moving parts but nothing moves them: the refrigerator (`doorLeft`, `doorRight`), the bookcase (`BookCase_LeftDoor`, `BookCase_RightDoor`) and the desk (`Desk_Drawer1`–`4`). Make them open with one generic mechanism rather than per-asset code:

1. **Find joints once, offline** in `npm run assets`: for each separate part, its joint type (hinge or slide), axis, pivot and range, saved as data next to the asset. Start with geometry rules (a thin upright panel at the front is a door hinged on its outer edge; a box inside the body is a drawer that slides forward) and check the results by eye. Later, an articulation model (e.g. Articulate-Anything, Articulate AnyMesh) can replace the rules without changing anything below.
2. **One runtime feature**: rotate or slide each part by a 0–1 value.
3. **One generic Jev question**, asked only for on-stage subjects with joints and built from the part name: "Is the refrigerator's left door open?"

Limits: it needs parts that are separate in the file (single-mesh models would first need automatic part segmentation, e.g. Articulate AnyMesh), and it covers opening and closing only, not actions like eating a cake slice by slice.

## Camera in crowded places (open)

"A fox runs through the autumn forest" gives a grey, hazy view with the fox out of sight. Jev casts a patch of 8 oak trees that spreads about ±12 m, the running fox gets a lane in front of it, and a close, low camera from behind ends up among the trunks. Fading what blocks the view (per instance) and placing the background beyond the cast didn't fix it. To look at: where the camera ends up relative to the patch, and whether the fog is causing the haze (background blur has been removed). Possible fixes: keep patches out of the space between camera and subject, or choose the camera from a render of the scene.

## Campfire friends (open)

"Three friends sit around a campfire" casts `casual_man` only weakly (presence about 0.2, count 1–3 between runs), so Jev features the campfire. The friends sit on the ground in a cluster on one side, not around the fire. To look at: the people entries' `describe` for words like "friends"; something to sit on when the action needs it (we have `log`, `tree_stump`, `bench`) and sitting on it; subjects arranged around a centre ("sit around").

## Smaller items

- Background boats stand on the sand at the beach; things that float could sit on the sea when there is one (asset data, e.g. `floats`).

- Seated people's arms bob quickly: the library's `GroundSit_Idle_Loop` (and `Sitting_Idle_Loop`) breathe every 1.3–1.7 s; a per-clip playback rate in `actions.js` would calm them.
- The wristwatch has separate hands (`Hour_hand1`, `Minute_hand1`, `Second_hand1`): give it a `clock` entry so it shows the real time like the wall clock.
- No asset uses `toggle`, `colors`, `variants`, `glass`, `swim`, `reacts` or VRM characters (`vrm`, `@pixiv/three-vrm`) any more, nor the Poly Haven and Khronos model downloads. Decide whether to keep that code for future assets or delete it.
- Frame rate: the terrain and water are the main cost outdoors (hiding them restores 60 fps on the development Mac); a snowy forest runs about 6 fps. The forest's impostors bake through the shared renderer between frames (see "How a scene builds up" in HOW-IT-WORKS.md); each bake pass still draws its 64 views in one go, so a slow GPU can drop a frame per pass, and threejs-scatter could split a pass across frames. Shadow-map shaders are not compiled ahead, so a model's first shadow can still cost a frame. stage.js lowers the pixel ratio when frames are slow.
- **For Pablo:** compiling the plants' shaders ahead (`precompile` in place.js, through `post.compile`) fails for the threejs-trees materials (bark, leaves, rock): the console shows "Async render pipeline creation failed … Color target has no corresponding fragment stage output" for `targets[1]`, the scene pass's `emissive` output. The plants still draw (their shaders are built again when they first show), so only the first-frame saving is lost. Models such as the fox compile fine. It also happens on 6ba4d96 alone.
