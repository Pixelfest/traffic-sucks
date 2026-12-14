/** Messages between the main thread and the simulation worker. */

export type ToWorker =
  | { type: 'init'; scenario: unknown; buffer: SharedArrayBuffer; capacity: number }
  /** Starts the same Rush hour again from tick 0. */
  | { type: 'restart' }
  /** Plays a new Attempt on this Scenario, with the player's Interventions already applied. */
  | { type: 'setScenario'; scenario: unknown }
  /** Simulation seconds per real second; 0 pauses. */
  | { type: 'setTimeScale'; timeScale: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'stats'; tick: number; time: number; vehicles: number; arrivals: number }
  /** Every Trip of the Rush hour has arrived; `time` is when the last one did, seconds. */
  | { type: 'finished'; time: number };
