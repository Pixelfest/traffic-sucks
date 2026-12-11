import type { ControlData, ScenarioData, TripData } from '../sim/scenario';
import { node, twoWay } from './builder';

/**
 * A single four-way Intersection `x` at the origin with arms to the north, east, south and west,
 * each 100 m long. Roads are named `<arm>.ab` (inbound, towards x) and `<arm>.ba` (outbound).
 */
export function crossroads(trips: TripData[], control?: ControlData, seed = 1): ScenarioData {
  return {
    version: 2,
    id: 'crossroads',
    seed,
    map: {
      nodes: [
        node('x', 0, 0, control),
        node('n', 0, -100),
        node('e', 100, 0),
        node('s', 0, 100),
        node('w', -100, 0),
      ],
      roads: [
        ...twoWay('north', 'residential', 'n', 'x'),
        ...twoWay('east', 'residential', 'e', 'x'),
        ...twoWay('south', 'residential', 's', 'x'),
        ...twoWay('west', 'residential', 'w', 'x'),
      ],
    },
    trips,
  };
}
