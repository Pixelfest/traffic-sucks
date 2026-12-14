/**
 * Plays a puzzle with the layouts the Intersection panel offers at its crossing `x` and prints the
 * fastest: the time until all of the Rush hour's cars have left the map. The best time is the
 * puzzle's three stars.
 *
 *   npm run puzzle:solve                          # the One-way crossing
 *   npm run puzzle:solve -- --puzzle two-way      # the Two-way crossing
 *   npm run puzzle:solve -- --only roundabouts    # or: lanes
 *   npm run puzzle:solve -- --quick               # fewer turn lane lengths
 *
 * Roundabouts: every ring, cycle track and lane count the catalogue's rules allow. Turn lanes, with
 * up to two approaches: every layout at every length (5 m steps). With more approaches that is too
 * many, so: every layout at one length, then the best few refined one approach at a time.
 */
import { simPlugins } from '../src/plugins/sim';
import { CATALOGUE } from '../src/scenarios/catalogue';
import {
  applyInterventions,
  maxTurnLaneLength,
  type Intervention,
  type RoundaboutIntervention,
  type TurnLaneIntervention,
} from '../src/sim/interventions';
import { Network } from '../src/sim/network';
import { SimRegistry } from '../src/sim/plugin';
import {
  COMPASS,
  compassOf,
  CYCLE_FACILITIES,
  formatCode,
  RING_TYPES,
  validate,
  type Compass,
  type RoundaboutLayout,
} from '../src/sim/roundabout';
import { Simulation, TICK_RATE } from '../src/sim/simulation';

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? undefined : args[i + 1];
};
const quick = args.includes('--quick');
const only = option('only');
const entry = CATALOGUE.find((e) => e.id === (option('puzzle') ?? 'crossing'));
if (!entry) throw new Error(`No puzzle "${option('puzzle')}"`);
const base = entry.scenario;
const CENTRE = 'x';
const LIMIT_SECONDS = 1200;

const registry = new SimRegistry();
for (const plugin of simPlugins) registry.register(plugin);
const roadType = (id: string) => registry.roadType(id);

interface Result {
  name: string;
  time: number;
  arrived: number;
  /**
   * Most cars at once still waiting at the map edge after their departure time. Cars that depart
   * close together each enter the one lane from a standstill, so some wait there in every layout;
   * it is not the crossing's queue running off the map.
   */
  offMap: number;
}

const played = new Map<string, Result | undefined>();
function play(name: string, interventions: Intervention[]): Result | undefined {
  if (played.has(name)) return played.get(name);
  const scenario = applyInterventions(base, interventions, roadType);
  try {
    new Network(scenario, roadType);
  } catch {
    played.set(name, undefined);
    return undefined; // does not fit
  }
  // The same capacity as the browser, so the times match what the player sees.
  const simulation = new Simulation(scenario, { plugins: simPlugins, vehicleCapacity: 4096 });
  const { world } = simulation;
  const { vehicles } = world;
  let offMap = 0;
  for (let tick = 0; tick < LIMIT_SECONDS * TICK_RATE; tick++) {
    simulation.step();
    if (world.arrivals.length === base.trips.length) break;
    // Cars due to leave but with no room yet at the start of their Road.
    const due = base.trips.filter((trip) => trip.departAt <= world.time).length;
    offMap = Math.max(offMap, due - vehicles.aliveCount - world.arrivals.length);
  }
  const time = world.arrivals.reduce((latest, a) => Math.max(latest, a.arrivedAt), 0);
  const result = { name, time, arrived: world.arrivals.length, offMap };
  played.set(name, result);
  return result;
}
const score = (r: Result | undefined) => (r && r.arrived === base.trips.length ? r.time : Infinity);

play('crossing, no changes', []);

// ---------------------------------------------------------------- turn lanes

