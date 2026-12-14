import { render } from 'preact';
import { t } from './i18n';
import { renderPlugins } from './plugins/render';
import { simPlugins } from './plugins/sim';
import { CityRenderer } from './render/renderer';
import { CATALOGUE } from './scenarios/catalogue';
import { Network } from './sim/network';
import { SimRegistry } from './sim/plugin';
import type { FromWorker, ToWorker } from './sim/protocol';
import { createSnapshotView, snapshotByteLength } from './sim/snapshot';
import {
  applyInterventions,
  maxTurnLaneLength,
  type RoundaboutIntervention,
  type TurnLaneIntervention,
} from './sim/interventions';
import { compassOf, parseCode } from './sim/roundabout';
import type { ScenarioData } from './sim/scenario';
import { App, type SimStats } from './ui/App';
import { GoalPanel, type TestState } from './ui/GoalPanel';
import { APPROACH_COLOURS, type Approach, IntersectionPanel } from './ui/IntersectionPanel';
import { defaultRoundabout, type RoundaboutArm } from './ui/RoundaboutOptions';
import { palette } from './render/palette';

const VEHICLE_CAPACITY = 4096;
/** The swatch of a roundabout arm that only leads away, as on a one-way street. */
const EXIT_ARM_COLOUR = 0x9a968c;

const hud = document.getElementById('hud')!;
const canvas = document.getElementById('scene') as HTMLCanvasElement;

let stats: SimStats = { time: 0, vehicles: 0, arrivals: 0 };
let fps = 0;
let error: string | undefined;
let cityRenderer: CityRenderer | undefined;
let worker: Worker | undefined;
/** When the last car of this Attempt arrived, once all have. */
let finishedAt: number | undefined;
/**
 * A puzzle test plays the Rush hour from the start at TEST_SPEED, with the crossing locked, and
 * ends when every car is through or at TEST_LIMIT: at most ten seconds of real time.
 */
const TEST_SPEED = 60;
const TEST_LIMIT = 600;
let test: TestState = 'off';
let timedOut = false;
/** The speed the player chose for free play, restored after a test; 0 when paused. */
let playScale = 1;
/** Counts Attempts, so a message the worker sent about an earlier one is ignored. */
let attempt = 0;

const params = new URLSearchParams(location.search);
/** The map to play: ?scenario=<catalogue id>, else the first in the catalogue. */
const entry = CATALOGUE.find((e) => e.id === params.get('scenario')) ?? CATALOGUE[0];

const registry = new SimRegistry();
for (const plugin of simPlugins) registry.register(plugin);
const roadType = (id: string) => registry.roadType(id);
/** The Scenario as authored; Interventions are applied on top of it for each Attempt. */
const baseScenario: ScenarioData = entry.scenario;
const baseNetwork = new Network(baseScenario, roadType);
/** The player's turn lanes, by the Road they are on. */
const turnLanes = new Map<string, TurnLaneIntervention>();
/** The player's roundabouts, by node: as built, and as being set up in the panel (maybe not valid yet). */
const roundabouts = new Map<string, RoundaboutIntervention>();
const roundaboutDrafts = new Map<string, RoundaboutIntervention>();
/** The selected Intersection's node id, if any, its approaches, and its arms as a roundabout. */
let selected: string | undefined;
let approaches: Approach[] = [];
let roundaboutArms: RoundaboutArm[] | string = [];
/** Why the roundabout last chosen was not built, as a translation key. */
let roundaboutNotice: string | undefined;

function send(message: ToWorker): void {
  // A new Attempt starts: the last one's result no longer counts.
  if (message.type === 'restart' || message.type === 'setScenario') {
    message.attempt = ++attempt;
    finishedAt = undefined;
    timedOut = false;
    if (test === 'done') test = 'off';
  }
  worker?.postMessage(message);
}

function setTimeScale(timeScale: number): void {
  cityRenderer?.setTimeScale(timeScale);
  send({ type: 'setTimeScale', timeScale });
}

function startTest(): void {
  send({ type: 'restart' });
  test = 'running';
  setTimeScale(TEST_SPEED);
  draw();
}

/** Ends a test: stopped by the player (the Rush hour starts again for free play) or over by itself. */
function endTest(stopped: boolean): void {
  if (stopped) {
    test = 'off';
    send({ type: 'restart' });
  } else test = 'done';
  setTimeScale(playScale);
  draw();
}

