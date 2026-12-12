import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { crossroads, everyTurnLaneLayout } from '../scenarios/fixtures';
import { applyInterventions } from '../sim/interventions';
import { showcaseScenario } from '../scenarios/showcase';
import { Network } from '../sim/network';
import { SimRegistry } from '../sim/plugin';
import type { ScenarioData } from '../sim/scenario';
import { distanceToOutline, insideOutline, junctionOutline } from './junctions';

const registry = new SimRegistry().register(coreSimPlugin);
const networkOf = (scenario: ScenarioData) => new Network(scenario, (id) => registry.roadType(id));

/** Half a car's width: the body must stay on the paving, not just its centre line. */
const HALF_CAR = 0.9;

/** Whether a point lies on the paved width of any Road between its cut ends. */
function onRoad(network: Network, x: number, z: number): boolean {
  return network.roads.some((road) => {
    const along = (x - road.startX) * road.dirX + (z - road.startZ) * road.dirZ;
    const across = (x - road.startX) * road.rightX + (z - road.startZ) * road.rightZ;
    return (
      along >= -1e-6 && along <= road.length + 1e-6 && across >= 0 && across <= road.lanes * road.laneWidth
    );
  });
}

describe('junctionOutline', () => {
  for (const [name, network] of [
    ['showcase', networkOf(showcaseScenario)],
    ['two-lane crossroads', networkOf(crossroads([], undefined, 1, 2))],
  ] as const) {
    it(`keeps every Movement on the paving (${name})`, () => {
      const outside: string[] = [];
      for (const node of network.nodes) {
        if (node.radius === 0) continue;
        const outline = junctionOutline(network, node);
        for (const c of node.connectors) {
          // The car's width around each point lies on the Intersection or on the Road it joins.
          for (const [x, z] of network.segmentPoints(c)) {
            const clear =
              (insideOutline(outline, x, z) && distanceToOutline(outline, x, z) >= HALF_CAR) ||
              Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4).every((a) => {
                const px = x + Math.cos(a) * HALF_CAR;
                const pz = z + Math.sin(a) * HALF_CAR;
                return insideOutline(outline, px, pz) || onRoad(network, px, pz);
              });
            if (!clear) outside.push(`${node.id} ${c} (${x.toFixed(1)}, ${z.toFixed(1)})`);
          }
        }
      }
      expect(outside).toEqual([]);
    });
  }

  it('rounds the corners instead of drawing a circle', () => {
    const network = networkOf(crossroads([]));
    const node = network.nodes[network.nodeIndex.get('x')!];
    const outline = junctionOutline(network, node);
    const distances = outline.map(([x, z]) => Math.hypot(x - node.x, z - node.z));
    // Straight Road ends and kerbs with rounded corners between them: far from round.
    expect(Math.max(...distances)).toBeGreaterThan(Math.min(...distances) * 1.4);
    // Each corner is a curve of many points, not a sharp angle.
    expect(outline.length).toBeGreaterThan(4 * 8);
  });

  for (const [name, network] of [
    ['showcase', networkOf(showcaseScenario)],
    [
      'showcase with turn lanes',
      networkOf(applyInterventions(showcaseScenario, everyTurnLaneLayout, (id) => registry.roadType(id))),
    ],
  ] as const)
    it(`keeps the whole body of a turning car on the paving, rear wheels cutting the corner and all (${name})`, () => {
      // The biggest Personal vehicle, driven along every turn with its rear axle dragged behind.
      const { length, width, wheelbase } = { length: 4.7, width: 1.82, wheelbase: 2.8 };
      const overhang = (length - wheelbase) / 2;
      const outlines = network.nodes.filter((n) => n.radius > 0).map((n) => junctionOutline(network, n));
      const paved = (x: number, z: number) =>
        onRoad(network, x, z) || outlines.some((outline) => insideOutline(outline, x, z));
      const off: string[] = [];
      for (const c of network.segments) {
        if (c.kind !== 'connector' || c.turn === 'straight') continue;
        // From 12 m before the turn to 12 m after it.
        const turn = network.segmentPoints(c.index);
        const from = network.roads[c.road];
        const into = network.roads[c.toRoad];
        const [first, last] = [turn[0], turn[turn.length - 1]];
        const path: [number, number][] = [
          [first[0] - from.dirX * 12, first[1] - from.dirZ * 12],
          ...turn,
          [last[0] + into.dirX * 12, last[1] + into.dirZ * 12],
        ];
        const [sx, sz] = path[0];
        const [nx, nz] = path[1];
        const d = Math.hypot(nx - sx, nz - sz);
        let rear: [number, number] = [sx - ((nx - sx) / d) * wheelbase, sz - ((nz - sz) / d) * wheelbase];
        for (let i = 0; i < path.length - 1; i++) {
          const [ax, az] = path[i];
          const [bx, bz] = path[i + 1];
          const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.1);
          for (let k = 1; k <= steps; k++) {
            const fx = ax + ((bx - ax) * k) / steps;
            const fz = az + ((bz - az) * k) / steps;
            const dist = Math.hypot(fx - rear[0], fz - rear[1]);
            rear = [fx - ((fx - rear[0]) / dist) * wheelbase, fz - ((fz - rear[1]) / dist) * wheelbase];
            const hx = (fx - rear[0]) / wheelbase;
            const hz = (fz - rear[1]) / wheelbase;
            for (const [along, side] of [
              [wheelbase + overhang, 1],
              [wheelbase + overhang, -1],
              [-overhang, 1],
              [-overhang, -1],
            ]) {
              const x = rear[0] + hx * along - hz * side * (width / 2);
              const z = rear[1] + hz * along + hx * side * (width / 2);
              if (!paved(x, z))
                off.push(`${network.nodes[c.node].id} ${c.turn} (${x.toFixed(1)}, ${z.toFixed(1)})`);
            }
          }
        }
      }
      expect(off.slice(0, 6)).toEqual([]);
    });
});
