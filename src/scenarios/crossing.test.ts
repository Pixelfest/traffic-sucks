import { describe, expect, it } from 'vitest';
import { simPlugins } from '../plugins/sim';
import { applyInterventions } from '../sim/interventions';
import { SimRegistry } from '../sim/plugin';
import type { ScenarioData } from '../sim/scenario';
import { Simulation, TICK_RATE } from '../sim/simulation';
import { starsFor } from './catalogue';
import { crossingBest, crossingGoal, crossingScenario } from './crossing';
import { twoWayBest, twoWayGoal, twoWayScenario } from './twoWay';

const registry = new SimRegistry();
for (const plugin of simPlugins) registry.register(plugin);
const roadType = (id: string) => registry.roadType(id);

/** Seconds until the last of the Rush hour's cars has arrived. */
function finish(scenario: ScenarioData): number {
  const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 4096 });
  const { world } = simulation;
  for (let tick = 0; tick < 1200 * TICK_RATE; tick++) {
    simulation.step();
    if (world.arrivals.length === scenario.trips.length) break;
  }
  expect(world.arrivals).toHaveLength(scenario.trips.length);
  return Math.max(...world.arrivals.map((a) => a.arrivedAt));
}

describe('One-way crossing puzzle', () => {
  it('sends 100 cars from the north and the west, the same ones every time', () => {
    expect(crossingScenario.trips).toHaveLength(100);
    expect(new Set(crossingScenario.trips.map((t) => t.from))).toEqual(new Set(['north', 'west']));
    expect(new Set(crossingScenario.trips.map((t) => t.to))).toEqual(new Set(['south', 'east']));
  });

  it('gives three stars to the best layout found, and one to the crossing as it is', () => {
    const best = finish(applyInterventions(crossingScenario, [...crossingBest], roadType));
    expect(starsFor(crossingGoal, best)).toBe(3);
    // The three-star time is the best time itself, not something easier.
    expect(crossingGoal.stars.three - best).toBeLessThan(1);
    expect(starsFor(crossingGoal, finish(crossingScenario))).toBe(1);
  });
});

describe('Two-way crossing puzzle', () => {
  it('sends 100 cars in from all four sides, none back the way it came', () => {
    expect(twoWayScenario.trips).toHaveLength(100);
    expect(new Set(twoWayScenario.trips.map((t) => t.from)).size).toBe(4);
    for (const trip of twoWayScenario.trips) expect(trip.to.split('.')[0]).not.toBe(trip.from.split('.')[0]);
  });

  it('gives three stars to the best layout found, and one to the crossing as it is', () => {
    const best = finish(applyInterventions(twoWayScenario, twoWayBest, roadType));
    expect(starsFor(twoWayGoal, best)).toBe(3);
    expect(twoWayGoal.stars.three - best).toBeLessThan(1);
    expect(starsFor(twoWayGoal, finish(twoWayScenario))).toBe(1);
  });

  it('can be tested within ten seconds at the test speed', () => {
    // The worst layout found takes about 470 s; the test runs at 60x up to 600 s.
    expect(twoWayGoal.stars.one).toBeLessThan(600);
  });
});