function draw(): void {
  const node = selected === undefined ? undefined : baseNetwork.nodes[baseNetwork.nodeIndex.get(selected)!];
  render(
    <>
      <App
        stats={stats}
        fps={fps}
        error={error}
        mapId={entry.id}
        maps={CATALOGUE.map((e) => e.id)}
        onMap={(id) => {
          location.search = `?scenario=${encodeURIComponent(id)}`;
        }}
        locked={test === 'running'}
        onTimeScale={(timeScale) => {
          playScale = timeScale;
          if (test !== 'running') setTimeScale(timeScale);
        }}
        onRestart={() => send({ type: 'restart' })}
        onTurn={(direction) => cityRenderer?.turn(direction)}
      />
      {entry.goal && !error && (
        <GoalPanel
          id={entry.id}
          goal={entry.goal}
          cars={baseScenario.trips.length}
          arrivals={stats.arrivals}
          finishedAt={finishedAt}
          test={test}
          testLimit={TEST_LIMIT}
          timedOut={timedOut}
          onStartTest={startTest}
          onStopTest={() => endTest(true)}
        />
      )}
      {node && (
        <IntersectionPanel
          name={node.id}
          approaches={approaches}
          turnLanes={turnLanes}
          locked={test === 'running'}
          onChange={(road, left, right, length) => {
            if (left + right === 0) turnLanes.delete(road);
            else turnLanes.set(road, { type: 'turnLanes', road, left, right, length });
            applyLayout();
          }}
          roundaboutArms={roundaboutArms}
          roundabout={roundaboutDrafts.get(node.id)}
          roundaboutNotice={roundaboutNotice}
          onRoundabout={(value, valid) => {
            roundaboutNotice = undefined;
            if (!value) {
              roundaboutDrafts.delete(node.id);
              roundabouts.delete(node.id);
              applyLayout();
              return;
            }
            roundaboutDrafts.set(node.id, value);
            // Only a layout the catalogue allows, and that fits, is built; until then the last good one stays.
            if (!valid) return draw();
            const before = roundabouts.get(node.id);
            roundabouts.set(node.id, value);
            if (applyLayout()) return;
            roundaboutNotice = 'roundabout.tooBig';
            if (before) roundabouts.set(node.id, before);
            else {
              // A first roundabout too big for its place: start with the single-lane ring, which fits.
              const fallback = singleLane(value);
              roundabouts.set(node.id, fallback);
              roundaboutDrafts.set(node.id, fallback);
            }
            applyLayout();
          }}
          onClose={() => select(undefined)}
        />
      )}
    </>,
    hud,
  );
}

/**
 * The approaches of an Intersection, from the authored network, clockwise from north, each with
 * its own colour on the ring and in the panel.
 */
function approachesOf(nodeIndex: number): Approach[] {
  const node = baseNetwork.nodes[nodeIndex];
  return (
    node.incoming
      .map((r) => {
        const road = baseNetwork.roads[r];
        const far = baseNetwork.nodes[road.from];
        const length = Math.hypot(far.x - node.x, far.z - node.z);
        return { road, dirX: (far.x - node.x) / length, dirZ: (far.z - node.z) / length };
      })
      // Clockwise from north, which is -z on the map.
      .sort((a, b) => bearing(a.dirX, a.dirZ) - bearing(b.dirX, b.dirZ))
      .map(({ road, dirX, dirZ }, k) => {
        const colour = APPROACH_COLOURS[k % APPROACH_COLOURS.length];
        return {
          road: road.id,
          colour,
          hex: palette.approach[colour],
          dirX,
          dirZ,
          lanes: road.lanes,
          maxLength: maxTurnLaneLength(baseScenario, road.id, roadType),
        };
      })
  );
}

/**
 * The arms an Intersection would have as a roundabout, each with its approach's colour; or the
 * translation key of why it cannot be one.
 */
