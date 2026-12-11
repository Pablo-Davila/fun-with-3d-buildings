# Adding assets

A model belongs in the catalog only if it helps stories play out: it moves, or many stories need it as a prop. Prefer one model that can do many things over several that each do one.

## Requirements

**Look**

- Stylized, with a clear silhouette and a medium level of detail. Not blocky low-poly, not a photo-scan (except rooms we captured ourselves as Gaussian splats: see SCENERY.md).
- Suitable for children.

**Motion**

- **Person:** a humanoid skeleton that `client/stage/retarget.js` maps (`mixamo`, `ue`, `quaternius` or `biped`) and a T-pose. It then gets the whole action library.
- **Animal:** its own looping clips, at least an idle and a way to move. Members of a family share clip names (`shared/catalog/actions.js`).
- **Object:** moving parts as separate named nodes, or a clip. Parts need correct pivots, except `wheels`, which turn about their own middle. A lamp, fire or car names its bulb, flame or headlight material in `glow`.
- **Glass:** name its material in `glass` if the file draws it solid, but only if there is something to see behind it. The cars' windows stay solid: their cabs are empty.
- **Something to ride or board:** list its seats in `passengers`; `test/carriers.test.js` checks that everyone rests on it.
- **Plant:** nothing extra; the wind bends any mesh. Seasons are separate files (`forms`).

Clips play in place, without root motion, and loop seamlessly. One-off clips end in a pose that can be held.

**File**

- `.glb`, about 1 MB or less once compressed.
- A few thousand triangles for a prop; tens of thousands at most for a character.
- Origin at the base, facing +Z; otherwise record `yaw` or `axes`. Record `size` unless the file is in metres.

**Licence**

- CC0, or one that allows redistributing the file in a public repository (CC-BY with credit is fine).
- Not Mixamo characters, MetaHuman, standard Sketchfab or most paid stores.

**Where to look**

- Quaternius first (`quaternius()` in `shared/catalog/sources.js`), then [Poly Pizza](https://poly.pizza) (`polypizza()`).

## Steps

1. Add an entry under its category in `shared/catalog/`. The fields are listed at the top of `shared/catalog/index.js`. A new category also needs a word in `CATEGORIES`.
2. `npm run assets` downloads, compresses and credits the file, then updates [ASSETS.md](ASSETS.md).
3. `npm test` checks that every clip, node and material the entry names is in the file.
4. `npm run probe -- "a sentence using it"`. Adjust `describe` until Jev picks it reliably.
5. Check its size, clips and forms in the model gallery (the cube button).
6. For a seat or a person, run `npm run sit:matrix`.

Models Jev never casts go elsewhere: the scenery's own (falling leaves) in `scenery.js`, the interface's (the start screen's book) in `UI_MODELS`.

## The pipeline

`scripts/fetch-assets.js`:

- Compresses geometry with Meshopt, or Draco for models with rotating parts, whose pivots Meshopt would move.
- Converts textures to WebP, 2048 px at most.
- Trims animation libraries to the clips the catalog uses.
- Writes credits to `assets/CREDITS.md` and `assets/credits.json`.

Some sources must be downloaded by hand into `assets/downloads/` (Sketchfab models, named with `downloaded()`, and Kenney's particle pack). The script says which file is missing and where to put it.

Entries can also fix a model as it is built: recolour it, simplify it, drop parts or repair its skeleton (the fields marked * in `shared/catalog/index.js`).
