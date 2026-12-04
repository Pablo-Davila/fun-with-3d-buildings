import { polypizza } from './sources.js';

// Models the scenery places around the subjects (falling particles).
// Jev never casts them; scene answers show them. Each id is assets/models/scenery/<id>.glb.
// `size` is the longest dimension in metres as placed; `yaw` turns a model to face +Z.
const CC_BY = 'CC-BY 3.0';

export default {
  leaf: { label: 'falling leaf', size: .12, source: polypizza('ekFiuxhSR2i', '7caa6f59-b4d1-4128-86d6-cba69306a2e7', 'jeremy', CC_BY) },
  blossom: { label: 'falling blossom', size: .08, source: polypizza('HifQHnKf4h', 'cc3aeea6-d375-492c-b9b4-54c4154561cd', 'Quaternius') },
};
