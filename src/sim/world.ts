import { Network } from './network';
import type { SimRegistry } from './plugin';
import type { ScenarioData, TripData } from './scenario';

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
  /** The lane or connector segment the vehicle's front is on. */
  readonly segment: Uint32Array;
  /** The segment the vehicle was on before this one, or -1, for placing its body across the seam. */
  readonly previous: Int32Array;
  /** Distance of the vehicle's front along its segment, metres. */
  readonly position: Float64Array;
  /** Metres per second. */
  readonly speed: Float64Array;
  /** Metres per second squared, from the latest tick. */
  readonly acceleration: Float64Array;
  /** Index of the Traveller driving this vehicle. */
  readonly traveller: Int32Array;
  /** Index into the Traveller's Route of the Road the vehicle is on or coming from. */
  readonly routeStep: Uint16Array;
  /** The connector this vehicle may take next, or -1 while it has no grant (docs/adr/0004). */
  readonly granted: Int32Array;
  /** Seconds spent standing at a stop line without a grant. */
  readonly waiting: Float64Array;
  /**
   * Axle positions on the ground. The front axle follows the Lane exactly; the rear axle is dragged
   * behind it, so it cuts corners like a real car's back wheels. NaN until first placed.
   */
  readonly frontX: Float64Array;
  readonly frontZ: Float64Array;
  readonly rearX: Float64Array;
  readonly rearZ: Float64Array;
  /** Front wheel angle relative to the body, radians; positive turns left. */
  readonly steer: Float64Array;
  /**
   * Sideways offset from the Lane centre, metres, positive to the right. Set when the vehicle
   * changes Lane and eased back to zero, so the swerve looks smooth while the simulation has
   * already moved it to the new Lane.
   */
  readonly laneShift: Float64Array;
  /** The adjacent Lane segment this vehicle is trying to move into, or -1. */
  readonly wantsLane: Int32Array;
  /** Seconds the vehicle has wanted that Lane, for signalling before moving over. */
  readonly wantsLaneFor: Float64Array;
  /** Direction indicator: -1 left, 1 right, 0 off. */
  readonly indicator: Int8Array;
  /** 1 once the vehicle has reached the end of its Route. */
  readonly finished: Uint8Array;
  /** One past the highest slot ever used. */
  highWater = 0;
  aliveCount = 0;
  private readonly free: number[] = [];

  constructor(capacity: number) {
    this.capacity = capacity;
    this.alive = new Uint8Array(capacity);
    this.generation = new Uint32Array(capacity);
    this.type = new Uint16Array(capacity);
    this.segment = new Uint32Array(capacity);
    this.previous = new Int32Array(capacity);
    this.position = new Float64Array(capacity);
    this.speed = new Float64Array(capacity);
    this.acceleration = new Float64Array(capacity);
    this.traveller = new Int32Array(capacity);
    this.routeStep = new Uint16Array(capacity);
    this.granted = new Int32Array(capacity);
    this.waiting = new Float64Array(capacity);
    this.finished = new Uint8Array(capacity);
    this.frontX = new Float64Array(capacity);
    this.frontZ = new Float64Array(capacity);
    this.rearX = new Float64Array(capacity);
    this.rearZ = new Float64Array(capacity);
    this.steer = new Float64Array(capacity);
    this.laneShift = new Float64Array(capacity);
    this.wantsLane = new Int32Array(capacity);
    this.wantsLaneFor = new Float64Array(capacity);
    this.indicator = new Int8Array(capacity);
  }

  /** Returns a free slot index, or -1 when the store is full. */
  allocate(): number {
    let index: number;
    if (this.free.length > 0) index = this.free.pop()!;
    else if (this.highWater < this.capacity) index = this.highWater++;
    else return -1;
    this.alive[index] = 1;
    this.generation[index]++;
    this.granted[index] = -1;
    this.previous[index] = -1;
    this.waiting[index] = 0;
    this.finished[index] = 0;
    this.routeStep[index] = 0;
    this.rearX[index] = NaN;
    this.steer[index] = 0;
    this.laneShift[index] = 0;
    this.wantsLane[index] = -1;
    this.wantsLaneFor[index] = 0;
    this.indicator[index] = 0;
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
  /** The Lane the Traveller starts in, on the first Road of its Route. */
  readonly startLane: Uint8Array;
  /** Route of Traveller i: routeRoads[routeStart[i] .. routeStart[i + 1]). */
  routeStart: Int32Array;
  routeRoads: Int32Array;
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
  /** Seconds a Vehicle with priority must be away before this Traveller crosses in front of it. */
  readonly gapAcceptance: Float64Array;
  /** Seconds this Traveller waits before going despite a standing Vehicle with priority. */
  readonly patience: Float64Array;
  /** 1 if this Traveller uses the direction indicators at all. */
  readonly signals: Uint8Array;
  /** Metres before a turn at which this Traveller switches the indicator on. */
  readonly signalLead: Float64Array;
  /**
   * Metres before a turn at which this Traveller starts moving into the Lane for it: far ahead for
   * careful drivers, even before the Intersection in front of it, at the last moment for reckless ones.
   */
  readonly laneChangeLead: Float64Array;
  /** Seconds of gap this Traveller wants in the next Lane, ahead and behind, before moving over. */
  readonly laneChangeGap: Float64Array;
  /** 1 if this Traveller holds back to let a driver from the next Lane in. */
  readonly courtesy: Uint8Array;
  /** 1 if this Traveller waits before a cycle crossing rather than stand on it in a queue. */
  readonly keepsClear: Uint8Array;
  /** Sideways pull this Traveller accepts in a turn, m/s²: sets how fast they take a corner. */
  readonly turnGrip: Float64Array;

  constructor(trips: TripData[]) {
    this.count = trips.length;
    this.trips = trips;
    this.vehicleType = new Uint16Array(this.count);
    this.startLane = new Uint8Array(this.count);
    this.routeStart = new Int32Array(this.count + 1);
    this.routeRoads = new Int32Array(0);
    this.speedFactor = new Float64Array(this.count);
    this.timeHeadway = new Float64Array(this.count);
    this.minGap = new Float64Array(this.count);
    this.maxAcceleration = new Float64Array(this.count);
    this.comfortableDeceleration = new Float64Array(this.count);
    this.gapAcceptance = new Float64Array(this.count);
    this.patience = new Float64Array(this.count);
    this.signals = new Uint8Array(this.count);
    this.signalLead = new Float64Array(this.count);
    this.laneChangeLead = new Float64Array(this.count);
    this.laneChangeGap = new Float64Array(this.count);
    this.courtesy = new Uint8Array(this.count);
    this.keepsClear = new Uint8Array(this.count);
    this.turnGrip = new Float64Array(this.count);
    this.hasRerouted = new Uint8Array(this.count);
  }

  /** Routes changed on the way, replacing the planned one; empty for most Travellers. */
  private readonly rerouted = new Map<number, number[]>();
  /** 1 for a Traveller in `rerouted`, so the usual lookups skip the Map. */
  private readonly hasRerouted: Uint8Array;

  routeLength(traveller: number): number {
    if (this.hasRerouted[traveller]) return this.rerouted.get(traveller)!.length;
    return this.routeStart[traveller + 1] - this.routeStart[traveller];
  }

  routeRoad(traveller: number, step: number): number {
    if (this.hasRerouted[traveller]) return this.rerouted.get(traveller)![step];
    return this.routeRoads[this.routeStart[traveller] + step];
  }

  /** Keeps the Route up to and including `step`, then follows `onward` instead. */
  reroute(traveller: number, step: number, onward: number[]): void {
    const kept: number[] = [];
    for (let s = 0; s <= step; s++) kept.push(this.routeRoad(traveller, s));
    this.rerouted.set(traveller, [...kept, ...onward]);
    this.hasRerouted[traveller] = 1;
  }
}

