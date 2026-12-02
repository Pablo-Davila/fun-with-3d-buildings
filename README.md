# jev-and-3d

A children's-book play screen: as you type a story, a 3D scene builds itself and its characters act it out. While you type, [Jev](https://typesafe.ai) answers typed questions about the text:
- the setting
- who and what is in it
- what each subject is doing, how fast, and where
- the light, wind, weather and camera

Three.js eases the scene toward the answers. It works like [jev-face](https://github.com/Imjungjuna/jev-face) applied to a whole catalog of moving characters, animals, vehicles, plants and objects.

- Everything the app uses: [docs/ASSETS.md](docs/ASSETS.md)
- How it decides and what each answer controls: [docs/HOW-IT-WORKS.md](docs/HOW-IT-WORKS.md)
- What a new asset must be, and how to add it: [docs/ADDING-ASSETS.md](docs/ADDING-ASSETS.md)
- Planned work: [docs/TODO.md](docs/TODO.md)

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
5. Start the server, then open http://127.0.0.1:4173 (set `PORT=…` to use another port):

```
npm start
```

The models and panoramas are already in `assets/`. `npm run assets` re-downloads anything missing.

The key is read only by the Node server and is never sent to the browser. `.env` is gitignored: never commit it or share it.

Other commands:
- `npm test` runs offline.
- `npm run docs` regenerates docs/ASSETS.md from the catalog.
- `npm run probe -- "two foxes run through a forest"` prints what Jev decides for a sentence.

## Layout

```
shared/catalog/  every asset, by category (animals, people, plants, vehicles, objects, settings)
shared/          questions.js (Jev questions), interpret.js (answers → scene targets)
server/          index.js (static files + /api/scene), scene-decision.js (request plan), jev.js
client/scene/    app, stage, subject, retarget (humanoid animation), effects, panel
assets/          models/<category>/…, hdri/, textures/, CREDITS.md (built by npm run assets)
scripts/         fetch-assets.js, probe.js
archive/         earlier projects, no longer used (see archive/README.md)
```
