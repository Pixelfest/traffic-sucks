/** Messages between the main thread and the simulation worker. */

export type ToWorker =
  | { type: 'init'; scenario: unknown; buffer: SharedArrayBuffer; capacity: number }
  /** Starts the same Rush hour again from tick 0. */
  | { type: 'restart' }
  /** Simulation seconds per real second; 0 pauses. */
  | { type: 'setTimeScale'; timeScale: number };

export type FromWorker =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'stats'; tick: number; time: number; vehicles: number; arrivals: number };
