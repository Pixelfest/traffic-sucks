import { Network, TAPER_LENGTH, type RoadTypeInfo } from './network';
import { ARM_GAP, ringGeometry, type CycleFacility, type RingType } from './roundabout';
import type { NodeData, RoadData, ScenarioData } from './scenario';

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

/**
 * Rebuilds an Intersection as a roundabout (docs/roundabouts). Each arm gets the entry and exit
 * lanes asked for: where its Road has a different number, the Road widens or narrows over a taper
 * a little way out, so the extra Lane runs up to the ring. Turn lanes on its approaches lapse.
 */
export interface RoundaboutIntervention {
  type: 'roundabout';
  /** The Intersection's node, as the Scenario names it. */
  node: string;
  ring: RingType;
  cycle: CycleFacility;
  /** Entry and exit lanes per arm, by the node at the arm's far end. */
  arms: Record<string, { lanesIn: number; lanesOut: number }>;
}

export type Intervention = TurnLaneIntervention | RoundaboutIntervention;

/** Metres of an arm, beyond the ring's arm ends, that run with the entry and exit lanes asked for. */
export const ARM_LANES_LENGTH = 35;

/** The shortest and longest turn lane the player can choose, metres. */
export const TURN_LANE_LENGTH = { min: 10, max: 80 };
/** Metres the Road keeps before its taper, so it never shrinks to nothing. */
const MIN_UPSTREAM = 12;

/** The id of the part of a Road that carries its turn lanes: `w1-p1.ab` becomes `w1-p1~turns.ab`. */
export function turnLaneRoadId(road: string): string {
  return road.replace(/(\.(ab|ba))?$/, '~turns$1');
}

/** The Scenario with every Intervention applied: roundabouts first, then turn lanes. */
export function applyInterventions(
  scenario: ScenarioData,
  interventions: Intervention[],
  roadType: (id: string) => RoadTypeInfo,
): ScenarioData {
  let result = scenario;
  const roundabouts = new Set<string>();
  for (const i of interventions) {
    if (i.type !== 'roundabout') continue;
    result = applyRoundabout(result, i);
    roundabouts.add(i.node);
  }
  const towards = new Map(scenario.map.roads.map((road) => [road.id, road.to]));
  const turnLanes = interventions.filter(
    (i): i is TurnLaneIntervention =>
      i.type === 'turnLanes' && i.left + i.right > 0 && !roundabouts.has(towards.get(i.road) ?? ''),
  );
  return applyTurnLanes(result, turnLanes, roadType);
}

function applyRoundabout(scenario: ScenarioData, intervention: RoundaboutIntervention): ScenarioData {
  const nodes: NodeData[] = scenario.map.nodes.map((n) => ({ ...n }));
  const centre = nodes.find((n) => n.id === intervention.node);
  if (!centre) return scenario;
  centre.control = { type: 'roundabout', ring: intervention.ring, cycle: intervention.cycle };
  const reach = ringGeometry(intervention.ring).outer + ARM_GAP + ARM_LANES_LENGTH;
  const roads: RoadData[] = [];
  for (const road of scenario.map.roads) {
    const inbound = road.to === centre.id;
    if (!inbound && road.from !== centre.id) {
      roads.push(road);
      continue;
    }
    const far = nodes.find((n) => n.id === (inbound ? road.from : road.to))!;
    const arm = intervention.arms[armEnd(scenario, road, centre.id)];
    const wanted = arm ? (inbound ? arm.lanesIn : arm.lanesOut) : road.lanes;
    const plain: RoadData = {
      ...road,
      lanes: road.lanes - (road.turnLanes?.left ?? 0) - (road.turnLanes?.right ?? 0),
    };
    delete plain.turnLanes;
    if (wanted < 1 || wanted === plain.lanes) {
      roads.push(plain);
      continue;
    }
    // Widen or narrow over a taper a little way out; the far part keeps the id, so Trips on it still fit.
    const length = Math.hypot(far.at[0] - centre.at[0], far.at[1] - centre.at[1]);
    const t = Math.min(reach + TAPER_LENGTH / 2, length * 0.45) / length;
    const taper = `${road.id}~arm-${centre.id}`;
    nodes.push({
      id: taper,
      at: [centre.at[0] + (far.at[0] - centre.at[0]) * t, centre.at[1] + (far.at[1] - centre.at[1]) * t],
    });
    const near = `${road.id}~${inbound ? 'entry' : 'exit'}`;
    if (inbound) {
      roads.push({ ...plain, to: taper }, { ...plain, id: near, from: taper, lanes: wanted });
    } else {
      roads.push({ ...plain, id: near, to: taper, lanes: wanted }, { ...plain, from: taper });
    }
  }
  return { ...scenario, map: { nodes, roads } };
}