/**
 * Per-tick lookup of who is where, rebuilt at the start of every tick and kept current as
 * vehicles enter the map.
 */
export class SegmentIndex {
  /** The vehicle ahead in the same segment, or -1. */
  readonly leader: Int32Array;
  /** Front-most and rear-most vehicle per segment, or -1 when empty. */
  readonly front: Int32Array;
  readonly tail: Int32Array;

  constructor(vehicleCapacity: number, segmentCount: number) {
    this.leader = new Int32Array(vehicleCapacity);
    this.front = new Int32Array(segmentCount);
    this.tail = new Int32Array(segmentCount);
  }
}

/** The complete simulation state that systems read and change. */
export class SimWorld {
  /** Seconds per tick. Fixed, so every Attempt steps identically. */
  readonly dt: number;
  readonly scenario: ScenarioData;
  readonly registry: SimRegistry;
  readonly network: Network;
  readonly vehicles: VehicleStore;
  readonly travellers: TravellerStore;
  readonly index: SegmentIndex;
  /** Per connector: vehicles granted it or on it. */
  readonly reservations: Int32Array;
  /** Per connector: vehicles physically on it right now, kept current as vehicles move. */
  readonly occupants: Int32Array;
  /** Per lane segment: metres of vehicles granted a connector into it that have not reached it yet. */
  readonly incoming: Float64Array;
  /** Per connector, aligned with its `conflicts`: whether it must give way to that connector. */
  readonly yieldsTo: boolean[][];
  /** Per Lane segment: a vehicle in the next Lane that needs to get in soon, or -1; rebuilt every tick. */
  readonly merging: Int32Array;
  /** Per connector: 1 if it must give way to any other, so drivers approach it with caution. */
  readonly givesWay: Uint8Array;
  readonly arrivals: Arrival[] = [];
  tick = 0;

  constructor(scenario: ScenarioData, registry: SimRegistry, vehicleCapacity: number, dt: number) {
    this.dt = dt;
    this.scenario = scenario;
    this.registry = registry;
    this.network = new Network(scenario, (id) => registry.roadType(id));
    this.vehicles = new VehicleStore(vehicleCapacity);
    this.travellers = new TravellerStore(scenario.trips);
    const segmentCount = this.network.segments.length;
    this.index = new SegmentIndex(vehicleCapacity, segmentCount);
    this.reservations = new Int32Array(segmentCount);
    this.occupants = new Int32Array(segmentCount);
    this.incoming = new Float64Array(segmentCount);
    this.merging = new Int32Array(segmentCount).fill(-1);
    const rules = registry.trafficRules;
    this.yieldsTo = this.network.segments.map((own) =>
      own.conflicts.map((other) => rules.yields(this.network, own, this.network.segments[other])),
    );
    this.givesWay = Uint8Array.from(this.yieldsTo, (yields) => (yields.some(Boolean) ? 1 : 0));
  }

  /** Simulation time in seconds since the start of the Rush hour. */
  get time(): number {
    return this.tick * this.dt;
  }
}
