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
import { App, type SimStats } from './ui/App';

const VEHICLE_CAPACITY = 4096;

const hud = document.getElementById('hud')!;
const canvas = document.getElementById('scene') as HTMLCanvasElement;

let stats: SimStats = { time: 0, vehicles: 0, arrivals: 0 };
let fps = 0;
let error: string | undefined;
let cityRenderer: CityRenderer | undefined;
let worker: Worker | undefined;

function send(message: ToWorker): void {
  worker?.postMessage(message);
}

function draw(): void {
  render(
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
    />,
    hud,
  );
}

function start(): void {
  if (!crossOriginIsolated) {
    error = t('errors.notIsolated');
    return;
  }

  const buffer = new SharedArrayBuffer(snapshotByteLength(VEHICLE_CAPACITY));
  const snapshot = createSnapshotView(buffer, VEHICLE_CAPACITY);

  const registry = new SimRegistry();
  for (const plugin of simPlugins) registry.register(plugin);
  const network = new Network(showcaseScenario, (id) => registry.roadType(id));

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
  send({ type: 'init', scenario: showcaseScenario, buffer, capacity: VEHICLE_CAPACITY });
  cityRenderer.start();
}

start();
draw();
