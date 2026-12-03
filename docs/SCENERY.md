# Scenery

Everything in a scene besides its subjects. Each section's Jev questions are keyed `scene.<section>.<control>`, and the readings panel groups them the same way. Jev decides all of it and infers what the text doesn't state; nothing is a hand-written rule (see the design rule in [HOW-IT-WORKS.md](HOW-IT-WORKS.md), which also lists what each answer controls).

## Part 1: Cinematography

### Lighting · `scene.lighting.*`
- [x] `mood`: 10 presets (daylight, golden, blue hour, overcast, night, candlelit, dramatic, spooky, underwater, neon); the likeliest one is drawn, with automatic exposure
- [x] `direction` (front, side, back, top), `rim` backlight, `spotlight` on the main subject
- [x] Light sources: per subject, `<id>.light` makes its `glow` materials shine and lights the scene (fire flickers)

### Camera · `scene.camera.*`
- [x] `shot` (wide, medium, close, extreme close, low, high, ground), `side` (front, left, right, behind, over the shoulder), `lens`, `tilt`
- [x] `move`: follow, push in, pull back, orbit, pan, handheld
- [x] `main` subject chosen among the cast; shots keep it a minimum size; anything blocking it turns see-through
- [x] Steadiness: a new page cuts once its cast has loaded; small changes ease, large ones cut
- [ ] Camera among dense patches, e.g. a forest (see [TODO.md](TODO.md))

### Look · `scene.look.*`
- [x] `glow` (bloom), `vignette`, `grade`, `miniature` (tilt-shift); no background blur (depth of field was removed)
- [ ] Stylized rendering (toon shading, outlines), if wanted

## Part 2: Atmosphere

### Fog · `scene.fog.*`
- [x] `density` (haze), `ground` mist (height fog), `color`

### Sky · `scene.sky.*`
- [x] `clouds` (the sky's own), `moon`, `stars`, `shooting_stars`, `rainbow`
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
- [x] Built places: `indoor` (enclosed: floor and walls) and `walls`, or a computed sky over procedural terrain. Photo panoramas are off (`PHOTO_SETTINGS` in `client/scene/stage.js`).

### Ground · `scene.ground.*`
- [x] `snow` cover, `puddles` (both on the terrain), `water` (pond, river, sea), `current` (how fast the river flows), `mountains` (terrain far off)
- [x] `surface` (grass, sand, snow, pavement…; the likeliest one colours the ground), `cover.<plant>` (which low plants, any mix: grass tufts, ferns, bushes…) and `plants` (how thickly; both drawn with threejs-trees, in patches) and `hills`
- [x] `forest` (how wooded the land round about is) and `trees.<species>` (which species, any mix; both drawn with threejs-trees) and `scene.place.lie` (valley, hillside or summit: where the stage sits in the mountain range)

### Dressing · `scene.dressing.*`
- [x] Three slots asked when the place changes, each with a count of copies, in rows beyond the cast, opposite the camera. Plants are never background models: the place draws them
- [ ] Distant life (birds crossing the sky)

## Later
- **Transitions** (another teammate): page-turn or wipe between places, a new scene per paragraph, fade out at "the end".
- **Sound**: ambient sound for the place and weather.
