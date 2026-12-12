import { z } from 'zod';
import { CYCLE_FACILITIES, RING_TYPES } from './roundabout';

/**
 * The stored Scenario format. Hand-made maps, a future generator and external tools all produce
 * this shape. Bump `version` on breaking changes.
 */

export const SCENARIO_VERSION = 3;

const point = z.tuple([z.number(), z.number()]);

const controlSchema = z.discriminatedUnion('type', [
  /** Equal roads: traffic from the right goes first. */
  z.object({ type: z.literal('unmarked') }),
  /** The listed Roads form the Priority road; all others yield to them. */
  z.object({ type: z.literal('priority'), major: z.array(z.string().min(1)).min(1) }),
  /**
   * A roundabout (docs/roundabouts): `ring` is its ring type, `cycle` its cycle facility. Each arm
   * has as many entry and exit lanes as its Roads have lanes.
   */
  z.object({
    type: z.literal('roundabout'),
    ring: z.enum(RING_TYPES),
    cycle: z.enum(CYCLE_FACILITIES).optional(),
  }),
]);

/** A point where Roads begin, end or meet. Where several Roads meet it is an Intersection. */
export const nodeSchema = z.object({
  id: z.string().min(1),
  at: point,
  /** How an Intersection is controlled. Defaults to unmarked. */
  control: controlSchema.optional(),
});

/** A directed road: traffic drives from node `from` to node `to`, its lanes to the right of that line. */
export const roadSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  from: z.string().min(1),
  to: z.string().min(1),
  lanes: z.number().int().min(1).max(8),
  /** Metres per second. Falls back to the road type's default. */
  speedLimit: z.number().positive().optional(),
  /**
   * Turn lanes (opstelstroken) included in `lanes`: a left one by the line and a right one at the
   * kerb, each only for that turn. The rest are through lanes.
   */
  turnLanes: z
    .object({ left: z.number().int().min(0).max(1), right: z.number().int().min(0).max(1) })
    .optional(),
});

export const tripSchema = z.object({
  id: z.string().min(1),
  /**
   * What the Traveller drives: a Vehicle category such as `personal`, from which each Traveller
   * draws a Vehicle type by its share, or one Vehicle type by id.
   */
  vehicle: z.string().min(1),
  /** The Road the Trip enters the map on, at its start. */
  from: z.string().min(1),
  /** The Road the Trip leaves the map on, at its end. */
  to: z.string().min(1),
  /** Seconds after the start of the Rush hour. */
  departAt: z.number().min(0),
});

export const scenarioSchema = z
  .object({
    version: z.literal(SCENARIO_VERSION),
    id: z.string().min(1),
    seed: z.number().int().min(0).max(0xffffffff),
    map: z.object({ nodes: z.array(nodeSchema).min(2), roads: z.array(roadSchema).min(1) }),
    trips: z.array(tripSchema),
  })
  .superRefine((scenario, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: 'custom', message });
    const nodeIds = new Set<string>();
    for (const node of scenario.map.nodes) {
      if (nodeIds.has(node.id)) issue(`Duplicate node id "${node.id}"`);
      nodeIds.add(node.id);
    }
    const roadIds = new Set<string>();
    for (const road of scenario.map.roads) {
      if (roadIds.has(road.id)) issue(`Duplicate road id "${road.id}"`);
      roadIds.add(road.id);
      if (!nodeIds.has(road.from)) issue(`Road "${road.id}" starts at unknown node "${road.from}"`);
      if (!nodeIds.has(road.to)) issue(`Road "${road.id}" ends at unknown node "${road.to}"`);
      if (road.from === road.to) issue(`Road "${road.id}" starts and ends at the same node`);
    }
    for (const node of scenario.map.nodes) {
      if (node.control?.type !== 'priority') continue;
      for (const id of node.control.major) {
        if (!roadIds.has(id)) issue(`Node "${node.id}" names unknown priority road "${id}"`);
      }
    }
    const tripIds = new Set<string>();
    for (const trip of scenario.trips) {
      if (tripIds.has(trip.id)) issue(`Duplicate trip id "${trip.id}"`);
      tripIds.add(trip.id);
      if (!roadIds.has(trip.from)) issue(`Trip "${trip.id}" starts on unknown road "${trip.from}"`);
      if (!roadIds.has(trip.to)) issue(`Trip "${trip.id}" ends on unknown road "${trip.to}"`);
    }
  });

export type NodeData = z.infer<typeof nodeSchema>;
export type ControlData = z.infer<typeof controlSchema>;
export type RoadData = z.infer<typeof roadSchema>;
export type TripData = z.infer<typeof tripSchema>;
export type ScenarioData = z.infer<typeof scenarioSchema>;

export function parseScenario(input: unknown): ScenarioData {
  return scenarioSchema.parse(input);
}
