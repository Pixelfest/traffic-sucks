import { render } from 'preact';
import { t } from './i18n';
import { renderPlugins } from './plugins/render';
import { simPlugins } from './plugins/sim';
import { CityRenderer } from './render/renderer';
import { showcaseScenario } from './scenarios/showcase';
import { Network } from './sim/network';
import { SimRegistry } from './sim/plugin';
import type { FromWorker, ToWorker } from './sim/protocol';
import { createSnapshotView, snapshotByteLength } from './sim/snapshot';
import { applyInterventions, maxTurnLaneLength, type TurnLaneIntervention } from './sim/interventions';
import type { ScenarioData } from './sim/scenario';
import { App, type SimStats } from './ui/App';
import { type Approach, IntersectionPanel } from './ui/IntersectionPanel';

const VEHICLE_CAPACITY = 4096;

const hud = document.getElementById('hud')!;
const canvas = document.getElementById('scene') as HTMLCanvasElement;

let stats: SimStats = { time: 0, vehicles: 0, arrivals: 0 };
let fps = 0;
let error: string | undefined;
let cityRenderer: CityRenderer | undefined;
let worker: Worker | undefined;

const registry = new SimRegistry();
for (const plugin of simPlugins) registry.register(plugin);
const roadType = (id: string) => registry.roadType(id);
/** The Scenario as authored; Interventions are applied on top of it for each Attempt. */
const baseScenario: ScenarioData = showcaseScenario;
const baseNetwork = new Network(baseScenario, roadType);
/** The player's turn lanes, by the Road they are on. */
const turnLanes = new Map<string, TurnLaneIntervention>();
/** The selected Intersection's node id, if any. */
let selected: string | undefined;

function send(message: ToWorker): void {
  worker?.postMessage(message);
}

function draw(): void {
  const node = selected === undefined ? undefined : baseNetwork.nodes[baseNetwork.nodeIndex.get(selected)!];
  render(
    <>
      <App
        stats={stats}
        fps={fps}
        error={error}
        onTimeScale={(timeScale) => {
          cityRenderer?.setTimeScale(timeScale);
          send({ type: 'setTimeScale', timeScale });
        }}
        onRestart={() => send({ type: 'restart' })}
        onTurn={(direction) => cityRenderer?.turn(direction)}
      />
      {node && (
        <IntersectionPanel
          name={node.id}
          approaches={approachesOf(node.index)}
          turnLanes={turnLanes}
          onChange={(road, left, right, length) => {
            if (left + right === 0) turnLanes.delete(road);
            else turnLanes.set(road, { type: 'turnLanes', road, left, right, length });
            applyLayout();
          }}
          onClose={() => select(undefined)}
        />
      )}
    </>,
    hud,
  );
}

/** The approaches of an Intersection, from the authored network, for the panel. */
function approachesOf(nodeIndex: number): Approach[] {
  const node = baseNetwork.nodes[nodeIndex];
  return node.incoming.map((r) => {
    const road = baseNetwork.roads[r];
    const far = baseNetwork.nodes[road.from];
    const dx = far.x - node.x;
    const dz = far.z - node.z;
    // North is -z on the map.
    const from: Approach['from'] =
      Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'east' : 'west') : dz < 0 ? 'north' : 'south';
    return { road: road.id, from, lanes: road.lanes, maxLength: maxTurnLaneLength(baseScenario, road.id) };
  });
}

/** Builds the network with the player's Interventions and starts a new Attempt on it. */
function applyLayout(): void {
  const scenario = applyInterventions(baseScenario, [...turnLanes.values()], roadType);
  const network = new Network(scenario, roadType);
  cityRenderer?.setNetwork(network);
  cityRenderer?.select(selected === undefined ? -1 : (network.nodeIndex.get(selected) ?? -1));
  send({ type: 'setScenario', scenario });
  draw();
}

function select(nodeId: string | undefined): void {
  selected = nodeId;
  cityRenderer?.selectById(nodeId);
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
    seed: showcaseScenario.seed,
    plugins: renderPlugins,
    vehicleTypeIds: registry.vehicleTypes.map((type) => type.id),
    snapshot,
    onFrameStats: (value) => {
      fps = value;
      draw();
    },
  });

  // Debug view: ?focus=<node id>&zoom=<level> starts the camera at an Intersection.
  const params = new URLSearchParams(location.search);
  const focus = network.nodes[network.nodeIndex.get(params.get('focus') ?? '') ?? -1];
  if (focus) cityRenderer.focus(focus.x, focus.z, Number(params.get('zoom') ?? 3));
  // Debug: ?turns=<road>:<L|R|LR>:<metres>,... applies turn lanes; ?select=<node id> opens its panel.
  for (const entry of (params.get('turns') ?? '').split(',').filter(Boolean)) {
    const [road, sides, metres] = entry.split(':');
    const left = sides.includes('L') ? 1 : 0;
    const right = sides.includes('R') ? 1 : 0;
    if (baseNetwork.roadIndex.has(road) && left + right > 0)
      turnLanes.set(road, { type: 'turnLanes', road, left, right, length: Number(metres) || 30 });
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
    if (message.type === 'stats') {
      stats = { time: message.time, vehicles: message.vehicles, arrivals: message.arrivals };
    } else if (message.type === 'error') {
      error = t('errors.simulation', { message: message.message });
      cityRenderer?.stop();
      draw();
    }
  };
  send({ type: 'init', scenario: baseScenario, buffer, capacity: VEHICLE_CAPACITY });
  cityRenderer.start();
  if (turnLanes.size > 0) applyLayout();
  const preselect = params.get('select');
  if (preselect && baseNetwork.nodeIndex.has(preselect)) select(preselect);
}

start();
draw();
