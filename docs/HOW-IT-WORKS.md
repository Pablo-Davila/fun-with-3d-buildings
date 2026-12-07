# How jev-and-3d works: questions and mappings

The app draws one page of a children's story at a time. Each asset is a data entry in `shared/catalog/`, filed under a category path such as `animals/mammals` or `objects/furniture/seating`. The modules are `animals.js`, `people.js`, `plants.js`, `vehicles.js`, `objects.js`, `settings.js` and `scenery.js` (sky, distant land and particle models), with shared action vocabularies in `actions.js`; everything is listed in [ASSETS.md](ASSETS.md). The questions for it are built from that entry (`shared/questions.js`), and Jev's answers are mapped to render targets (`shared/interpret.js`). The browser then eases every target each frame (`client/scene/`).

## Design rule: the model decides

Every choice about the scene, stated or not, is a Jev answer: who is on stage, the place, the camera, lighting, weather, particles and ground. Questions ask what a director would choose for this moment, so unstated things are inferred from tone, setting and action, while anything the text states wins. Additions the text doesn't state (weather, particles, things in the sky) wait until the story makes the place and moment clear, and show only when Jev is fairly sure (below a 35% chance, nothing), so a vague page shows just what it says. The code defines what each answer looks like ("night" is a dim blue sun) and never adds its own "if X then Y" rules about what appears. When a scene comes out wrong, change the question, `STATE_TASK`, the request plan or the order of decisions, the model, or the asset, not a special case in code.

## One update

```
page being typed + earlier pages (context)
     ──► request 1: scene questions, one "any …?" per category, and the model
              questions and details of what is on stage
              │ interpret: which place? which categories may the page be about?
              ├─► request 2 (only for a new category or place): those categories'
              │   model questions, and how a new place's land lies
              │ interpret: who is on stage now?
              └─► request 3 (only if a subject just appeared): its details
answers ──► plan (targets) ──► three.js eases toward them
```

