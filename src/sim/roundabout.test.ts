import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { dutchTrafficRules } from '../plugins/core/sim/rules';
import { simPlugins } from '../plugins/sim';
import { randomTrips } from '../scenarios/builder';
import { crossingScenario } from '../scenarios/crossing';
import { CROSSROADS_ARMS, roundaboutScenario } from '../scenarios/fixtures';
import { showcaseScenario } from '../scenarios/showcase';
import { applyInterventions, type RoundaboutIntervention } from './interventions';
import { Network } from './network';
import { SimRegistry } from './plugin';
import {
  armsAnticlockwise,
  COMPASS,
  formatCode,
  parseCode,
  ringPlans,
  validate,
  type RingArm,
} from './roundabout';
import { Simulation, TICK_RATE } from './simulation';

/** The arms of a code anticlockwise from east, as ringPlans takes them. */
function armsOf(code: string): RingArm[] {
  return armsAnticlockwise(parseCode(code)).map((a) => a.arm);
}
/** Ring lanes and entry lane of every plan from arm `from` (anticlockwise from east) for exit k. */
function plans(code: string, from: number, k: number) {
  return ringPlans(parseCode(code).ring, armsOf(code), from, k);
}
const E = 0;
const N = 1;
const S = 3;

describe('roundabout codes', () => {
  it('reads and writes the same code', () => {
    for (const code of ['R4-T-22.21.22.21-C2', 'R3-S-00.11.11.11-C0', 'R4-D-11.12.21.22-C3']) {
      expect(formatCode(parseCode(code))).toBe(code);
    }
  });

  it('V1: rejects an arm count that does not match', () => {
    expect(() => parseCode('R3-S-11.11.11.11-C0')).toThrow(/V1/);
  });

  it('V3: a single-lane ring has one-lane arms only', () => {
    expect(validate(parseCode('R4-S-21.11.11.11-C0')).map((p) => p.rule)).toContain('V3');
  });

  it('V4 and V5: a turbo needs two-lane entries and a two-lane exit', () => {
    expect(validate(parseCode('R4-T-12.22.22.22-C2')).map((p) => p.rule)).toContain('V4');
    expect(validate(parseCode('R4-T-21.21.21.21-C2')).map((p) => p.rule)).toContain('V5');
  });

  it('V6: cyclist priority only around a single-lane ring', () => {
    expect(validate(parseCode('R4-D-22.22.22.22-C1')).map((p) => p.rule)).toContain('V6');
    expect(validate(parseCode('R4-S-11.11.11.11-C1'))).toEqual([]);
  });

  it('V7: a multilane ring without a cycle facility is only a warning', () => {
    expect(validate(parseCode('R4-D-22.22.22.22-C0'))).toEqual([{ rule: 'V7', warning: true }]);
  });

  it('V8: every arm must reach every other arm', () => {
    // Four joints: on a turbo the inner lane becomes the outer one at each, so X3 is out of reach.
    expect(validate(parseCode('R4-T-22.22.22.22-C2')).map((p) => p.rule)).toContain('V8');
    expect(validate(parseCode('R4-T-22.21.22.21-C2'))).toEqual([]);
  });
});

describe('one-way arms', () => {
  it('allow an arm with only an entry or only an exit, but not one with neither', () => {
    expect(validate(parseCode('R4-S-10.01.01.10-C0'))).toEqual([]);
    expect(validate(parseCode('R4-D-20.02.01.10-C2'))).toEqual([]);
    const layout = parseCode('R4-S-10.01.01.10-C0');
    layout.arms.N = { lanesIn: 0, lanesOut: 0 };
    expect(validate(layout).map((p) => p.rule)).toContain('V2');
  });

  it('V4: a turbo needs two entry lanes only where traffic enters', () => {
    expect(validate(parseCode('R4-T-20.02.02.20-C2'))).toEqual([]);
  });

  it('V8: every entry must reach every exit, not other entries', () => {
    expect(validate(parseCode('R4-D-10.01.01.10-C2'))).toEqual([]);
  });

  it('takes all the traffic of two crossing one-way streets round, with every car arriving', () => {
    const registry = new SimRegistry();
    for (const plugin of simPlugins) registry.register(plugin);
    const roadType = (id: string) => registry.roadType(id);
    const scenario = applyInterventions(
      crossingScenario,
      [
        {
          type: 'roundabout',
          node: 'x',
          ring: 'S',
          cycle: 'C0',
          arms: {
            n: { lanesIn: 1, lanesOut: 0 },
            e: { lanesIn: 0, lanesOut: 1 },
            s: { lanesIn: 0, lanesOut: 1 },
            w: { lanesIn: 1, lanesOut: 0 },
          },
        },
      ],
      roadType,
    );
    const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 512 });
    for (let tick = 0; tick < 1200 * TICK_RATE; tick++) {
      simulation.step();
      if (simulation.world.arrivals.length === crossingScenario.trips.length) break;
    }
    expect(simulation.world.arrivals).toHaveLength(crossingScenario.trips.length);
  });
});

