import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { crossroads, everyTurnLaneLayout, roundaboutScenario } from '../scenarios/fixtures';
import { showcaseScenario } from '../scenarios/showcase';
import { Network, TAPER_LENGTH } from '../sim/network';
import { SimRegistry } from '../sim/plugin';
import { applyInterventions, turnLaneRoadId } from '../sim/interventions';
import { laneArrows, LEFT_TURN_APPROACH, roadMarkings, SHARK_TOOTH_TIP } from './markings';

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

describe('centre lines', () => {
  const registry = new SimRegistry().register(coreSimPlugin);
  const showcase = new Network(showcaseScenario, (id) => registry.roadType(id));
  const { centre } = roadMarkings(showcase);
  const onLine = (road: (typeof showcase.roads)[number], m: (typeof centre)[number]) => {
    const p = new Vector3().setFromMatrixPosition(m);
    const along = (p.x - road.startX) * road.dirX + (p.z - road.startZ) * road.dirZ;
    const across = (p.x - road.startX) * road.rightX + (p.z - road.startZ) * road.rightZ;
    return Math.abs(across) < 0.01 && along > 0 && along < road.length;
  };

  it('draws a centre line on every two-way street, on the line between its directions', () => {
    for (const id of ['u1-u2.ab', 'u1-u2.ba', 'w1-p1.ab']) {
      const road = showcase.roads[showcase.roadIndex.get(id)!];
      expect(centre.filter((m) => onLine(road, m)).length).toBeGreaterThan(3);
    }
  });

  it('runs the line of the Priority road on across a priority crossing, but not across an unmarked one', () => {
    const across = (net: Network) => {
      const node = net.nodes[net.nodeIndex.get('x')!];
      return roadMarkings(net).centre.filter((m) => {
        const p = new Vector3().setFromMatrixPosition(m);
        return Math.hypot(p.x - node.x, p.z - node.z) < 3;
      });
    };
    const priority = network({ type: 'priority', major: ['west.ab', 'east.ab'] });
    const marks = across(priority);
    expect(marks.length).toBeGreaterThan(0);
    const west = priority.roads[priority.roadIndex.get('west.ab')!];
    for (const m of marks) {
      const p = new Vector3().setFromMatrixPosition(m);
      const node = priority.nodes[priority.nodeIndex.get('x')!];
      // On the line of the Priority road, not of the crossing one.
      expect(Math.abs((p.x - node.x) * west.rightX + (p.z - node.z) * west.rightZ)).toBeLessThan(0.01);
    }
    expect(across(network())).toHaveLength(0);
  });

  it('draws none on a one-way street', () => {
    const road = showcase.roads[showcase.roadIndex.get('n1-u3')!];
    expect(centre.filter((m) => onLine(road, m))).toHaveLength(0);
  });
});

describe('shark teeth position', () => {
  it('sits on the edge of the crossing road, where the give-way Road stops', () => {
    const registry = new SimRegistry().register(coreSimPlugin);
    const showcase = new Network(showcaseScenario, (id) => registry.roadType(id));
    const { teeth } = roadMarkings(showcase);
    expect(teeth.length).toBeGreaterThan(0);
    for (const m of teeth) {
      const p = new Vector3().setFromMatrixPosition(m);
      const node = showcase.nodes
        .filter((n) => n.control.type === 'priority')
        .reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b));
      const major = showcase.roads.find((r) => r.majorAtEnd && r.to === node.index)!;
      const crossingEdge = major.lanes * major.laneWidth;
      const road = showcase.roads.find((r) => r.to === node.index && !r.majorAtEnd)!;
      const distance = Math.abs((p.x - node.x) * road.dirX + (p.z - node.z) * road.dirZ);
      expect(distance).toBeGreaterThan(crossingEdge);
      expect(distance).toBeLessThan(crossingEdge + 0.5);
      // The waiting car stops there too: the give-way Road ends at the crossing road's edge.
      expect(Math.hypot(road.endX - node.x, road.endZ - node.z)).toBeCloseTo(crossingEdge, 6);
    }
  });
});

