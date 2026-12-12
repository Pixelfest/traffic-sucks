import { Network, TAPER_LENGTH, type RoadTypeInfo } from './network';
import type { RoadData, ScenarioData } from './scenario';

/**
 * Interventions: changes the player makes to the road network. Each Attempt plays the Scenario
 * with a list of them applied; applying is pure, so the same list always gives the same network.
 */

/**
 * Turn lanes (opstelstroken) on the approach of one Road to its Intersection. The Road widens over
 * a short taper, then runs `length` metres with an extra left Lane by the line and/or an extra
 * right Lane at the kerb, each only for that turn, up to the stop line.
 */
export interface TurnLaneIntervention {
  type: 'turnLanes';
  /** The Road towards the Intersection, as the Scenario names it. */
  road: string;
  left: 0 | 1;
  right: 0 | 1;
  /** Metres of turn lane before the stop line. */
  length: number;
}

export type Intervention = TurnLaneIntervention;

/** The shortest and longest turn lane the player can choose, metres. */
export const TURN_LANE_LENGTH = { min: 10, max: 80 };
/** Metres the Road keeps before its taper, so it never shrinks to nothing. */
const MIN_UPSTREAM = 12;

/** The id of the part of a Road that carries its turn lanes: `w1-p1.ab` becomes `w1-p1~turns.ab`. */
export function turnLaneRoadId(road: string): string {
  return road.replace(/(\.(ab|ba))?$/, '~turns$1');
}

/** The Scenario with every Intervention applied. */
export function applyInterventions(
  scenario: ScenarioData,
  interventions: Intervention[],
  roadType: (id: string) => RoadTypeInfo,
): ScenarioData {
  const active = interventions.filter((i) => i.left + i.right > 0);
  if (active.length === 0) return scenario;
  // Where the turn lanes start depends on how far back the stop line ends up, which depends on the
  // new widths: place them by estimate, measure, and place again.
  let back = active.map((i) => i.length + 10 + TAPER_LENGTH / 2);
  let result = split(scenario, active, back);
  for (let pass = 0; pass < 2; pass++) {
    const network = new Network(result, roadType);
    back = active.map((i, k) => {
      const road = network.roads[network.roadIndex.get(turnLaneRoadId(i.road))!];
      return back[k] + clampLength(i.length) - road.length;
    });
    result = split(scenario, active, back);
  }
  return result;
}

/** The longest turn lane that fits on a Road, so the player's slider can stop there. */
export function maxTurnLaneLength(scenario: ScenarioData, road: string): number {
  const data = scenario.map.roads.find((r) => r.id === road);
  if (!data) return 0;
  const at = (id: string) => scenario.map.nodes.find((n) => n.id === id)!.at;
  const [ax, az] = at(data.from);
  const [bx, bz] = at(data.to);
  // Room for both Intersections' corners, the taper and a stretch of the Road before it.
  const room = Math.hypot(bx - ax, bz - az) - 24 - TAPER_LENGTH - MIN_UPSTREAM;
  return Math.max(0, Math.min(TURN_LANE_LENGTH.max, Math.floor(room)));
}

function clampLength(length: number): number {
  return Math.min(TURN_LANE_LENGTH.max, Math.max(TURN_LANE_LENGTH.min, length));
}

/** Splits each Road `back[k]` metres before its Intersection centre, at a new taper node. */
function split(scenario: ScenarioData, interventions: Intervention[], back: number[]): ScenarioData {
  const nodes = scenario.map.nodes.map((n) => ({ ...n }));
  const roads: RoadData[] = [];
  const byId = new Map(interventions.map((i, k) => [i.road, k]));
  for (const road of scenario.map.roads) {
    const k = byId.get(road.id);
    if (k === undefined) {
      roads.push(road);
      continue;
    }
    const i = interventions[k];
    const from = nodes.find((n) => n.id === road.from)!;
    const to = nodes.find((n) => n.id === road.to)!;
    const length = Math.hypot(to.at[0] - from.at[0], to.at[1] - from.at[1]);
    const distance = Math.min(back[k], length - MIN_UPSTREAM - TAPER_LENGTH);
    const t = 1 - distance / length;
    const taper = `${road.id}~taper`;
    nodes.push({
      id: taper,
      at: [from.at[0] + (to.at[0] - from.at[0]) * t, from.at[1] + (to.at[1] - from.at[1]) * t],
    });
    const turns = turnLaneRoadId(road.id);
    // The part away from the Intersection keeps the id, so Trips that start on it still do.
    roads.push({ ...road, to: taper });
    roads.push({
      ...road,
      id: turns,
      from: taper,
      lanes: road.lanes + i.left + i.right,
      turnLanes: { left: i.left, right: i.right },
    });
    // The Intersection's control now names the part that reaches it.
    if (to.control?.type === 'priority') {
      to.control = {
        ...to.control,
        major: to.control.major.map((id) => (id === road.id ? turns : id)),
      };
    }
  }
  return { ...scenario, map: { nodes, roads } };
}
