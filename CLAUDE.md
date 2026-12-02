# jev-and-3d

Typing → TypeSafe Jev answers typed questions → a live three.js scene. A children's-book play screen: stylized, animated characters act out the typed story. See README.md, docs/ASSETS.md, docs/HOW-IT-WORKS.md and docs/ADDING-ASSETS.md.

- `archive/` holds earlier projects (Grimes navigation, graffiti, reconstruction, research). They are no longer used: don't read, change or build on them unless asked.
- The asset catalog is data in `shared/catalog/`, organised by category. A new asset means: add an entry there, run `npm run assets`, `npm test`, then `npm run probe -- "a sentence using it"` and tune its `describe` until Jev picks it reliably.
- Every asset must meet the requirements in docs/ADDING-ASSETS.md: stylized (no photo-scans; only setting panoramas are photographic), animated or a prop scenes clearly need, and licensed for redistribution. Prefer one model that can do many things over several models that each do one.
- Every request costs Jev credit (about 24k input tokens, ~$0.001). Keep question text short and put shared guidance in `STATE_TASK`.
- The key lives only in the gitignored `.env`, read by the Node server; never put it in client code or committed files.
- Commands: `npm start` (port 4173, `PORT=…` to change), `npm test`, `npm run assets`, `npm run probe -- "text"`.
