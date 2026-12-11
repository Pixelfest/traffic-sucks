import type { SimPlugin } from '../../../sim/plugin';
import { createDriveSystem } from './drive';
import { createArriveSystem, createSpawnSystem, assignDriverProfiles } from './trips';

/** Kilometres per hour to metres per second. */
const kmh = (value: number) => value / 3.6;

/** The core content: basic road types, the car, and the systems that move Travellers. */
export const coreSimPlugin: SimPlugin = {
  id: 'core',
  roadTypes: [
    { id: 'residential', laneWidth: 3, defaultSpeedLimit: kmh(30) },
    { id: 'arterial', laneWidth: 3.25, defaultSpeedLimit: kmh(50) },
  ],
  vehicleTypes: [{ id: 'car', length: 4.4, maxSpeed: kmh(130) }],
  createSystems(world) {
    assignDriverProfiles(world);
    return [createSpawnSystem(world), createDriveSystem(), createArriveSystem()];
  },
};
