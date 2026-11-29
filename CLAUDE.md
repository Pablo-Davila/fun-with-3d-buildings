# jev-and-3d

Typing → TypeSafe Jev answers typed questions → a live three.js scene. See README.md, docs/ASSETS.md and docs/HOW-IT-WORKS.md.

- `archive/` holds earlier projects (Grimes navigation, graffiti, reconstruction, research). They are no longer used: don't read, change or build on them unless asked.
- The asset catalog is data in `shared/catalog/`, organised by category. A new asset means: add an entry there, run `npm run assets`, `npm test`, then `npm run probe -- "a sentence using it"` and tune its `describe` until Jev picks it reliably.
- Only assets that move by themselves, or that a scene clearly needs (props), belong in the catalog. Prefer one model that can do many things over several models that each do one.
- Every request costs Jev credit (about 30k input tokens, ~$0.0013). Keep question text short and put shared guidance in `STATE_TASK`.
- The key lives only in the gitignored `.env`, read by the Node server; never put it in client code or committed files.
- Commands: `npm start` (port 4173, `PORT=…` to change), `npm test`, `npm run assets`, `npm run probe -- "text"`.
