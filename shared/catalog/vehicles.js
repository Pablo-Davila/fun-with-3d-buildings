import { three, polyhaven, quaternius, kenney } from './sources.js';

// Cars drive along their heading at `speed` m/s with rolling wheels (nodes named
// wheel_…); boats bob and roll on the water (`bob`) while they sail.
const car = (id, name, label, size, radius = .35) => ({
  id, source: kenney(name), look: 'stylized', label, size, travel: 'line',
  describe: `low-poly toy-like ${label} whose wheels roll when it drives`,
  speed: 11, wheels: { prefix: 'wheel_', axis: 'x', radius },
});
const boat = (id, file, label, size, speed) => ({
  id, source: quaternius('ships_pack/' + file + '.glb'), look: 'stylized', label, size, travel: 'line', bob: true,
  describe: `low-poly ${label} that bobs on the water and sails`, speed,
});

export default {
  'vehicles/cars': [
    { id: 'sports_car', source: three('ferrari.glb', 'Ferrari 458 Italia by vicent091036 (CC-BY-4.0), as in the three.js car example'), look: 'photoreal',
      label: 'sports car', describe: 'realistic Italian sports convertible, red unless another paint color is asked for, whose wheels roll when it drives',
      size: 4.5, yaw: Math.PI, travel: 'line', speed: 14, colors: ['Body_Color'], wheels: { prefix: 'wheel_', axis: 'x', radius: .34 } },
    car('police_car', 'police-car', 'police car', 4.6),
    car('taxi', 'taxi', 'yellow taxi cab', 4.6),
    car('ambulance', 'ambulance', 'ambulance', 5.5),
    car('fire_truck', 'firetruck', 'red fire truck', 8),
    car('delivery_truck', 'delivery-truck', 'delivery truck', 6.5),
    car('sedan', 'sedan', 'family sedan car', 4.6),
    car('suv', 'suv', 'SUV', 4.8),
    car('race_car', 'race-car', 'race car', 4.6),
    car('tractor', 'tractor', 'farm tractor', 3.8, .55),
    { id: 'covered_car', source: polyhaven('covered_car'), look: 'photoreal', label: 'car under a cover', size: 4.4,
      describe: 'realistic parked car hidden under a fabric car cover' },
  ],
  'vehicles/boats': [
    boat('sailboat', 'BoatWSail', 'small sailboat', 6, 3),
    boat('sailing_ship', 'Sail_ship', 'old wooden sailing ship (pirate ship)', 22, 4),
    boat('viking_ship', 'Viking_boat', 'viking longship', 16, 4),
    boat('cruise_ship', 'CruiseShip', 'cruise ship', 60, 6),
  ],
};
