# To do

## Bugs

- **The free LLM is rate-limited.** Pages fail with "Expansion LLM is busy" or time out (f14da92a), and a failed count silently gives 1 of each ("Two friends walk together on the beach." drew one boy, fb167be2). Add a fallback model or endpoint in server/llm.js; a failed count should keep the number on stage.
- **The split adds steps the text doesn't have.** "A man chases a dinosaur in the desert." → "The desert is in the distance." first (e065849e); "A boy follows a cat in a park." → "A park." (1322ef17); added words can come back as a fragment ("in the desert.", 105d1f34).
- **A pickup can lose its target.** "The girl picks up the pear." → "The requested target is missing or ambiguous."
- **A newcomer isn't always cast.** "A dog runs to them" added no dog.
- **The castle isn't cast.** "A king and his two horses wait by the castle.": castle presence 0.31 (it passed at daa3ac9).

## At the end

- **Examples on the start screen.** Choose demo pages (docs/DEMO.md), record each one's real output once (its steps, and every answer for each step), and replay that recording, so an example looks exactly as it was drawn and works without a key.
- **README.** Go through it once more when everything else is done.

## Tried and removed

- Automatic exposure (2026-12-04): it lifted dark scenes too much.
