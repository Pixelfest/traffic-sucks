import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { classifyTurn, type Network } from '../sim/network';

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
    // One centre line per street, drawn along the line both directions share.
    const twin = network.roads.find((other) => other.from === road.to && other.to === road.from);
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
    if (twin && road.index < twin.index) line(road.startX, road.startZ, road.length);
    if (twin && road.majorAtEnd) {
      // Across the Intersection to the Priority road straight ahead, drawn once per crossing.
      const ahead = network.nodes[road.to].outgoing
        .map((r) => network.roads[r])
        .find(
          (next) =>
            next.index !== twin.index &&
            classifyTurn(road.dirX, road.dirZ, next.dirX, next.dirZ) === 'straight' &&
            network.roads.some((back) => back.from === next.to && back.to === next.from && back.majorAtEnd),
        );
      const back = ahead && network.roads.find((r) => r.from === ahead.to && r.to === ahead.from)!;
      if (ahead && back && road.index < back.index) {
        line(
          road.endX - road.dirX * 1.5,
          road.endZ - road.dirZ * 1.5,
          Math.hypot(ahead.startX - road.endX, ahead.startZ - road.endZ) + 3,
        );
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
