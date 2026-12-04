# Scenery

Everything in a scene besides its subjects. Each section's Jev questions are keyed `scene.<section>.<control>`, and the readings panel groups them the same way. Jev decides all of it and infers what the text doesn't state; nothing is a hand-written rule (see the design rule in [HOW-IT-WORKS.md](HOW-IT-WORKS.md), which also lists what each answer controls).

## Part 1: Cinematography

### Lighting · `scene.lighting.*`
- [x] `mood`: 10 presets (daylight, golden, blue hour, overcast, night, candlelit, dramatic, spooky, underwater, neon); the likeliest one is drawn
- [x] `direction` (front, side, back, top), `rim` backlight, `spotlight` on the main subject
- [x] Light sources: per subject, `<id>.light` makes its `glow` materials shine and lights the scene (fire flickers)

### Camera · `scene.camera.*`
- [x] `shot` (wide, medium, close, extreme close, low, high, ground), `side` (front, left, right, behind, over the shoulder), `lens`, `tilt`
- [x] `move`: follow, push in, pull back, orbit, pan, handheld
- [x] `main` subject chosen among the cast; shots keep it a minimum size; anything blocking it turns see-through
- [x] Steadiness: a new page cuts once its cast has loaded; small changes ease, large ones cut
- [ ] Camera among dense patches, e.g. a forest (see [TODO.md](TODO.md))

### Look · `scene.look.*`
- [x] `glow` (bloom), `vignette`, `grade`, `miniature` (three.js depth of field focused on the cast, so what is nearer and farther blurs)
- [ ] Stylized rendering (toon shading, outlines), if wanted

## Part 2: Atmosphere

### Fog · `scene.fog.*`
- [x] `density` (haze), `ground` mist (height fog), `color`

### Sky · `scene.sky.*`
- [ ] `clouds` (the sky, @pmndrs/sky, has none: docs/TODO.md)
- [x] `stars`, `shooting_stars`
- [ ] `moon` (no moon drawn: docs/TODO.md)
- [ ] Aurora; time of day on a continuous scale

### Precipitation · `scene.precipitation.*`
- [x] `type` (rain, snow, hail), `amount`, `lightning`

### Wind · `scene.wind.*`
- [x] `strength`: sways plants, slants rain, drifts snow and particles, gusts, waves

### Particles · `scene.particles.*`
- [x] Ambient: fireflies, leaves, petals, bubbles, dust, sparkles, confetti
- [x] From subjects: `<id>.emit` (smoke, sparks, steam, sparkles, bubbles)
- [ ] Tuning by eye (Kenney Particle Pack sprites are in place)

## Part 3: Setting

### Place · `scene.place.*`
- [x] `setting` (inferred when the text does not say) and `skyline` (how high the surroundings are)
- [x] `setting` is a kind of place: a threejs-biomes biome (its own climate and plants), a city street, open water or indoors (studio backdrop)
- [x] Asked when a place on land changes: `water` (none, river, shore), `hills`, `mountains`

### Ground · `scene.ground.*`
- [x] `snow` (snow line), `puddles` (wet plants), `current` (how fast the river flows)

### Scenery models
- [ ] Slots for things the text names as part of the place, from every plant, rock and catalog model
- [ ] Distant life (birds crossing the sky)

## Later
- **Transitions** (another teammate): page-turn or wipe between places, a new scene per paragraph, fade out at "the end".
- **Sound**: ambient sound for the place and weather.
