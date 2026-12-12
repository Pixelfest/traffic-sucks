import type { ScenarioData } from '../sim/scenario';
import { node, oneWay, randomTrips, twoWay } from './builder';

const SEED = 20261211;

/**
 * The Showcase map: a sandbox meant to hold every road, intersection and vehicle type
 * (docs/roadmap.md, milestone 1). So far: an arterial with two priority Intersections, a grid of
 * residential streets with unmarked Intersections, and a one-way street.
 *
 *            n1        n3        n2
 *            |         |         |
 *   w2 ---- u3 ------ u1 ------ u2          (residential, unmarked)
 *                      |         |
 *   w1 ============== p1 ====== p2 ===== e1  (arterial, priority road)
 *                      |
 *                      s1
 */
const ORIGINS = ['n1-u3', 'n3-u1.ab', 'n2-u2.ab', 'w2-u3.ab', 's1-p1.ab', 'w1-p1.ab', 'e1-p2.ab'];
const DESTINATIONS = ['n3-u1.ba', 'n2-u2.ba', 'w2-u3.ba', 's1-p1.ba', 'w1-p1.ba', 'e1-p2.ba'];

export const showcaseScenario: ScenarioData = {
  version: 3,
  id: 'showcase',
  seed: SEED,
  map: {
    nodes: [
      node('w1', -200, 40),
      node('p1', -60, 40, { type: 'priority', major: ['w1-p1.ab', 'p1-p2.ba'] }),
      node('p2', 80, 40, { type: 'priority', major: ['p1-p2.ab', 'e1-p2.ab'] }),
      node('e1', 200, 40),
      node('s1', -60, 160),
      node('n3', -60, -160),
      node('u1', -60, -60),
      node('w2', -200, -60),
      node('u3', -140, -60),
      node('n1', -140, -160),
      node('u2', 80, -60),
      node('n2', 80, -160),
    ],
    roads: [
      ...twoWay('w1-p1', 'arterial', 'w1', 'p1', 2),
      ...twoWay('p1-p2', 'arterial', 'p1', 'p2', 2),
      ...twoWay('e1-p2', 'arterial', 'e1', 'p2', 2),
      ...twoWay('s1-p1', 'residential', 's1', 'p1'),
      ...twoWay('u1-p1', 'residential', 'u1', 'p1'),
      ...twoWay('n3-u1', 'residential', 'n3', 'u1'),
      ...twoWay('w2-u3', 'residential', 'w2', 'u3'),
      ...twoWay('u3-u1', 'residential', 'u3', 'u1'),
      ...twoWay('u1-u2', 'residential', 'u1', 'u2'),
      ...twoWay('n2-u2', 'residential', 'n2', 'u2'),
      ...twoWay('u2-p2', 'residential', 'u2', 'p2'),
      oneWay('n1-u3', 'residential', 'n1', 'u3'),
    ],
  },
  trips: randomTrips(SEED, ORIGINS, DESTINATIONS, 240, 300),
};
