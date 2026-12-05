# How jev-and-3d works: questions and mappings

The app draws one page of a children's story at a time. Each asset is a data entry in `shared/catalog/`, filed under a category path such as `animals/mammals` or `objects/furniture/seating`. The modules are `animals.js`, `people.js`, `plants.js`, `vehicles.js`, `objects.js`, `settings.js` and `scenery.js` (sky, distant land and particle models), with shared action vocabularies in `actions.js`; everything is listed in [ASSETS.md](ASSETS.md). The questions for it are built from that entry (`shared/questions.js`), and Jev's answers are mapped to render targets (`shared/interpret.js`). The browser then eases every target each frame (`client/scene/`).

## Design rule: the model decides

Every choice about the scene, stated or not, is a Jev answer: who is on stage, the place, the camera, lighting, weather, particles and ground. Questions ask what a director would choose for this moment, so unstated things are inferred from tone, setting and action, while anything the text states wins. Additions the text doesn't state (weather, particles, things in the sky) wait until the story makes the place and moment clear, and show only when Jev is fairly sure (below a 35% chance, nothing), so a vague page shows just what it says. The code defines what each answer looks like ("night" is a dim blue sun) and never adds its own "if X then Y" rules about what appears. When a scene comes out wrong, change the question, `STATE_TASK`, the request plan or the order of decisions, the model, or the asset, not a special case in code.

## One update

```
page being typed + earlier pages (context)
     ──► request 1: scene questions, casting slots, one "any …?" per category,
              presence of every subject, and details of subjects on stage
              │ interpret: who is on stage now? which place?
              └─► request 2 (only if a subject just appeared or the place changed):
                  the new subjects' details, and how a new place's land lies
answers ──► plan (targets) ──► three.js eases toward them
```

An update asks about 270 questions (about 26k input tokens, roughly $0.001, 200–450 ms). Earlier pages add up to about 1,500 tokens. A second request, when needed, adds about 10–40 questions (13–15k tokens, about 100–150 ms). Guidance shared by all presence questions sits once in the request's state (`STATE_TASK`) rather than in each question. `npm run probe -- "text"` prints the plan for any text; `npm run probe -- --story "page 1" "page 2"` draws pages in sequence.

## Story pages

A story is a list of pages. The request state holds the page being drawn (`page`) and the earlier pages (`story`, the most recent ones that fit in `STORY_CHARS`, 6,000 characters). `STATE_TASK` tells Jev to draw only the page, using the earlier pages to resolve who "she" or "the dog" is and to keep the place, time and weather unless the page changes them. A character from earlier pages appears only if the page includes or implies it. Each page is cast afresh, so a generic character ("a girl") can be drawn with a different model on a later page.

Enter adds the draft as a page. Each page keeps the plan it was drawn with, so the pager shows earlier scenes without asking Jev again. Stories are saved in the browser's localStorage (`client/scene/stories.js`) as `{ id, created, updated, pages: [{ text, plan }] }`. Each visit starts on a new story; saved ones open from **Stories**, which can also export stories to a JSON storybook file (`{ format: 'jev-and-3d.storybook', version: 1, exported, stories }`) and import one back: imported files are validated page by page, stories already saved are skipped and a taken id gets a new one, so nothing is overwritten. Because saved pages hold plans, a change to the shape `interpret()` returns must keep older saved plans loadable.

Requests run one at a time. While one is in flight, the queue keeps the latest draft plus any added page still waiting for its scene, so a page added mid-request is always drawn. Answers that arrive for a page no longer on stage are stored with that page but not shown, and answers from a story that has since been closed are dropped.

## How a scene builds up

A new page's scene fills in over several frames rather than all at once, so the frame rate holds:

