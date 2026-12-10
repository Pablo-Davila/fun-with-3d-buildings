# To do

## Bugs

- **A dropped tool can land inside what it was used on.**
- **Replaying a step that changes the place** may show the land being built.
- **The ground looks blocky, like Minecraft, while the land is being built.** Stepped blocks show until the terrain (threejs-biomes) finishes streaming in.
- **A New scene page starts over each time it is drawn again while typed.** A page is drawn at each pause, and only the words added since are sent. Each time, their first step is sent with `sceneBreak` (`decideStep` in `client/app/app.js`), so Jev is told nobody is on stage. Only the page's first step should be the new scene. Example, with New scene ticked:
  1. "it started snowing." — a new scene (right)
  2. "in the desert." added — a new scene again (wrong)
  3. "the girl and dog walked together." added — a new scene again (wrong): the girl and dog on stage are ignored
- **The LLM that splits pages can invent a step** for someone on stage the page doesn't mention (a rider may get off when something else drives by).

## At the end

- **Examples on the start screen.** Choose new demo pages, record each one's real output once (its steps, and every answer for each step), and replay that recording, so an example looks exactly as it was drawn and works without a key.
- **README.** Go through it once more when everything else is done.

## Tried and removed

- Automatic exposure (2026-12-04): it lifted dark scenes too much.
