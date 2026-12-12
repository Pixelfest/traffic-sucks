import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { crossroads } from '../scenarios/fixtures';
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
    // Corners pull in towards the centre; the Road ends reach out to the stop lines.
    expect(Math.min(...distances)).toBeLessThan(node.radius * 0.8);
    expect(Math.max(...distances)).toBeGreaterThan(node.radius);
  });
});
