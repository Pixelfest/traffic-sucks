import type { SimPlugin } from '../../../sim/plugin';
import { createBodySystem } from './body';
import { createDriveSystem } from './drive';
import { createJunctionSystem } from './junction';
import { createLaneChangeSystem } from './lanes';
import { dutchTrafficRules } from './rules';
import { createSegmentIndexSystem } from './segments';
import { assignTravellers, createArriveSystem, createSpawnSystem } from './trips';

/** Kilometres per hour to metres per second. */
const kmh = (value: number) => value / 3.6;

/** The core content: basic road types, the car, Dutch rules, and the systems that move Travellers. */
export const coreSimPlugin: SimPlugin = {
  id: 'core',
  roadTypes: [
    { id: 'residential', laneWidth: 3, defaultSpeedLimit: kmh(30) },
    { id: 'arterial', laneWidth: 3.25, defaultSpeedLimit: kmh(50) },
  ],
  // Personal vehicles (personenauto's), by how common each body style is.
  vehicleTypes: [
    { id: 'hatchback', category: 'personal', share: 40, length: 4.0, wheelbase: 2.55, maxSpeed: kmh(130) },
    { id: 'stationwagon', category: 'personal', share: 30, length: 4.7, wheelbase: 2.8, maxSpeed: kmh(130) },
    { id: 'mpv', category: 'personal', share: 20, length: 4.6, wheelbase: 2.8, maxSpeed: kmh(130) },
    { id: 'coupe', category: 'personal', share: 10, length: 4.5, wheelbase: 2.7, maxSpeed: kmh(130) },
  ],
  trafficRules: dutchTrafficRules,
  createSystems(world) {
    assignTravellers(world);
    return [
      createSegmentIndexSystem(),
      createSpawnSystem(world),
      // Patches the segment lookup itself as vehicles change Lane.
      createLaneChangeSystem(),
      createJunctionSystem(),
      createDriveSystem(),
      createArriveSystem(),
      createBodySystem(),
    ];
  },
};
