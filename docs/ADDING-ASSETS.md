# Adding assets

jev-and-3d is a children's-book play screen: as you type a story, its characters act it out. An asset belongs in the catalog only if it helps a scene *play out*: it moves by itself, or a scene clearly needs it as a prop. Prefer one model that can do many things over several that each do one.

## Requirements

**Look**
- Stylized: cartoon or low-poly, with simple or flat colours and a clear silhouette at a distance. Match the existing Quaternius and Kenney models.
- No photo-scans or photoreal textures.
- Suitable for children.

**Motion**

| Kind | Must have |
|---|---|
| Person | A humanoid skeleton the retargeter maps (`mixamo`, `ue`, `quaternius` or `vrm`, see `client/scene/retarget.js`) and a T-pose (bind pose or a clip), so it gets the whole humanoid action library. Face expressions (morphs or VRM expressions) are a plus. |
| Animal or creature | Its own looping clips: at least an idle and a way to move (walk/run, fly or swim), ideally also expressive ones (eat, jump, attack, flinch, collapse). Members of a family should share clip names, so one vocabulary in `shared/catalog/actions.js` covers them all. |
| Object | Moving parts as separate named nodes with correct pivots (wheels, doors, blades), or an authored clip. A static object is accepted only as a prop many stories need. A light source (lamp, fire) names its bulb or flame material in `glow`, so it can glow and light the scene. |
| Plant | Nothing extra: the wind bends any mesh by height (`sway`). Outdoor plants are cast only when the page is about one (the tree being chopped); plants that only make up the place are grown by threejs-trees from the biome's own tables. Seasonal or flowering versions come as separate files (`forms`). A file with several variants of one plant lists their node names in `shapes`, so each placed copy differs; `polypizzaSet()` merges single-model files into one such file. |

- A creature with no clips but separate wings can flap them (`flap`: axis and period).
- Clips play **in place** (no root motion): the app moves subjects itself along their path.
- Loops are seamless. One-off clips (collapse, death) end in a pose that can be held.

**File**
- glTF 2.0 binary (`.glb`), or `.vrm` for VRM characters. The fetch script compresses geometry and converts textures to WebP at ≤ 2048 px.
- About 1 MB or less after compression. Low-poly means a few thousand triangles for props and tens of thousands at most for characters.
- Origin at the base, facing +Z, or record `yaw` (or `axes` for a model not built standing up). Record `size` (longest real dimension in metres) unless the file is metric.

**Licence**
- CC0, or a licence that allows redistributing the file in a public repository (CC-BY with credit is fine). The files are committed under `assets/`.
- Not allowed: licences that forbid redistributing raw files (Mixamo characters, MetaHuman, standard Sketchfab, most paid stores).

**Where to look**
- Quaternius and Kenney first: CC0, animated characters and animals, and a consistent style (`quaternius()`, `kenney()` in `shared/catalog/sources.js`).
- [Poly Pizza](https://poly.pizza) for anything else (`polypizza()`). Prefer CC0 authors (Kenney, Quaternius, CreativeTrio, Kay and Isa Lousberg), and medium-detail styles such as Quaternius's Stylized Nature MegaKit and Ultimate Stylized Nature over the blockiest low-poly ones. The "Poly by Google" models are CC-BY 3.0 and need credit, which the credits file gives.

## Steps

1. Add an entry under its category in `shared/catalog/` (field reference at the top of `shared/catalog/index.js`). A new category also needs its generic word in `CATEGORIES`. Models the scenery shows but Jev never casts (moons, a rainbow, falling leaves) go in `scenery.js`.
2. Run `npm run assets`. It downloads, compresses and credits only missing files (into `assets/models/<category>/`), then regenerates [ASSETS.md](ASSETS.md).
3. Run `npm test`. It checks that every clip, node, material and variant the entry names exists in the file.
4. Run `npm run probe -- "a sentence using it"` and adjust `describe` until Jev picks it reliably.
5. Open it in the model gallery (cube button) to check its size, framing, clips and forms.

A model the interface shows by itself, such as the start screen's book, goes in `UI_MODELS` in `shared/catalog/index.js` instead. The pipeline downloads and credits it the same way, but Jev is never asked about it.

## Pipeline notes (`scripts/fetch-assets.js`)

- **Geometry** uses Meshopt. Models with rotating parts (wheels, clock hands, fan blades) use Draco, because Meshopt quantization moves part pivots.
- **Animation libraries** are trimmed to the clips the catalog uses (body rotations and hip motion only): about 0.7 MB instead of 42 MB.
- **Particle sprites** come from the Kenney Particle Pack zip in `assets/downloads/` (kenney.nl blocks scripts, so download it by hand; the script says where to save it). They are resized to 128 px.
- **Models behind a sign-in** (Sketchfab): download the .glb by hand into `assets/downloads/` and name it with `downloaded(file, page, credit)` (`shared/catalog/sources.js`); the build says where to save it when it is missing. `drop` removes nodes the file ships with (a water plane).
- **Edits on the catalog entry** (`scripts/asset-edits.js`): `trimNames` drops the `_<index>` Sketchfab appends to node and bone names; `simplify` keeps a share of a heavy source's triangles; `paint` recolors flat-colored materials; `recolor` repaints the parts of a texture picked out by their color (hair, a dress), for one body in several outfits.
- **Credits** are written to `assets/CREDITS.md` and `assets/credits.json`.
