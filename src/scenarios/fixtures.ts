import type { Intervention } from '../sim/interventions';
import type { ControlData, ScenarioData, TripData } from '../sim/scenario';
import { node, twoWay } from './builder';

/**
 * A single four-way Intersection `x` at the origin with arms to the north, east, south and west,
 * each 100 m long. Roads are named `<arm>.ab` (inbound, towards x) and `<arm>.ba` (outbound).
 */
export function crossroads(
  trips: TripData[],
  control?: ControlData,
  seed = 1,
  /** Lanes per direction; more than one makes the arms arterials. */
  lanes = 1,
): ScenarioData {
  const type = lanes > 1 ? 'arterial' : 'residential';
  return {
    version: 3,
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
        ...twoWay('north', type, 'n', 'x', lanes),
        ...twoWay('east', type, 'e', 'x', lanes),
        ...twoWay('south', type, 's', 'x', lanes),
        ...twoWay('west', type, 'w', 'x', lanes),
      ],
    },
    trips,
  };
}

/** Every layout once, on the Showcase map's two priority Intersections: E, B, D, C and a right lane only. */
export const everyTurnLaneLayout: Intervention[] = [
  { type: 'turnLanes', road: 'w1-p1.ab', left: 1, right: 1, length: 60 },
  { type: 'turnLanes', road: 'p1-p2.ba', left: 1, right: 0, length: 40 },
  { type: 'turnLanes', road: 's1-p1.ab', left: 1, right: 1, length: 30 },
  { type: 'turnLanes', road: 'u1-p1.ab', left: 1, right: 0, length: 20 },
  { type: 'turnLanes', road: 'e1-p2.ab', left: 0, right: 1, length: 50 },
  { type: 'turnLanes', road: 'u2-p2.ab', left: 1, right: 1, length: 25 },
];
