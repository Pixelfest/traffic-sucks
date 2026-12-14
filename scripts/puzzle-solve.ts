/**
 * Plays the One-way crossing puzzle with every layout the Intersection panel offers and prints the
 * fastest: the time until all 100 cars have left the map. The best time is the puzzle's three stars.
 *
 *   npm run puzzle:solve
 *   npm run puzzle:solve -- --quick   # fewer turn lane lengths
 */
import { simPlugins } from '../src/plugins/sim';
import { crossingScenario } from '../src/scenarios/crossing';
import {
  applyInterventions,
  maxTurnLaneLength,
  type Intervention,
  type RoundaboutIntervention,
} from '../src/sim/interventions';
import { Network } from '../src/sim/network';
import { SimRegistry } from '../src/sim/plugin';
import { CYCLE_FACILITIES, RING_TYPES, validate, type RoundaboutLayout } from '../src/sim/roundabout';
import { Simulation, TICK_RATE } from '../src/sim/simulation';

const quick = process.argv.includes('--quick');
const registry = new SimRegistry();
for (const plugin of simPlugins) registry.register(plugin);
const roadType = (id: string) => registry.roadType(id);
const base = crossingScenario;
const LIMIT_SECONDS = 1200;

interface Result {
  name: string;
  time: number;
  arrived: number;
  /** Longest queue on each approach, metres back from the crossing. */
  queues: Record<string, number>;
  /** Most cars at once that could not enter the map for the queue. */
  offMap: number;
}

function play(name: string, interventions: Intervention[]): Result | undefined {
  const scenario = applyInterventions(base, interventions, roadType);
  try {
    new Network(scenario, roadType);
  } catch {
    return undefined; // does not fit
  }
  // The same capacity as the browser, so the times match what the player sees.
  const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 4096 });
  const { world } = simulation;
  const { network, vehicles, index } = world;
  const queues: Record<string, number> = { north: 0, west: 0 };
  let offMap = 0;
  const approaches = Object.keys(queues).map((id) => network.roads[network.roadIndex.get(id)!]);
  for (let tick = 0; tick < LIMIT_SECONDS * TICK_RATE; tick++) {
    simulation.step();
    if (world.arrivals.length === base.trips.length) break;
    if (tick % 10) continue;
    for (const road of approaches) {
      for (const segment of road.laneSegments) {
        // The queue: slow cars close behind each other, back from the end of the Road.
        let back = road.length;
        let length = 0;
        for (let v = index.front[segment]; v !== -1;) {
          const behind = vehicles.position[v];
          if (back - behind > 20 || vehicles.speed[v] > 2) break;
          length = road.length - behind;
          back = behind;
          let next = -1;
          for (let u = 0; u < vehicles.highWater; u++)
            if (vehicles.alive[u] && index.leader[u] === v && vehicles.segment[u] === segment) next = u;
          v = next;
        }
        queues[road.id] = Math.max(queues[road.id], length);
      }
    }
    // Cars due to leave but with no room at the start of their Road: the queue ran off the map.
    const due = base.trips.filter((trip) => trip.departAt <= world.time).length;
    offMap = Math.max(offMap, due - vehicles.aliveCount - world.arrivals.length);
  }
  const time = world.arrivals.reduce((latest, a) => Math.max(latest, a.arrivedAt), 0);
  return { name, time, arrived: world.arrivals.length, queues, offMap };
}

const results: Result[] = [];
const record = (result: Result | undefined) => {
  if (result) results.push(result);
};

record(play('crossing, no changes', []));

// Turn lanes: none, left, right or both on each approach, at a spread of lengths.
const layouts = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;
const lengthsFor = (road: string) => {
  const max = maxTurnLaneLength(base, road, roadType);
  const step = quick ? 20 : 5;
  const out: number[] = [];
  for (let l = 10; l < max; l += step) out.push(l);
  out.push(max);
  return out;
};
const lengths = { north: lengthsFor('north'), west: lengthsFor('west') };
for (const [nl, nr] of layouts)
  for (const [wl, wr] of layouts) {
    if (nl + nr + wl + wr === 0) continue;
    for (const ln of nl + nr ? lengths.north : [0])
      for (const lw of wl + wr ? lengths.west : [0]) {
        const list: Intervention[] = [];
        if (nl + nr) list.push({ type: 'turnLanes', road: 'north', left: nl, right: nr, length: ln });
        if (wl + wr) list.push({ type: 'turnLanes', road: 'west', left: wl, right: wr, length: lw });
        const name =
          `turn lanes north ${nl ? 'L' : ''}${nr ? 'R' : ''}${ln ? ` ${ln} m` : ' -'}, ` +
          `west ${wl ? 'L' : ''}${wr ? 'R' : ''}${lw ? ` ${lw} m` : ' -'}`;
        record(play(name, list));
      }
  }

// Roundabouts: every ring, cycle track and lane count the catalogue's rules allow.
for (const ring of RING_TYPES)
  for (const cycle of CYCLE_FACILITIES)
    for (const nIn of [1, 2])
      for (const wIn of [1, 2])
        for (const sOut of [1, 2])
          for (const eOut of [1, 2]) {
            const layout: RoundaboutLayout = {
              ring,
              cycle,
              arms: {
                N: { lanesIn: nIn, lanesOut: 0 },
                E: { lanesIn: 0, lanesOut: eOut },
                S: { lanesIn: 0, lanesOut: sOut },
                W: { lanesIn: wIn, lanesOut: 0 },
              },
            };
            if (validate(layout).some((p) => !p.warning)) continue;
            const roundabout: RoundaboutIntervention = {
              type: 'roundabout',
              node: 'x',
              ring,
              cycle,
              arms: {
                n: layout.arms.N!,
                e: layout.arms.E!,
                s: layout.arms.S!,
                w: layout.arms.W!,
              },
            };
            record(play(`roundabout R4-${ring}-${nIn}0.0${eOut}.0${sOut}.${wIn}0-${cycle}`, [roundabout]));
          }

const finished = results.filter((r) => r.arrived === base.trips.length).sort((a, b) => a.time - b.time);
const round = (v: number) => Math.round(v * 10) / 10;
const line = (r: Result) =>
  `${round(r.time).toString().padStart(7)} s  queue N ${Math.round(r.queues.north)} m, W ${Math.round(r.queues.west)} m, off map ${r.offMap}  ${r.name}`;
console.log(
  `${results.length} layouts played, ${finished.length} got all ${base.trips.length} cars across\n`,
);
console.log('Fastest:');
for (const r of finished.slice(0, 15)) console.log(line(r));
console.log('\nBest of each kind:');
for (const kind of [
  'crossing',
  'turn lanes',
  'roundabout R4-S',
  'roundabout R4-D',
  'roundabout R4-P',
  'roundabout R4-T',
]) {
  const best = finished.find((r) => r.name.startsWith(kind));
  if (best) console.log(line(best));
}
for (const r of results.filter((r) => r.arrived < base.trips.length))
  console.log(`DID NOT FINISH (${r.arrived}/${base.trips.length}): ${r.name}`);
