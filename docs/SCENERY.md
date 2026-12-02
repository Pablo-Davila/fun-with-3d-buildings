# Scenery

Everything in a scene besides its subjects. Each section's Jev questions are keyed `scene.<section>.<control>`, and the readings panel groups them the same way. Jev decides all of it and infers what the text doesn't state; nothing is a hand-written rule (see the design rule in [HOW-IT-WORKS.md](HOW-IT-WORKS.md), which also lists what each answer controls).

## Part 1: Cinematography

### Lighting · `scene.lighting.*`
- [x] `mood`: 10 blended presets (daylight, golden, blue hour, overcast, night, candlelit, dramatic, spooky, underwater, neon)
- [x] `direction` (front, side, back, top), `rim` backlight, `spotlight` on the main subject
- [x] Light sources: per subject, `<id>.light` makes its `glow` materials shine and lights the scene (fire flickers)

### Camera · `scene.camera.*`
- [x] `shot` (wide, medium, close, extreme close, low, high, ground), `side` (front, left, right, behind, over the shoulder), `lens`, `tilt`
- [x] `move`: follow, push in, pull back, orbit, pan, handheld
- [x] Main subject from `<id>.focus`; shots keep it a minimum size; anything blocking it turns see-through
- [ ] Camera among dense patches, e.g. a forest (see [TODO.md](TODO.md))

### Look · `scene.look.*`
- [x] `glow` (bloom), `vignette`, `blur` (depth of field), `grade`, `miniature` (tilt-shift)
- [ ] Stylized rendering (toon shading, outlines), if wanted

## Part 2: Atmosphere

### Fog · `scene.fog.*`
- [x] `density`, `ground` mist, `color`

### Sky · `scene.sky.*`
- [x] `clouds`, `moon`, `stars`, `shooting_stars`, `rainbow`
- [ ] Aurora; time of day on a continuous scale

### Precipitation · `scene.precipitation.*`
- [x] `type` (rain, snow, hail), `amount`, `lightning`

### Wind · `scene.wind.*`
- [x] `strength`: sways plants, slants rain, drifts snow and particles, gusts, waves

### Particles · `scene.particles.*`
- [x] Ambient: fireflies, leaves, petals, bubbles, dust, sparkles, confetti
- [x] From subjects: `<id>.emit` (smoke, sparks, steam, sparkles, bubbles)
- [ ] Needs the Kenney Particle Pack sprites (`npm run assets` explains), then tuning by eye

## Part 3: Setting

### Place · `scene.place.*`
- [x] `present`, `setting`, `skyline` (how high the surroundings are)
- [ ] Photo panoramas are off for now (`PHOTO_SETTINGS` in `client/scene/stage.js`). Decide the background style: photos, or places built from stylized models with a computed sky and ground.

### Ground · `scene.ground.*`
- [x] `snow` cover, `puddles`, `water` (pond, river), `mountains` in the distance
- [ ] A ground surface per place (grass, sand, path), hills

### Dressing · `scene.dressing.*`
- [x] Three slots asked when the place changes; their probabilities mix into 8 background spots beyond the cast, opposite the camera
- [ ] Distant life (birds crossing the sky)

## Later
- **Transitions** (another teammate): page-turn or wipe between places, a new scene per paragraph, fade out at "the end".
- **Sound**: ambient sound for the place and weather.
