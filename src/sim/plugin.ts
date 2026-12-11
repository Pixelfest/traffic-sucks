import type { Network, Segment } from './network';
import type { SimWorld } from './world';

/** The simulation half of a Plugin (docs/adr/0003). Runs inside the simulation worker. */
export interface SimPlugin {
  id: string;
  roadTypes?: RoadType[];
  vehicleTypes?: VehicleType[];
  /** Who gives way to whom at Intersections. Exactly one registered Plugin supplies these. */
  trafficRules?: TrafficRules;
  /** Creates this Plugin's systems for one simulation. Systems run every tick in registration order. */
  createSystems?(world: SimWorld): SimSystem[];
}

export interface RoadType {
  id: string;
  /** Metres. */
  laneWidth: number;
  /** Metres per second. */
  defaultSpeedLimit: number;
}

export interface VehicleType {
  id: string;
  /** Metres. */
  length: number;
  /** Metres between front and rear axle; the overhangs front and back are equal. */
  wheelbase: number;
  /** Metres per second. */
  maxSpeed: number;
}

/** The rules of the road for one country (docs/adr/0004). */
export interface TrafficRules {
  id: string;
  /**
   * Whether a Vehicle about to use connector `own` must give way to a Vehicle about to use the
   * conflicting connector `other` at the same Intersection. Both may be false: then whoever is
   * granted first goes first.
   */
  yields(network: Network, own: Segment, other: Segment): boolean;
}

/**
 * A step of the simulation. Must be deterministic: use only the world's state, its simulation
 * time and seeded Rng streams, never wall-clock time or Math.random.
 */
export interface SimSystem {
  id: string;
  update(world: SimWorld): void;
}

/** Holds every registered Plugin's content. Registration order decides system and type order. */
export class SimRegistry {
  readonly plugins: SimPlugin[] = [];
  readonly roadTypes = new Map<string, RoadType>();
  readonly vehicleTypes: VehicleType[] = [];
  private rules: TrafficRules | undefined;
  private readonly vehicleTypeIndex = new Map<string, number>();

  register(plugin: SimPlugin): this {
    if (this.plugins.some((p) => p.id === plugin.id))
      throw new Error(`Plugin "${plugin.id}" registered twice`);
    this.plugins.push(plugin);
    if (plugin.trafficRules) {
      if (this.rules)
        throw new Error(`Traffic rules "${plugin.trafficRules.id}" registered beside "${this.rules.id}"`);
      this.rules = plugin.trafficRules;
    }
    for (const roadType of plugin.roadTypes ?? []) {
      if (this.roadTypes.has(roadType.id)) throw new Error(`Road type "${roadType.id}" registered twice`);
      this.roadTypes.set(roadType.id, roadType);
    }
    for (const vehicleType of plugin.vehicleTypes ?? []) {
      if (this.vehicleTypeIndex.has(vehicleType.id)) {
        throw new Error(`Vehicle type "${vehicleType.id}" registered twice`);
      }
      this.vehicleTypeIndex.set(vehicleType.id, this.vehicleTypes.length);
      this.vehicleTypes.push(vehicleType);
    }
    return this;
  }

  get trafficRules(): TrafficRules {
    if (!this.rules) throw new Error('No Plugin supplies traffic rules');
    return this.rules;
  }

  roadType(id: string): RoadType {
    const roadType = this.roadTypes.get(id);
    if (!roadType) throw new Error(`Unknown road type "${id}"`);
    return roadType;
  }

  vehicleTypeIndexOf(id: string): number {
    const index = this.vehicleTypeIndex.get(id);
    if (index === undefined) throw new Error(`Unknown vehicle type "${id}"`);
    return index;
  }
}
