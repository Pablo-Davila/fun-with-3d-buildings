import { quaternius, kenney, polypizza, kaykit } from './sources.js';

// Cars drive along their heading at `speed` m/s with rolling wheels (nodes named
// wheel_…); boats bob and roll on the water (`bob`) while they sail.
const car = (id, name, label, size, radius = .35) => ({
  id, source: kenney(name), label, size, travel: 'line',
  describe: `low-poly toy-like ${label} whose wheels roll when it drives`,
  speed: 11, wheels: { prefix: 'wheel_', axis: 'x', radius },
});
// KayKit city cars: rounder toy cars whose wheels are nodes named <file>_wheel_….
const cityCar = (id, file, label, size) => ({
  id, source: kaykit('city', file), label, size, travel: 'line',
  describe: `low-poly toy-like ${label} whose wheels roll when it drives`,
  speed: 11, wheels: { prefix: file + '_wheel', axis: 'x', radius: .072 * size / .94 },
});
const boat = (id, file, label, size, speed) => ({
  id, source: quaternius('ships_pack/' + file + '.glb'), label, size, travel: 'line', bob: { ask: `Is the ${label} afloat on water, rather than resting on land?` },
  describe: `low-poly ${label} that bobs on the water and sails`, speed,
});

export default {
  'vehicles/cars': [
    { id: 'sports_car', source: polypizza('1mkmFkAz5v', '34db1344-31cc-49ac-bc46-c055f68e39ca', 'Quaternius'),
      label: 'sports car', describe: 'low-poly white sports car', size: 4.4, travel: 'line', speed: 14 },
    cityCar('police_car', 'car_police', 'police car', 4.6),
    cityCar('taxi', 'car_taxi', 'yellow taxi cab', 4.6),
    car('ambulance', 'ambulance', 'ambulance', 5.5),
    car('fire_truck', 'firetruck', 'red fire truck', 8),
    car('delivery_truck', 'delivery-truck', 'delivery truck', 6.5),
    cityCar('sedan', 'car_sedan', 'family sedan car', 4.6),
    car('suv', 'suv', 'SUV', 4.8),
    car('race_car', 'race-car', 'race car', 4.6),
    car('tractor', 'tractor', 'farm tractor', 3.8, .55),
  ],
  'vehicles/boats': [
    boat('sailboat', 'BoatWSail', 'small sailboat', 6, 3),
    boat('sailing_ship', 'Sail_ship', 'old wooden sailing ship (pirate ship)', 22, 4),
    boat('viking_ship', 'Viking_boat', 'viking longship', 16, 4),
    boat('cruise_ship', 'CruiseShip', 'cruise ship', 60, 6),
  ],
};
