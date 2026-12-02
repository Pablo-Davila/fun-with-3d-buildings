# jev-and-3d

A storybook that draws itself as you write it. Each page of a children's story becomes a live 3D scene. While you type a page, [Jev](https://typesafe.ai) answers typed questions about it:
- the setting
- who and what is in it
- what each subject is doing, how fast, and where
- the light, wind, weather and camera

Three.js eases the scene toward the answers. It works like [jev-face](https://github.com/Imjungjuna/jev-face) applied to a whole catalog of moving characters, animals, vehicles, plants and objects.

**Writing a story**
- Each visit opens on a new story: an open storybook floating in a night sky. When you start typing, the camera zooms into its pages, and the first scene appears from inside the book.
- Type a page and the scene follows as you type. Press Enter (or the send button) to add it to the story and start the next page; Shift+Enter makes a new line.
- Earlier pages stay as context, so a later page can say "she" or "the dog" without repeating details. The scene shows only the page being written.
- The arrows above the box, or a click on any earlier page, show that page's scene again.
- Every story is saved with its pages and scenes. **Stories** (top left) lists them, opens an earlier one and starts a new one. They are kept only in this browser's local storage: they don't sync to other browsers, and clearing the site's data deletes them.

**Other buttons (top right)**
- The bug opens the debug panel: Jev's answers with their probabilities, who is on stage, latency, token counts and the raw response.
- The cube opens the model gallery: every model in the catalog, with search and category filters. Open one to turn it around, play its animations and see its credit.

**Known limits**
- A page can only show what the catalog has: something it lacks ("a dragon") is left out, and a small note above the text box says so.
- A generic character ("a girl", "her dog") is cast afresh on each page, so it can switch to a different model from one page to the next.
- On long stories, Jev only sees the most recent 6,000 characters of earlier pages.

- Everything the app uses: [docs/ASSETS.md](docs/ASSETS.md)
- How it decides and what each answer controls: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md)
- What a new asset must be, and how to add it: [docs/ADDING-ASSETS.md](docs/ADDING-ASSETS.md)
- Scenery (lighting, camera, weather, places): what exists and what's planned: [docs/SCENERY.md](docs/SCENERY.md)
- Other planned work: [docs/TODO.md](docs/TODO.md)

## Run (local only for now)

There is no hosted version yet. The app needs its Node server, which holds the Jev API key, so GitHub Pages alone can't run it. To use it, run it on your own machine with your own key:

1. Install Node 22.12 or later.
2. Get a TypeSafe API key at [typesafe.ai](https://typesafe.ai) (Jev is a paid API; each update costs about $0.001).
3. In the repo folder:

```
npm ci
cp .env.example .env
```

4. Open `.env` and put your key after `TYPESAFE_API_KEY=`.
5. Start the server, then open http://127.0.0.1:4173 (set `PORT=…` to use another port). It restarts itself when a server or shared file changes; reload the page to pick up client changes:

```
npm start
```

The models and panoramas are already in `assets/`. `npm run assets` re-downloads anything missing.

The key is read only by the Node server and is never sent to the browser. `.env` is gitignored: never commit it or share it.

Other commands:
- `npm test` runs offline.
- `npm run docs` regenerates docs/ASSETS.md from the catalog.
- `npm run probe -- "two foxes run through a forest"` prints what Jev decides for a sentence. `npm run probe -- --story "page 1" "page 2" …` draws each page with the earlier ones as context.

## Layout

```
shared/catalog/  every asset, by category (animals, people, plants, vehicles, objects, settings)
shared/          questions.js (Jev questions), interpret.js (answers → scene targets)
server/          index.js (static files + /api/scene), scene-decision.js (request plan), jev.js
client/scene/    app (story pages), stories (saved in localStorage), stage, intro (start screen), subject, retarget (humanoid animation), effects, panel, gallery (model browser)
assets/          models/<category>/…, models/ui/ (start-screen book), hdri/, textures/, CREDITS.md (built by npm run assets)
scripts/         fetch-assets.js, asset-docs.js (writes docs/ASSETS.md), probe.js
archive/         earlier projects, no longer used (see archive/README.md)
```
