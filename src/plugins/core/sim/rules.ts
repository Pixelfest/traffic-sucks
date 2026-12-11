import type { TrafficRules } from '../../../sim/plugin';

/**
 * Dutch rules of the road for Intersections without traffic lights:
 * - At a priority Intersection, Roads off the Priority road give way to Roads on it.
 * - Between equal Roads, traffic from the right goes first.
 * - Turning left gives way to oncoming traffic going straight on or turning right.
 */
export const dutchTrafficRules: TrafficRules = {
  id: 'nl',
  yields(network, own, other) {
    const node = network.nodes[own.node];
    const a = network.roads[own.road];
    const b = network.roads[other.road];
    if (node.control.type === 'priority' && a.majorAtEnd !== b.majorAtEnd) return !a.majorAtEnd;

    const alignment = a.dirX * b.dirX + a.dirZ * b.dirZ;
    // Same approach: whoever is granted first goes first.
    if (alignment > 0.7) return false;
    if (alignment < -0.7) return own.turn === 'left' && other.turn !== 'left';
    // `other` comes from the right when its origin, behind its direction, lies to the right of `own`.
    const originOnRight = -(b.dirX * -a.dirZ + b.dirZ * a.dirX);
    return originOnRight > 0;
  },
};
