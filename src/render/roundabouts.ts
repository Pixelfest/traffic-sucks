import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshLambertMaterial,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Vector2,
} from 'three';
import type { NetNode, Network } from '../sim/network';
import { CYCLE_TRACK, ringGeometry } from '../sim/roundabout';
import { palette } from './palette';

/** The top of the Road surfaces. */
const ROAD_TOP = 0.1;

/**
 * Draws every roundabout: the paved ring with the mouths where its arms join, the raised central
 * island with its kerb, a turbo's raised lane divider, splitter islands on the arms, and the cycle
 * track around it (above the Roads where cyclists have priority, under them otherwise, so the
 * asphalt runs across). Markings come from markings.ts.
 */
export function buildRoundabouts(network: Network, asphalt: (type: string) => number): Group {
  const group = new Group();
  for (const node of network.nodes)
    if (node.control.type === 'roundabout') group.add(roundabout(network, node, asphalt));
  return group;
}

function roundabout(network: Network, node: NetNode, asphalt: (type: string) => number): Group {
  const group = new Group();
  if (node.control.type !== 'roundabout') return group;
  const { ring, cycle = 'C0' } = node.control;
  const g = ringGeometry(ring);
  const pieces = network.roads.filter((r) => r.roundabout === node.index);
  const surface = new MeshLambertMaterial({ color: asphalt(pieces[0]?.data.type ?? '') });
  const flat = (mesh: Mesh, y: number) => {
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(node.x, y, node.z);
    mesh.receiveShadow = true;
    return mesh;
  };
  // Shapes lie in x/y; turned flat, y becomes -z. An angle in that plane points to (cos, -sin) on the map.
  const shapePoint = (x: number, z: number) => new Vector2(x - node.x, -(z - node.z));
  const atAngle = (r: number, angle: number) => new Vector2(Math.cos(angle) * r, Math.sin(angle) * r);

  group.add(flat(new Mesh(new CircleGeometry(g.outer, 72), surface), ROAD_TOP));

  // Each arm's mouth: from its Road ends to the ring's edge, a little wider either side.
  const arms = network.nodes.filter((n) => n.control.type === 'ring' && n.control.centre === node.index);
  for (const arm of arms) {
    const armAngle = Math.atan2(-(arm.z - node.z), arm.x - node.x);
    const corners: { angle: number; point: Vector2 }[] = [];
    const add = (x: number, z: number) => {
      const point = shapePoint(x, z);
      const raw = Math.atan2(point.y, point.x);
      corners.push({
        angle: armAngle + Math.atan2(Math.sin(raw - armAngle), Math.cos(raw - armAngle)),
        point,
      });
    };
    for (const r of [...arm.incoming, ...arm.outgoing].map((i) => network.roads[i])) {
      if (r.roundabout !== -1) continue;
      const w = r.lanes * r.laneWidth;
      const [x, z] = r.to === arm.index ? [r.endX, r.endZ] : [r.startX, r.startZ];
      add(x, z);
      add(x + r.rightX * w, z + r.rightZ * w);
    }
    if (corners.length < 2) continue;
    corners.sort((a, b) => a.angle - b.angle);
    const first = corners[0];
    const last = corners[corners.length - 1];
    const outline = [
      atAngle(g.outer - 0.5, first.angle - 0.12),
      first.point,
      last.point,
      atAngle(g.outer - 0.5, last.angle + 0.12),
    ];
    group.add(flat(new Mesh(new ShapeGeometry(new Shape(outline)), surface), ROAD_TOP + 0.001));

    // A splitter island on the centre line, from just off the ring outwards.
    const inbound = arm.incoming.map((i) => network.roads[i]).find((r) => r.roundabout === -1);
    if (inbound && arm.outgoing.some((i) => network.roads[i].roundabout === -1)) {
      const splitter = new Mesh(
        new BoxGeometry(6, 0.22, 0.7),
        new MeshLambertMaterial({ color: palette.kerb }),
      );
      splitter.position.set(
        inbound.endX - inbound.dirX * 3.6,
        ROAD_TOP + 0.08,
        inbound.endZ - inbound.dirZ * 3.6,
      );
      splitter.rotation.y = Math.atan2(-inbound.dirZ, inbound.dirX);
      splitter.castShadow = true;
      group.add(splitter);
    }
  }

  // The central island: a kerb and a raised green top.
  const kerb = new Mesh(
    new CylinderGeometry(g.island, g.island, 0.24, 64),
    new MeshLambertMaterial({ color: palette.kerb }),
  );
  kerb.position.set(node.x, ROAD_TOP + 0.08, node.z);
  const top = new Mesh(
    new CylinderGeometry(g.island - 0.45, g.island - 0.45, 0.3, 64),
    new MeshLambertMaterial({ color: palette.island }),
  );
  top.position.set(node.x, ROAD_TOP + 0.12, node.z);
  top.receiveShadow = true;
  group.add(kerb, top);

  // A turbo's lanes are kept apart by a raised divider along each piece of ring.
  if (ring === 'T') {
    const divider = new MeshLambertMaterial({ color: palette.kerb });
    for (const piece of pieces) {
      const points = network.segmentPoints(piece.laneSegments[0]);
      const angleOf = ([x, z]: [number, number]) => Math.atan2(-(z - node.z), x - node.x);
      const start = angleOf(points[0]);
      let end = angleOf(points[points.length - 1]);
      while (end <= start) end += Math.PI * 2;
      const r = g.island + g.laneWidth;
      group.add(
        flat(
          new Mesh(new RingGeometry(r - 0.25, r + 0.25, 32, 1, start, end - start), divider),
          ROAD_TOP + 0.09,
        ),
      );
    }
  }

  if (cycle !== 'C0') {
    const r = g.outer + CYCLE_TRACK.offset;
    const track = flat(
      new Mesh(
        new RingGeometry(r - CYCLE_TRACK.width / 2, r + CYCLE_TRACK.width / 2, 96),
        new MeshLambertMaterial({ color: palette.cycleTrack }),
      ),
      // Over the Roads where cyclists have priority; under them where they give way or pass beneath.
      cycle === 'C1' ? ROAD_TOP + 0.004 : ROAD_TOP * 0.6,
    );
    group.add(track);
  }
  return group;
}
