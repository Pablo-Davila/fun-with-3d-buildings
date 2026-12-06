// Where each /vendor/ URL folder lives in node_modules. The dev server serves these folders
// whole; `npm run build` (scripts/build.js) copies from them only the files the pages reach.
export const VENDOR = {
  '/vendor/three/': 'node_modules/three/',
  '/vendor/three-vrm/': 'node_modules/@pixiv/three-vrm/',
  '/vendor/quarks/': 'node_modules/three.quarks/dist/',
  '/vendor/quarks.core/': 'node_modules/quarks.core/dist/',
  '/vendor/threejs-heightfield/': 'node_modules/threejs-heightfield/dist/',
  '/vendor/threejs-trees/': 'node_modules/threejs-trees/dist/',
  '/vendor/threejs-scatter/': 'node_modules/threejs-scatter/dist/',
  '/vendor/threejs-biomes/': 'node_modules/threejs-biomes/dist/',
  '/vendor/threejs-water/': 'node_modules/threejs-water/dist/',
  '/vendor/pmndrs-sky/': 'node_modules/@pmndrs/sky/dist/',
};
