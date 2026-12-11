# To do

## Bugs

- **Replaying a step that changes the place** may show the land being built.
- **The ground looks blocky, like Minecraft, while the land is being built.** Stepped blocks show until the terrain (threejs-biomes) finishes streaming in.
- **The LLM that splits pages can invent a step** for someone on stage the page doesn't mention (a rider may get off when something else drives by).

## Next

- **Placement in a city.** Everyone is always placed in the middle of the road. Where they stand should depend on what the city holds (sidewalks, shops, benches…) and on the story.
- **Debug panel.** Update the readings panel (bug button) to show what the pipeline decides now.
- **Keep the scene and shot between steps unless the step needs a change.** "A girl walks." then "Then she stops." redraws the scene and picks a new camera angle. Deciding again is fine, but the shot should change only when the step calls for it (new subjects or actions to fit, someone starting or stopping moving…).
- **Ease camera changes.** A camera change between steps or scenes jumps almost at once, like a glitch. It should move smoothly from the old angle and zoom to the new one. Check before and after with a slow-motion Playwright video.

## At the end

- **Examples on the start screen.** Choose new demo pages, record each one's real output once (its steps, and every answer for each step), and replay that recording, so an example looks exactly as it was drawn and works without a key.
- **README.** Go through it once more when everything else is done.

## Tried and removed

- Automatic exposure (2026-12-04): it lifted dark scenes too much.
