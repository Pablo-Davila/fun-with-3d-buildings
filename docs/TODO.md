# To do

## Bugs

- **Frame rate outdoors.** On an M-series MacBook with 8 GB, a snowy forest runs at about 25 fps, an open place at 30–45, and a forest with a campfire at night at about 17. What is left is the cost of each pixel of trees and land, not their number. Not worth it when tried: a resolution below one pixel per screen point (rough lines), no antialiasing (about 6 ms a frame).
- **A dropped tool can land inside what it was used on.**
- **Replaying a step that changes the place** may show the land being built.
- **The LLM that splits pages can invent a step** for someone on stage the page doesn't mention (a rider may get off when something else drives by).

## At the end

- **Examples on the start screen.** Choose new demo pages, record each one's real output once (its steps, and every answer for each step), and replay that recording, so an example looks exactly as it was drawn and works without a key.
- **README.** Go through it once more when everything else is done.

## Tried and removed

- Automatic exposure (2026-12-04): it lifted dark scenes too much.
