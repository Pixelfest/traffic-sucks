import type { Network, Segment } from '../../../sim/network';
import type { TrafficRules } from '../../../sim/plugin';

/**
 * Dutch rules of the road for Intersections without traffic lights:
 * - At a priority Intersection, Roads off the Priority road give way to Roads on it.
 * - Between equal Roads, traffic from the right goes first.
 * - Turning left gives way to oncoming traffic going straight on or turning right.
 * - On a roundabout, entering traffic gives way to the ring; on the ring, changing lane or leaving
 *   from the inner lane gives way to traffic keeping its lane.
 */
export const dutchTrafficRules: TrafficRules = {
  id: 'nl',
  yields(network, own, other) {
    const node = network.nodes[own.node];
    const a = network.roads[own.road];
    const b = network.roads[other.road];
    if (node.control.type === 'ring') {
      // G-2: entering traffic gives way to the ring.
      if (a.roundabout === -1) return b.roundabout !== -1;
      if (b.roundabout === -1) return false;
      // D-3, D-4/D-5, P-2: moving to the other ring lane, or leaving from the inner one, gives way
      // to ring traffic that keeps its lane (RVV art. 54).
      return crossesLanes(network, own) && !crossesLanes(network, other);
    }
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

/** A Movement on a ring that changes ring lane, or leaves from a lane that is not the outer one. */
function crossesLanes(network: Network, connector: Segment): boolean {
  const to = network.roads[connector.toRoad];
  if (to.roundabout !== -1) return network.segments[connector.toSegment].lane !== connector.lane;
  return connector.lane < network.roads[connector.road].lanes - 1;
}
