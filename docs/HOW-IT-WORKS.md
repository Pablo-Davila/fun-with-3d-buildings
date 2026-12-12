# How it works

```
 browser                                server                        outside
 ───────                                ──────                        ───────
 page text ───────── /api/expand ─────► expand-page.js ─────────────► Jev: does it need splitting?
                                        page → steps, one action each   expansion LLM, only if so
 for each step:
   step text ─────── /api/scene ──────► scene-decision.js ──────────► Jev
                                        1–4 rounds of typed questions
                                        (shared/questions.js)
                                        count-cast.js ──────────────► the same LLM
                                        how many of each
   answers → plan
     interpret.js       what Jev's answers mean
     continueScene      what this step changes
     compileWorkPlan    the interaction, if any
   stage draws the plan, the interaction plays
   the next step starts when it has finished
```

## The model decides

- Every choice about a scene is a Jev answer: the cast, place, light, weather and actions. Only how many there are of each is counted by the LLM, since Jev can't answer with a number of its own. What the text doesn't say is inferred from it.
- Code defines what an answer looks like ("dark" is a moon and a dim blue light). It never decides what appears: no "if rain, then puddles".
- When a scene is wrong, fix the question, `STATE_TASK`, the order of the requests, the model or the asset. Don't add a special case.

## From a page to steps

A page often tells several actions, and one scene can't show them all. So a small LLM (`server/expand-page.js`) splits the words just written into short sentences, one action each:

> A girl sits on a chair in a garden and picks up a pear.
>
> 1. The girl sits on the chair in the garden.
> 2. The girl stands up from the chair.
> 3. The girl walks to the pear.
> 4. The girl picks up the pear.

- Most pages need no splitting: each sentence is already one step. So Jev is asked first (`splitQuestion`, about 70 ms) whether the new text plays as written, a step a sentence, given the same story and world the LLM would get. Only when it is sure (`AS_WRITTEN`, 0.7) is the LLM skipped; when a sentence tells several actions, someone must first stand up, get off or put something down, the text goes on from the words before it, or shows nothing, the LLM splits it. Steps played since the start (a run cut short) and pages of more than 12 sentences always go to the LLM. Tested on 82 labelled pages, 3 times each: it skipped the LLM for 91% of those that need none, and never for one that needs it.
- The LLM is given the story so far as context, the world now, and only the new text:

  ```
  Story so far (already acted out):
  Page 1: There was a deer in a forest.
  Page 2, so far: A girl ran towards the deer.     the start of this page already played, if any

  World now:                                       who is there, and who holds, sits on or rides what
  {"setting":"deciduousForest","present":["deer","girl"],…}

  New text, on page 2:
  Then she sat.
  ```

  World names everyone by catalog id, which can differ from the story's words (the cowboy may be `farmer`); the prompt says so, and steps use the story's words. The world comes from `shared/sequence-state.js`.

- It answers first with one line of reasoning ("Why: The new text mentions …": who and what it mentions, the state they are in, and what must come first), then the steps. The reasoning is kept in the trace and never played.
- It writes only what the new text says, and only those it mentions act. Before an event it adds only what its doer must do to be ready (be where the event needs them and able to do it: stand up, get off, go to it, put a tool down), often nothing. It adds no object, tool or place the text doesn't mention: what an action is done with is Jev's answer. A group stays together, with its number ("six goats").
- When words are added to a page already drawn (its words so far are the start of the new text, compared word by word, whatever the punctuation), only the words after them are sent (`addedText`), so the scene continues. Changing words whose steps have played plays the page again from its start, and every run starts there until one of its steps plays, so a run cut short by the next keystroke doesn't leave the old scene to build on; words only tried while typing, which played nothing, don't count. Text with no new words (a full stop typed) asks nothing.
- A page still being typed waits while its last sentence is unfinished ("the deer is next to the"): Jev answers whether it breaks off (`draftQuestion`, about 70 ms, asked alongside `splitQuestion`), since the LLM would finish the sentence itself. Words with no step to show ("The end.") change nothing, and are sent again with the words that follow. Enter draws the page as it stands.
- One page is drawn at a time; others wait. Changing the text cancels the steps left to play.

## Asking Jev

Each step is one `/api/scene` request. The server asks Jev in rounds, each depending on the last (`server/scene-decision.js`):

| Round | Asks                                                                     | When                                          |
| ----- | ------------------------------------------------------------------------ | --------------------------------------------- |
| 1     | The scene, each category ("any bird?"), and details of everyone on stage | Always                                        |
| 2     | Which models of the likely categories, and how a new place's land lies   | A new category or place                       |
| 3     | Who each character plays ("the girl" is Anna)                            | Characters without a role, or two of one kind |
| 4     | Details of newcomers, and how everyone else relates to them              | Someone or something arrives                  |

