# Scenery

Everything in a scene besides its subjects. Jev decides all of it, and infers what the text doesn't say.

Each question's key is `scene.<section>.<control>`. They are written in [shared/questions.js](../shared/questions.js); what each answer looks like is in [client/stage/effects.js](../client/stage/effects.js) and `client/world/`.

## Place

| Question                                          | Answers                                                      | Shows                                                             |
| ------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| `place.setting`                                   | A biome, open water, a room, or none                         | The land, its climate and plants. None is blank paper             |
| `place.same`                                      | Yes/no, when there are earlier pages                         | Yes keeps the place as built                                      |
| `place.water`, `place.hills`, `place.mountains`   | None, river or shore; a score; yes/no. Asked for a new place | How the land lies                                                 |
| `ground.snow`, `ground.puddles`, `ground.current` | Scores                                                       | Snow on the ground, how wet plants look, how fast the river flows |

- The land is a [threejs-biomes](https://www.npmjs.com/package/threejs-biomes) world of one biome, with threejs-water's sea and rivers.
- The plants are the biome's own, grown by threejs-trees and spread by threejs-scatter. They keep off the cast, the paths it walks and the camera's view.
- A room (`indoors` in shared/catalog/settings.js: the classroom, our lecture hall) is a real room captured as Gaussian splats. `npm run assets` turns the capture's PLY in assets/downloads/ into a compact .spz (scripts/splat-to-spz.js). It is drawn with three.js's `GaussianSplat` into its own picture behind the cast, who stand on its stage; it turns so its seats face the camera. Its file is fetched behind the start screen and the room is built when first chosen, behind the last picture (place.js `prepareRooms`, `building`). Its `bounds` (measured from the capture) keep the camera inside its walls, the cast on its stage clear of the lectern, and the reader's orbit on the audience side (client/world/room-bounds.js).

## Light and sky

| Question                          | Answers                        | Shows                                                   |
| --------------------------------- | ------------------------------ | ------------------------------------------------------- |
| `lighting.sky`                    | Light, sunset or sunrise, dark | The sun or moon, exposure and colour                    |
| `lighting.direction`              | Front, side, back, top         | Where the main light comes from, relative to the camera |
| `lighting.spotlight`              | Yes/no                         | A spotlight on the main subject, the rest dimmer        |
| `look.glow`                       | A score                        | Bloom round bright things                               |
| `sky.clouds`                      | A score                        | Cloud cover; an overcast sky also dims the light        |
| `sky.stars`, `sky.shooting_stars` | Yes/no each                    | Stars, shooting stars                                   |

## Weather

| Question                                             | Answers         | Shows                                                                  |
| ---------------------------------------------------- | --------------- | ---------------------------------------------------------------------- |
| `precipitation.rain`, `.snow`, `.hail`, `.lightning` | Yes/no each     | Each on its own, so several can fall at once                           |
| `precipitation.amount`                               | A score         | How heavy                                                              |
| `wind.strength`                                      | A score         | One wind for waves, clouds, rain, particles and plants                 |
| `fog.density`, `fog.ground`                          | A score; yes/no | Haze, and mist lying low                                               |
| `particles.*`                                        | Yes/no each     | Fireflies, autumn or green leaves, petals, bubbles, sparkles, confetti |

## Camera

`camera.main` (the main subject) is asked when two or more subjects are cast. Jev is asked nothing else about the camera: it keeps one medium shot, from the side that shows the cast best ([how](HOW-IT-WORKS.md#who-stands-where-and-which-way-they-face)).

## Not built yet

- Indoor places
- Aurora, and time of day on a continuous scale
- Distant life, such as birds crossing the sky
- Things the text names as part of the place, placed as scenery
- Sound for the place and weather
