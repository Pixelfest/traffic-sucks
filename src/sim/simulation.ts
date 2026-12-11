import type { PointOnSegment } from './network';
import type { SimPlugin, SimSystem } from './plugin';
import { SimRegistry } from './plugin';
import { parseScenario } from './scenario';
import {
  FIELD_BRAKING,
  FIELD_GENERATION,
  FIELD_HEADING,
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
  private readonly point: PointOnSegment = { x: 0, z: 0, heading: 0 };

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
    const { vehicles, network, registry } = this.world;
    const out = view.slots[slot];
    const count = Math.min(vehicles.highWater, view.capacity);
    for (let i = 0; i < count; i++) {
      const base = i * VEHICLE_STRIDE;
      if (!vehicles.alive[i]) {
        out[base + FIELD_TYPE] = -1;
        continue;
      }
      // Place the body's centre half a length behind the front, on the previous segment if need be.
      const centre = vehicles.position[i] - registry.vehicleTypes[vehicles.type[i]].length / 2;
      const previous = vehicles.previous[i];
      if (centre < 0 && previous !== -1) {
        network.pointAt(previous, network.segments[previous].length + centre, this.point);
      } else {
        network.pointAt(vehicles.segment[i], Math.max(0, centre), this.point);
      }
      out[base + FIELD_X] = this.point.x;
      out[base + FIELD_Z] = this.point.z;
      out[base + FIELD_HEADING] = this.point.heading;
      out[base + FIELD_TYPE] = vehicles.type[i];
      out[base + FIELD_BRAKING] = vehicles.acceleration[i] < BRAKING_THRESHOLD ? 1 : 0;
      out[base + FIELD_GENERATION] = vehicles.generation[i];
    }
    return count;
  }
}
