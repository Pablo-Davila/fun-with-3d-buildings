import { quaternius, kenney, polypizza, kaykit, downloaded } from './sources.js';

// Cars drive along their heading at `speed` m/s with rolling wheels (nodes named
// wheel_…); boats ride the sea's waves (`bob`) while they sail.
const car = (id, name, label, size, radius = 0.35) => ({
  id,
  source: kenney(name),
  label,
  size,
  travel: 'line',
  describe: `low-poly toy-like ${label} whose wheels roll when it drives`,
  speed: 11,
  wheels: { prefix: 'wheel_', axis: 'x', radius },
});
// KayKit city cars: rounder toy cars whose wheels are nodes named <file>_wheel_….
const cityCar = (id, file, label, size) => ({
  id,
  source: kaykit('city', file),
  label,
  size,
  travel: 'line',
  describe: `low-poly toy-like ${label} whose wheels roll when it drives`,
  speed: 11,
  wheels: { prefix: file + '_wheel', axis: 'x', radius: (0.072 * size) / 0.94 },
});
const boat = (id, source, label, size, speed, look = 'low-poly') => ({
  id,
  source,
  label,
  size,
  travel: 'line',
  bob: { ask: `Is the ${label} afloat on water, rather than resting on land?` },
  describe: `${look} ${label} that bobs on the water and sails`,
  speed,
});
const ships = file => quaternius('ships_pack/' + file + '.glb');

export default {
  'vehicles/cars': [
    {
      id: 'sports_car',
      source: polypizza('1mkmFkAz5v', '34db1344-31cc-49ac-bc46-c055f68e39ca', 'Quaternius'),
      label: 'sports car',
      describe: 'low-poly white sports car',
      size: 4.4,
      travel: 'line',
      speed: 14,
    },
    cityCar('police_car', 'car_police', 'police car', 4.6),
    cityCar('taxi', 'car_taxi', 'yellow taxi cab', 4.6),
    car('ambulance', 'ambulance', 'ambulance', 5.5),
    car('fire_truck', 'firetruck', 'red fire truck', 8),
    car('delivery_truck', 'delivery-truck', 'delivery truck', 6.5),
    cityCar('sedan', 'car_sedan', 'family sedan car', 4.6),
    car('suv', 'suv', 'SUV', 4.8),
    car('race_car', 'race-car', 'race car', 4.6),
    car('tractor', 'tractor', 'farm tractor', 3.8, 0.55),
  ],
  'vehicles/boats': [
    {
      ...boat('sailboat', ships('BoatWSail'), 'small sailboat', 6, 3),
      passengers: {
        pose: 'stand',
        seats: [
          [0.5, 0.257, -1.55],
          [-0.5, 0.257, -1.55],
        ],
      },
    },
    {
      ...boat(
        'sailing_ship',
        downloaded(
          'stylized_pirate_ship.glb',
          'https://skfb.ly/o6Nu8',
          '"Stylized Pirate Ship" by Maksim Batyrev, CC BY 4.0',
        ),
        'old wooden sailing ship (pirate ship)',
        22,
        4,
        'stylized wooden',
      ),
      drop: ['WaterPlane'],
      yaw: Math.PI / 2,
      cutout: true,
      twoSided: ['Mat_StylShip_SailsRope', 'Mat_StylShip_Elements'],
    },
    boat('viking_ship', ships('Viking_boat'), 'viking longship', 16, 4),
    boat('cruise_ship', ships('CruiseShip'), 'cruise ship', 60, 6),
  ],
};