An added page first gets a beat plan (one small request), then this update runs once per moment (see [Pages that tell several moments](#pages-that-tell-several-moments)).

Request 1 asks about 60 questions (about 5k input tokens) on a new page, growing to 100–190 (12–27k) as categories with many models come on stage. Requests 2 and 3, when needed, add 5–60 questions each (1–15k tokens, about 70–150 ms). Earlier pages add up to about 1,500 tokens. Guidance shared by all questions sits once in the request's state (`STATE_TASK`) rather than in each question. `npm run probe -- "text"` prints the plan for any text; `npm run probe -- --story "page 1" "page 2"` draws pages in sequence.

## Story pages

A story is a list of pages. The request state holds the page being drawn (`page`) and the earlier pages (`story`, the most recent ones that fit in `STORY_CHARS`, 6,000 characters). `STATE_TASK` tells Jev to draw only the page, using the earlier pages to resolve who "she" or "the dog" is and to keep the place, time and weather unless the page changes them. A character from earlier pages appears only if the page includes or implies it. Each page is cast afresh, so a generic character ("a girl") can be drawn with a different model on a later page.

Enter adds the draft as a page. Each page keeps the plan it was drawn with, so the pager shows earlier scenes without asking Jev again. Clicking a page loads its text into the box to edit (the new page's draft is put aside until the edit ends); the edit is drawn as it is typed from the page before it, and Enter replaces the page and plans its moments again. Later pages were drawn with the old page as context, so their saved scenes are dropped and they are drawn again in order, each from the new scene before it. Stories are saved in the browser's localStorage (`client/scene/stories.js`) as `{ id, created, updated, pages: [{ text, plan, work, beats }] }`.

### Pages that tell several moments

A page often tells a sequence of actions that one scene can't show ("the wolf knocked on the door, rushed inside, and Grandmother hid in the wardrobe"). While a page is typed, the draft is drawn as one scene, as before. Once it is added (Enter), the whole page is known, and it is drawn as the moments ("beats") it tells, without asking the reader (`shared/beats.js`, `server/beat-decision.js`, `POST /api/beats`):

1. **Beat plan.** The page is cut into numbered parts (sentences, even when typed in lower case; their comma-separated clauses, where one under five words, such as "Luckily,", joins the next; and two actions joined by "and" or "then", such as "throws the apple and kicks anna", when each side has at least two words) only so that Jev can say where a moment starts. One small request (`BEATS_TASK` plus the parts, usually 3–10 questions) asks how many moments the page needs (`beats.count`, one to four), then whether each part starts a new moment (`beats.starts.<n>`). The count is decided first, raised to the number of starts Jev thinks likely (at least 0.5), so a likely start always splits the page; the likeliest starts (at least 0.3) then split the parts. A page of one part needs no request, and a page Jev keeps as one moment keeps the scene its draft was drawn with.
2. **Each moment** is drawn by the usual request plan, with the page up to the end of the moment as `page` and the moment as `moment` in the state (`pageUntil`; `STATE_TASK` tells Jev to draw only the moment, with the page before it as context). What the page tells later is left out, so it can't leak into an earlier moment. Each moment carries the cast and place over from the one before (hysteresis, as while typing), and every moment after the first asks `scene.place.same` about the moment before it.
Each moment plays one object interaction (give, throw, kick…). When a moment asks for several, any that can't be carried out (a sit with no seat in the scene, a target not on stage) is set aside rather than blocking the one that can; two that both can still block, since only one plays at a time.
3. **Playing.** Adding a page turns it over to a blank page (see below), so its moments are planned and drawn out of sight; they play when the page is shown again (from the pager or the list). A page shown plays its moments in turn, each held 4–9 s by the length of its text, and stays on the last; moments still being drawn are waited for. Between moments everything stops where it is, and that picture is held as a still (`#still`, `crossFade` in `client/scene/app.js`; `stage.snapshot` copies the frame) that softens a little while the next moment is built behind it (cast loaded and placed, light, weather and lens set at once, its interaction fitted and compiled, the camera cut to it) until frames run smoothly, at most 8 s. The still then dissolves into the new moment (1.1 s), and only then does the moment's interaction start, from its first frame, so none of it plays hidden; its hold starts there too. Clicking the page replays it. The status line shows "scene 2 of 3".

A page drawn as moments saves them as `beats: [{ text, plan, work }]`, and its `plan` and `work` are the last moment's, so the next page continues from where the page ends (and a version of the app without moments shows the page's final scene). A page without `beats` (every page saved before moments existed) is one scene. A storybook file keeps each page's text only (`{ format: 'jev-and-3d.storybook', version: 1, exported, stories: [{ pages: [{ text }] }] }`), so sharing one does not share the scenes Jev decided; the format's version is unchanged, and an older file that still includes plans and moments is read as its page texts, with those scenes left out. Opening a page that has no scene asks Jev to draw it. Each visit starts on a new story; saved ones open from **Stories**, which can also export stories to a JSON storybook file and import one back: imported files are validated page by page, stories whose pages are already saved are skipped and a taken id gets a new one, so nothing is overwritten. Because saved pages hold plans, a change to the shape `interpret()` returns must keep older saved plans loadable.

Requests run one at a time. While one is in flight, the queue keeps the latest draft plus any added page still waiting for its scene, so a page added mid-request is always drawn. Answers that arrive for a page no longer on stage are stored with that page but not shown, and answers from a story that has since been closed are dropped.

## How a scene builds up

A new page's scene fills in over several frames rather than all at once, so the frame rate holds:

- Each model joins the scene once its shaders are compiled in the background (`post.compile`, three.js's `compileAsync` in the render pipeline's scene pass), and a fitted interaction rig the same way; until then the camera waits for the cast as before.
- The plants are made one species per frame, their far impostors bake while the scene keeps drawing, and each species shows as soon as its shaders are compiled; a new place's old plants go at once. The stage hands each bake back its render settings after every frame, and each species bakes in a compile turn of its own (`post.inTurn`), so no model's shader compile is paused halfway meanwhile. threejs-scatter 0.1.0 stores its impostor pictures upside down for three.js r187; `place.js` flips them back after each bake.
- The land (terrain, sea and rivers) is made while the start screen shows, one part per frame, and then every shader the scene can draw (sky, stars, sea, ground, effects) is compiled in the background, once, under the sky's light, while every model file downloads (kept as bytes, parsed when first shown). A model's own shaders compile when it is first cast (about a second each, one at a time), since which models a story needs isn't known beforehand. A shader compiled when something is first drawn stalls the GPU for 0.1–0.5 s, so whatever is part of every shader stays fixed: the same lights are always in the scene (one off is dark, not removed), the glow and vignette are always in the effects, and the sea always reflects the sky's light. Shadows and the plants' impostor bakes still compile when first drawn.

## Start screen

Before a story has any pages, the stage shows a start screen (`client/scene/intro.js`). An open storybook (a model, `UI_MODELS` in the catalog) floats and sways while sparkles rise from its pages, in front of an animated night sky drawn by a shader (`client/scene/night.js`): drifting clouds, aurora ribbons, twinkling stars and a glow behind the book. Asking Jev for the first page eases the camera down onto the book's pages (and back out if the box is cleared); clearing the box on an empty story brings the start screen back.

The page opens on blank paper with only a short line in the middle of the text bar (unfilled and unbordered). It fills as everything loads (`endOpening` in app.js): half for the model files downloaded, half for the stage (`ready` in `client/scene/stage.js`: the land made and the shaders compiled) with its frames running smoothly. Once full, its head runs on, curving down at the bar's right edge, and round it into a ring, the line's tail following it in quickly, so the stroke draws a G as it goes; "Once upon a time…" types out where the line was in Kalam (the box's handwriting), and the bar takes its paper fill and border and moves down to its place, and the start screen fades in, ready to type in. The text bar and the story above it are whitish paper written in dark ink, the box's text handwritten. The book floats still while the first page is typed. When typing pauses and Jev is asked (`DEBOUNCE_MS`), the camera moves down onto the book's pages, and as soon as they fill the screen (`zoomIntro`, at most `VEIL.zoom`) a blank page (`#veil`) fades in over it; it stays while Jev answers, the cast loads behind it and the camera cuts to its framing, and lifts once frames run smoothly again (`VEIL` in app.js). The land and plants then fill in round the scene.

Pressing Enter adds the page and turns it over in a storybook built in code (`client/scene/book.js`: a soft-edged cover, a thick block of pages on each side rising in a rounded curve from the spine, a leaf with rounded corners lying on each; `client/scene/turn.js` turns it, drawn by the stage in place of the picture, in the same drawing style). A page's picture is the stage's view drawn again `TALLER` than the screen (`stage.snapshot` with `page`), its middle the screen's picture, and the page has its proportions, so pages are less wide than the screen; the camera starts looking straight down on the page from as near as its width fills the screen, so the view shows exactly the screen's picture and the switch from the stage shows no seam. The camera eases back to see the book lying open in front of the start screen's night sky, the pages settling into their curve, the leaf lifts and curls over onto the left (a finely divided sheet bent in its TSL shader, the corner nearer the reader leading), and the camera moves down into the blank page beneath (`turnPage` in app.js; every page in the book is a still, and the book is a few thousand vertices, so frame rate is unaffected). The next page's scene comes in on that blank page as it is first drawn, as the first page's does. Moving to another page's scene from the pager or the list turns the book the same way once the new scene is built behind it: forward to a later page, back to an earlier one, with up to two blank leaves before it when going back several pages, curling back from the left. Past the last page, the pager turns forward to the page being written: its draft's scene, or the blank page.

## Debug panel, model gallery and drawing styles

Three buttons sit at the top right. The bug opens the debug panel (`client/scene/panel.js`): every answer from the last update with its probabilities, the cast, latency, token count and the raw response.

The cube opens the model gallery (`client/scene/gallery.js`), which needs no Jev request. It lists every subject in the catalog, grouped by category, with search and category filters. Thumbnails are drawn one at a time, only for cards scrolled into view, by a separate offscreen renderer. Each model loads through `Subject` in `client/scene/subject.js`, so the stage reuses files the gallery has already downloaded. Opening a card shows a live viewer you can orbit, with the model's description, look, size and credit. It starts on the model's idle clip, and buttons play its other clips or switch its forms. The gallery shows each model still and on its own: travelling, elevation and ground-cover patches are turned off, and models are framed from the size measured when they are loaded.

The pencil opens the drawing styles (remembered between visits). A style replaces the picture with a drawing of it, made in `client/scene/post.js` from the picture as shown (after tone mapping); the page turn is drawn in it too, its pages' pictures (drawn in it already) left as they are:

- **Pencil** (`client/scene/pencil.js`): paper shaded in graphite by the picture's brightness, with strokes along its main shapes (brightness edges in the softened picture, thinned to their middle; small things only where they stand out strongly, so faint texture like ripples is left out), where surfaces face differently (per-pixel noise breaks these into scribbles), and where one surface passes in front of another nearby (depth jumps; faded out from 100 to 300 m, where distant waves would fill the water in). Scenery strokes are twice as thick as the cast's (story models), which the scene pass marks alongside each surface's facing.

For the styles the scene pass renders an extra target, always (changing its targets would rebuild every material's shader): which way each surface faces.

The looks the styles are modelled on (painterly brush strokes are not built yet):

| Style | Reference | Technique | Code we may use |
|---|---|---|---|
| Pencil (built) | [Pencil lines](https://tympanus.net/Tutorials/PencilLines/) | Sobel edges in brightness and surface facing (we add depth jumps and leave out the wobble) | Yes, MIT ([mayacoda/pencil-lines](https://github.com/mayacoda/pencil-lines)); ported |
| Painterly brush strokes | [Voxel Paris](https://mclee.dev/lab/voxel-paris/) (PainterlyPass) | Brush strokes placed from the depth buffer | Check [minchenlee/three-painterly](https://github.com/minchenlee/three-painterly) |

## Who is on stage

Casting runs in two rounds, so Jev never reads every model:

1. **Categories.** One yes/no per catalog category: "Is any bird (such as flamingo, parrot, stork) one of who or what the page is about, not only part of the place?" The categories are the catalog's folders, their general words come from `CATEGORIES` in `shared/catalog/index.js`, and the examples are the models' labels.
2. **Models**, only in categories at ≥ 0.3:
   - one yes/no per model ("Is the shiba inu dog the closest model for one of who or what the page is about?"), with its `describe` text;
   - how many different kinds of that thing the page is about (a score, 1 to 5);
   - which model fits best (a choice).

Who is on stage, per category (numbers in `THRESHOLDS` in `shared/interpret.js`):

| Rule | Example |
|---|---|
| The models said yes to (≥ 0.5), as many as the likeliest count, by best fit (a model already on stage wins a near-tie). Any number of categories and models can be cast. | "a dog and a wolf" → wolf, husky; "her dog" → shiba only, though the husky also said yes; "the sofa next to an armchair" → both |
| A category said yes to (≥ 0.5) with no model said yes to: its best model, when its own yes/no gives it some support (≥ 0.3). | "a bird sat on a bench" → parrot; "she cut an apple" casts no axe, though a knife is a tool |

People are split by gender: men, women, and other figures (robot, mannequin). Someone the text gives no gender ("a friend", "the doctor") has their own yes/no (`cast.people.unstated`), and the men's and women's questions leave them out; if yes, the server picks man or woman at random (`cast.people.as`, keeping the kind of anyone already on stage) and that kind's best model is shown, unless one of that kind is cast already. Roles a model shows ("a farmer", "an astronaut") are not counted as unstated. Which kinds this applies to is data (`UNSTATED` in `shared/catalog/index.js`).

**Who plays whom.** When two or more characters of one kind (people, or animals) are cast, "the girl" in a question could be any of them ("anna gives the apple to elsa": both a girl and a woman would be asked, and both answer for both). So one small request asks, for each character model, which word of the text names the character it plays (`<id>.character`, options: words of the page and recent pages, plus the role it had just before); the likeliest pairs are matched one word per model (`assignRoles`). From then on every question calls the model by its role too ("the girl (anna)", `withRoles`), and the roles are carried to the next moment or page (`plan.roles`, sent back as `roles`). They are asked afresh each time, with the role it had before as a hint; one on stage whose role changes is asked its questions again.

Subjects already on stage need less to stay (0.35), and a general word keeps the model already shown, so nothing flickers or swaps while you type. Something the catalog lacks ("a camel") selects nothing, and a note above the text box says so.

## Questions → mappings

Distributions are blended rather than snapped to the top answer, as jev-face does with its poses.

| Question (type) | Asked for | Mapping |
|---|---|---|
| `scene.place.setting` (choice) | always | The kind of place (`shared/catalog/settings.js`): one of threejs-biomes' biomes (grassland, woodland, coast, desert, ice…), a city street, open water or none (blank paper, when nothing hints at a place), inferred from who is there and what they do when the text doesn't say. When the story has earlier pages, `scene.place.same` (yes/no) asks whether this page is in the same place as the previous one; if so (≥ 0.5) the place and its land are kept as built. Otherwise it changes only when another overtakes the current one by 0.15. Outdoors (`place.js`, `land.js`): a threejs-biomes world made of that one biome, drawn 300 m round the camera, with threejs-water's sea and rivers. The biome's own temperature and moisture set the world's climate, and the stage stands nearest the origin where the biome is; open water puts it out at sea far from land, with the seabed lowered to 30 m for 1.2 km round (a ship sails a few hundred metres each way) (any land there sunk) so the storm waves' troughs never reach it, and with no ground in sight none is drawn; a city street adds three.js's CityGenerator. The plants are the biome's own scatter table, grown by threejs-trees and spread by threejs-scatter 100 m round the camera: full meshes near, simplified and then impostors (baked pictures) farther off (both mesh levels cast shadows), with small plants (shrubs, ferns, rocks) kept as meshes farther in sparse places (up to 4× in a meadow, by how sparse the biome's plants are next to a woodland's); none grow on the cast, the travellers' lanes, between the cast and where the shot stands, or in water (floor plants such as grass grow right up to the cast); within one place that cleared ground only grows, so plants are placed again only when a new shot or lane reaches past it, and none at all on a city street or out on open water. When nothing in the story hints at a place, Jev answers `none`, and no place is drawn: the scene stands on blank paper, as it does before a page's place is decided. |
| `scene.place.water` (choice), `hills` (score), `mountains` (yes/no) | when a place on land changes | How its land lies: water behind the stage as the camera first sees it (a river, or the sea's shore 12 m off), how hilly the land is, mountains far off. Models that float settle on water deep enough for their size; the rest on dry ground |
| `scene.lighting.sky` (choice) | always | How light the sky is, the likeliest of 3 presets (light; sunset or sunrise; dark: night, dusk or a dark storm sky, even by day): sun colour, height and intensity (the sky's sunlight, @pmndrs/sky); the sky's sun height and haze; fill; exposure; environment strength; tint; ocean sun; how bright rain shows; the water's foam colour |
| `scene.lighting.direction` (choice) / `spotlight` (yes/no) | always | Key light direction relative to the camera: the sun's by day, the moon's at night (it stands as high as the sun is low); a spot on the main subject that dims the rest |
| `scene.camera.main` (choice among the cast) | when two or more subjects are cast | The main subject: what close shots frame, the camera follows and occluders fade for |
| `scene.camera.shot` / `side` / `move` (choice), `lens` (score) | always | Each shot measures what it frames as drawn now (the whole cast, or the main subject for close shots; a fitted interaction rig's parts where the rig draws them) and stands as far off as makes it fill the shot's share of the visible picture (`SHOT_PRESETS` in effects.js), a cast shot coming closer when the main subject would be too small; shots blended by their chances, the likeliest side measured from the way the main subject faces (so a side shot shows it side-on, whatever moves crossing the picture), over the shoulder, push in / pull back / orbit (a partial turn that settles) / pan / handheld, each only as far as Jev is sure of it (otherwise still), field of view. The camera moves with the main subject wherever it goes (walking, flying, afloat, up a slope), so it is never left behind; a change of framing eases in, and a new shot cuts. A view moved with the mouse or keys stays until another page is shown. Left-drag pans (moves the camera across the picture), right-drag orbits the camera round the point it is looking at, and scroll zooms (OrbitControls; on touch, one finger pans and two zoom and orbit). The camera stays above the ground, and above the water right under it, rising as crests pass |
| `scene.look.glow` (score) | always | Bloom around what gives off light (flames, bulbs, the moon, the sun) |
| `scene.fog.density` / `ground` (score) | always | The sky's fog (@pmndrs/sky), outdoors only, coloured by the sky behind it: how far one can see (10 km to 12 m), and mist lying low over the ground |
| `scene.sky.clouds` (score), `stars` / `shooting_stars` (yes/no) | always | Clouds: SkyMesh's cloud layer (three.js) on a see-through dome at the far plane (`client/scene/clouds.js`), its cover and thickness from the score, lit like a white surface (by the sun and moon, the sky's colour and the night's fill, less under its thicker parts) so it is never brighter than the models; an overcast sky also dims the sunlight (to `OVERCAST_SUN`) and the sky's light on the models and water (to `OVERCAST_SKY`), and a night sky's own glow (to `OVERCAST_GLOW`); a dark sky always has the sky's full moon and its moonlight; stars: the sky's stars (@pmndrs/sky); shooting-star particles |
| `scene.precipitation.rain` / `snow` / `hail` (yes/no each, "Is it raining?") × `amount` (score), `lightning` (yes/no) | always | Rain (three.js's WebGPU compute rain: streaks with ripples where they meet the ground or still water), snowflakes or hail, in a box round what the camera looks at that flakes left behind wrap back into as the camera moves, grown with its distance so a wide shot shows them as a close one does; lightning flashes |
| `scene.wind.strength` (score) | always | One wind for everything (`windSpeed`, `WIND_DIRECTION` in effects.js): Beaufort 0–10, at the Beaufort scale's speed, blowing the way the sea's waves run. It moves the waves, clouds (as if 400 m up), rain slant and drift, snow and other particles, and plant sway; gusts raise all but the waves |
| `scene.particles.*` (yes/no each, "Are leaves falling or blowing around?") | always | Fireflies, falling autumn or green leaves, petals, bubbles, sparkles, confetti |
| `scene.ground.snow` / `puddles` / `current` (score) | always | Snow lying above a snow line that falls as the answer grows, wet plants, the river's flow speed |
| `cast.unlisted` (yes/no) | always | A note above the text box when the page names a person, creature or object no model can show (Jev at least 0.75 sure) |
| `cast.<category>.any` (yes/no) | always | Whether to ask about the category's models (see above) |
| `<id>.present` (yes/no), `cast.<category>.count` (score), `cast.<category>.best` (choice) | categories the page may be about | Casting (see above); shown in the panel. Scenery is never cast: a forest's trees or a meadow's flowers come from the place answers, drawn by the place itself |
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
| `afloat` (yes/no) | boats (`bob`) | Whether it rides the sea's waves (threejs-water's own: raised and tilted to the surface under its bow, stern and sides) or rests level on land |
| `light` / `emit` (choice) | details | Glow and a point light in the chosen colour (fire flickers); the brightest casts shadows; smoke, sparks, sparkles or bubbles from it |
| `emotion` (choice) + `intensity` (score) | robot | Probability-weighted blend of the character's expression morphs |

Some things need no question: plants sway with `scene.wind.strength`, butterflies flap (`flap`), flames lick while a fire burns (`flames`), the wall clock shows the real time, and anything between the camera and the main subject turns see-through.

## One model, many abilities

The catalog prefers one model that can do many things over several that each do one:
- **Humanoid action library.** Every human character (VRM, Mixamo or Quaternius skeleton) gets the same 47 actions. They are retargeted at load time (`client/scene/retarget.js`) from Quaternius's Universal Animation Library, plus samba from Mixamo.
- **Animal families.** Each family shares one vocabulary (`shared/catalog/actions.js`): mammals have 11–12 actions (graze, walk, gallop, leap, attack, flinch, collapse…), dinosaurs 6, fish 6.
- **Forms.** One tree can be summer, autumn, snowy or dead, rather than four separate trees.

## How Jev tells similar models apart

Every model's yes/no includes its `describe` text, so `describe` is what separates similar models ("plain layered cake" vs "birthday cake with candles"). The category questions and the best-fit choice list models by label only, to keep the request small. Models that do the same job belong in one category (a kettle and a teapot in different categories can both be cast for one teapot). When two models keep being picked for the same thing, make them one subject with `forms` (see the cake).

## Adding an asset

What an asset must be (stylized, animated, licensed for redistribution) and the steps to add one are in [ADDING-ASSETS.md](ADDING-ASSETS.md).
