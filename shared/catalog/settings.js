// Places Jev chooses between for each page (`scene.place.setting`), keyed by category.
// Outdoors each is a threejs-biomes biome (`biome`): the land is that biome's own
// climate, ground and plants (client/scene/land.js, place.js); `city` adds three.js's
// CityGenerator; `land: false` is open water with no land in sight. Indoors nothing is
// drawn yet (the stage's studio backdrop shows).
export default {
  outdoors: [
    { id: 'grassland', biome: 'grassland', label: 'grassland', describe: 'open grassy fields, meadows, farmland, parks and lawns' },
    { id: 'deciduousForest', biome: 'deciduousForest', label: 'woodland', describe: 'a leafy forest of oaks, beeches and maples' },
    { id: 'temperateRainforest', biome: 'temperateRainforest', label: 'giant forest', describe: 'a damp, mossy forest of giant redwoods and firs' },
    { id: 'taiga', biome: 'taiga', label: 'northern forest', describe: 'a cold evergreen forest of spruces, pines and birches' },
    { id: 'tundra', biome: 'tundra', label: 'tundra', describe: 'cold, bare, windswept land with low shrubs' },
    { id: 'glacier', biome: 'glacier', label: 'ice', describe: 'glaciers and ice sheets: frozen polar land' },
    { id: 'alpineMeadow', biome: 'alpineMeadow', label: 'mountain meadow', describe: 'high grassy mountain slopes above the trees' },
    { id: 'mountainPeaks', biome: 'mountainPeaks', label: 'mountain peaks', describe: 'bare rocky ridges and summits' },
    { id: 'desert', biome: 'desert', label: 'sandy desert', describe: 'hot sand dunes' },
    { id: 'badlands', biome: 'badlands', label: 'rocky desert', describe: 'dry canyons and mesas with cacti' },
    { id: 'savanna', biome: 'savanna', label: 'savanna', describe: 'warm dry grassland with acacias and baobabs' },
    { id: 'jungle', biome: 'jungle', label: 'jungle', describe: 'hot, wet tropical rainforest with palms and ferns' },
    { id: 'dryForest', biome: 'dryForest', label: 'tropical dry forest', describe: 'warm forest that is dry for part of the year' },
    { id: 'mediterranean', biome: 'mediterranean', label: 'sunny dry hills', describe: 'Mediterranean hills with olive trees, cypresses and shrubs' },
    { id: 'steppe', biome: 'steppe', label: 'steppe', describe: 'cold, dry, grassy plains' },
    { id: 'wetland', biome: 'wetland', label: 'wetland', describe: 'a marsh, swamp or bog with reeds' },
    { id: 'mangrove', biome: 'mangrove', label: 'mangrove swamp', describe: 'tropical trees standing in shallow sea water' },
    { id: 'volcanic', biome: 'volcanic', label: 'volcano', describe: 'dark volcanic rock and ash' },
    { id: 'coast', biome: 'coast', label: 'coast', describe: 'a beach or shore by the sea' },
    { id: 'deepOcean', biome: 'deepOcean', land: false, label: 'open water', describe: 'out on the sea or a big lake, far from any shore' },
    { id: 'city', biome: 'grassland', city: true, label: 'city street', describe: 'a street among tall city buildings' },
  ],
  indoors: [
    { id: 'indoors', label: 'indoors', describe: 'inside a room, building, cave or tunnel' },
  ],
};
