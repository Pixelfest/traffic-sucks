import { describe, expect, it } from 'vitest';
import { simPlugins } from '../plugins/sim';
import { showcaseScenario } from '../scenarios/showcase';
import { everyTurnLaneLayout } from '../scenarios/fixtures';
import { applyInterventions, turnLaneRoadId } from './interventions';
import { Network } from './network';
import { SimRegistry } from './plugin';
import { Simulation } from './simulation';

const registry = new SimRegistry();
for (const plugin of simPlugins) registry.register(plugin);
const roadType = (id: string) => registry.roadType(id);

describe('turn lanes', () => {
  const scenario = applyInterventions(showcaseScenario, everyTurnLaneLayout, roadType);
  const network = new Network(scenario, roadType);

  it('leaves the Scenario as it is without Interventions', () => {
    expect(applyInterventions(showcaseScenario, [], roadType)).toBe(showcaseScenario);
  });

  it('are as long as chosen, and as many as chosen', () => {
    for (const i of everyTurnLaneLayout) {
      const road = network.roads[network.roadIndex.get(turnLaneRoadId(i.road))!];
      const before = network.roads[network.roadIndex.get(i.road)!];
      expect(road.length).toBeCloseTo(i.length, 1);
      expect(road.lanes).toBe(before.lanes + i.left + i.right);
      expect([road.turnLeft, road.turnRight]).toEqual([i.left, i.right]);
    }
  });

  it('are only for their own turn, and nobody lands in one coming off an Intersection', () => {
    for (const segment of network.segments) {
      if (segment.kind !== 'connector') continue;
      const from = network.roads[segment.road];
      if (segment.lane < from.turnLeft) expect(segment.turn).toBe('left');
      if (segment.lane >= from.lanes - from.turnRight) expect(segment.turn).toBe('right');
      const into = network.roads[segment.toRoad];
      const lane = network.segments[segment.toSegment].lane;
      expect(lane).toBeGreaterThanOrEqual(into.turnLeft);
      expect(lane).toBeLessThan(into.lanes - into.turnRight);
    }
  });

  it('keep the Intersection a priority crossing for the Roads that now reach it', () => {
    const p1 = network.nodes[network.nodeIndex.get('p1')!];
    expect(p1.control).toEqual({ type: 'priority', major: ['w1-p1~turns.ab', 'p1-p2~turns.ba'] });
  });

  it('get every Trip home in the Rush hour, with every layout at once', () => {
    const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 512 });
    for (let tick = 0; tick < 20000 && simulation.world.arrivals.length < scenario.trips.length; tick++)
      simulation.step();
    expect(simulation.world.arrivals.length).toBe(scenario.trips.length);
  });
});
