/// <reference lib="webworker" />
import { simPlugins } from '../plugins/sim';
import type { FromWorker, ToWorker } from './protocol';
import { Simulation, TICK_RATE } from './simulation';
import { createSnapshotView, publish, SLOT_COUNT, type SnapshotView } from './snapshot';

/**
 * The simulation worker shell. It paces ticks against real time; the Simulation itself never
 * reads the clock, so the same ticks always produce the same state.
 */

const scope = self as unknown as DedicatedWorkerGlobalScope;
const TICK_MS = 1000 / TICK_RATE;
/** Caps catch-up work after the tab was hidden, so the worker never spirals. */
const MAX_TICKS_PER_LOOP = 8;
const STATS_EVERY_TICKS = 5;

let scenario: unknown;
let view: SnapshotView | undefined;
let simulation: Simulation | undefined;
let slot = 0;
let finished = false;
let attempt = 0;
let timeScale = 1;
let carry = 0;
let last = performance.now();

function send(message: FromWorker): void {
  scope.postMessage(message);
}

function start(): void {
  simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: view!.capacity });
  slot = 0;
  carry = 0;
  finished = false;
  stepAndPublish(false);
}

function stepAndPublish(step = true): void {
  if (!simulation || !view) return;
  if (step) simulation.step();
  slot = (slot + 1) % SLOT_COUNT;
  publish(view, slot, simulation.world.tick, simulation.writeSnapshot(view, slot));
  const { world } = simulation;
  if (!finished && world.travellers.count > 0 && world.arrivals.length === world.travellers.count) {
    finished = true;
    send({ type: 'finished', attempt, time: Math.max(...world.arrivals.map((a) => a.arrivedAt)) });
  }
  if (world.tick % STATS_EVERY_TICKS === 0) {
    send({
      type: 'stats',
      attempt,
      tick: world.tick,
      time: world.time,
      vehicles: world.vehicles.aliveCount,
      arrivals: world.arrivals.length,
    });
  }
}

function loop(): void {
  const now = performance.now();
  carry += (now - last) * timeScale;
  last = now;
  let ticks = 0;
  while (carry >= TICK_MS && ticks < MAX_TICKS_PER_LOOP) {
    stepAndPublish();
    carry -= TICK_MS;
    ticks++;
  }
  if (ticks === MAX_TICKS_PER_LOOP) carry = 0;
}

scope.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  try {
    switch (message.type) {
      case 'init':
        scenario = message.scenario;
        view = createSnapshotView(message.buffer, message.capacity);
        start();
        setInterval(loop, 4);
        send({ type: 'ready' });
        break;
      case 'restart':
        attempt = message.attempt ?? attempt;
        start();
        break;
      case 'setScenario':
        scenario = message.scenario;
        attempt = message.attempt ?? attempt;
        start();
        break;
      case 'setTimeScale':
        timeScale = message.timeScale;
        break;
    }
  } catch (error) {
    send({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
