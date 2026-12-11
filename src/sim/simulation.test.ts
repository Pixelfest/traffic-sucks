import { describe, expect, it } from 'vitest';
import { simPlugins } from '../plugins/sim';
import { showcaseScenario } from '../scenarios/showcase';
import { twoWay } from '../scenarios/builder';
import type { ScenarioData } from './scenario';
import { Simulation, TICK_RATE } from './simulation';
import { createSnapshotView, snapshotByteLength } from './snapshot';

const CAPACITY = 1024;

function run(scenario: ScenarioData, seconds: number): Simulation {
  const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: CAPACITY });
  for (let i = 0; i < seconds * TICK_RATE; i++) simulation.step();
  return simulation;
}

function snapshot(simulation: Simulation): Float32Array {
  const view = createSnapshotView(new ArrayBuffer(snapshotByteLength(CAPACITY)), CAPACITY);
  const highWater = simulation.writeSnapshot(view, 0);
  return view.slots[0].slice(0, highWater * 6);
}

describe('Simulation', () => {
  it('produces identical state for the same Scenario and Seed', () => {
    const a = run(showcaseScenario, 120);
    const b = run(showcaseScenario, 120);
    expect(a.world.vehicles.aliveCount).toBeGreaterThan(0);
    expect(snapshot(a)).toEqual(snapshot(b));
    expect(a.world.arrivals).toEqual(b.world.arrivals);
  });

  it('produces a different Rush hour for a different Seed', () => {
    const a = run(showcaseScenario, 120);
    const b = run({ ...showcaseScenario, seed: showcaseScenario.seed + 1 }, 120);
    expect(snapshot(a)).not.toEqual(snapshot(b));
  });

  it("keeps a Traveller's Driver profile when other Trips are added", () => {
    const base = new Simulation(showcaseScenario, { plugins: simPlugins, vehicleCapacity: CAPACITY });
    const extended = new Simulation(
      {
        ...showcaseScenario,
        trips: [
          { id: 'extra', vehicleType: 'car', road: 'arterial.ab', departAt: 0 },
          ...showcaseScenario.trips,
        ],
      },
      { plugins: simPlugins, vehicleCapacity: CAPACITY },
    );
    const last = showcaseScenario.trips.length - 1;
    expect(extended.world.travellers.speedFactor[last + 1]).toBe(base.world.travellers.speedFactor[last]);
    expect(extended.world.travellers.lane[last + 1]).toBe(base.world.travellers.lane[last]);
  });

  it('never lets vehicles in one lane overlap', () => {
    const simulation = new Simulation(showcaseScenario, { plugins: simPlugins, vehicleCapacity: CAPACITY });
    const { vehicles, registry } = simulation.world;
    for (let tick = 0; tick < 200 * TICK_RATE; tick++) {
      simulation.step();
      const byLane = new Map<number, number[]>();
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v]) continue;
        const key = vehicles.road[v] * 256 + vehicles.lane[v];
        byLane.set(key, [...(byLane.get(key) ?? []), v]);
      }
      for (const lane of byLane.values()) {
        lane.sort((a, b) => vehicles.position[b] - vehicles.position[a]);
        for (let k = 1; k < lane.length; k++) {
          const leaderRear =
            vehicles.position[lane[k - 1]] - registry.vehicleTypes[vehicles.type[lane[k - 1]]].length;
          expect(vehicles.position[lane[k]]).toBeLessThanOrEqual(leaderRear);
        }
      }
    }
  });

  it('brings every Trip to its destination', () => {
    const scenario: ScenarioData = {
      version: 1,
      id: 'short',
      seed: 1,
      map: { roads: twoWay('street', 'residential', [0, 0], [100, 0]) },
      trips: [
        { id: 'a', vehicleType: 'car', road: 'street.ab', departAt: 0 },
        { id: 'b', vehicleType: 'car', road: 'street.ab', departAt: 0 },
        { id: 'c', vehicleType: 'car', road: 'street.ba', departAt: 5 },
      ],
    };
    const simulation = run(scenario, 60);
    expect(simulation.world.arrivals.map((arrival) => arrival.tripId).sort()).toEqual(['a', 'b', 'c']);
    expect(simulation.world.vehicles.aliveCount).toBe(0);
  });
});
