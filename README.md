
# Storytelling with Jev

Avery Lee, Ethan Waikin Diec, Pablo Davila Herrero, Rishbha Jain, Yu-Ching Lai

A storybook that draws itself as you write it. Type a page of a children's story and it becomes a live 3D scene, in which animated characters act the page out.

```
page ──► Jev: one step a ──► steps ──► for each step: Jev answers ──► plan ──► three.js plays it
         sentence? if not,            typed questions (who, where,
         the LLM splits it            doing what, light, weather);
         (one action each)            the LLM counts how many
              ▲                             ▲
              └── earlier pages, numbered; this page's steps so far; the world now
```

Hosted version: https://fun-with-3d-buildings-navigation.vercel.app (the storybook is at `/demo`)

## How Jev is used

[Jev](https://typesafe.ai) is a model that answers typed questions (yes/no, pick one, or a score) with probabilities. It makes the choices about what a scene shows; the code turns its answers into 3D.

1. **Split.** Jev first checks whether the words just written play as they are, one step a sentence (most do), and while a page is typed, that it doesn't stop mid-sentence. Only when it needs splitting does a small LLM split it into steps, one action each, adding only what someone must do first to be ready (stand up, walk over), after a line of reasoning shown in the readings panel.
2. **Ask.** For each step, Jev reads the step, the earlier pages (numbered) and the steps of this page already played. It is asked in one to four rounds, each building on the last. Meanwhile the LLM counts how many there are of each, since Jev can only pick from a list.
3. **Plan.** The answers become a plan, which changes only what the step changes.
4. **Play.** The characters act it out, and the next step starts when they finish.

| Jev decides                                          | Code works out                                      |
| ---------------------------------------------------- | --------------------------------------------------- |
| Who and what is in the scene, and how big            | Which model files to load, and when                 |
| What each one does, to whom, with what, held how     | How hands, feet and objects meet                    |
| Who faces, follows or stands by whom                 | Exact spots, clear of each other                    |
| How they get there (walk, run, sneak…) and how fast  | The route, round anything in the way                |
| Whom the story is about at this moment               | The camera: one medium shot, from the clearest side |
| The place, time of day, weather, light and particles | Drawing the land, plants, sky and weather           |

What the text doesn't say, Jev infers. No code says "if it rains, add puddles", so the same questions work for any story. [HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md) has the details.

## Run it locally

You need Node 22.12 or later.

1. Install, and create your `.env`:

   ```
   npm ci
   cp .env.example .env
   ```

2. Add your keys to `.env`:

   | Key                                          | For                                                    | Without it                                                              |
   | -------------------------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------- |
   | `TYPESAFE_API_KEY`                           | Jev (paid, about $0.001 a step)                        | Nothing is drawn                                                        |
   | `EXPANSION_API_KEY`                          | The LLM that splits pages into steps and counts (free) | Each page plays as written, one step a sentence, with one of each thing |
   | `OPENAI_KEY`                                 | Transcribing voice input                               | The browser's own speech recognition, if any                            |
   | `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY` | A trace of every page drawn, for debugging             | No tracing                                                              |

   `.env.example` says where to get them. Only the server reads them. Never commit `.env`.

3. Run `npm start` and open http://127.0.0.1:4173/demo, the storybook (`/` is the landing page; `PORT=…` changes the port). The server restarts itself when its code changes; reload the page for client changes.

## Use it

**Write**

- Pause while typing and the page is drawn, once its last sentence is complete. Add words and the scene continues from where it is.
- **Enter** adds the page and turns to the next; **Shift+Enter** makes a new line.
- Later pages can say "she" or "the dog": earlier pages are context.
- Tick **New scene** before writing a page to start afresh: the earlier pages, their place and cast are left behind (characters keep their models).
- The mic button writes down what you say.

**Read**

- The arrows and the page list show earlier pages from their saved scenes. Play/pause controls whether the story goes on by itself.

**Move the camera**

- Drag to orbit, right-drag to pan, scroll to zoom.
- Click the scene, then fly with WASD or the arrow keys; E or Space rises, Q or Shift sinks.
- The camera button, shown once you have moved the view, returns to the automatic camera.

**Keep stories**

- **Stories** (top left) opens, deletes, exports and imports them.
- They are saved only in this browser. Exported files hold the text, not the scenes, so an imported story is drawn again.

**Look inside** (top right): the readings panel (the page's steps and who split them, what happens now, who is there, the setting, and how long each part took and what it cost), the model gallery, and (bottom left, shown until you hide it) the frame rate.

## Limits

- Only the catalog's models can appear. A note says when a page names something it lacks.
- The only room is our lecture hall (the classroom); a scene in any other room stands on blank paper.
- One object interaction (chop, give, sit, use…) plays at a time, and a page has at most 12 steps. A page shown again plays its saved steps; to change one, write it again. In a group, only as many as the action needs take part (the nearest), and the rest stay as they are.
- A scene shows at most 40 of one thing.
- Jev sees the most recent 6,000 characters of earlier pages.

## Commands

| Command                          | Does                                                                             |
| -------------------------------- | -------------------------------------------------------------------------------- |
| `npm start`                      | Runs the app                                                                     |
| `npm test`                       | Runs all tests, offline                                                          |
| `npm run lint`, `npm run format` | ESLint, Prettier                                                                 |
| `npm run probe -- "a sentence"`  | Prints what Jev decides. `--story "page 1" "page 2"` treats the pages as a story |
| `npm run traces`                 | Lists the pages traced in Langfuse; `-- <trace>` shows one, step by step         |
| `npm run lab:pages`              | Draws 43 test pages with the live models and checks them (about $0.05 of Jev)    |
| `npm run assets`                 | Downloads missing models, then rebuilds leaf textures and docs/ASSETS.md         |
| `npm run atlases`                | Rebuilds the leaf textures (after updating threejs-trees)                        |
| `npm run docs`                   | Rebuilds docs/ASSETS.md from the catalog                                         |
| `npm run sit:matrix`             | Sits every character on every seat; writes docs/SIT_MATRIX.md                    |
| `npm run build`                  | Builds `dist/` for Vercel                                                        |

The snapshot tests compare fitted poses, subjects and the stage with saved values. After an intended change, update them with `UPDATE_SNAPSHOTS=1 node --test test/<name>-snapshot.test.js` and check the diff.

## Architecture

```
browser (client/)                   server (server/; api/ on Vercel)               outside
─────────────────                   ────────────────────────────────               ───────
app/app.js   ─ /api/expand ───────► expand-page.js: page → steps
                                      draft check, split check (in parallel) ────► Jev
                                      split, only if needed ─────────────────────► LLM
             ─ /api/scene ────────► scene-decision.js: 1–4 rounds of questions ──► Jev
                                    count-cast.js: how many of each ─────────────► LLM
app/voice.js ─ /api/transcribe ───► transcribe.js ───────────────────────────────► OpenAI
app/trace.js ─ /api/trace ────────► tracing.js ──────────────────────────────────► Langfuse
```

**One page, as it is drawn** (`client/app/app.js`):

1. **Where to start** (`shared/sequence-state.js`, page progress). New words continue the scene; changed words are a correction, which puts back the scene from before the page and plays it again. Until a step plays, every run starts there.
2. **Split** (`server/expand-page.js`). Jev checks the new words: is a draft cut off mid-sentence, and does each sentence already make one step? Only if not does the LLM rewrite them into steps. Each sentence or line becomes a step (`shared/sentences.js`, at most 12).
3. **Decide each step** (`server/scene-decision.js`). Jev answers typed questions about the step, with earlier pages and steps as context; the LLM counts how many of each.
4. **Plan** (`shared/`). `interpret.js` turns answers into a plan; `continue-scene.js` changes only what the step changes and breaks loops (A beside B while B goes to A); `work-plan.js` picks the object interaction, if any.
5. **Play** (`client/stage/`, `client/interaction/`). The stage loads models, places the cast, fits hands to what they touch and frames the shot. The next step starts once this one has played.
6. **Keep.** Each step updates who holds, sits on or rides what. The page saves its plan and steps; older saved plans load through `upgradePlan()`.

**The picture:**

- **Place** (`client/world/`): a threejs-biomes land with its own plants, sea and rivers; the classroom is a Gaussian-splat capture; `none` is blank paper. A new place is shown only once built.
- **Camera** (`client/stage/framing.js`): frames the main subject with whoever it deals with, never so far that the main subject alone gets small. It glides within a scene and cuts to a new one.
- **Look**: WebGPU (WebGL 2 fallback), drawn as pencil on paper.

**Rules:**

- Every choice of what appears and how it looks is a Jev answer; code only draws answers.
- `shared/` runs in the browser and on the server: questions, answer meanings, catalog.
- Keys stay on the server. Saved stories stay in the browser.


## Layout

```
client/
  app/          pages, saved stories, voice, readings panel, model gallery
  book/         start screen, storybook, page turns
  stage/        renderer, lighting, camera, cast, movement, drawing style
  world/        land, plants, clouds, rain, particles
  interaction/  fits characters to what they touch (sit, chop, give…)
  landing/      the landing page at / (the storybook is at /demo)
  how-it-works/ the how-it-works page, at /how-it-works
  related-work/ the related-work page, at /related-work
  site/         the look and menu the how-it-works and related-work pages and the labs share
shared/         questions for Jev, answers → plan, interaction plans
  catalog/      every model and place, by category
server/         API, requests to Jev and the LLMs, tracing
api/            the same API as Vercel functions
scripts/        assets, generated docs, probe, traces, build
labs/           experiments and evaluations, at /labs
test/           tests, fixtures and helpers
assets/         models, textures, credits
docs/           guides
archive/        earlier projects, unused
```

## Docs

- [HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md): from a page to a moving scene
- [SCENERY.md](docs/SCENERY.md): place, light, weather and camera questions
- [ADDING-ASSETS.md](docs/ADDING-ASSETS.md): what a new model must be, and how to add it
- [ASSETS.md](docs/ASSETS.md): every asset (generated)
- [labs/README.md](labs/README.md): the interaction experiments and the evaluations
- [TODO.md](docs/TODO.md): known bugs and planned work
- [DEMO.md](docs/DEMO.md): stories to show the app with, and how to type them
