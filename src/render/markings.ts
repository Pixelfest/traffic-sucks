import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { classifyTurn, type NetRoad, type Network } from '../sim/network';

/**
 * Where road markings go. Pure maths on the network (no WebGL), so placement and direction are
 * checked by unit tests instead of by eye.
 */

/** The tip of a shark tooth in its own frame: +x is the driving direction of the Road. */
export const SHARK_TOOTH_TIP = new Vector3(-0.75, 0, 0);
const MARKING_HEIGHT = 0.11;
/** Tooth centre behind the Road end, which is the crossing road's edge: the base sits on that edge. */
const TOOTH_BACK = 0.45;

export interface RoadMarkings {
  /** Dashed lines between the Lanes of one direction. */
  dashes: Matrix4[];
  /**
   * The centre line between the two directions of a street: dashed on residential streets, solid
   * on arterials, where overtaking across it is not allowed. On a priority crossing
   * (voorrangskruising) the Priority road's centre line runs on across the Intersection.
   */
  centre: Matrix4[];
  /** Shark teeth (haaientanden) where a Road gives way to the Priority road. */
  teeth: Matrix4[];
}

export function roadMarkings(network: Network): RoadMarkings {
  const dashes: Matrix4[] = [];
  const centre: Matrix4[] = [];
  const teeth: Matrix4[] = [];
  for (const road of network.roads) {
    const heading = Math.atan2(-road.dirZ, road.dirX);
    const spacing = road.data.type === 'residential' ? 9 : 3;
    const line = (x: number, z: number, length: number) => {
      for (let along = 1.5; along <= length - 1.5; along += spacing) {
        centre.push(
          new Matrix4()
            .makeRotationY(heading)
            .setPosition(x + road.dirX * along, MARKING_HEIGHT, z + road.dirZ * along),
        );
      }
    };
    // One centre line per street, drawn along the Roads of one direction only.
    if (drawsCentre(network, road)) {
      line(road.startX, road.startZ, road.length);
      // It runs on across a taper, and across an Intersection where the street is the Priority road.
      const end = network.nodes[road.to];
      const major = end.incoming.some((r) => {
        const other = network.roads[r];
        return other.majorAtEnd && Math.abs(other.dirX * road.dirX + other.dirZ * road.dirZ) > 0.999;
      });
      if (network.isTaper(end.index) || major) {
        const ahead = end.outgoing
          .map((r) => network.roads[r])
          .find(
            (next) =>
              classifyTurn(road.dirX, road.dirZ, next.dirX, next.dirZ) === 'straight' &&
              drawsCentre(network, next),
          );
        if (ahead) {
          line(
            road.endX - road.dirX * 1.5,
            road.endZ - road.dirZ * 1.5,
            Math.hypot(ahead.startX - road.endX, ahead.startZ - road.endZ) + 3,
          );
        }
      }
    }
    for (let lane = 1; lane < road.lanes; lane++) {
      for (let along = 2; along < road.length - 2; along += 9) {
        dashes.push(
          new Matrix4()
            .makeRotationY(heading)
            .setPosition(
              road.startX + road.dirX * along + road.rightX * lane * road.laneWidth,
              MARKING_HEIGHT,
              road.startZ + road.dirZ * along + road.rightZ * lane * road.laneWidth,
            ),
        );
      }
    }

    if (network.nodes[road.to].control.type === 'priority' && !road.majorAtEnd) {
      const width = road.lanes * road.laneWidth;
      for (let across = 0.45; across < width; across += 0.75) {
        teeth.push(
          new Matrix4()
            .makeRotationY(heading)
            .setPosition(
              road.endX - road.dirX * TOOTH_BACK + road.rightX * across,
              MARKING_HEIGHT,
              road.endZ - road.dirZ * TOOTH_BACK + road.rightZ * across,
            ),
        );
      }
    }
  }
  return { dashes, centre, teeth };
}

/**
 * Whether a Road carries its street's centre line: it has traffic the other way on the same line,
 * and it runs in the direction that draws (east, or south when exactly north-south).
 */
function drawsCentre(network: Network, road: NetRoad): boolean {
  if (road.dirX < -1e-9 || (Math.abs(road.dirX) <= 1e-9 && road.dirZ < 0)) return false;
  return network.roads.some((other) => {
    if (other.dirX * road.dirX + other.dirZ * road.dirZ > -0.999) return false;
    // On the same line, and overlapping along it.
    const offset = (other.startX - road.startX) * road.rightX + (other.startZ - road.startZ) * road.rightZ;
    if (Math.abs(offset) > 0.01) return false;
    const a = (other.startX - road.startX) * road.dirX + (other.startZ - road.startZ) * road.dirZ;
    const b = (other.endX - road.startX) * road.dirX + (other.endZ - road.startZ) * road.dirZ;
    return Math.max(a, b) > 0 && Math.min(a, b) < road.length;
  });
}

/** A flat triangle on the road, its tip pointing back at the driver who must give way. */
export function sharkToothGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  const tip = SHARK_TOOTH_TIP;
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([0.35, 0, -0.3, tip.x, tip.y, tip.z, 0.35, 0, 0.3], 3),
  );
  geometry.computeVertexNormals();
  return geometry;
}