function roundaboutArmsOf(nodeIndex: number, colours: Approach[]): RoundaboutArm[] | string {
  const node = baseNetwork.nodes[nodeIndex];
  // Per far node: the street's Lanes towards the Intersection and away from it; 0 for none.
  const ways = new Map<number, { into: number; out: number }>();
  for (const r of node.incoming) {
    const far = baseNetwork.roads[r].from;
    ways.set(far, { ...(ways.get(far) ?? { into: 0, out: 0 }), into: baseNetwork.roads[r].lanes });
  }
  for (const r of node.outgoing) {
    const far = baseNetwork.roads[r].to;
    ways.set(far, { ...(ways.get(far) ?? { into: 0, out: 0 }), out: baseNetwork.roads[r].lanes });
  }
  if (ways.size < 3 || ways.size > 4) return 'roundabout.blocked.arms';
  const arms = [...ways.entries()].map(([far, lanes]): RoundaboutArm => {
    const farNode = baseNetwork.nodes[far];
    const length = Math.hypot(farNode.x - node.x, farNode.z - node.z);
    // An exit-only arm, on a one-way street away from here, has no approach colour: it is grey.
    const approach = colours.find((a) => baseNetwork.roads[baseNetwork.roadIndex.get(a.road)!].from === far);
    return {
      far: farNode.id,
      compass: compassOf((farNode.x - node.x) / length, (farNode.z - node.z) / length),
      colour: approach?.colour ?? 'exit',
      hex: approach?.hex ?? EXIT_ARM_COLOUR,
      // A roundabout's arms have one or two lanes each way, or none the wrong way up a one-way street.
      streetIn: Math.min(2, lanes.into),
      streetOut: Math.min(2, lanes.out),
    };
  });
  if (new Set(arms.map((a) => a.compass)).size !== arms.length) return 'roundabout.blocked.compass';
  const order = ['N', 'E', 'S', 'W'];
  arms.sort((a, b) => order.indexOf(a.compass) - order.indexOf(b.compass));
  if (!fits(singleLane(defaultRoundabout(node.id, arms)))) return 'roundabout.blocked.tooClose';
  return arms;
}

/** The same roundabout as a single-lane ring: one lane each way on every arm, the cycle track kept. */
function singleLane(value: RoundaboutIntervention): RoundaboutIntervention {
  const arms = Object.fromEntries(
    Object.entries(value.arms).map(([far, a]) => [
      far,
      { lanesIn: Math.min(1, a.lanesIn), lanesOut: Math.min(1, a.lanesOut) },
    ]),
  );
  return { ...value, ring: 'S', cycle: value.cycle, arms };
}

/** Whether a roundabout fits between its neighbours, with everything else the player built. */
function fits(value: RoundaboutIntervention): boolean {
  const others = [...roundabouts.values()].filter((r) => r.node !== value.node);
  try {
    new Network(
      applyInterventions(baseScenario, [...others, value, ...turnLanes.values()], roadType),
      roadType,
    );
    return true;
  } catch {
    return false;
  }
}

function bearing(dirX: number, dirZ: number): number {
  return (Math.atan2(dirX, -dirZ) + Math.PI * 2) % (Math.PI * 2);
}

/**
 * Builds the network with the player's Interventions and starts a new Attempt on it. False, with
 * nothing changed, when they do not fit together.
 */
function applyLayout(): boolean {
  const scenario = applyInterventions(
    baseScenario,
    [...roundabouts.values(), ...turnLanes.values()],
    roadType,
  );
  let network: Network;
  try {
    network = new Network(scenario, roadType);
  } catch (problem) {
    console.warn(problem);
    return false;
  }
  cityRenderer?.setNetwork(network);
  cityRenderer?.selectById(
    selected,
    approaches.map(({ dirX, dirZ, hex }) => ({ dirX, dirZ, colour: hex })),
  );
  send({ type: 'setScenario', scenario });
  draw();
  return true;
}

function select(nodeId: string | undefined): void {
  selected = nodeId;
  approaches = nodeId === undefined ? [] : approachesOf(baseNetwork.nodeIndex.get(nodeId)!);
  roundaboutArms =
    nodeId === undefined ? [] : roundaboutArmsOf(baseNetwork.nodeIndex.get(nodeId)!, approaches);
  cityRenderer?.selectById(
    nodeId,
    approaches.map(({ dirX, dirZ, hex }) => ({ dirX, dirZ, colour: hex })),
  );
  draw();
}