/**
 * The node at the far end of an arm from `centre`, past the tapers another roundabout's arm lanes
 * put in it: the arm is named by the junction or end it leads to.
 */
function armEnd(scenario: ScenarioData, road: RoadData, centre: string): string {
  let from = centre;
  let current = road;
  for (;;) {
    const far = current.from === from ? current.to : current.from;
    if (!far.includes('~arm-')) return far;
    const next = scenario.map.roads.find(
      (r) =>
        r !== current && (r.from === far || r.to === far) && r.id.split('~')[0] === current.id.split('~')[0],
    );
    if (!next) return far;
    from = far;
    current = next;
  }
}

function applyTurnLanes(
  scenario: ScenarioData,
  active: TurnLaneIntervention[],
  roadType: (id: string) => RoadTypeInfo,
): ScenarioData {
  if (active.length === 0) return scenario;
  // Where the turn lanes start depends on how far back the stop line ends up, which depends on the
  // new widths: place them by estimate, measure, and place again.
  // The taper may come no closer to the Road's other end than its corners and a stretch of Road.
  const base = new Network(scenario, roadType);
  const room = active.map((i) => {
    const road = base.roads[base.roadIndex.get(i.road)!];
    const from = base.nodes[road.from];
    const to = base.nodes[road.to];
    // Turn lanes at the far end widen its corners too: leave room for two more Lanes there.
    const widening = 2 * road.laneWidth;
    return (
      Math.hypot(to.x - from.x, to.z - from.z) - from.radius - widening - TAPER_LENGTH / 2 - MIN_UPSTREAM
    );
  });
  const place = (back: number[]) =>
    split(
      scenario,
      active,
      back.map((b, k) => Math.min(b, room[k])),
    );
  let back = active.map((i) => i.length + 10 + TAPER_LENGTH / 2);
  let result = place(back);
  for (let pass = 0; pass < 2; pass++) {
    const network = new Network(result, roadType);
    back = active.map((i, k) => {
      const road = network.roads[network.roadIndex.get(turnLaneRoadId(i.road))!];
      // Keep the stretch before the taper long enough for a car to wait on.
      const upstream = network.roads[network.roadIndex.get(i.road)!];
      if (upstream.length < MIN_UPSTREAM) room[k] -= MIN_UPSTREAM - upstream.length;
      return Math.min(back[k], room[k]) + clampLength(i.length) - road.length;
    });
    result = place(back);
  }
  return result;
}

/** The longest turn lane that fits on a Road, so the player's slider can stop there. */
export function maxTurnLaneLength(
  scenario: ScenarioData,
  road: string,
  roadType: (id: string) => RoadTypeInfo,
): number {
  if (!scenario.map.roads.some((r) => r.id === road)) return 0;
  // Ask for the longest and widest, and see what the Road has room for.
  const tried = applyInterventions(
    scenario,
    [{ type: 'turnLanes', road, left: 1, right: 1, length: TURN_LANE_LENGTH.max }],
    roadType,
  );
  const network = new Network(tried, roadType);
  return Math.floor(network.roads[network.roadIndex.get(turnLaneRoadId(road))!].length);
}

function clampLength(length: number): number {
  return Math.min(TURN_LANE_LENGTH.max, Math.max(TURN_LANE_LENGTH.min, length));
}

/** Splits each Road `back[k]` metres before its Intersection centre, at a new taper node. */
function split(scenario: ScenarioData, interventions: TurnLaneIntervention[], back: number[]): ScenarioData {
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
    const t = 1 - back[k] / length;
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