describe('dashed where the centre line may be crossed', () => {
  const registry = new SimRegistry().register(coreSimPlugin);
  /** Distances before the node of the centre marks on a Road's line, nearest the node first. */
  const marksBefore = (net: Network, roadId: string) => {
    const road = net.roads[net.roadIndex.get(roadId)!];
    const node = net.nodes[road.to];
    return roadMarkings(net)
      .centre.map((m) => new Vector3().setFromMatrixPosition(m))
      .filter((p) => Math.abs((p.x - road.startX) * road.rightX + (p.z - road.startZ) * road.rightZ) < 0.01)
      .map((p) => (node.x - p.x) * road.dirX + (node.z - p.z) * road.dirZ)
      .filter((d) => d > -node.radius && d < 200)
      .sort((a, b) => a - b);
  };
  /** The largest gap between consecutive marks whose distance before the node lies in [from, to]. */
  const widestGap = (marks: number[], from: number, to: number) => {
    const inRange = marks.filter((d) => d >= from && d <= to);
    let gap = 0;
    for (let i = 1; i < inRange.length; i++) gap = Math.max(gap, inRange[i] - inRange[i - 1]);
    return gap;
  };
  const showcase = new Network(showcaseScenario, (id) => registry.roadType(id));

  it('turns an arterial line dashed before an Intersection where drivers may turn left', () => {
    const marks = marksBefore(showcase, 'w1-p1.ab');
    const stop = showcase.nodes[showcase.nodeIndex.get('p1')!].radius;
    // Solid far from the Intersection: marks three metres apart, end to end...
    expect(widestGap(marks, stop + LEFT_TURN_APPROACH + 3, 120)).toBeCloseTo(3, 6);
    // ...dashed on the approach, and across the Intersection itself.
    expect(widestGap(marks, stop + 3, stop + LEFT_TURN_APPROACH - 3)).toBeCloseTo(6, 6);
    expect(widestGap(marks, -stop, stop)).toBeCloseTo(6, 6);
  });

  it('keeps it solid where no left turn is possible', () => {
    // Coming from the east into the T-junction at p2 the side street is on the right.
    const marks = marksBefore(showcase, 'e1-p2.ab');
    const stop = showcase.nodes[showcase.nodeIndex.get('p2')!].radius;
    expect(widestGap(marks, stop + 3, 100)).toBeCloseTo(3, 6);
  });

  it('dashes the line along a whole left turn lane, even where the lanes are split', () => {
    const length = 60;
    const scenario = applyInterventions(
      showcaseScenario,
      [{ type: 'turnLanes', road: 'w1-p1.ab', left: 1, right: 0, length }],
      (id) => registry.roadType(id),
    );
    const net = new Network(scenario, (id) => registry.roadType(id));
    const marks = marksBefore(net, turnLaneRoadId('w1-p1.ab'));
    const stop = net.nodes[net.nodeIndex.get('p1')!].radius;
    expect(widestGap(marks, stop + 3, stop + length - 3)).toBeCloseTo(6, 6);
    expect(widestGap(marks, stop + length + TAPER_LENGTH + 6, 130)).toBeCloseTo(3, 6);
  });
});

describe('lane arrows', () => {
  const registry = new SimRegistry().register(coreSimPlugin);
  const roadType = (id: string) => registry.roadType(id);
  /** The arrow kinds on each Lane of a Road, from the kerb side's opposite (lane 0) outwards. */
  const kindsOn = (network: Network, roadId: string) => {
    const road = network.roads[network.roadIndex.get(roadId)!];
    const found: string[] = [];
    for (const [kind, matrices] of laneArrows(network))
      for (const matrix of matrices) {
        const p = new Vector3().setFromMatrixPosition(matrix);
        const across = (p.x - road.startX) * road.rightX + (p.z - road.startZ) * road.rightZ;
        const along = (p.x - road.startX) * road.dirX + (p.z - road.startZ) * road.dirZ;
        if (along < 0 || along > road.length || across < 0 || across > road.lanes * road.laneWidth) continue;
        found[Math.floor(across / road.laneWidth)] = kind;
      }
    return found;
  };

  it('marks a two-lane roundabout entry: left lane straight and left, right lane right and straight', () => {
    const network = new Network(roundaboutScenario('R4-D-22.21.22.21-C2', []), roadType);
    expect(kindsOn(network, 'south.ab~entry')).toEqual(['LS', 'SR']);
  });

  it('puts no arrows on a one-lane entry, or where every Lane allows the same', () => {
    const network = new Network(roundaboutScenario('R4-D-12.12.12.12-C2', []), roadType);
    expect(kindsOn(network, 'south.ab')).toEqual([]);
    expect(laneArrows(new Network(crossroads([]), roadType)).size).toBe(0);
  });

  it('marks every Lane of an approach with turn lanes', () => {
    const scenario = applyInterventions(showcaseScenario, everyTurnLaneLayout, roadType);
    const network = new Network(scenario, roadType);
    const kinds = kindsOn(network, turnLaneRoadId('w1-p1.ab'));
    expect(kinds).toHaveLength(network.roads[network.roadIndex.get(turnLaneRoadId('w1-p1.ab'))!].lanes);
    expect(kinds[0]).toBe('L');
    expect(kinds[kinds.length - 1]).toBe('R');
  });
});
