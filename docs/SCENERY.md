# Scenery

Everything in a scene besides its subjects. Jev decides all of it, and infers what the text doesn't say.

Each question's key is `scene.<section>.<control>`. They are written in [shared/questions.js](../shared/questions.js); what each answer looks like is in [client/stage/effects.js](../client/stage/effects.js) and `client/world/`.

## Place

| Question                                          | Answers                                                      | Shows                                                             |
| ------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------- |
| `place.setting`                                   | A biome, open water, a city street, or none                  | The land, its climate and plants. None is blank paper             |
| `place.same`                                      | Yes/no, when there are earlier pages                         | Yes keeps the place as built                                      |
| `place.water`, `place.hills`, `place.mountains`   | None, river or shore; a score; yes/no. Asked for a new place | How the land lies                                                 |
| `ground.snow`, `ground.puddles`, `ground.current` | Scores                                                       | Snow on the ground, how wet plants look, how fast the river flows |

- The land is a [threejs-biomes](https://www.npmjs.com/package/threejs-biomes) world of one biome, with threejs-water's sea and rivers. A city adds three.js's `CityGenerator`.
- The plants are the biome's own, grown by threejs-trees and spread by threejs-scatter. They keep off the cast, the paths it walks and the camera's view.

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

`camera.main` (the main subject) is asked when two or more subjects are cast. The other camera questions are **turned off** (`CAMERA_DIRECTED` in `shared/questions.js`), and the camera keeps a plain medium shot from the side that shows the cast best ([how](HOW-IT-WORKS.md#who-stands-where-and-which-way-they-face)):

- `camera.shot`: wide, medium, close, extreme close, low, high, ground
- `camera.side`: front, left, right, behind, over the shoulder
- `camera.lens`: wide angle to telephoto
- `camera.move`: still, follow, push in, pull back, orbit, pan, handheld

## Not built yet

- Indoor places
- Aurora, and time of day on a continuous scale
- Distant life, such as birds crossing the sky
- Things the text names as part of the place, placed as scenery
- Sound for the place and weather
