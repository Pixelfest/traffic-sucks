import { applyInterventions, type TurnLaneIntervention } from '../sim/interventions';
import { COMPASS, parseCode } from '../sim/roundabout';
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
export const everyTurnLaneLayout: TurnLaneIntervention[] = [
  { type: 'turnLanes', road: 'w1-p1.ab', left: 1, right: 1, length: 60 },
  { type: 'turnLanes', road: 'p1-p2.ba', left: 1, right: 0, length: 40 },
  { type: 'turnLanes', road: 's1-p1.ab', left: 1, right: 1, length: 30 },
  { type: 'turnLanes', road: 'u1-p1.ab', left: 1, right: 0, length: 20 },
  { type: 'turnLanes', road: 'e1-p2.ab', left: 0, right: 1, length: 50 },
  { type: 'turnLanes', road: 'u2-p2.ab', left: 1, right: 1, length: 25 },
];

/** The arm of `crossroads` at each compass point: its far node and Road names. */
export const CROSSROADS_ARMS = { N: 'north', E: 'east', S: 'south', W: 'west' } as const;

/**
 * `crossroads` with one-lane residential arms, rebuilt as the roundabout of a catalogue code
 * (docs/roundabouts): arms missing from the code are left out, the others get their entry and exit
 * lanes. Trips use the arm names, as in `crossroads`.
 */
export function roundaboutScenario(code: string, trips: TripData[], seed = 1): ScenarioData {
  const layout = parseCode(code);
  const base = crossroads(trips, undefined, seed);
  const missing = COMPASS.filter((c) => !layout.arms[c]).map((c) => CROSSROADS_ARMS[c]);
  const far = (name: string) => name[0];
  base.map.nodes = base.map.nodes.filter((n) => !missing.some((arm) => far(arm) === n.id));
  base.map.roads = base.map.roads.filter((r) => !missing.some((arm) => r.id.startsWith(`${arm}.`)));
  const arms: Record<string, { lanesIn: number; lanesOut: number }> = {};
  for (const c of COMPASS) if (layout.arms[c]) arms[far(CROSSROADS_ARMS[c])] = layout.arms[c]!;
  return applyInterventions(
    base,
    [{ type: 'roundabout', node: 'x', ring: layout.ring, cycle: layout.cycle, arms }],
    () => ({ laneWidth: 3, defaultSpeedLimit: 30 / 3.6 }),
  );
}