- Each model joins the scene once its shaders are compiled in the background (`post.compile`, three.js's `compileAsync` in the render pipeline's scene pass), and a fitted interaction rig the same way; until then the camera waits for the cast as before.
- The plants are made one species per frame, their far impostors bake while the scene keeps drawing, and the whole set shows at once when its shaders are compiled. The stage hands each bake back its render settings after every frame, and each species bakes in a compile turn of its own (`post.exclusive`), so no model's shader compile is paused halfway meanwhile. threejs-scatter 0.1.0 stores its impostor pictures upside down for three.js r187; `place.js` flips them back after each bake.
- The land (terrain, sea and rivers) is made while the start screen shows, one part per frame.

## Start screen

Before a story has any pages, the stage shows a start screen (`client/scene/intro.js`). An open storybook (Quaternius, CC0, listed in `UI_MODELS` so Jev is never asked about it) floats and sways while sparkles rise from its pages, in front of an animated night sky drawn by a shader: drifting clouds, aurora ribbons, twinkling stars and a glow behind the book. Typing the first page eases the camera down into the book's pages (and back out if the box is cleared). When the first scene arrives, the book grows past the camera as it fades, so the scene appears from inside it; clearing the box on an empty story brings the start screen back. The exit runs on a fixed clock (0.6 s, or 1.1 s for the dive) and fades the book fully out before the camera turns to the scene.

## Debug panel and model gallery

Two buttons sit at the top right. The bug opens the debug panel (`client/scene/panel.js`): every answer from the last update with its probabilities, the cast, latency, token count and the raw response.

The cube opens the model gallery (`client/scene/gallery.js`), which needs no Jev request. It lists every subject in the catalog, grouped by category, with search and category filters. Thumbnails are drawn one at a time, only for cards scrolled into view, by a separate offscreen renderer. Each model loads through `Subject` in `client/scene/subject.js`, so the stage reuses files the gallery has already downloaded. Opening a card shows a live viewer you can orbit, with the model's description, look, size and credit. It starts on the model's idle clip, and buttons play its other clips or switch its forms. The gallery shows each model still and on its own: travelling, elevation and ground-cover patches are turned off, and models are framed from the size measured when they are loaded.

## Who is on stage

Each subject is shown when any of these holds. The numbers are in `THRESHOLDS` in `shared/interpret.js`.

| Rule | Example |
|---|---|
| Its own `present` answer is ≥ 0.85 (or ≥ 0.5 when it is alone in its category). | "a red sports car" → car 0.98 |
| A casting slot picked it ("which model best depicts the Nth character or thing the page is about?"), and its own presence is ≥ 0.3. If a sibling in its group was named outright, the slot must be ≥ 0.9, because later slots tend to re-cast the same thing ("a witch dances" would also cast the dancer at 0.6). | "an angry robot and a sad witch" |
| Its category's "any …?" answer is yes, and it is the best-fitting member with some evidence of its own (presence ≥ 0.15 plus a casting slot ≥ 0.25, or presence ≥ 0.3). | "a person walking" → casual man |
| Its category's answer counts several kinds ("how many different kinds of …?"), and its own presence is ≥ 0.7. The slots sometimes skip a thing they take for part of the room. | "sat on the sofa next to an armchair" → sofa and armchair |

When the slots ran out of new things (one repeats), a member no slot picked is left out as a second reading of a sibling that was picked ("a wooden chair" is also a plain chair), unless the category's answer counts several kinds.

Each category is a group, and its generic word comes from `CATEGORIES` in `shared/catalog/index.js` ("a chair" → `objects/furniture/seating`). Within a group, a generic word shows only one member: "a bird" gives one bird, not three. Subjects already on stage need less to stay (hysteresis), so they don't flicker while you type. Something the catalog lacks ("a camel") selects nothing, and a note above the text box says so.

## Questions → mappings

Distributions are blended rather than snapped to the top answer, as jev-face does with its poses.

