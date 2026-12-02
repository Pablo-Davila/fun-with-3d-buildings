import { polypizza } from './sources.js';

// Models the scenery places around the subjects (sky, distant land, falling particles).
// Jev never casts them; scene answers show them. Each id is assets/models/scenery/<id>.glb.
// `size` is the longest dimension in metres as placed; `yaw` turns a model to face +Z.
const CC_BY = 'CC-BY 3.0', GOOGLE = 'Poly by Google';

export default {
  cloud_puffy: { label: 'puffy cloud', size: 7, source: polypizza('P1cMV8qtN2', '46e91434-8a45-4ed8-9ebc-239e1bc176f3', 'Quaternius') },
  cloud_flat: { label: 'flat cloud', size: 9, source: polypizza('KdFNOVn1Gf', 'd9268957-7e64-408f-8bb7-14125af33081', 'Quaternius') },
  moon_full: { label: 'full moon', size: 5, source: polypizza('exMi1Wb_iEU', '4e6d3301-3c87-4fb6-9e71-3df6cefb27f6', GOOGLE, CC_BY) },
  moon_crescent: { label: 'crescent moon', size: 5, yaw: Math.PI / 2, source: polypizza('fvTF0KVsPAa', 'a0e3501a-d1d4-4591-9934-0c730be4a9b5', 'jeremy', CC_BY) },
  rainbow: { label: 'rainbow', size: 30, yaw: Math.PI / 2, source: polypizza('cdaoZ3DWU9F', 'f78743f6-817b-41c4-a83d-757d2d5eaab8', 'jeremy', CC_BY) },
  mountains: { label: 'mountain range', size: 16, source: polypizza('w9VBrh7Nz0', '37567fee-ed12-4122-a1ae-ffe14b378739', 'Quaternius') },
  mountain_group: { label: 'mountains', size: 12, source: polypizza('a52gSEEq8X', 'f01e8d13-d978-4d21-8980-d03b907fe362', 'Quaternius') },
  leaf: { label: 'falling leaf', size: .12, source: polypizza('ekFiuxhSR2i', '7caa6f59-b4d1-4128-86d6-cba69306a2e7', 'jeremy', CC_BY) },
  blossom: { label: 'falling blossom', size: .08, source: polypizza('HifQHnKf4h', 'cc3aeea6-d375-492c-b9b4-54c4154561cd', 'Quaternius') },
};
