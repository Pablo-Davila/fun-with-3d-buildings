// The places Jev chooses between (`scene.place.setting`). Outdoors, each is a threejs-biomes biome, and
// `land: false` is open water; `none` is blank paper.
//
// Indoor places are real rooms captured as Gaussian splats (`splat`): `npm run assets` reads the
// capture's PLY from assets/downloads/ and writes assets/models/<file> (scripts/splat-to-spz.js),
// turned so the cast stands at the origin on the room's floor, its audience side toward +z.
// `place` describes the capture itself: where its across (x) and up (y) axes point, the capture
// point on the floor the cast stands on, metres per capture unit, and what is kept.
export default {
  outdoors: [
    {
      id: 'grassland',
      biome: 'grassland',
      label: 'grassland',
      describe: 'open grassy fields, meadows, farmland, parks and lawns',
    },
    {
      id: 'deciduousForest',
      biome: 'deciduousForest',
      label: 'woodland',
      describe: 'a leafy forest of oaks, beeches and maples',
    },
    {
      id: 'temperateRainforest',
      biome: 'temperateRainforest',
      label: 'giant forest',
      describe: 'a damp, mossy forest of giant redwoods and firs',
    },
    {
      id: 'taiga',
      biome: 'taiga',
      label: 'northern forest',
      describe: 'a cold evergreen forest of spruces, pines and birches',
    },
    { id: 'tundra', biome: 'tundra', label: 'tundra', describe: 'cold, bare, windswept land with low shrubs' },
    { id: 'glacier', biome: 'glacier', label: 'ice', describe: 'glaciers and ice sheets: frozen polar land' },
    {
      id: 'alpineMeadow',
      biome: 'alpineMeadow',
      label: 'mountain meadow',
      describe: 'high grassy mountain slopes above the trees',
    },
    { id: 'mountainPeaks', biome: 'mountainPeaks', label: 'mountain peaks', describe: 'bare rocky ridges and summits' },
    { id: 'desert', biome: 'desert', label: 'sandy desert', describe: 'hot sand dunes' },
    { id: 'badlands', biome: 'badlands', label: 'rocky desert', describe: 'dry canyons and mesas with cacti' },
    { id: 'savanna', biome: 'savanna', label: 'savanna', describe: 'warm dry grassland with acacias and baobabs' },
    { id: 'jungle', biome: 'jungle', label: 'jungle', describe: 'hot, wet tropical rainforest with palms and ferns' },
    {
      id: 'dryForest',
      biome: 'dryForest',
      label: 'tropical dry forest',
      describe: 'warm forest that is dry for part of the year',
    },
    {
      id: 'mediterranean',
      biome: 'mediterranean',
      label: 'sunny dry hills',
      describe: 'Mediterranean hills with olive trees, cypresses and shrubs',
    },
    { id: 'steppe', biome: 'steppe', label: 'steppe', describe: 'cold, dry, grassy plains' },
    { id: 'wetland', biome: 'wetland', label: 'wetland', describe: 'a marsh, swamp or bog with reeds' },
    {
      id: 'mangrove',
      biome: 'mangrove',
      label: 'mangrove swamp',
      describe: 'tropical trees standing in shallow sea water',
    },
    { id: 'volcanic', biome: 'volcanic', label: 'volcano', describe: 'dark volcanic rock and ash' },
    { id: 'coast', biome: 'coast', label: 'coast', describe: 'a beach or shore by the sea' },
    {
      id: 'deepOcean',
      biome: 'deepOcean',
      land: false,
      label: 'open water',
      describe: 'out on the sea or a big lake, far from any shore',
    },
  ],
  indoors: [
    {
      id: 'classroom',
      label: 'classroom',
      describe: 'a school lecture hall: rows of seats facing a wooden stage with a lectern and a projector screen',
      splat: {
        downloaded: 'classroom.ply',
        file: 'scenery/classroom.spz',
        page: 'captured by the Storytelling with Jev team',
        credit: 'Lecture hall captured by the Storytelling with Jev team (Nerfstudio splatfacto)',
        place: {
          x: [0.9978, -0.0264, -0.0613],
          y: [0.041, -0.4827, 0.8748],
          origin: [0.0162, 0.6101, 0.2302],
          scale: 12,
          crop: { min: [-14, -3, -6], max: [14, 6.5, 20] },
          opacity: 0.3,
          largest: 2.5,
        },
        // Its open space, in stage metres before it turns (measured from the capture): `view`, where the camera
        // may be: `plan`, the [x, z] corners of the hall inside its walls (it widens from the stage), between
        // `low` (above the seats) and `high` (under the ceiling); `floor`, the stage floor the cast stands and
        // walks on, as [x, z] corners; `blocked`, what stands on that floor (the lectern, people).
        bounds: {
          view: {
            plan: [
              [-4.5, -1.2],
              [4.4, -1.2],
              [10.2, 11.8],
              [-9.5, 11.8],
            ],
            low: 1,
            high: 3,
          },
          floor: { min: [-4.75, -1.6], max: [5, 0.6] },
          blocked: [
            { min: [-3.5, -1.3], max: [-2.5, -0.5] },
            { min: [2.25, -0.75], max: [3.75, 0.75] },
          ],
        },
      },
    },
  ],
  none: [
    {
      id: 'none',
      label: 'no place',
      describe: 'nothing in the story says or suggests where this is, not even that it is outdoors',
    },
  ],
};
