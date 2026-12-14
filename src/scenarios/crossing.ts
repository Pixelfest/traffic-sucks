import type { TurnLaneIntervention } from '../sim/interventions';
import type { ScenarioData } from '../sim/scenario';
import type { Goal } from './catalogue';
import { node, oneWay, randomTrips } from './builder';

/** Always the same Seed, so every Attempt sends the same 100 cars at the same moments. */
const SEED = 20261214;
/** Metres of street before the crossing: room for a long queue. */
const APPROACH = 700;
/** Metres of street after the crossing, to the edge of the map. */
const DEPARTURE = 120;

/**
 * Puzzle "One-way crossing": two one-way streets cross at `x`, one running north to south, the other
 * west to east. In the Rush hour 100 cars come from the north and the west and go on south or east.
 *
 *            n
 *            |  (one-way, southbound)
 *   w ------ x ------ e   (one-way, eastbound)
 *            |
 *            s
 */
export const crossingScenario: ScenarioData = {
  version: 3,
  id: 'crossing',
  seed: SEED,
  map: {
    nodes: [
      node('x', 0, 0),
      node('n', 0, -APPROACH),
      node('s', 0, DEPARTURE),
      node('w', -APPROACH, 0),
      node('e', DEPARTURE, 0),
    ],
    roads: [
      oneWay('north', 'residential', 'n', 'x'),
      oneWay('south', 'residential', 'x', 's'),
      oneWay('west', 'residential', 'w', 'x'),
      oneWay('east', 'residential', 'x', 'e'),
    ],
  },
  trips: randomTrips(SEED, ['north', 'west'], ['south', 'east'], 100, 120),
};

/**
 * The puzzle's Goal: get all 100 cars across as fast as possible, timed from the start of the Rush
 * hour until the last car leaves the map. `npm run puzzle:solve` plays every layout the Intersection
 * panel offers (2213 of them); the fastest, 352.6 s, is a 80 m left turn lane from the north and a
 * 15 m right turn lane from the west. Three stars for matching it; one for the crossing as it is
 * (403.0 s); two halfway. The best roundabout, a two-lane ring, takes 393.6 s.
 */
export const crossingGoal: Goal = {
  stars: { three: 353, two: 378, one: 404 },
};

/** The layout behind the three-star time, so a test notices when the simulation changes it. */
export const crossingBest = [
  { type: 'turnLanes', road: 'north', left: 1, right: 0, length: 80 },
  { type: 'turnLanes', road: 'west', left: 0, right: 1, length: 15 },
] as const satisfies TurnLaneIntervention[];
