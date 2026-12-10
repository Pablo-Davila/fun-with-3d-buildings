// Where each /vendor/ folder lives in node_modules. The dev server serves them whole; the build copies only
// what the pages use.
export const VENDOR = {
  '/vendor/three/': 'node_modules/three/',
  '/vendor/quarks/': 'node_modules/three.quarks/dist/',
  '/vendor/quarks.core/': 'node_modules/quarks.core/dist/',
  '/vendor/threejs-heightfield/': 'node_modules/threejs-heightfield/dist/',
  '/vendor/threejs-trees/': 'node_modules/threejs-trees/dist/',
  '/vendor/threejs-scatter/': 'node_modules/threejs-scatter/dist/',
  '/vendor/threejs-biomes/': 'node_modules/threejs-biomes/dist/',
  '/vendor/threejs-water/': 'node_modules/threejs-water/dist/',
  '/vendor/pmndrs-sky/': 'node_modules/@pmndrs/sky/dist/',
};