- A step that brings a new place and cast takes all four: about 180 questions, 12,000–20,000 tokens and 0.4 s.
- **How many** there are of each is counted while Jev answers the last round (`server/count-cast.js`), by the LLM that splits the pages: any whole number from 1 to 40. For "a flock" or "some", it picks what an illustrator would draw. It reads the whole page with the step, so a number counts whichever step it lands in. Newcomers are counted, and those on stage only when Jev says the step changes their number.
- What Jev is given besides the questions (`jevState`, `storyContext`):

  ```
  task    STATE_TASK, and for a step STEP_TASK (and NEW_SCENE_TASK, ROLES_TASK)
  story   Page 1: There was a deer in a forest.
          Page 2: It started raining.
          Page 3, steps already played:
          - It starts to snow in the desert.
  page    The girl walks with the dog.            the step being decided
  world   setting, present, holding, seated, supported
  roles   { "girl": "girl", "beagle": "dog" }     who each character model plays
  ```

  Each earlier page appears once, as written. Questions about "the page" mean the step; the story is only context.

- Guidance that many questions share is sent once, as `STATE_TASK`. Long questions and prompts are written over several lines and sent as one (`oneLine`, `shared/one-line.js`).
- `npm run probe -- "text"` prints the steps, the rounds and the resulting plan.

## Who is on stage

Only who or what the page is about is cast. A forest's trees are scenery, drawn by the place.

1. **Category.** One yes/no each. Those at 0.3 or more go on.
2. **Models.** For each category: a yes/no per model, how many different kinds the page itself shows (not the earlier pages), and which model fits best.
3. **Choice** (`selectSubjects` in `shared/interpret.js`):
   - the models at 0.5 or more, best fits first, as many as there are kinds;
   - if none, the category's best model, when its own answer is at least 0.3 ("a bird" → parrot).

Also:

- **Steady:** a model on stage needs only 0.35 to stay, and wins near-ties.
- **Roles:** each character is tied to a word of the text. Questions then say "the girl (anna)", and the role carries over to later steps and pages. Two models named as one character ("the dog") become one, and no other model of that category takes the freed place.
- **Unstated gender:** for "a friend", the server picks a man or a woman at random, or keeps the kind already on stage.
- **Similar models** are told apart by their `describe` text. If two keep competing for one thing, make them `forms` of one subject.

## What a subject does

Asked of each subject on stage, where it applies:

| Questions                                 | Control                                                                |
| ----------------------------------------- | ---------------------------------------------------------------------- |
| `size`, `form`                            | How big (0.35–2.8× real size), which version (summer, autumn…)         |
| `side`, `depth`                           | Where in the picture                                                   |
| `on`, `by`, `by_side`                     | Its place relative to another subject; answers under 0.5 place nothing |
| `facing`, `facing_how`                    | What it faces: another subject (toward, with, away) or a direction     |
| `motion`, `posture`                       | The clip played, sitting or standing on something                      |
| `pace`, `travel`                          | Speed (0.4–1.6×), and whether it moves through the scene               |
| `interaction`, `target`                   | Going up to someone, or following them                                 |
| `gait`                                    | How it goes to someone or something: walking, running, sneaking…       |
| `work`, `holding`, `work_*`               | An object interaction: what, with what, held how, from where, to where |
| `light`, `emit`                           | Light, smoke, sparks, sparkles or bubbles it gives off                 |
| `spin`, `rock`, `afloat`, `state.posture` | Fan blades, a rocking chair, a boat on water, a fallen tree            |

The scene's own questions are in [SCENERY.md](SCENERY.md). Some things need no question: plants sway in the wind, butterflies flap, and the wall clock shows the time.

**Animation**

- Every human character shares one library of actions, retargeted to its skeleton when it loads (`client/stage/retarget.js`).
- The library stands with the feet a third of the body's height apart; standing legs keep 40% of that spread, about hip width (`stance` in the catalog changes it).
- An action's `bend` keeps only a share of its clip's back bend (`client/stage/posture.js`): the library's pickup hunches too far.
- Animals of a family share clip names (`shared/catalog/actions.js`).

## From answers to a plan

`interpret()` turns answers into a plan: every target the renderer needs.

