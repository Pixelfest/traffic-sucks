import { Rng } from '../sim/rng';
import type { ControlData, NodeData, RoadData, TripData } from '../sim/scenario';

/** A node at (x, z); give a control to make it a controlled Intersection. */
export function node(id: string, x: number, z: number, control?: ControlData): NodeData {
  return { id, at: [x, z], ...(control ? { control } : {}) };
}

/** A road in one direction. Lanes lie to the right of the line from `from` to `to`. */
export function oneWay(
  id: string,
  type: string,
  from: string,
  to: string,
  lanes = 1,
  speedLimit?: number,
): RoadData {
  return { id, type, from, to, lanes, ...(speedLimit === undefined ? {} : { speedLimit }) };
}

/** A road in both directions: two Roads on the same line, ids `<id>.ab` (a to b) and `<id>.ba`. */
export function twoWay(id: string, type: string, a: string, b: string, lanesPerDirection = 1): RoadData[] {
  return [
    oneWay(`${id}.ab`, type, a, b, lanesPerDirection),
    oneWay(`${id}.ba`, type, b, a, lanesPerDirection),
  ];
}

/** The street a Road belongs to: `arterial-w.ab` belongs to `arterial-w`. */
function streetOf(road: string): string {
  return road.replace(/\.(ab|ba)$/, '');
}

/**
 * `count` Trips between random origins and destinations, departing spread over `duration` seconds.
 * A Trip never ends on the street it started on. Seeded, so the same arguments give the same Trips.
 */
export function randomTrips(
  seed: number,
  origins: string[],
  destinations: string[],
  count: number,
  duration: number,
  vehicleType = 'car',
): TripData[] {
  const rng = Rng.stream(seed, 'random-trips');
  const trips: TripData[] = [];
  for (let i = 0; i < count; i++) {
    const from = origins[rng.int(origins.length)];
    const choices = destinations.filter((to) => streetOf(to) !== streetOf(from));
    trips.push({
      id: `trip-${i}`,
      vehicleType,
      from,
      to: choices[rng.int(choices.length)],
      departAt: rng.next() * duration,
    });
  }
  return trips;
}
