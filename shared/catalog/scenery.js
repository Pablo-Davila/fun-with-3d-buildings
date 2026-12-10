import { polypizza } from './sources.js';

// Models that scenery uses (falling particles); Jev never casts them. Each id is
// assets/models/scenery/<id>.glb. size: longest dimension in metres; yaw: turns it to face +Z.
const CC_BY = 'CC-BY 3.0';

export default {
  leaf: {
    label: 'falling leaf',
    size: 0.12,
    source: polypizza('ekFiuxhSR2i', '7caa6f59-b4d1-4128-86d6-cba69306a2e7', 'jeremy', CC_BY),
  },
  blossom: {
    label: 'falling blossom',
    size: 0.08,
    source: polypizza('HifQHnKf4h', 'cc3aeea6-d375-492c-b9b4-54c4154561cd', 'Quaternius'),
  },
};