| Question (type) | Asked for | Mapping |
|---|---|---|
| `scene.place.setting` (choice) | always | The kind of place (`shared/catalog/settings.js`): one of threejs-biomes' biomes (grassland, woodland, coast, desert, ice…), a city street, open water or indoors, inferred from who is there and what they do when the text doesn't say. It changes only when another overtakes the current one by 0.15. Outdoors (`place.js`, `land.js`): a threejs-biomes world made of that one biome, drawn 300 m round the camera, with threejs-water's sea and rivers. The biome's own temperature and moisture set the world's climate, and the stage stands nearest the origin where the biome is; open water puts it out at sea far from land, a city street adds three.js's CityGenerator. The plants are the biome's own scatter table, grown by threejs-trees and spread by threejs-scatter as far as the land is drawn: full meshes near, simplified and then impostors (baked pictures) farther off; none grow on the cast, between the cast and where the shot stands, in water or in the city. Indoors the studio backdrop shows |
| `scene.place.water` (choice), `hills` (score), `mountains` (yes/no) | when a place on land changes | How its land lies: water behind the stage as the camera first sees it (a river, or the sea's shore 12 m off), how hilly the land is, mountains far off. Models that float settle on water deep enough for their size; the rest on dry ground |
| `scene.place.skyline` (score) | always | Height of what surrounds the place, which sets how high the moon and rainbow sit |
| `scene.lighting.mood` (choice) | always | The likeliest of 10 presets: sun colour, height and intensity; fill; exposure; environment strength; tint; fog colour; ocean sun |
| `scene.lighting.direction` (choice) / `rim` (score) / `spotlight` (yes/no) | always | Sun direction relative to the camera; backlight as a share of the sun; a spot on the main subject that dims the rest |
| `scene.camera.main` (choice among the cast) | when two or more subjects are cast | The main subject: what close shots frame, the camera follows and occluders fade for |
| `scene.camera.shot` / `side` / `move` (choice), `lens` (score), `tilt` (yes/no) | always | Blended framings of the whole cast, each keeping the main subject at least a set share of the frame (subjects a fitted interaction rig stands in for are framed where the rig draws them), circular mean of the sides, over the shoulder, follow / push in / pull back / orbit (a partial turn that settles) / pan / handheld, each only as far as Jev is sure of it (otherwise still), field of view, Dutch angle. A view moved with the mouse or keys stays until another page is shown |
| `scene.look.glow` / `vignette` (score), `grade` (choice), `miniature` (yes/no) | always | Bloom around what gives off light (flames, bulbs, the moon, the sun), dark edges, colour grade, miniature look (three.js depth of field focused on the cast) |
| `scene.fog.density` / `ground` (score), `color` (choice) | always | One fog: haze that thickens with distance, mist lying low over the ground, its tint |
| `scene.sky.clouds` (score), `moon` (choice), `stars` / `shooting_stars` / `rainbow` (yes/no) | always | Clouds: not drawn until there is a sky again (docs/TODO.md); moon model, star particles, rainbow model |
| `scene.precipitation.type` (choice) × `amount` (score), `lightning` (yes/no) | always | Rain streaks, snowflakes or hail; lightning flashes |
| `scene.wind.strength` (score) | always | Plant sway, waves, rain slant, snow drift, gusts, particle drift |
| `scene.particles.*` (yes/no each) | always | Fireflies, falling leaves or petals, bubbles, dust, sparkles, confetti |
| `scene.ground.snow` / `puddles` / `current` (score) | always | Snow lying above a snow line that falls as the answer grows, wet plants, the river's flow speed |
| `cast.unlisted` (yes/no) | always | A note above the text box when the page names a person, creature or object no model can show (Jev at least 0.75 sure) |
| `cast.slot1–5` (choice of model) + `group.*.present` (none, one or several kinds) | always | Casting (see above) |
| `<id>.present` (yes/no) | every subject | On stage or not ("one of who or what the page is about, not only part of the place?"); shown in the panel. Scenery is never cast: a forest's trees or a meadow's flowers come from the place answers, drawn by the place itself |
| `count` (choice 1/2/3/4/6/8) | details | Number of instances, in a jittered grid, or scattered patches for ground cover |
| `side` / `depth` (choice) | details | Probability-weighted position. "Unspecified" leaves the automatic row layout. |
| `size` (score) | details | Scale 0.35× … 2.8× real size (2^((score−2)·0.75)) |
| `facing` (choice) | details | Circular mean of the facing angles, weighted by probability |
| `on` / `by` / `faces` (choice among the cast), `by_side` (choice) | details, once another subject is on the page | Placement among the cast (`layout.js`): a subject on top of another rests on that one's broadest upward surface (a desk's top, a sofa's cushions; several share its width); one beside another stands off its front, back, left or right side, turned toward it; `faces` turns it toward another subject. Answers below 0.5 place nothing, `on` wins over `by`, and when links run in a circle the least certain is dropped. A fitted rig (sitting) goes and turns where its seat would; several people sitting on one seat each get an equal share of its width, and a seat too narrow for them declines: then they stand beside it instead (idle, facing the way it does). Several on the same side of a model stand one after another |
| `motion` (choice of clips) | animated subjects | The likeliest clip plays (cross-faded on a change): blending different actions leaves the body between them. Human characters choose among 47 shared library actions (sit, dance, cry, fish, punch…). |
| `form` (choice) | subjects with forms (trees, bushes, cactus) | Swaps the model for that form (summer / autumn / snow / dead; plain / flowering) |
| `pace` (score) | anything that moves | Playback and travel speed 0.4× … 1.6× |
| `travel` (yes/no) | walkers and drivers | Moves along its heading in a front lane, turns round in a half circle at the end and walks back one lane over, round and round. The wheels roll with the speed. |
| `gesture` (choice) | mannequin | Additive clip weights |
| `color` (choice) / `variant` (choice) | subjects with `colors` / `variants` (none in the current catalog) | Linear blend of palette colours / KHR_materials_variants swap |
| `toggle` (yes/no) | subjects with `toggle` (none in the current catalog) | Scrubs an authored clip (a door) toward its most-open keyframe |
| `spin` (yes/no) | ceiling fan | Blade speed |
| `rock` (yes/no) | rocking chair | How far it rocks back and forth |
| `afloat` (yes/no) | boats (`bob`) | How much it heaves, rolls and pitches on the water; still when beached |
| `light` / `emit` (choice) | details | Glow and a point light in the chosen colour (fire flickers); the brightest casts shadows; smoke, sparks, steam, sparkles or bubbles from it |
| `emotion` (choice) + `intensity` (score) | robot | Probability-weighted blend of the character's expression morphs |

Some things need no question: plants sway with `scene.wind.strength`, butterflies flap (`flap`), flames lick while a fire burns (`flames`), the wall clock shows the real time, and anything between the camera and the main subject turns see-through.

## One model, many abilities

The catalog prefers one model that can do many things over several that each do one:
- **Humanoid action library.** Every human character (VRM, Mixamo or Quaternius skeleton) gets the same 47 actions. They are retargeted at load time (`client/scene/retarget.js`) from Quaternius's Universal Animation Library, plus samba from Mixamo.
- **Animal families.** Each family shares one vocabulary (`shared/catalog/actions.js`): mammals have 11–12 actions (graze, walk, gallop, leap, attack, flinch, collapse…), dinosaurs 6, fish 6.
- **Forms.** One tree can be summer, autumn, snowy or dead, rather than four separate trees.

## How Jev tells similar models apart

Every presence question includes the model's `describe` text, so `describe` is what separates similar models ("plain layered cake" vs "birthday cake with candles"). Casting slots list every model by label only, to keep the request small. When two models keep being picked for the same thing, make them one subject with `forms` (see the cake).

## Adding an asset

What an asset must be (stylized, animated, licensed for redistribution) and the steps to add one are in [ADDING-ASSETS.md](ADDING-ASSETS.md).
