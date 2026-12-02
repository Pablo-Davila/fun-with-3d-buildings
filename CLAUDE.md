# jev-and-3d

A children's storybook, page by page: typing a page → TypeSafe Jev answers typed questions (earlier pages as context) → a live three.js scene in which stylized, animated characters act out the page. Stories are saved in the browser's localStorage; an empty story shows the start screen (`client/scene/intro.js`). See README.md, docs/ASSETS.md, docs/HOW-IT-WORKS.md and docs/ADDING-ASSETS.md.

- `archive/` holds earlier projects (Grimes navigation, graffiti, reconstruction, research). They are no longer used: don't read, change or build on them unless asked.
- The asset catalog is data in `shared/catalog/`, organised by category. A new asset means: add an entry there, run `npm run assets`, `npm test`, then `npm run probe -- "a sentence using it"` and tune its `describe` until Jev picks it reliably. Then open it in the model gallery (cube button) to check its size, framing and animations.
- Every asset must meet the requirements in docs/ADDING-ASSETS.md: stylized (no photo-scans; only setting panoramas are photographic), animated or a prop scenes clearly need, and licensed for redistribution. Prefer one model that can do many things over several models that each do one.
- A model only the interface shows (the start screen's book) goes in `UI_MODELS` in `shared/catalog/index.js`, not the catalog, so Jev is never asked about it.
- Saved stories store each page's plan (the output of `interpret()`), so a change to the plan's shape must keep older saved plans loadable.
- Every request costs Jev credit (about 24k input tokens, plus up to ~1.5k of story context; ~$0.001). Keep question text short and put shared guidance in `STATE_TASK`.
- The key lives only in the gitignored `.env`, read by the Node server; never put it in client code or committed files.
- Commands: `npm start` (port 4173, `PORT=…` to change; restarts itself when a server or shared file changes), `npm test`, `npm run assets`, `npm run docs`, `npm run probe -- "text"` (add `--story "page 1" "page 2"` to draw pages in sequence).
