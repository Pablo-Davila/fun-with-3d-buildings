# To do

## Bugs

- **A dropped tool can land inside what it was used on.**
- **Replaying a step that changes the place** may show the land being built.
- **The ground looks blocky, like Minecraft, while the land is being built.** Stepped blocks show until the terrain (threejs-biomes) finishes streaming in.
- **The LLM that splits pages can invent a step** for someone on stage the page doesn't mention (a rider may get off when something else drives by).

## Next

- **Lock New scene while a page has words.** It can be ticked only while the page is empty (including after typing and deleting everything); otherwise it is disabled.
- **Placement in a city.** Everyone is always placed in the middle of the road. Where they stand should depend on what the city holds (sidewalks, shops, benches…) and on the story.
- **Steps panel.** Show the current step next to the ms readout. The collapsible list shows every step of the scene with everything decided for it (place, weather, lighting, cast, actions…), not only Jev's and the LLM's output.

## At the end

- **Examples on the start screen.** Choose new demo pages, record each one's real output once (its steps, and every answer for each step), and replay that recording, so an example looks exactly as it was drawn and works without a key.
- **README.** Go through it once more when everything else is done.

## Tried and removed

- Automatic exposure (2026-12-04): it lifted dark scenes too much.
