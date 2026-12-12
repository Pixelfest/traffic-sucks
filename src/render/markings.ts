import { BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import type { Network } from '../sim/network';

/**
 * Where road markings go. Pure maths on the network (no WebGL), so placement and direction are
 * checked by unit tests instead of by eye.
 */

/** The tip of a shark tooth in its own frame: +x is the driving direction of the Road. */
export const SHARK_TOOTH_TIP = new Vector3(-0.75, 0, 0);
const MARKING_HEIGHT = 0.11;

export interface RoadMarkings {
  /** Dashed lines between the Lanes of one direction. */
  dashes: Matrix4[];
  /**
   * The centre line between the two directions of a street: dashed on residential streets, solid
   * on arterials, where overtaking across it is not allowed.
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
    if (twin && road.index < twin.index) {
      const spacing = road.data.type === 'residential' ? 9 : 3;
      for (let along = 1.5; along <= road.length - 1.5; along += spacing) {
        centre.push(
          new Matrix4()
            .makeRotationY(heading)
            .setPosition(road.startX + road.dirX * along, MARKING_HEIGHT, road.startZ + road.dirZ * along),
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
              road.endX - road.dirX * 0.8 + road.rightX * across,
              MARKING_HEIGHT,
              road.endZ - road.dirZ * 0.8 + road.rightZ * across,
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
