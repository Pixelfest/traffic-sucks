import { describe, expect, it } from 'vitest';
import { simPlugins } from '../plugins/sim';
import { showcaseScenario } from '../scenarios/showcase';
import { everyTurnLaneLayout } from '../scenarios/fixtures';
import { applyInterventions, maxTurnLaneLength, TURN_LANE_LENGTH, turnLaneRoadId } from './interventions';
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
      if (segment.kind !== 'connector' || network.nodes[segment.node].taper) continue;
      const from = network.roads[segment.road];
      if (segment.lane < from.turnLeft) expect(segment.turn).toBe('left');
      if (segment.lane >= from.lanes - from.turnRight) expect(segment.turn).toBe('right');
      const into = network.roads[segment.toRoad];
      const lane = network.segments[segment.toSegment].lane;
      expect(lane).toBeGreaterThanOrEqual(into.turnLeft);
      expect(lane).toBeLessThan(into.lanes - into.turnRight);
    }
  });

  it('begin where the Lanes by the line and by the kerb lead straight into them', () => {
    for (const i of everyTurnLaneLayout) {
      const upstream = network.roads[network.roadIndex.get(i.road)!];
      const road = network.roads[network.roadIndex.get(turnLaneRoadId(i.road))!];
      const into = (lane: number) =>
        network.connectorsFrom[upstream.laneSegments[lane]].map(
          (c) => network.segments[network.segments[c].toSegment].lane,
        );
      if (i.left) expect(into(0)).toContain(0);
      if (i.right) expect(into(upstream.lanes - 1)).toContain(road.lanes - 1);
    }
  });

  it('are driven into from the taper, hardly ever by changing Lanes alongside them', () => {
    const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 512 });
    const { vehicles } = simulation.world;
    const turnLaneRoads = new Set(
      everyTurnLaneLayout.map((i) => network.roadIndex.get(turnLaneRoadId(i.road))!),
    );
    const was = new Int32Array(512).fill(-1);
    let into = 0;
    let entered = 0;
    while (simulation.world.arrivals.length < scenario.trips.length && simulation.world.tick < 20000) {
      simulation.step();
      for (let v = 0; v < vehicles.highWater; v++) {
        const segment = network.segments[vehicles.segment[v]];
        const on = vehicles.alive[v] && segment.kind === 'lane' && turnLaneRoads.has(segment.road);
        if (on) {
          const road = network.roads[segment.road];
          const inTurnLane = segment.lane < road.turnLeft || segment.lane >= road.lanes - road.turnRight;
          const before = was[v] === -1 ? undefined : network.segments[was[v]];
          if (!before || before.road !== segment.road) entered += inTurnLane ? 1 : 0;
          else if (inTurnLane && before.index !== segment.index) into++;
        }
        was[v] = on ? segment.index : -1;
      }
    }
    expect(entered).toBeGreaterThan(50);
    expect(into / (into + entered)).toBeLessThan(0.15);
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

describe('turn lanes wherever the panel offers them', () => {
  const base = new Network(showcaseScenario, roadType);
  const offered = base.nodes
    .filter((node) => node.radius > 0 && !base.isTaper(node.index))
    .flatMap((node) => node.incoming.map((r) => base.roads[r].id))
    .map((road) => ({ road, max: maxTurnLaneLength(showcaseScenario, road, roadType) }))
    .filter(({ max }) => max >= TURN_LANE_LENGTH.min);

  it('are offered on most approaches', () => {
    expect(offered.length).toBeGreaterThan(10);
  });

  for (const { road, max } of offered) {
    for (const [left, right, length] of [
      [1, 1, max],
      [1, 0, TURN_LANE_LENGTH.min],
      [0, 1, max],
    ] as const) {
      it(`get the length chosen on ${road} (${left ? 'L' : ''}${right ? 'R' : ''} ${length} m)`, () => {
        const scenario = applyInterventions(
          showcaseScenario,
          [{ type: 'turnLanes', road, left, right, length }],
          roadType,
        );
        const network = new Network(scenario, roadType);
        expect(network.roads[network.roadIndex.get(turnLaneRoadId(road))!].length).toBeCloseTo(length, 0);
      });
    }
  }

  it('get every Trip home with the longest turn lanes on every approach at once', () => {
    const all = offered.map(({ road, max }) => ({
      type: 'turnLanes' as const,
      road,
      left: 1 as const,
      right: 1 as const,
      length: max,
    }));
    const scenario = applyInterventions(showcaseScenario, all, roadType);
    const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 512 });
    for (let tick = 0; tick < 20000 && simulation.world.arrivals.length < scenario.trips.length; tick++)
      simulation.step();
    expect(simulation.world.arrivals.length).toBe(scenario.trips.length);
  });
});
