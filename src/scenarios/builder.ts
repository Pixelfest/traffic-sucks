import { Rng } from '../sim/rng';
import type { RoadData, TripData } from '../sim/scenario';

type Point = [number, number];

/** A road in one direction. Lanes lie to the right of the line from `from` to `to`. */
export function oneWay(
  id: string,
  type: string,
  from: Point,
  to: Point,
  lanes = 1,
  speedLimit?: number,
): RoadData {
  return { id, type, from, to, lanes, ...(speedLimit === undefined ? {} : { speedLimit }) };
}

/** A road in both directions: two directed roads on the same centre line, ids `<id>.ab` and `<id>.ba`. */
export function twoWay(id: string, type: string, a: Point, b: Point, lanesPerDirection = 1): RoadData[] {
  return [
    oneWay(`${id}.ab`, type, a, b, lanesPerDirection),
    oneWay(`${id}.ba`, type, b, a, lanesPerDirection),
  ];
}

/**
 * `count` Trips starting on one road, roughly every `interval` seconds from `start`, with a
 * seeded jitter so departures do not look mechanical.
 */
export function departures(
  seed: number,
  road: string,
  vehicleType: string,
  count: number,
  start: number,
  interval: number,
): TripData[] {
  const rng = Rng.stream(seed, `departures:${road}`);
  return Array.from({ length: count }, (_, i) => ({
    id: `${road}#${i}`,
    vehicleType,
    road,
    departAt: Math.max(0, start + i * interval + rng.range(-0.4, 0.4) * interval),
  }));
}