describe('ring lane plans', () => {
  it('S-1: every movement uses the one ring lane', () => {
    for (let k = 1; k <= 4; k++)
      expect(plans('R4-S-11.11.11.11-C0', S, k)).toEqual([
        { entryLane: 0, lanes: Array(k).fill(0), exitLane: 0 },
      ]);
  });

  it('D-1: right entry lane for X1 and X2, left lane for X2 onwards', () => {
    const entryLanes = (k: number) => plans('R4-D-22.22.22.22-C2', S, k).map((p) => p.entryLane);
    expect(entryLanes(1)).toEqual([1]);
    expect(entryLanes(2)).toEqual([1, 0]);
    expect(entryLanes(3)).toEqual([0]);
    expect(entryLanes(4)).toEqual([0]);
  });

  it('D-2: a one-lane entry joins the outer lane and moves in for X3', () => {
    expect(plans('R4-D-12.12.12.12-C2', S, 3)).toEqual([{ entryLane: 0, lanes: [1, 0, 0], exitLane: 0 }]);
  });

  it('D-4: before a one-lane exit the inner lane moves out right after the exit before', () => {
    expect(plans('R4-D-11.11.11.11-C2', S, 3)).toEqual([{ entryLane: 0, lanes: [1, 0, 1], exitLane: 0 }]);
    expect(plans('R4-D-21.21.21.21-C2', S, 4).map((p) => p.lanes)).toEqual([[0, 0, 0, 1]]);
  });

  it('P-2: the inner lane moves out before a one-lane exit', () => {
    const [left] = plans('R4-P-21.21.21.21-C2', S, 3);
    expect(left.lanes).toEqual([0, 0, 1]);
    expect(left.exitLane).toBe(0);
  });

  it('P-3: at a two-lane exit the outer lane leaves and the inner one carries on outside', () => {
    // From S, the first exit E is one lane, the second N is a joint; X3 is W.
    const [left] = plans('R4-P-22.21.22.21-C2', S, 3);
    expect(left.lanes).toEqual([0, 0, 1]);
    expect(plans('R4-P-22.21.22.21-C2', S, 2).map((p) => p.lanes)).toEqual([
      [1, 1],
      [0, 0],
    ]);
  });

  it('T-2 to T-4: the turbo table of the catalogue', () => {
    const code = 'R4-T-22.21.22.21-C2';
    const reach = (from: number, entryLane: number) =>
      [1, 2, 3, 4].filter((k) => plans(code, from, k).some((p) => p.entryLane === entryLane));
    // N and S: right lane X1, X2; left lane X2, X3, XU. E and W: right lane X1; left lane X1, X2, X3.
    expect(reach(S, 1)).toEqual([1, 2]);
    expect(reach(S, 0)).toEqual([2, 3, 4]);
    expect(reach(N, 0)).toEqual([2, 3, 4]);
    expect(reach(E, 1)).toEqual([1]);
    expect(reach(E, 0)).toEqual([1, 2, 3]);
  });

  it('T-1: no lane changes on a turbo ring except where a joint turns the inner lane outer', () => {
    const code = 'R4-T-22.21.22.21-C2';
    const arms = armsOf(code);
    for (let from = 0; from < 4; from++)
      for (let k = 1; k <= 4; k++)
        for (const plan of ringPlans('T', arms, from, k))
          plan.lanes.forEach((lane, p) => {
            if (p === 0 || lane === plan.lanes[p - 1]) return;
            expect(arms[(from + p) % 4].lanesOut).toBe(2);
            expect([plan.lanes[p - 1], lane]).toEqual([0, 1]);
          });
  });
});

