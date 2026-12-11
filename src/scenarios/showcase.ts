import type { ScenarioData } from '../sim/scenario';
import { departures, oneWay, twoWay } from './builder';

const SEED = 20261211;

/**
 * The Showcase map: a sandbox meant to hold every road, intersection and vehicle type. For now it
 * has the core road types and the car, without intersections (docs/roadmap.md, milestone 1).
 */
export const showcaseScenario: ScenarioData = {
  version: 1,
  id: 'showcase',
  seed: SEED,
  map: {
    roads: [
      ...twoWay('residential-street', 'residential', [-100, -30], [100, -30]),
      ...twoWay('arterial', 'arterial', [-120, 30], [150, 30], 2),
      oneWay('one-way-street', 'residential', [-140, -80], [-140, 80]),
    ],
  },
  trips: [
    ...departures(SEED, 'residential-street.ab', 'car', 40, 0, 7),
    ...departures(SEED, 'residential-street.ba', 'car', 40, 2, 8),
    ...departures(SEED, 'arterial.ab', 'car', 120, 0, 2.2),
    ...departures(SEED, 'arterial.ba', 'car', 120, 1, 2.5),
    ...departures(SEED, 'one-way-street', 'car', 30, 3, 10),
  ],
};
