import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { dutchTrafficRules } from '../plugins/core/sim/rules';
import { crossroads } from '../scenarios/fixtures';
import { showcaseScenario } from '../scenarios/showcase';
import { classifyTurn, Network } from './network';
import { SimRegistry } from './plugin';

function build(control?: Parameters<typeof crossroads>[1]) {
  const registry = new SimRegistry().register(coreSimPlugin);
  return new Network(crossroads([], control), (id) => registry.roadType(id));
}

/** The connector from one inbound arm to one outbound arm. */
function connector(network: Network, from: string, to: string) {
  const lane = network.roads[network.roadIndex.get(`${from}.ab`)!].laneSegments[0];
  return network.segments[network.connectorFrom(lane, network.roadIndex.get(`${to}.ba`)!)];
}

describe('classifyTurn', () => {
  it('tells left from right with lanes on the right of the road', () => {
    // Heading east (+x); +z is to the right.
    expect(classifyTurn(1, 0, 1, 0)).toBe('straight');
    expect(classifyTurn(1, 0, 0, 1)).toBe('right');
    expect(classifyTurn(1, 0, 0, -1)).toBe('left');
    expect(classifyTurn(1, 0, -1, 0)).toBeNull();
  });
});

describe('Network', () => {
  it('trims Roads at the Intersection but not at the map edge', () => {
    const network = build();
    const inbound = network.roads[network.roadIndex.get('west.ab')!];
    expect(network.nodes[network.nodeIndex.get('x')!].radius).toBeGreaterThan(0);
    expect(inbound.startX).toBe(-100);
    expect(inbound.endX).toBeLessThan(0);
  });

  it('builds a connector for every Movement except U-turns', () => {
    const network = build();
    // 4 arms × 3 Movements, one Lane each.
    expect(network.nodes[network.nodeIndex.get('x')!].connectors).toHaveLength(12);
    expect(connector(network, 'west', 'east').turn).toBe('straight');
    expect(connector(network, 'west', 'north').turn).toBe('left');
    expect(connector(network, 'west', 'south').turn).toBe('right');
  });

  it('finds crossing and merging conflicts, symmetrically', () => {
    const network = build();
    const westEast = connector(network, 'west', 'east');
    const southNorth = connector(network, 'south', 'north');
    const northEast = connector(network, 'north', 'east');
    const westSouth = connector(network, 'west', 'south');
    expect(westEast.conflicts).toContain(southNorth.index);
    expect(southNorth.conflicts).toContain(westEast.index);
    expect(westEast.conflicts).toContain(northEast.index); // merge into east
    expect(westEast.conflicts).not.toContain(westSouth.index); // same Lane, they diverge
  });

  it('routes along the fastest Roads', () => {
    const network = build();
    const route = network.route(network.roadIndex.get('west.ab')!, network.roadIndex.get('east.ba')!);
    expect(route?.map((r) => network.roads[r].id)).toEqual(['west.ab', 'east.ba']);
    expect(network.route(network.roadIndex.get('west.ab')!, network.roadIndex.get('west.ab')!)).toEqual([
      network.roadIndex.get('west.ab'),
    ]);
  });
});

describe('Dutch traffic rules', () => {
  it('gives traffic from the right priority at an unmarked Intersection', () => {
    const network = build();
    const westEast = connector(network, 'west', 'east');
    const southNorth = connector(network, 'south', 'north');
    // Heading east, the south arm is on the right.
    expect(dutchTrafficRules.yields(network, westEast, southNorth)).toBe(true);
    expect(dutchTrafficRules.yields(network, southNorth, westEast)).toBe(false);
  });

  it('makes left turns give way to oncoming traffic', () => {
    const network = build();
    const westNorth = connector(network, 'west', 'north');
    const eastWest = connector(network, 'east', 'west');
    expect(dutchTrafficRules.yields(network, westNorth, eastWest)).toBe(true);
    expect(dutchTrafficRules.yields(network, eastWest, westNorth)).toBe(false);
  });

  it('gives the Priority road priority regardless of direction', () => {
    const network = build({ type: 'priority', major: ['west.ab', 'east.ab'] });
    const westEast = connector(network, 'west', 'east');
    const southNorth = connector(network, 'south', 'north');
    expect(dutchTrafficRules.yields(network, westEast, southNorth)).toBe(false);
    expect(dutchTrafficRules.yields(network, southNorth, westEast)).toBe(true);
  });
});

describe('turn paths', () => {
  const registry = new SimRegistry().register(coreSimPlugin);
  const showcase = new Network(showcaseScenario, (id) => registry.roadType(id));

  it('turn straight into the Lane they join, without swinging out past it', () => {
    for (const segment of showcase.segments) {
      if (segment.kind !== 'connector' || segment.turn === 'straight') continue;
      const into = showcase.roads[segment.toRoad];
      const [lx, lz] = showcase.segmentPoints(segment.toSegment)[0];
      const from = showcase.roads[segment.road];
      const [fx, fz] = showcase.segmentPoints(segment.fromSegment).slice(-1)[0];
      const points = showcase.segmentPoints(segment.index);
      const side = (x: number, z: number) => (x - lx) * into.rightX + (z - lz) * into.rightZ;
      const startSide = Math.sign(side(...points[0]));
      for (const [x, z] of points) {
        // Never across the line of the Lane it turns into, nor back behind where it started.
        expect(side(x, z) * startSide).toBeGreaterThan(-1e-6);
        expect((x - fx) * from.dirX + (z - fz) * from.dirZ).toBeGreaterThan(-1e-6);
      }
    }
  });

  it('knows how tight each turn is: right turns tighter than left ones', () => {
    const turns = showcase.segments.filter((s) => s.kind === 'connector' && s.turn !== 'straight');
    const tightest = (turn: string) => Math.min(...turns.filter((s) => s.turn === turn).map((s) => s.radius));
    expect(tightest('right')).toBeLessThan(tightest('left'));
    expect(showcase.segments.filter((s) => s.turn === 'straight').every((s) => s.radius === Infinity)).toBe(
      true,
    );
  });
});
