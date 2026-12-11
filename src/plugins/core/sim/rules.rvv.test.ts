import { describe, expect, it } from 'vitest';
import { crossroads } from '../../../scenarios/fixtures';
import type { ControlData, TripData } from '../../../sim/scenario';
import { Simulation, TICK_RATE } from '../../../sim/simulation';
import { simPlugins } from '../../sim';
import { LOOKOUT_SPEED } from './drive';

/**
 * Conformance with the Dutch rules of the road, as written down in docs/dutch-traffic-rules.
 * Each test names the rule it checks; docs/rules-coverage.md maps every rule to its test or plan.
 *
 * The crossroads fixture has arms north, east, south and west; `<arm>.ab` drives towards the
 * Intersection, `<arm>.ba` away from it. Heading east (from the west arm), south is on the right.
 */

const trip = (id: string, from: string, to: string, departAt = 0): TripData => ({
  id,
  vehicleType: 'car',
  from: `${from}.ab`,
  to: `${to}.ba`,
  departAt,
});

/** The order in which Trips drive onto the Intersection. */
function entryOrder(trips: TripData[], control?: ControlData): string[] {
  const simulation = new Simulation(crossroads(trips, control), { plugins: simPlugins, vehicleCapacity: 64 });
  const { vehicles, network, travellers } = simulation.world;
  const order: string[] = [];
  for (let tick = 0; tick < 120 * TICK_RATE; tick++) {
    simulation.step();
    for (let v = 0; v < vehicles.highWater; v++) {
      if (!vehicles.alive[v] || network.segments[vehicles.segment[v]].kind !== 'connector') continue;
      const id = travellers.trips[vehicles.traveller[v]].id;
      if (!order.includes(id)) order.push(id);
    }
  }
  return order;
}

describe('RVV art. 15: at an unsigned junction, give way to drivers from the right', () => {
  it('lets the car from the right go first, even when the other car is slightly ahead', () => {
    expect(entryOrder([trip('from-left', 'west', 'east'), trip('from-right', 'south', 'north', 1)])).toEqual([
      'from-right',
      'from-left',
    ]);
  });

  it('does not make the car from the right wait for the car on its left', () => {
    expect(entryOrder([trip('from-right', 'south', 'north'), trip('from-left', 'west', 'east', 1)])).toEqual([
      'from-right',
      'from-left',
    ]);
  });
});

describe('RVV art. 18: turning drivers let oncoming traffic on the same road go first', () => {
  it('makes a left turn wait for an oncoming car going straight on', () => {
    expect(entryOrder([trip('left', 'west', 'north'), trip('straight', 'east', 'west', 1)])).toEqual([
      'straight',
      'left',
    ]);
  });

  it('makes a left turn wait for an oncoming car turning right', () => {
    // From the east, turning right means heading north.
    expect(entryOrder([trip('left', 'west', 'north'), trip('right', 'east', 'north', 1)])).toEqual([
      'right',
      'left',
    ]);
  });
});

describe('RVV arts. 62 and 80: shark teeth (B6) and priority road signs (B3–B5)', () => {
  const priority: ControlData = { type: 'priority', major: ['west.ab', 'east.ab'] };

  it('makes the side road give way to the Priority road, even to cars on its left', () => {
    // From the north (heading south), the east arm is on the left. A steady stream on the Priority
    // road leaves gaps of about 2 s, shorter than any driver accepts, so the side road waits it out.
    const stream = Array.from({ length: 8 }, (_, i) => trip(`major-${i}`, 'east', 'west', i * 2));
    const order = entryOrder([trip('side', 'north', 'south', 2), ...stream], priority);
    expect(order.at(-1)).toBe('side');
  });

  it('lets the Priority road ignore traffic from the right', () => {
    // Heading east, the south arm is on the right; on the Priority road that no longer matters.
    expect(entryOrder([trip('major', 'west', 'east'), trip('side', 'south', 'north', 0)], priority)).toEqual([
      'major',
      'side',
    ]);
  });
});

/** Speed of a lone Trip at the moment it drives onto the Intersection, metres per second. */
function entrySpeed(from: string, to: string, control?: ControlData): number {
  const simulation = new Simulation(crossroads([trip('car', from, to)], control), {
    plugins: simPlugins,
    vehicleCapacity: 4,
  });
  const { vehicles, network } = simulation.world;
  for (let tick = 0; tick < 60 * TICK_RATE; tick++) {
    simulation.step();
    if (vehicles.alive[0] && network.segments[vehicles.segment[0]].kind === 'connector')
      return vehicles.speed[0];
  }
  throw new Error('never reached the Intersection');
}

describe('RVV art. 19: drive so you can stop for traffic you must give way to', () => {
  const priority: ControlData = { type: 'priority', major: ['west.ab', 'east.ab'] };
  const limit = 30 / 3.6;

  it('approaches shark teeth slowly, even with nobody around', () => {
    expect(entrySpeed('south', 'north', priority)).toBeLessThan(LOOKOUT_SPEED * 1.15 + 0.2);
  });

  it('approaches an unsigned junction slowly, since traffic from the right goes first', () => {
    expect(entrySpeed('west', 'east')).toBeLessThan(LOOKOUT_SPEED * 1.15 + 0.2);
  });

  it('keeps the speed limit straight across on the priority road', () => {
    expect(entrySpeed('west', 'east', priority)).toBeGreaterThan(0.8 * limit);
  });
});
