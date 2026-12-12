import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { showcaseScenario } from '../scenarios/showcase';
import { everyTurnLaneLayout } from '../scenarios/fixtures';
import { applyInterventions } from '../sim/interventions';
import { Network } from '../sim/network';
import { SimRegistry } from '../sim/plugin';
import { corners, overlaps, planHouses } from './houses';

const registry = new SimRegistry().register(coreSimPlugin);
const roadType = (id: string) => registry.roadType(id);
const network = new Network(showcaseScenario, roadType);
const widened = new Network(applyInterventions(showcaseScenario, everyTurnLaneLayout, roadType), roadType);

/** Distance from a point to a Road's paved band. */
function distanceToPaving(network: Network, x: number, z: number): number {
  let best = Infinity;
  for (const road of network.roads) {
    const width = road.lanes * road.laneWidth;
    const along = Math.max(
      0,
      Math.min(road.length, (x - road.startX) * road.dirX + (z - road.startZ) * road.dirZ),
    );
    const across = Math.max(
      0,
      Math.min(width, (x - road.startX) * road.rightX + (z - road.startZ) * road.rightZ),
    );
    const px = road.startX + road.dirX * along + road.rightX * across;
    const pz = road.startZ + road.dirZ * along + road.rightZ * across;
    best = Math.min(best, Math.hypot(x - px, z - pz));
  }
  for (const node of network.nodes)
    best = Math.min(best, Math.hypot(x - node.x, z - node.z) - node.radius * 1.3);
  return best;
}

const plan = planHouses(
  network,
  showcaseScenario.seed,
  (x, z, margin) => distanceToPaving(network, x, z) > margin,
);

describe('planHouses', () => {
  it('lines the residential streets with houses', () => {
    expect(plan.footprints.length).toBeGreaterThan(20);
    expect(plan.instances.box.length).toBeGreaterThan(plan.footprints.length);
  });

  it('keeps every house off the roads and Intersections', () => {
    for (const footprint of plan.footprints) {
      for (const [x, z] of corners(footprint, 0))
        expect(distanceToPaving(network, x, z)).toBeGreaterThan(0.5);
    }
  });

  it('keeps every house off the roads with turn lanes too', () => {
    const moved = planHouses(
      widened,
      showcaseScenario.seed,
      (x, z, margin) => distanceToPaving(widened, x, z) > margin,
    );
    expect(moved.footprints.length).toBeGreaterThan(20);
    for (const footprint of moved.footprints) {
      for (const [x, z] of corners(footprint, 0))
        expect(distanceToPaving(widened, x, z)).toBeGreaterThan(0.5);
    }
  });

  it('never overlaps two houses', () => {
    const { footprints } = plan;
    for (let i = 0; i < footprints.length; i++) {
      for (let j = i + 1; j < footprints.length; j++)
        expect(overlaps(footprints[i], footprints[j], 0)).toBe(false);
    }
  });

  it('gives each street one style, with several styles across the map', () => {
    expect(new Set(plan.styles.values()).size).toBeGreaterThanOrEqual(3);
  });

  it('builds the same city from the same Seed', () => {
    const again = planHouses(
      network,
      showcaseScenario.seed,
      (x, z, margin) => distanceToPaving(network, x, z) > margin,
    );
    expect(again.footprints).toEqual(plan.footprints);
    expect(again.instances.box.map((i) => i.matrix.elements)).toEqual(
      plan.instances.box.map((i) => i.matrix.elements),
    );
  });
});