describe('roundabout network', () => {
  const registry = new SimRegistry().register(coreSimPlugin);
  const build = (code: string) => new Network(roundaboutScenario(code, []), (id) => registry.roadType(id));
  const road = (network: Network, id: string) => network.roads[network.roadIndex.get(id)!];
  const near = (arm: string, part: 'entry' | 'exit', network: Network) => {
    const plain = part === 'entry' ? `${arm}.ab` : `${arm}.ba`;
    return network.roadIndex.has(`${plain}~${part}`)
      ? road(network, `${plain}~${part}`)
      : road(network, plain);
  };

  it('builds a way round for every movement the plans allow, and routes Trips round it', () => {
    for (const code of [
      'R4-S-11.11.11.11-C0',
      'R4-D-21.21.21.21-C2',
      'R4-T-22.21.22.21-C2',
      'R3-P-00.21.22.22-C2',
    ]) {
      const network = build(code);
      const present = COMPASS.filter((c) => parseCode(code).arms[c]);
      for (const a of present)
        for (const b of present) {
          if (a === b) continue;
          const from = near(CROSSROADS_ARMS[a], 'entry', network);
          const to = near(CROSSROADS_ARMS[b], 'exit', network);
          expect(network.ringEntryLanes(from.index, to.index).length, `${code} ${a}→${b}`).toBeGreaterThan(0);
          const route = network.route(from.index, to.index)!;
          expect(route.slice(1, -1).every((r) => network.roads[r].roundabout !== -1)).toBe(true);
        }
    }
  });

  it('D-4, P-2 and T-4: no exit from the inner lane at a one-lane exit', () => {
    for (const code of ['R4-D-21.21.21.21-C2', 'R4-P-21.21.21.21-C2', 'R4-T-22.21.22.21-C2']) {
      const network = build(code);
      for (const segment of network.segments) {
        if (segment.kind !== 'connector' || network.roads[segment.road].roundabout === -1) continue;
        const out = network.roads[segment.toRoad];
        if (out.roundabout === -1 && out.lanes === 1) expect(segment.lane, code).toBe(1);
      }
    }
  });

  it('G-2: entering traffic gives way to the ring; D-5: leaving from the inner lane gives way too', () => {
    const network = build('R4-D-22.22.22.22-C2');
    let entries = 0;
    let innerExits = 0;
    for (const own of network.segments) {
      if (own.kind !== 'connector' || network.nodes[own.node].control.type !== 'ring') continue;
      for (const o of own.conflicts) {
        const other = network.segments[o];
        const ownRing = network.roads[own.road].roundabout !== -1;
        const otherRing = network.roads[other.road].roundabout !== -1;
        const yields = dutchTrafficRules.yields(network, own, other);
        if (!ownRing && otherRing) {
          expect(yields).toBe(true);
          entries++;
        }
        if (ownRing && !otherRing) expect(yields).toBe(false);
        const leavesInside = ownRing && network.roads[own.toRoad].roundabout === -1 && own.lane === 0;
        const keepsLane =
          otherRing &&
          network.roads[other.toRoad].roundabout !== -1 &&
          network.segments[other.toSegment].lane === other.lane;
        if (leavesInside && keepsLane) {
          expect(yields).toBe(true);
          innerExits++;
        }
      }
    }
    expect(entries).toBeGreaterThan(0);
    expect(innerExits).toBeGreaterThan(0);
  });
});

