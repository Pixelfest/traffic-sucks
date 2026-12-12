import { describe, expect, it } from 'vitest';
import { simPlugins } from '../plugins/sim';
import { crossroads } from '../scenarios/fixtures';
import { randomTrips } from '../scenarios/builder';
import { showcaseScenario } from '../scenarios/showcase';
import type { ScenarioData } from './scenario';
import { Simulation, TICK_RATE } from './simulation';
import { createSnapshotView, snapshotByteLength, VEHICLE_STRIDE } from './snapshot';

const CAPACITY = 1024;

function create(scenario: ScenarioData): Simulation {
  return new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: CAPACITY });
}

function run(
  scenario: ScenarioData,
  seconds: number,
  eachTick?: (simulation: Simulation) => void,
): Simulation {
  const simulation = create(scenario);
  for (let i = 0; i < seconds * TICK_RATE; i++) {
    simulation.step();
    eachTick?.(simulation);
  }
  return simulation;
}

function snapshot(simulation: Simulation): Float32Array {
  const view = createSnapshotView(new ArrayBuffer(snapshotByteLength(CAPACITY)), CAPACITY);
  const highWater = simulation.writeSnapshot(view, 0);
  return view.slots[0].slice(0, highWater * VEHICLE_STRIDE);
}

const ARMS = ['north', 'east', 'south', 'west'];

describe('Simulation', () => {
  it('produces identical state for the same Scenario and Seed', () => {
    const a = run(showcaseScenario, 150);
    const b = run(showcaseScenario, 150);
    expect(a.world.vehicles.aliveCount).toBeGreaterThan(0);
    // Traffic has really gone through Intersections.
    expect(a.world.arrivals.length).toBeGreaterThan(20);
    expect(snapshot(a)).toEqual(snapshot(b));
    expect(a.world.arrivals).toEqual(b.world.arrivals);
  });

  it('produces a different Rush hour for a different Seed', () => {
    const a = run(showcaseScenario, 120);
    const b = run({ ...showcaseScenario, seed: showcaseScenario.seed + 1 }, 120);
    expect(snapshot(a)).not.toEqual(snapshot(b));
  });

  it("keeps a Traveller's Driver profile when other Trips are added", () => {
    const base = create(showcaseScenario);
    const extended = create({
      ...showcaseScenario,
      trips: [
        { id: 'extra', vehicle: 'personal', from: 'w1-p1.ab', to: 'e1-p2.ba', departAt: 0 },
        ...showcaseScenario.trips,
      ],
    });
    const last = showcaseScenario.trips.length - 1;
    expect(extended.world.travellers.speedFactor[last + 1]).toBe(base.world.travellers.speedFactor[last]);
    expect(extended.world.travellers.patience[last + 1]).toBe(base.world.travellers.patience[last]);
  });

  it('rejects a Trip whose destination cannot be reached', () => {
    // An outbound Road leads only off the map.
    const trips = [{ id: 'stuck', vehicle: 'personal', from: 'north.ba', to: 'east.ba', departAt: 0 }];
    expect(() => create(crossroads(trips))).toThrow(/cannot reach/);
  });
});

describe('Intersections', () => {
  it('lets four cars arriving at once at an unmarked Intersection all through', () => {
    // Everyone yields to the right: without patience nobody would ever go.
    const trips = ARMS.map((arm, i) => ({
      id: `car-${arm}`,
      vehicle: 'personal',
      from: `${arm}.ab`,
      to: `${ARMS[(i + 2) % 4]}.ba`,
      departAt: 0,
    }));
    const simulation = run(crossroads(trips), 90);
    expect(simulation.world.arrivals.map((a) => a.tripId).sort()).toEqual(trips.map((t) => t.id).sort());
  });

  it('lets a lone car on the Priority road drive through without braking', () => {
    const trips = [{ id: 'alone', vehicle: 'personal', from: 'west.ab', to: 'east.ba', departAt: 0 }];
    let lowestAcceleration = 0;
    let slowestCruise = Infinity;
    const simulation = run(
      crossroads(trips, { type: 'priority', major: ['west.ab', 'east.ab'] }),
      60,
      ({ world }) => {
        const { vehicles } = world;
        if (!vehicles.alive[0] || world.time < 8) return;
        lowestAcceleration = Math.min(lowestAcceleration, vehicles.acceleration[0]);
        slowestCruise = Math.min(slowestCruise, vehicles.speed[0]);
      },
    );
    const desired = (30 / 3.6) * simulation.world.travellers.speedFactor[0];
    expect(lowestAcceleration).toBeGreaterThan(-0.8);
    expect(slowestCruise).toBeGreaterThan(desired * 0.9);
  });

  it('makes the Road off the Priority road wait', () => {
    // The minor car leaves first and would reach the Intersection first without the rule.
    const trips = [
      { id: 'major', vehicle: 'personal', from: 'west.ab', to: 'east.ba', departAt: 2 },
      { id: 'minor', vehicle: 'personal', from: 'south.ab', to: 'north.ba', departAt: 0 },
    ];
    const simulation = run(crossroads(trips, { type: 'priority', major: ['west.ab', 'east.ab'] }), 90);
    const order = simulation.world.arrivals.map((a) => a.tripId);
    expect(order).toEqual(['major', 'minor']);
  });

  it('drains a saturated Intersection completely', () => {
    const origins = ARMS.map((arm) => `${arm}.ab`);
    const destinations = ARMS.map((arm) => `${arm}.ba`);
    const trips = randomTrips(7, origins, destinations, 160, 120);
    const simulation = run(crossroads(trips), 900);
    expect(simulation.world.arrivals).toHaveLength(trips.length);
    expect(simulation.world.vehicles.aliveCount).toBe(0);
  });

  it('never has two vehicles on conflicting connectors, and never overlaps vehicles', () => {
    // Count violations in plain code and assert once: calling expect() per vehicle per tick is slow.
    let checked = 0;
    const violations: string[] = [];
    const onSegment = new Map<number, number[]>();
    run(showcaseScenario, 240, ({ world }) => {
      const { vehicles, network, registry } = world;
      const rearOf = (v: number) => vehicles.position[v] - registry.vehicleTypes[vehicles.type[v]].length;
      onSegment.clear();
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const list = onSegment.get(vehicles.segment[v]);
        if (list) list.push(v);
        else onSegment.set(vehicles.segment[v], [v]);
      }
      for (const [segmentIndex, list] of onSegment) {
        const segment = network.segments[segmentIndex];
        if (segment.kind === 'connector') {
          for (const other of segment.conflicts) {
            if (onSegment.has(other))
              violations.push(`tick ${world.tick}: conflict ${segmentIndex}/${other}`);
          }
        }
        list.sort((a, b) => vehicles.position[b] - vehicles.position[a]);
        for (let k = 1; k < list.length; k++) {
          checked++;
          if (vehicles.position[list[k]] > rearOf(list[k - 1]) + 1e-6) {
            violations.push(`tick ${world.tick}: overlap on segment ${segmentIndex}`);
          }
        }
        // Across the seam: the front of a connector against the last vehicle on the Lane beyond it.
        const beyond = segment.kind === 'connector' ? onSegment.get(segment.toSegment) : undefined;
        if (beyond) {
          const last = beyond.reduce((a, b) => (vehicles.position[a] < vehicles.position[b] ? a : b));
          if (vehicles.position[list[0]] - segment.length > rearOf(last) + 1e-6) {
            violations.push(`tick ${world.tick}: overlap across seam ${segmentIndex}`);
          }
        }
      }
    });
    expect(violations).toEqual([]);
    expect(checked).toBeGreaterThan(100);
  });
});