const network = new Network(base, roadType);
const centre = network.nodes[network.nodeIndex.get(CENTRE)!];
const approaches = centre.incoming.map((r) => network.roads[r].id);
const LAYOUTS = [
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
const lengths = new Map(approaches.map((road) => [road, lengthsFor(road)]));

/** Per approach: its layout index into LAYOUTS and its length. */
type Choice = { layout: number; length: number }[];
function playLanes(choice: Choice): Result | undefined {
  const list: TurnLaneIntervention[] = [];
  const parts: string[] = [];
  choice.forEach(({ layout, length }, k) => {
    const [left, right] = LAYOUTS[layout];
    if (left + right) list.push({ type: 'turnLanes', road: approaches[k], left, right, length });
    parts.push(
      `${approaches[k]} ${left + right ? `${left ? 'L' : ''}${right ? 'R' : ''} ${length} m` : '-'}`,
    );
  });
  if (list.length === 0) return undefined;
  return play(`turn lanes ${parts.join(', ')}`, list);
}

function* every(count: number, options: number[][]): Generator<number[]> {
  if (count === 0) {
    yield [];
    return;
  }
  for (const rest of every(count - 1, options.slice(1))) for (const o of options[0]) yield [o, ...rest];
}

if (only !== 'roundabouts') {
  const layoutsPerApproach = approaches.map(() => [0, 1, 2, 3]);
  if (approaches.length <= 2) {
    for (const layouts of every(approaches.length, layoutsPerApproach)) {
      const lengthOptions = layouts.map((l, k) => (l === 0 ? [0] : lengths.get(approaches[k])!));
      for (const ls of every(approaches.length, lengthOptions))
        playLanes(layouts.map((layout, k) => ({ layout, length: ls[k] })));
    }
  } else {
    const START = 40;
    const coarse: { choice: Choice; time: number }[] = [];
    for (const layouts of every(approaches.length, layoutsPerApproach)) {
      const choice = layouts.map((layout, k) => ({
        layout,
        length: layout === 0 ? 0 : Math.min(START, lengths.get(approaches[k])!.at(-1)!),
      }));
      coarse.push({ choice, time: score(playLanes(choice)) });
    }
    coarse.sort((a, b) => a.time - b.time);
    // Refine the best few: one approach's length at a time, while it gets better.
    for (const start of coarse.slice(0, quick ? 3 : 8)) {
      const choice = start.choice.map((c) => ({ ...c }));
      let best = start.time;
      for (let pass = 0; pass < 3; pass++) {
        let improved = false;
        choice.forEach((c, k) => {
          if (c.layout === 0) return;
          for (const length of lengths.get(approaches[k])!) {
            const time = score(playLanes(choice.map((o, j) => (j === k ? { ...o, length } : o))));
            if (time < best) {
              best = time;
              c.length = length;
              improved = true;
            }
          }
        });
        if (!improved) break;
      }
    }
  }
}

// ---------------------------------------------------------------- roundabouts

if (only !== 'lanes') {
  // Each arm by compass point: its far node, and whether its street runs in and out.
  const arms = new Map<Compass, { far: string; into: boolean; out: boolean }>();
  const armOf = (far: number) => {
    const node = network.nodes[far];
    const length = Math.hypot(node.x - centre.x, node.z - centre.z);
    const compass = compassOf((node.x - centre.x) / length, (node.z - centre.z) / length);
    if (!arms.has(compass)) arms.set(compass, { far: node.id, into: false, out: false });
    return arms.get(compass)!;
  };
  for (const r of centre.incoming) armOf(network.roads[r].from).into = true;
  for (const r of centre.outgoing) armOf(network.roads[r].to).out = true;
  const present = COMPASS.filter((c) => arms.has(c));
  const laneOptions = present.flatMap((c) => [
    arms.get(c)!.into ? [1, 2] : [0],
    arms.get(c)!.out ? [1, 2] : [0],
  ]);
  for (const ring of RING_TYPES)
    for (const cycle of CYCLE_FACILITIES)
      for (const lanes of every(laneOptions.length, laneOptions)) {
        const layout: RoundaboutLayout = { ring, cycle, arms: {} };
        present.forEach((c, k) => {
          layout.arms[c] = { lanesIn: lanes[2 * k], lanesOut: lanes[2 * k + 1] };
        });
        if (validate(layout).some((p) => !p.warning)) continue;
        const roundabout: RoundaboutIntervention = {
          type: 'roundabout',
          node: CENTRE,
          ring,
          cycle,
          arms: Object.fromEntries(present.map((c) => [arms.get(c)!.far, layout.arms[c]!])),
        };
        play(`roundabout ${formatCode(layout)}`, [roundabout]);
      }
}

// ---------------------------------------------------------------- report

const results = [...played.values()].filter((r): r is Result => r !== undefined);
const finished = results.filter((r) => r.arrived === base.trips.length).sort((a, b) => a.time - b.time);
const round = (v: number) => Math.round(v * 10) / 10;
const line = (r: Result) =>
  `${round(r.time).toString().padStart(7)} s  waiting at the map edge ${r.offMap}  ${r.name}`;
console.log(
  `Puzzle ${entry.id}: ${results.length} layouts played, ${finished.length} got all ${base.trips.length} cars across\n`,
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
