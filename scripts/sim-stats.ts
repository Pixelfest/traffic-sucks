/**
 * Runs a Scenario headless and prints how its Rush hour went: travel times against free flow,
 * the worst waits and where they happen, and how fast the simulation itself runs.
 *
 *   npm run sim:stats                 # the Showcase map
 *   npm run sim:stats -- --trips 120  # only the first 120 Trips
 */
import { nextConnector } from '../src/plugins/core/sim/junction';
import { simPlugins } from '../src/plugins/sim';
import { showcaseScenario } from '../src/scenarios/showcase';
import { Simulation, TICK_RATE } from '../src/sim/simulation';

const args = process.argv.slice(2);
const option = (name: string, fallback: number) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : Number(args[i + 1]);
};
const tripCount = option('trips', showcaseScenario.trips.length);
const seconds = option('seconds', 1800);

const scenario = { ...showcaseScenario, trips: showcaseScenario.trips.slice(0, tripCount) };
const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 8192 });
const { world } = simulation;
const { vehicles, network, travellers } = world;

const waitingByMovement = new Map<string, number>();
let maxWait = 0;
let peakVehicles = 0;
let stepMs = 0;
let ticks = 0;

for (; ticks < seconds * TICK_RATE; ticks++) {
  const start = performance.now();
  simulation.step();
  stepMs += performance.now() - start;
  peakVehicles = Math.max(peakVehicles, vehicles.aliveCount);
  for (let v = 0; v < vehicles.highWater; v++) {
    if (!vehicles.alive[v] || vehicles.waiting[v] === 0) continue;
    maxWait = Math.max(maxWait, vehicles.waiting[v]);
    const connector = nextConnector(world, v);
    if (connector === -1) continue;
    const segment = network.segments[connector];
    const key = `${network.roads[segment.road].id} -> ${network.roads[segment.toRoad].id} (${segment.turn})`;
    waitingByMovement.set(key, (waitingByMovement.get(key) ?? 0) + world.dt);
  }
  if (world.arrivals.length === travellers.count) break;
}

const tripIndex = new Map(travellers.trips.map((trip, i) => [trip.id, i]));
const travel = world.arrivals.map((arrival) => {
  const t = tripIndex.get(arrival.tripId)!;
  let freeFlow = 0;
  for (let step = 0; step < travellers.routeLength(t); step++) {
    const road = network.roads[travellers.routeRoad(t, step)];
    freeFlow += road.length / road.speedLimit;
  }
  return {
    time: arrival.arrivedAt - arrival.departAt,
    ratio: (arrival.arrivedAt - arrival.departAt) / freeFlow,
  };
});
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / Math.max(values.length, 1);
const round = (value: number) => Math.round(value * 10) / 10;

console.log(`Scenario ${scenario.id}: ${tripCount} trips, simulated ${round(world.time)} s`);
console.log(`Arrived ${world.arrivals.length}/${tripCount}, peak ${peakVehicles} vehicles on the map`);
console.log(
  `Travel time: mean ${round(mean(travel.map((t) => t.time)))} s, max ${round(Math.max(...travel.map((t) => t.time)))} s, ` +
    `mean ${round(mean(travel.map((t) => t.ratio)))}x free flow`,
);
console.log(`Longest single wait at a stop line: ${round(maxWait)} s`);
console.log('Most waiting, in vehicle-seconds:');
for (const [movement, total] of [...waitingByMovement].sort((a, b) => b[1] - a[1]).slice(0, 6)) {
  console.log(`  ${round(total).toString().padStart(7)}  ${movement}`);
}
console.log(`Simulation speed: ${round((stepMs / ticks) * 1000)} µs per tick on average (${ticks} ticks)`);