- Numbers and directions are averaged by probability, so the scene glides as the text changes. Discrete choices take the likeliest answer.
- Weather, particles and similar extras show from a 35% chance and reach full strength at 75%.
- Between steps, `continueScene` (`shared/continue-scene.js`) changes only what Jev says the step changes; those who move together change together, and which way everyone faces is decided at every step. A cut to a new scene replaces the cast and layout.

## Who stands where, and which way they face

One set of relations (`shared/facing.js`) covers every sentence: _toward_ something, _with_ it (the same way it faces), _away_ from it, or at its _front_.

- **Contact actions** take theirs from the action's profile: toward the target unless it says otherwise (sitting is _with_ the seat). The actor does it from the side they come from; the target keeps its place (`client/interaction/work-placement.js`).
- **Everything else** (looks at, talks to, walks beside) takes Jev's `facing` answer, at any distance (`client/stage/facing.js`).
- **As the story grows,** each step starts from where the last one left everyone: one who was walking, or riding, stops or gets off where they are, never back where they started. Newcomers appear on free ground near them, in the picture as it is seen now, and anyone can turn to them.
- **Going to another,** they start a walk apart: at least a second and a half at their own gait and pace, so a run is seen as well as a walk. Those who move together stay side by side.
- **Before a contact action,** whoever does it goes to where it starts, round what is in the way (anyone standing still, or who has arrived where they were going), and a person or animal it is done to turns to them if need be. Every walk is the same code (`client/stage/movement.js`), at Jev's `gait` and `pace`.

**Groups.** Several of one model are one subject, which walks, turns and is walked up to as one (each turns on the spot). When an action needs only some of them (one to feed, one a seat), those nearest take part and the rest go on as they were, until the story has the whole group do something else (`client/stage/groups.js`). Several sitting down take a seat each, or share one. Newcomers who join a group on the move go beside it, each at its own place in their own group; if Jev also puts the group beside them, those already there keep their way.

**Riding.** A model with `passengers` in the catalog (horses, camels, donkeys, boats and ships) has seats. Whoever boards it, or is simply on it, takes one and goes where it goes (`client/stage/riding.js`). A rider's legs reach round the animal's back, however wide; on a deck they stand. Anything else set on another shares its broadest surface.

The camera frames the main subject with everyone it has to do with. A group that travels keeps together: its copies go round the track side by side, so all of it fits in the picture. Its side is chosen last (`client/stage/viewpoint.js`), for where the step takes them: every angle is scored by whose faces show, who hides whom, and how near it is to the picture's front. Someone aboard is judged at their seat, going the way it goes. It is chosen again only when a step, the cast or an interaction changes, and moves only for a clearly better view. Within a scene the camera never cuts: a new side or distance is reached by circling round what it frames. It cuts only to a new scene (a new page, place or layout), where everyone is at their new place at once.

## Object interactions

Chopping, sitting, giving and the like need hands and feet to meet real objects.

```
Jev: work, work_target, …  ──►  compileWorkPlan  ──►  prepareWork  ──►  story agent
                                checks the request    fits a clip to    plays it, keeps
                                against the cast      the geometry      held items
```

