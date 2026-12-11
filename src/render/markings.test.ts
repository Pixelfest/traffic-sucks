import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { crossroads } from '../scenarios/fixtures';
import { showcaseScenario } from '../scenarios/showcase';
import { Network } from '../sim/network';
import { SimRegistry } from '../sim/plugin';
import { roadMarkings, SHARK_TOOTH_TIP } from './markings';

function network(control?: Parameters<typeof crossroads>[1]) {
  const registry = new SimRegistry().register(coreSimPlugin);
  return new Network(crossroads([], control), (id) => registry.roadType(id));
}

describe('roadMarkings', () => {
  it('puts no shark teeth on an unmarked Intersection', () => {
    expect(roadMarkings(network()).teeth).toHaveLength(0);
  });

  it('puts shark teeth only across the Lanes that give way, pointing at the approaching driver', () => {
    const net = network({ type: 'priority', major: ['west.ab', 'east.ab'] });
    const { teeth } = roadMarkings(net);
    const minor = ['north.ab', 'south.ab'].map((id) => net.roads[net.roadIndex.get(id)!]);
    // One residential Lane of 3 m holds four teeth; two minor approaches.
    expect(teeth).toHaveLength(8);

    for (const matrix of teeth) {
      const position = new Vector3().setFromMatrixPosition(matrix);
      const tip = SHARK_TOOTH_TIP.clone().applyMatrix4(matrix);
      const road = minor.find((r) => {
        const along = (position.x - r.startX) * r.dirX + (position.z - r.startZ) * r.dirZ;
        const across = (position.x - r.startX) * r.rightX + (position.z - r.startZ) * r.rightZ;
        return along > r.length - 2 && along <= r.length && across > 0 && across < r.lanes * r.laneWidth;
      });
      // Every tooth lies in a minor approach's Lanes, just before its stop line...
      expect(road).toBeDefined();
      // ...and its tip points upstream, against the driving direction.
      const pointing = (tip.x - position.x) * road!.dirX + (tip.z - position.z) * road!.dirZ;
      expect(pointing).toBeLessThan(0);
    }
  });

  it('draws lane dashes only between Lanes of one direction', () => {
    expect(roadMarkings(network()).dashes).toHaveLength(0);
    const registry = new SimRegistry().register(coreSimPlugin);
    const showcase = new Network(showcaseScenario, (id) => registry.roadType(id));
    expect(roadMarkings(showcase).dashes.length).toBeGreaterThan(0);
    for (const matrix of roadMarkings(showcase).dashes) {
      const p = new Vector3().setFromMatrixPosition(matrix);
      const road = showcase.roads.find((r) => {
        const across = (p.x - r.startX) * r.rightX + (p.z - r.startZ) * r.rightZ;
        const along = (p.x - r.startX) * r.dirX + (p.z - r.startZ) * r.dirZ;
        return r.lanes > 1 && along >= 0 && along <= r.length && Math.abs(across - r.laneWidth) < 1e-6;
      });
      expect(road).toBeDefined();
    }
  });
});
