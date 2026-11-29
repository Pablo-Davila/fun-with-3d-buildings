// Places, keyed by category. `hdri` is a Poly Haven panorama projected onto a ground
// disc of `radius` metres (default 40; rooms are small so their walls sit at the right distance).
export default {
  outdoors: [
    { id: 'meadow', hdri: 'meadow_2', label: 'green grass meadow', describe: 'open green grass field under a bright sky' },
    { id: 'autumn_forest', hdri: 'autumn_forest_02', label: 'autumn forest', describe: 'woodland with orange and yellow autumn trees' },
    { id: 'snow_field', hdri: 'snow_field', label: 'snowy field', describe: 'snow-covered open field in winter' },
    { id: 'mountain', hdri: 'drakensberg_solitary_mountain', label: 'mountain plateau', describe: 'wide dry grassland plateau with mountains on the horizon' },
    { id: 'beach', hdri: 'secluded_beach', label: 'beach', describe: 'sandy ocean beach and coastline' },
    { id: 'lake_dawn', hdri: 'lakeside_dawn', label: 'lakeside at dawn', describe: 'calm lake shore in early morning light' },
    { id: 'night_street', radius: 14, hdri: 'cobblestone_street_night', label: 'city street at night', describe: 'cobblestone city street lit by street lamps at night' },
    { id: 'courtyard', radius: 18, hdri: 'urban_courtyard', label: 'city courtyard', describe: 'paved urban courtyard between buildings in daytime' },
    { id: 'sunset_path', hdri: 'sunset_meadow_path', label: 'country path at sunset', describe: 'dirt path through fields in warm sunset light' },
    { id: 'storm', hdri: 'approaching_storm', label: 'open field before a storm', describe: 'flat green field under a big cloudy sky with a storm approaching' },
  ],
  indoors: [
    { id: 'art_studio', radius: 7, hdri: 'art_studio', label: 'art studio', describe: 'bright indoor artist studio' },
    { id: 'warehouse', radius: 14, hdri: 'empty_warehouse_01', label: 'warehouse', describe: 'large empty industrial warehouse interior' },
    { id: 'cave', radius: 9, hdri: 'forest_cave', label: 'cave', describe: 'rocky cave opening in the woods' },
    { id: 'train_station', radius: 16, hdri: 'dresden_station_night', label: 'train station', describe: 'large covered railway station with platforms and tracks' },
    { id: 'hotel_room', radius: 6, hdri: 'lythwood_room', label: 'hotel room', describe: 'cozy traditional room with a bed, armchairs, a fireplace and a window' },
    { id: 'fireplace_lounge', radius: 6, hdri: 'fireplace', label: 'fireplace lounge', describe: 'dim cozy living room lounge with a couch, lit by a fireplace at night' },
    { id: 'cafe', radius: 8, hdri: 'comfy_cafe', label: 'cafe', describe: 'coffee shop interior with tables and couches' },
    { id: 'ballroom', radius: 12, hdri: 'ballroom', label: 'ballroom', describe: 'grand victorian ballroom with chandeliers and a piano' },
    { id: 'garage', radius: 10, hdri: 'autoshop_01', label: 'car garage', describe: 'auto repair workshop garage' },
    { id: 'photo_studio', radius: 7, hdri: 'studio_small_08', label: 'photo studio', describe: 'clean photo studio with softbox lights' },
  ],
  generated: [
    { id: 'open_water', water: true, label: 'open water', describe: 'open ocean or lake surface with moving waves, seen from just above the water' },
  ],
};
