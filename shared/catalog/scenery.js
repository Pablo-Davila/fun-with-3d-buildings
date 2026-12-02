import { polypizza } from './sources.js';

// Models the scenery places around the subjects (moon, rainbow, falling particles).
// Jev never casts them; scene answers show them. Each id is assets/models/scenery/<id>.glb.
// `size` is the longest dimension in metres as placed; `yaw` turns a model to face +Z.
const CC_BY = 'CC-BY 3.0', GOOGLE = 'Poly by Google';

export default {
  moon_full: { label: 'full moon', size: 5, source: polypizza('exMi1Wb_iEU', '4e6d3301-3c87-4fb6-9e71-3df6cefb27f6', GOOGLE, CC_BY) },
  moon_crescent: { label: 'crescent moon', size: 5, yaw: Math.PI / 2, source: polypizza('fvTF0KVsPAa', 'a0e3501a-d1d4-4591-9934-0c730be4a9b5', 'jeremy', CC_BY) },
  rainbow: { label: 'rainbow', size: 30, yaw: Math.PI / 2, source: polypizza('cdaoZ3DWU9F', 'f78743f6-817b-41c4-a83d-757d2d5eaab8', 'jeremy', CC_BY) },
  leaf: { label: 'falling leaf', size: .12, source: polypizza('ekFiuxhSR2i', '7caa6f59-b4d1-4128-86d6-cba69306a2e7', 'jeremy', CC_BY) },
  blossom: { label: 'falling blossom', size: .08, source: polypizza('HifQHnKf4h', 'cc3aeea6-d375-492c-b9b4-54c4154561cd', 'Quaternius') },
};