- **Fitted:** chop, pick up, sit, carry, kick, punch, push, throw, give, hug, open, and _use_: anything else done to or with an object (water, sweep, fix, smash, look through…).
- **Not fitted:** stop, stand, put down, create, mount, ride, dismount.
- `shared/interaction-profiles.js` sets how close each contact must be. A fit that misses is refused; a refused sit has the character stand beside the seat.
- **Tools.** For any action, Jev answers what it is done with (`work_tool`: an object on the page, the likeliest of the catalog's tools, or nothing), how that is held (`work_hold`) and the closest movement (`work_motion`). The tool joins the scene if it wasn't there, and stays in the hand afterwards; taking up another puts it down.
- **Holding** is one rule for every object, person and clip (`client/interaction/hold.js`), worked out from the object's mesh and the hand's own axes: _swing_ (by the slimmer end, like an axe), _down_ (the same, with its head kept on the ground, like a broom) or _upright_ (as it stands, like a watering can).
- **Giving** hands a thing over. With only an animal or person named ("feeds the sheep"), it is a use, done to them.
- **Using** something brings the tool's far end, or the bare hand, to the nearest surface of the target. With no target, it plays through once where they are. Only trees can be chopped down; a chop at anything else is a use.
- **Picking up** works for any person and any object. A hand-sized object turns with the hand; a deeper one is held by its near side, upright and in front of the body. If the hand can't reach it, the object comes to the hand.
- A fitted rig takes over once those taking part are where it starts. While it plays, it stands in for their ordinary models (`client/interaction/mounted-work.js`).
- **Creating** (a spell's result): what is made comes out of the hand the maker holds out (the one furthest from the body, read from the pose), grows in and comes down below it, clear of the maker. The maker casts their spell while it does.
- **Something with no model** (picking up a pear, riding a boat, when the catalog has neither): the step plays without the action and the page shows that something on it isn't in the model library yet.
- If a step can't be played for any other reason, the page stops there and the status line says why.

[SIT_MATRIX.md](SIT_MATRIX.md) checks every sitting character on every seat. The experiments behind the fits are in [labs/](../labs/README.md).

## The stage

`client/stage/stage.js` sets up the renderer (three.js WebGPU, or WebGL 2 where there is none) and runs each frame. Its parts:

| Module                                      | Does                                                  |
| ------------------------------------------- | ----------------------------------------------------- |
| `cast.js`                                   | Loads, places, moves and retires subjects             |
| `subject.js`                                | One subject: its model, clips, light and moving parts |
| `groups.js`                                 | Parts those an action needs from the rest of a group  |
| `layout.js`                                 | Where everyone stands                                 |
| `movement.js`, `navigation.js`, `riding.js` | Approach and follow, walking round things, riding     |
| `lighting.js`, `shining-lights.js`          | Sky, sun, moon, stars, fog, and light from props      |
| `facing.js`                                 | Turns subjects to what they face                      |
| `framing.js`, `viewpoint.js`                | The automatic camera, and the side it stands on       |
| `camera-control.js`                         | The reader's mouse, touch and keys                    |
| `effects.js`                                | What each answer looks like: light presets, wind      |
| `post.js`, `pencil.js`                      | Fog, glow, tone mapping, then the pencil drawing      |

The place is in `client/world/`: `land.js` (terrain, water), `place.js` (plants), and clouds, rain and particles.

**Keeping the frame rate**

- The land is built, shaders are compiled and model files are downloaded behind the start screen; then each room's capture is downloaded and unzipped.
- A model joins once its own shaders have compiled. Plants appear one species at a time.
- Lights and effects are always in the scene, dark when unused: adding one later would rebuild every shader. A dark light costs nothing: surfaces skip its light and shadow while it is off (`client/stage/shining-lights.js`).
- The pencil drawing blurs the picture's brightness at both scales in two passes, and looks for strokes only where the picture changes.
- Leaf textures are drawn ahead of time (`npm run atlases`).
- Only the plants in view are drawn, nearest first, and in each shadow map only those whose shadow can be seen (`client/world/cull.js`). The land is drawn after what stands on it, and a sun or moon that isn't shining draws no shadow map.
- The resolution drops while frames are slow.

## The book

- `client/book/pager.js` handles every move between the start screen and pages, one at a time.
- A new page is blank paper until its scene is ready behind it.
- A new place's land streams in behind the last picture: the stage keeps that picture, and holds still, until its land is fully built (at most 2 s), so its coarse first pieces rarely show.
- A room is built the first time it is chosen (about 1 s), behind the last picture in the same way (at most 8 s), and drawn once before it is shown; after that it appears at once.
- Turning a page shows a still of each scene on a 3D book (`book.js`, `turn.js`).
- Replaying a page plays its saved steps, each held 4–9 s. The scene moves on from one to the next live, as when it was first drawn.

## Tracing

With Langfuse keys in `.env`, each page drawn is one trace, and each story a session:

```
page 1                 its text → done, failed or cancelled
├ expand into steps    Jev's split check; for a draft, its check that it doesn't break off; the LLM's prompt and reply
├ step 1               its sentence → the plan, the action, and how it played
│ └ scene              every Jev round and the count: questions, answers, tokens, time
└ step 2 …
```

- How a step played: whether it finished or why not, how well the action fitted, who ended where, what is held, the camera and the frame rate.
- The browser names each page and step (`client/app/trace.js`) and sends them to `/api/trace` once they end; the server's own requests go inside them (`server/tracing.js`).
- `npm run traces` lists the latest pages, `npm run traces -- <trace>` shows one, and `npm run traces -- <trace> <span>` prints everything in one part of it. A page takes up to a minute or two to appear.

## Saved stories

Stories are in localStorage (`client/app/stories.js`):

```
{ id, created, updated, pages: [{ text, sceneBreak, plan, work, beats: [{ text, plan, work, … }] }] }
```

- `beats` are the page's steps; `plan` and `work` are the last step's. Showing a page again needs no request.
- A change to the plan's shape must keep old plans loadable: `upgradePlan()` converts them.
- Exported files hold only the text.
