/** Messages between the main thread and the simulation worker. */

/**
 * `attempt` numbers each Attempt the main thread starts; the worker echoes it on stats, so messages
 * about an earlier Attempt can be told apart.
 */
export type ToWorker =
  | { type: 'init'; scenario: unknown; buffer: SharedArrayBuffer; capacity: number }
  /** Starts the same Rush hour again from tick 0. */
  | { type: 'restart'; attempt?: number }
  /** Plays a new Attempt on this Scenario, with the player's Interventions already applied. */
  | { type: 'setScenario'; scenario: unknown; attempt?: number }
  /** Simulation seconds per real second; 0 pauses. */
  | { type: 'setTimeScale'; timeScale: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'stats'; attempt: number; tick: number; time: number; vehicles: number; arrivals: number }
  /** Every Trip of the Rush hour has arrived; `time` is when the last one did, seconds. */
  | { type: 'finished'; attempt: number; time: number };
