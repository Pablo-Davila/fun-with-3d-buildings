# How jev-and-3d works: questions and mappings

Each asset is a data entry in `shared/catalog/`, filed under a category path such as `animals/mammals` or `objects/furniture/seating`. The modules are `animals.js`, `people.js`, `plants.js`, `vehicles.js`, `objects.js` and `settings.js`, with shared action vocabularies in `actions.js`; everything is listed in [ASSETS.md](ASSETS.md). The questions for it are built from that entry (`shared/questions.js`), and Jev's answers are mapped to render targets (`shared/interpret.js`). The browser then eases every target each frame (`client/scene/`).

## One update

```
text ──► request 1: scene questions, casting slots, one "any …?" per category,
              presence of every subject, and details of subjects on stage
              │ interpret: who is on stage now?
              └─► request 2 (only if a subject just appeared): its detail questions
answers ──► plan (targets) ──► three.js eases toward them
```

With 194 subjects, an update asks about 234 questions (about 24k input tokens, roughly $0.001, 250–400 ms). When a new subject appears there is a second request of about 10–30 questions (about 100 ms). Guidance shared by all presence questions sits once in the request's state (`STATE_TASK`) rather than in each question. `npm run probe -- "text"` prints the plan for any text.

## Who is on stage

Each subject is shown when any of these holds. The numbers are in `THRESHOLDS` in `shared/interpret.js`.

| Rule | Example |
|---|---|
| Its own `present` answer is ≥ 0.85 (or ≥ 0.5 when it is alone in its category). | "a red sports car" → car 0.98 |
| A casting slot picked it ("which model best depicts the Nth thing mentioned?"), and its own presence is ≥ 0.3. If a sibling in its group was named outright, the slot must be ≥ 0.9, because later slots tend to re-cast the same thing ("an anime girl dances" would also cast the dancer at 0.6). | "an angry robot and a sad anime girl" |
| Its category's "any …?" answer is yes, and it is the best-fitting member with some evidence of its own (presence ≥ 0.15 plus a casting slot ≥ 0.25, or presence ≥ 0.3). | "a person walking" → casual man |

Each category is a group, and its generic word comes from `CATEGORIES` in `shared/catalog/index.js` ("a chair" → `objects/furniture/seating`). Within a group, a generic word shows only one member: "a bird" gives one bird, not three. Subjects already on stage need less to stay (hysteresis), so they don't flicker while you type. Something the catalog lacks ("a dragon") selects nothing and the status says it isn't in the catalog.

## Questions → mappings

Distributions are blended rather than snapped to the top answer, as jev-face does with its poses.

| Question (type) | Asked for | Mapping |
|---|---|---|
| `scene.place` (yes/no) + `scene.setting` (choice) | always | Setting. It changes only when another setting overtakes the current one by 0.15. Below 0.5 the studio backdrop is used. |
| `scene.light` (choice) | always | Blends 5 presets: sun colour, height and intensity; fill; exposure; environment strength; panorama tint; fog colour; ocean sun. |
| `scene.wind` (score 0–4) | always | Plant sway, ocean wave size and speed, rain slant, snow drift |
| `scene.weather` (choice) × `scene.precipitation` (score) | always | Number of rain streaks and snowflakes |
| `scene.fog` (score) | always | Exponential fog density |
| `scene.shot` (choice) | always | Blends wide / medium / close (fits the main subject) / low / high camera positions |
| `scene.unlisted` (yes/no) | always | "Part of that isn't in the catalog" status |
| `scene.slot1–5` (choice of model) + `group.*.present` (yes/no) | always | Casting (see above) |
| `<id>.present` (yes/no) | every subject | On stage or not; shown in the panel |
| `count` (choice 1/2/3/4/6/8) | details | Number of instances, in a jittered grid, or scattered patches for ground cover |
| `side` / `depth` (choice) | details | Probability-weighted position. "Unspecified" leaves the automatic row layout. |
| `size` (score) | details | Scale 0.35× … 2.8× real size (2^((score−2)·0.75)) |
| `facing` (choice) | details | Circular mean of the facing angles, weighted by probability |
| `motion` (choice of clips) | animated subjects | Clip weights equal the probabilities (cross-faded). Human characters choose among 47 shared library actions (sit, dance, cry, fish, punch…). |
| `form` (choice) | subjects with forms (trees, bushes, cactus) | Swaps the model for that form (summer / autumn / snow / dead; plain / flowering) |
| `pace` (score) | anything that moves | Playback and travel speed 0.4× … 1.6× |
| `travel` (yes/no) | walkers and drivers | Moves along its heading in a front lane, wrapping at the edges. The wheels roll with the speed. |
| `gesture` (choice) | mannequin | Additive clip weights |
| `color` (choice) / `variant` (choice) | subjects with `colors` / `variants` (none in the current catalog) | Linear blend of palette colours / KHR_materials_variants swap |
| `toggle` (yes/no) | subjects with `toggle` (none in the current catalog) | Scrubs an authored clip (a door) toward its most-open keyframe |
| `spin` (yes/no) | ceiling fan | Blade speed |
| `rock` (yes/no) | rocking chair | How far it rocks back and forth |
| `emotion` (choice) + `intensity` (score) | robot, anime girl | Probability-weighted blend of each character's expressions (robot: 3 morphs; VRM: happy, sad, angry, surprised, relaxed). A character with `reacts` also appears for a personal message and shows its recipient's reaction. |

Some motion needs no question: boats bob and roll (`bob`), plants sway with `scene.wind`, the wall clock shows the real time.

## One model, many abilities

The catalog prefers one model that can do many things over several that each do one:
- **Humanoid action library.** Every human character (VRM, Mixamo or Quaternius skeleton) gets the same 47 actions. They are retargeted at load time (`client/scene/retarget.js`) from Quaternius's Universal Animation Library, plus samba from Mixamo.
- **Animal families.** Each family shares one vocabulary (`shared/catalog/actions.js`): mammals have 11–12 actions (graze, walk, gallop, leap, attack, flinch, collapse…), dinosaurs 6, fish 6.
- **Forms.** One tree can be summer, autumn, snowy or dead, rather than four separate trees.

## How Jev tells similar models apart

Every presence question includes the model's `describe` text, so `describe` is what separates similar models ("plain layered cake" vs "birthday cake with candles"). Casting slots list every model by label only, to keep the request small. When two models keep being picked for the same thing, make them one subject with `forms` (see the cake).

## Adding an asset

What an asset must be (stylized, animated, licensed for redistribution) and the steps to add one are in [ADDING-ASSETS.md](ADDING-ASSETS.md).
