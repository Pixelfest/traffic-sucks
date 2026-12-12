import type { SimPlugin, SimSystem } from './plugin';
import { SimRegistry } from './plugin';
import { parseScenario } from './scenario';
import {
  FIELD_BRAKING,
  FIELD_GENERATION,
  FIELD_INDICATOR,
  FIELD_HEADING,
  FIELD_STEER,
  FIELD_TYPE,
  FIELD_X,
  FIELD_Z,
  VEHICLE_STRIDE,
  type SnapshotView,
} from './snapshot';
import { SimWorld } from './world';

/** Simulation ticks per second. */
export const TICK_RATE = 10;

/** Deceleration beyond which a vehicle shows its brake lights, metres per second squared. */
const BRAKING_THRESHOLD = -0.8;

export interface SimulationOptions {
  plugins: SimPlugin[];
  vehicleCapacity: number;
}

/**
 * Runs one Scenario deterministically: the same Scenario data, Seed and Plugins always produce
 * the same state at every tick. Contains no rendering and no wall-clock time.
 */
export class Simulation {
  readonly world: SimWorld;
  private readonly systems: SimSystem[];

  constructor(scenarioInput: unknown, options: SimulationOptions) {
    const registry = new SimRegistry();
    for (const plugin of options.plugins) registry.register(plugin);
    this.world = new SimWorld(parseScenario(scenarioInput), registry, options.vehicleCapacity, 1 / TICK_RATE);
    this.systems = registry.plugins.flatMap((plugin) => plugin.createSystems?.(this.world) ?? []);
  }

  step(): void {
    for (const system of this.systems) system.update(this.world);
    this.world.tick++;
  }

  /** Writes vehicle centres into one snapshot slot and returns that slot's high water. */
  writeSnapshot(view: SnapshotView, slot: number): number {
    const { vehicles } = this.world;
    const out = view.slots[slot];
    const count = Math.min(vehicles.highWater, view.capacity);
    for (let i = 0; i < count; i++) {
      const base = i * VEHICLE_STRIDE;
      if (!vehicles.alive[i]) {
        out[base + FIELD_TYPE] = -1;
        continue;
      }
      // The body sits midway between its axles and points from the rear axle to the front one.
      const dx = vehicles.frontX[i] - vehicles.rearX[i];
      const dz = vehicles.frontZ[i] - vehicles.rearZ[i];
      out[base + FIELD_X] = (vehicles.frontX[i] + vehicles.rearX[i]) / 2;
      out[base + FIELD_Z] = (vehicles.frontZ[i] + vehicles.rearZ[i]) / 2;
      out[base + FIELD_HEADING] = Math.atan2(-dz, dx);
      out[base + FIELD_STEER] = vehicles.steer[i];
      out[base + FIELD_TYPE] = vehicles.type[i];
      out[base + FIELD_BRAKING] = vehicles.acceleration[i] < BRAKING_THRESHOLD ? 1 : 0;
      out[base + FIELD_GENERATION] = vehicles.generation[i];
      out[base + FIELD_INDICATOR] = vehicles.indicator[i];
    }
    return count;
  }
}