describe('roundabout traffic', () => {
  const run = (code: string, seed = 7) => {
    const present = (Object.keys(CROSSROADS_ARMS) as (keyof typeof CROSSROADS_ARMS)[])
      .filter((c) => parseCode(code).arms[c])
      .map((c) => CROSSROADS_ARMS[c]);
    const trips = randomTrips(
      seed,
      present.map((a) => `${a}.ab`),
      present.map((a) => `${a}.ba`),
      120,
      100,
    );
    const simulation = new Simulation(roundaboutScenario(code, trips), {
      plugins: simPlugins,
      vehicleCapacity: 512,
    });
    for (let i = 0; i < 700 * TICK_RATE && simulation.world.arrivals.length < trips.length; i++)
      simulation.step();
    return { simulation, trips };
  };

  for (const code of [
    'R4-S-11.11.11.11-C0',
    'R4-D-22.22.22.22-C2',
    'R4-P-21.21.21.21-C2',
    'R4-T-22.21.22.21-C2',
    'R3-D-00.21.22.21-C2',
  ]) {
    it(`drains a saturated ${code} completely`, () => {
      const { simulation, trips } = run(code);
      expect(simulation.world.arrivals).toHaveLength(trips.length);
      expect(simulation.world.vehicles.aliveCount).toBe(0);
    });
  }

  it('lets drivers round a two-lane ring change lane and leave without stopping for cars alongside', () => {
    const arms = Object.values(CROSSROADS_ARMS);
    const trips = randomTrips(
      7,
      arms.map((a) => `${a}.ab`),
      arms.map((a) => `${a}.ba`),
      160,
      240,
    );
    const simulation = new Simulation(roundaboutScenario('R4-D-21.21.21.21-C2', trips), {
      plugins: simPlugins,
      vehicleCapacity: 512,
    });
    const { vehicles, network } = simulation.world;
    let standing = 0;
    for (let i = 0; i < 600 * TICK_RATE && simulation.world.arrivals.length < trips.length; i++) {
      simulation.step();
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v] || vehicles.speed[v] > 0.5) continue;
        if (network.roads[network.segments[vehicles.segment[v]].road].roundabout !== -1)
          standing += 1 / TICK_RATE;
      }
    }
    expect(simulation.world.arrivals).toHaveLength(trips.length);
    // Before drivers slotted in behind cars alongside, this was some 170 vehicle-seconds.
    expect(standing).toBeLessThan(20);
  });

  it('keeps a cycle crossing clear in a queue, but for the one in four who do not', () => {
    const arms = Object.values(CROSSROADS_ARMS);
    const trips = randomTrips(
      7,
      arms.map((a) => `${a}.ab`),
      arms.map((a) => `${a}.ba`),
      200,
      200,
    );
    const simulation = new Simulation(roundaboutScenario('R4-S-11.11.11.11-C2', trips), {
      plugins: simPlugins,
      vehicleCapacity: 512,
    });
    const { vehicles, network, registry, travellers } = simulation.world;
    const onCrossing = [0, 0];
    for (let i = 0; i < 700 * TICK_RATE && simulation.world.arrivals.length < trips.length; i++) {
      simulation.step();
      for (let v = 0; v < vehicles.highWater; v++) {
        if (!vehicles.alive[v] || vehicles.speed[v] > 0.3) continue;
        const zone = network.keepClear.get(vehicles.segment[v]);
        if (!zone) continue;
        const front = vehicles.position[v];
        if (front > zone.from && front - registry.vehicleTypes[vehicles.type[v]].length < zone.to)
          onCrossing[travellers.keepsClear[vehicles.traveller[v]]] += 1 / TICK_RATE;
      }
    }
    expect(simulation.world.arrivals).toHaveLength(trips.length);
    expect(onCrossing[1]).toBeLessThan(5);
    expect(onCrossing[0]).toBeGreaterThan(20);
  });

  it('gives the same Rush hour for the same Seed', () => {
    const a = run('R4-T-22.21.22.21-C2', 3).simulation.world.arrivals;
    const b = run('R4-T-22.21.22.21-C2', 3).simulation.world.arrivals;
    expect(a).toEqual(b);
  });
});

describe('neighbouring roundabouts', () => {
  it('give the Road between them the lanes each asks for at its own end', () => {
    const registry = new SimRegistry().register(coreSimPlugin);
    const roadType = (id: string) => registry.roadType(id);
    const two = (node: string, arms: string[]): RoundaboutIntervention => ({
      type: 'roundabout',
      node,
      ring: 'D',
      cycle: 'C2',
      arms: Object.fromEntries(arms.map((far) => [far, { lanesIn: 2, lanesOut: 2 }])),
    });
    const scenario = applyInterventions(
      showcaseScenario,
      [two('p2', ['p1', 'e1', 'u2']), two('u2', ['u1', 'n2', 'p2'])],
      roadType,
    );
    const lanes = (id: string) => scenario.map.roads.find((r) => r.id === id)?.lanes;
    // u2-p2 runs from u2 to p2: it leaves u2's ring, and enters p2's.
    expect(lanes('u2-p2.ab~exit')).toBe(2);
    expect(lanes('u2-p2.ab~entry')).toBe(2);
    expect(lanes('u2-p2.ba~exit')).toBe(2);
    expect(lanes('u2-p2.ba~entry')).toBe(2);
    expect(() => new Network(scenario, roadType)).not.toThrow();
  });
});