function start(): void {
  if (!crossOriginIsolated) {
    error = t('errors.notIsolated');
    return;
  }

  const buffer = new SharedArrayBuffer(snapshotByteLength(VEHICLE_CAPACITY));
  const snapshot = createSnapshotView(buffer, VEHICLE_CAPACITY);

  const network = baseNetwork;

  cityRenderer = new CityRenderer({
    canvas,
    network,
    seed: baseScenario.seed,
    plugins: renderPlugins,
    vehicleTypeIds: registry.vehicleTypes.map((type) => type.id),
    snapshot,
    onFrameStats: (value) => {
      fps = value;
      draw();
    },
  });

  // Debug view: ?focus=<node id>&zoom=<level> starts the camera at an Intersection.
  const focus = network.nodes[network.nodeIndex.get(params.get('focus') ?? entry.focus?.node ?? '') ?? -1];
  if (focus) cityRenderer.focus(focus.x, focus.z, Number(params.get('zoom') ?? entry.focus?.zoom ?? 3));
  // Debug: ?turns=<road>:<L|R|LR>:<metres>,... applies turn lanes; ?select=<node id> opens its panel.
  for (const entry of (params.get('turns') ?? '').split(',').filter(Boolean)) {
    const [road, sides, metres] = entry.split(':');
    const left = sides.includes('L') ? 1 : 0;
    const right = sides.includes('R') ? 1 : 0;
    if (baseNetwork.roadIndex.has(road) && left + right > 0)
      turnLanes.set(road, { type: 'turnLanes', road, left, right, length: Number(metres) || 30 });
  }

  // Debug: ?roundabout=<node id>:<catalogue code>,... builds roundabouts (docs/roundabouts).
  for (const entry of (params.get('roundabout') ?? '').split(',').filter(Boolean)) {
    const [nodeId, code] = entry.split(':');
    const index = baseNetwork.nodeIndex.get(nodeId);
    if (index === undefined) continue;
    const arms = roundaboutArmsOf(index, approachesOf(index));
    if (typeof arms === 'string') continue;
    try {
      const layout = parseCode(code);
      const value: RoundaboutIntervention = {
        type: 'roundabout',
        node: nodeId,
        ring: layout.ring,
        cycle: layout.cycle,
        arms: Object.fromEntries(
          arms.map((a) => [a.far, layout.arms[a.compass] ?? { lanesIn: 1, lanesOut: 1 }]),
        ),
      };
      roundabouts.set(nodeId, value);
      roundaboutDrafts.set(nodeId, value);
    } catch (problem) {
      console.warn(problem);
    }
  }

  // A tap (not a drag or a pinch) on an Intersection selects it; a tap elsewhere clears it.
  let down: { x: number; y: number; at: number } | undefined;
  let pointers = 0;
  canvas.addEventListener('pointerdown', (event) => {
    pointers++;
    down = pointers === 1 ? { x: event.clientX, y: event.clientY, at: event.timeStamp } : undefined;
  });
  const lift = (event: PointerEvent) => {
    pointers = Math.max(0, pointers - 1);
    if (!down || event.type === 'pointercancel') return;
    const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    if (moved < 8 && event.timeStamp - down.at < 500) {
      const index = cityRenderer!.pickIntersection(event.clientX, event.clientY);
      select(index === -1 ? undefined : cityRenderer!.nodeId(index));
    }
    down = undefined;
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  worker = new Worker(new URL('./sim/worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (event: MessageEvent<FromWorker>) => {
    const message = event.data;
    if ((message.type === 'stats' || message.type === 'finished') && message.attempt !== attempt) return;
    if (message.type === 'stats') {
      stats = { time: message.time, vehicles: message.vehicles, arrivals: message.arrivals };
      if (test === 'running' && finishedAt === undefined && message.time >= TEST_LIMIT) {
        timedOut = true;
        endTest(false);
      }
    } else if (message.type === 'finished') {
      finishedAt = message.time;
      if (test === 'running') endTest(false);
      else draw();
    } else if (message.type === 'error') {
      error = t('errors.simulation', { message: message.message });
      cityRenderer?.stop();
      draw();
    }
  };
  send({ type: 'init', scenario: baseScenario, buffer, capacity: VEHICLE_CAPACITY });
  cityRenderer.start();
  if (turnLanes.size > 0 || roundabouts.size > 0) applyLayout();
  const preselect = params.get('select');
  if (preselect && baseNetwork.nodeIndex.has(preselect)) select(preselect);
}

start();
draw();
