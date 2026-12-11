# To do

## Bugs

- **Show replaying a step that changes the place.** Land is now shown only once built (checked on a first page and on forest → beach); replaying such a step hasn't been shown in Chrome yet.
- **Deleting words leaves their cast on stage.** Recreate: in a new story type "A girl walks in a park and waves to a dog." and let it play (girl + beagle). Delete " to a dog." (Backspace × 10, leaving "…and waves"), let it play, then type ".". The page replays without the dog in its words, yet the beagle stays (walking), and at "The girl waves." a second dog (shiba) is added. Langfuse (2026-12-11): 391e16cd (with the dog), 98fea169 (after deleting), 1b49cc27 (the "."). Cause: a corrected page replays from its start (`pageStart: true`), but Jev is sent the stage's world as it is now (`present: [girl, beagle]`, `roles.beagle: dog`), not the world at the start of the page, so the deleted dog is kept (`sequence.keep.beagle` 0.81) and Jev is torn on dogs (`beagle.present` 0.52, `shiba.present` 0.54).

## Next

- **Placement in a city.** Everyone is always placed in the middle of the road. Where they stand should depend on what the city holds (sidewalks, shops, benches…) and on the story.
- **Debug panel.** Update the readings panel (bug button) to show what the pipeline decides now.

## At the end

- **Examples on the start screen.** Choose new demo pages, record each one's real output once (its steps, and every answer for each step), and replay that recording, so an example looks exactly as it was drawn and works without a key.
- **README.** Go through it once more when everything else is done.

## Tried and removed

- Automatic exposure (2026-12-04): it lifted dark scenes too much.
