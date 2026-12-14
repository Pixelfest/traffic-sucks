import type { Intervention } from '../sim/interventions';
import type { ScenarioData } from '../sim/scenario';
import type { Goal } from './catalogue';
import { node, randomTrips, twoWay } from './builder';

/** Always the same Seed, so every Attempt sends the same 100 cars at the same moments. */
const SEED = 20261215;
/** Metres of each street from the crossing to the edge of the map: room for a long queue. */
const ARM = 700;

/**
 * Puzzle "Two-way crossing": two ordinary streets, one lane each way, cross at `x`. In the Rush
 * hour 100 cars come in from all four sides and leave by any of the other three. Roads are named
 * `<arm>.ab` (towards the crossing) and `<arm>.ba` (away from it).
 *
 *            n
 *            |
 *   w ------ x ------ e
 *            |
 *            s
 */
export const twoWayScenario: ScenarioData = {
  version: 3,
  id: 'two-way',
  seed: SEED,
  map: {
    nodes: [node('x', 0, 0), node('n', 0, -ARM), node('e', ARM, 0), node('s', 0, ARM), node('w', -ARM, 0)],
    roads: [
      ...twoWay('north', 'residential', 'n', 'x'),
      ...twoWay('east', 'residential', 'e', 'x'),
      ...twoWay('south', 'residential', 's', 'x'),
      ...twoWay('west', 'residential', 'w', 'x'),
    ],
  },
  trips: randomTrips(
    SEED,
    ['north.ab', 'east.ab', 'south.ab', 'west.ab'],
    ['north.ba', 'east.ba', 'south.ba', 'west.ba'],
    100,
    120,
  ),
};

/**
 * The puzzle's Goal: get all 100 cars across as fast as possible, timed from the start of the Rush
 * hour until the last car leaves the map. `npm run puzzle:solve -- --puzzle two-way` played 2226
 * layouts: every roundabout the catalogue allows, and turn lanes on every approach (every layout,
 * then the best refined at 5 m steps). The fastest, 369.4 s, is a two-lane ring with two exit
 * lanes north, east and west and two entry lanes from the south (R4-D-12.12.21.12-C2). Three stars
 * for matching it; one for the crossing as it is (467.6 s); two halfway. The best turn lanes take
 * 388.9 s.
 */
export const twoWayGoal: Goal = {
  stars: { three: 370, two: 419, one: 468 },
};

/** The layout behind the three-star time, so a test notices when the simulation changes it. */
export const twoWayBest: Intervention[] = [
  {
    type: 'roundabout',
    node: 'x',
    ring: 'D',
    cycle: 'C2',
    arms: {
      n: { lanesIn: 1, lanesOut: 2 },
      e: { lanesIn: 1, lanesOut: 2 },
      s: { lanesIn: 2, lanesOut: 1 },
      w: { lanesIn: 1, lanesOut: 2 },
    },
  },
];
