import { roadGeometry, type RoadGeometry } from './geometry';
import type { SimRegistry } from './plugin';
import type { RoadData, ScenarioData, TripData } from './scenario';

/** A road ready for simulation: its data, derived geometry and resolved type values. */
export interface Road extends RoadGeometry {
  index: number;
  data: RoadData;
  lanes: number;
  laneWidth: number;
  speedLimit: number;
}

/** A Trip that has reached its destination. */
export interface Arrival {
  tripId: string;
  departAt: number;
  arrivedAt: number;
}

/**
 * Vehicles in structure-of-arrays form (docs/adr/0002). A vehicle keeps its slot index for its
 * whole life; freed slots are reused, which bumps the slot's generation.
 */
export class VehicleStore {
  readonly capacity: number;
  readonly alive: Uint8Array;
  readonly generation: Uint32Array;
  readonly type: Uint16Array;
  readonly road: Uint32Array;
  readonly lane: Uint8Array;
  /** Distance along the road, metres. */
  readonly position: Float64Array;
  /** Metres per second. */
  readonly speed: Float64Array;
  /** Metres per second squared, from the latest tick. */
  readonly acceleration: Float64Array;
  /** Index of the Traveller driving this vehicle. */
  readonly traveller: Int32Array;
  /** One past the highest slot ever used. */
  highWater = 0;
  aliveCount = 0;
  private readonly free: number[] = [];

  constructor(capacity: number) {
    this.capacity = capacity;
    this.alive = new Uint8Array(capacity);
    this.generation = new Uint32Array(capacity);
    this.type = new Uint16Array(capacity);
    this.road = new Uint32Array(capacity);
    this.lane = new Uint8Array(capacity);
    this.position = new Float64Array(capacity);
    this.speed = new Float64Array(capacity);
    this.acceleration = new Float64Array(capacity);
    this.traveller = new Int32Array(capacity);
  }

  /** Returns a free slot index, or -1 when the store is full. */
  allocate(): number {
    let index: number;
    if (this.free.length > 0) index = this.free.pop()!;
    else if (this.highWater < this.capacity) index = this.highWater++;
    else return -1;
    this.alive[index] = 1;
    this.generation[index]++;
    this.aliveCount++;
    return index;
  }

  release(index: number): void {
    this.alive[index] = 0;
    this.aliveCount--;
    this.free.push(index);
  }
}

/**
 * Travellers in structure-of-arrays form. Index i belongs to trip i of the Scenario.
 * The driving traits together form the Traveller's Driver profile.
 */
export class TravellerStore {
  readonly count: number;
  readonly trips: TripData[];
  readonly vehicleType: Uint16Array;
  readonly road: Uint32Array;
  readonly lane: Uint8Array;
  /** Multiplier on the speed limit the Traveller aims for. */
  readonly speedFactor: Float64Array;
  /** Seconds of time gap kept to the vehicle ahead. */
  readonly timeHeadway: Float64Array;
  /** Metres kept to the vehicle ahead when standing still. */
  readonly minGap: Float64Array;
  /** Metres per second squared. */
  readonly maxAcceleration: Float64Array;
  /** Metres per second squared, positive. */
  readonly comfortableDeceleration: Float64Array;

  constructor(trips: TripData[]) {
    this.count = trips.length;
    this.trips = trips;
    this.vehicleType = new Uint16Array(this.count);
    this.road = new Uint32Array(this.count);
    this.lane = new Uint8Array(this.count);
    this.speedFactor = new Float64Array(this.count);
    this.timeHeadway = new Float64Array(this.count);
    this.minGap = new Float64Array(this.count);
    this.maxAcceleration = new Float64Array(this.count);
    this.comfortableDeceleration = new Float64Array(this.count);
  }
}

/** The complete simulation state that systems read and change. */
export class SimWorld {
  /** Seconds per tick. Fixed, so every Attempt steps identically. */
  readonly dt: number;
  readonly scenario: ScenarioData;
  readonly registry: SimRegistry;
  readonly roads: Road[];
  readonly roadIndex = new Map<string, number>();
  readonly vehicles: VehicleStore;
  readonly travellers: TravellerStore;
  readonly arrivals: Arrival[] = [];
  tick = 0;

  constructor(scenario: ScenarioData, registry: SimRegistry, vehicleCapacity: number, dt: number) {
    this.dt = dt;
    this.scenario = scenario;
    this.registry = registry;
    this.roads = scenario.map.roads.map((data, index) => {
      const type = registry.roadType(data.type);
      this.roadIndex.set(data.id, index);
      return {
        ...roadGeometry(data),
        index,
        data,
        lanes: data.lanes,
        laneWidth: type.laneWidth,
        speedLimit: data.speedLimit ?? type.defaultSpeedLimit,
      };
    });
    this.vehicles = new VehicleStore(vehicleCapacity);
    this.travellers = new TravellerStore(scenario.trips);
  }

  /** Simulation time in seconds since the start of the Rush hour. */
  get time(): number {
    return this.tick * this.dt;
  }
}
