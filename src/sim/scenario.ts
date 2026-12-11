import { z } from 'zod';

/**
 * The stored Scenario format. Hand-made maps, a future generator and external tools all produce
 * this shape. Bump `version` on breaking changes.
 */

const point = z.tuple([z.number(), z.number()]);

/** A directed road: traffic drives from `from` to `to`, its lanes lying to the right of that line. */
export const roadSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  from: point,
  to: point,
  lanes: z.number().int().min(1).max(8),
  /** Metres per second. Falls back to the road type's default. */
  speedLimit: z.number().positive().optional(),
});

export const tripSchema = z.object({
  id: z.string().min(1),
  vehicleType: z.string().min(1),
  road: z.string().min(1),
  /** Seconds after the start of the Rush hour. */
  departAt: z.number().min(0),
});

export const scenarioSchema = z
  .object({
    version: z.literal(1),
    id: z.string().min(1),
    seed: z.number().int().min(0).max(0xffffffff),
    map: z.object({ roads: z.array(roadSchema).min(1) }),
    trips: z.array(tripSchema),
  })
  .superRefine((scenario, ctx) => {
    const roadIds = new Set<string>();
    for (const road of scenario.map.roads) {
      if (roadIds.has(road.id)) ctx.addIssue({ code: 'custom', message: `Duplicate road id "${road.id}"` });
      roadIds.add(road.id);
    }
    const tripIds = new Set<string>();
    for (const trip of scenario.trips) {
      if (tripIds.has(trip.id)) ctx.addIssue({ code: 'custom', message: `Duplicate trip id "${trip.id}"` });
      tripIds.add(trip.id);
      if (!roadIds.has(trip.road)) {
        ctx.addIssue({ code: 'custom', message: `Trip "${trip.id}" starts on unknown road "${trip.road}"` });
      }
    }
  });

export type RoadData = z.infer<typeof roadSchema>;
export type TripData = z.infer<typeof tripSchema>;
export type ScenarioData = z.infer<typeof scenarioSchema>;

export function parseScenario(input: unknown): ScenarioData {
  return scenarioSchema.parse(input);
}
