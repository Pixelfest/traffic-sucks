import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three';
import type { Network, NetRoad } from '../sim/network';
import { Rng } from '../sim/rng';
import { palette } from './palette';

/**
 * Decorative houses and trees, placed from the road layout with a seeded stream so the city
 * looks the same every visit. Everything is instanced (one draw call per kind).
 */
/** A round area kept free of scenery, such as a pond. */
export interface ClearArea {
  x: number;
  z: number;
  radius: number;
}

export function buildScenery(
  parent: Object3D,
  network: Network,
  seed: number,
  size: number,
  clearAreas: ClearArea[] = [],
) {
  const rng = Rng.stream(seed, 'scenery');
  const houses: { x: number; z: number; w: number; d: number; h: number; heading: number }[] = [];
  const trees: { x: number; z: number; scale: number }[] = [];

  const clearOfRoads = (x: number, z: number, margin: number) =>
    network.roads.every((road) => distanceToRoad(road, x, z) > (road.lanes * road.laneWidth) / 2 + margin) &&
    network.nodes.every((node) => Math.hypot(node.x - x, node.z - z) > node.radius * 1.3 + margin);
  const clearOfHouses = (x: number, z: number, margin: number) =>
    houses.every((house) => Math.hypot(house.x - x, house.z - z) > Math.max(house.w, house.d) / 2 + margin);

  for (const road of network.roads) {
    const width = road.lanes * road.laneWidth;
    const residential = road.data.type === 'residential';
    const spacing = residential ? 13 : 11;
    for (let along = 6; along < road.length - 6; along += spacing + rng.range(-2, 2)) {
      const offset = width + (residential ? 9 : 4);
      const x = road.startX + road.dirX * along + road.rightX * offset;
      const z = road.startZ + road.dirZ * along + road.rightZ * offset;
      if (residential) {
        if (!clearOfRoads(x, z, 6) || !clearOfHouses(x, z, 3)) continue;
        houses.push({
          x,
          z,
          w: rng.range(7, 10),
          d: rng.range(7, 9),
          h: rng.range(4, 7),
          heading: Math.atan2(-road.dirZ, road.dirX),
        });
      } else if (clearOfRoads(x, z, 2)) {
        trees.push({ x, z, scale: rng.range(0.8, 1.2) });
      }
    }
  }

  for (let i = 0; i < 500; i++) {
    const x = rng.range(-size, size);
    const z = rng.range(-size, size);
    const clearOfAreas = clearAreas.every((area) => Math.hypot(area.x - x, area.z - z) > area.radius + 3);
    if (clearOfAreas && clearOfRoads(x, z, 5) && clearOfHouses(x, z, 4))
      trees.push({ x, z, scale: rng.range(0.7, 1.4) });
  }

  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const color = new Color();

  const walls = new InstancedMesh(
    new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new MeshLambertMaterial(),
    houses.length,
  );
  const roofs = new InstancedMesh(
    new ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0),
    new MeshLambertMaterial(),
    houses.length,
  );
  houses.forEach((house, i) => {
    rotation.setFromAxisAngle(up, house.heading);
    matrix.compose(new Vector3(house.x, 0, house.z), rotation, new Vector3(house.w, house.h, house.d));
    walls.setMatrixAt(i, matrix);
    walls.setColorAt(i, color.setHex(palette.wall[i % palette.wall.length]));
    matrix.compose(
      new Vector3(house.x, house.h, house.z),
      rotation,
      new Vector3(house.w * 1.1, house.h * 0.6, house.d * 1.1),
    );
    roofs.setMatrixAt(i, matrix);
    roofs.setColorAt(i, color.setHex(palette.roof[(i * 7) % palette.roof.length]));
  });

  const trunks = new InstancedMesh(
    new CylinderGeometry(0.25, 0.35, 1.6).translate(0, 0.8, 0),
    new MeshLambertMaterial({ color: palette.trunk }),
    trees.length,
  );
  const crowns = new InstancedMesh(
    new IcosahedronGeometry(1.8, 0).translate(0, 3, 0),
    new MeshLambertMaterial(),
    trees.length,
  );
  trees.forEach((tree, i) => {
    matrix.makeScale(tree.scale, tree.scale, tree.scale).setPosition(tree.x, 0, tree.z);
    trunks.setMatrixAt(i, matrix);
    crowns.setMatrixAt(i, matrix);
    crowns.setColorAt(i, color.setHex(palette.foliage[i % palette.foliage.length]));
  });

  for (const mesh of [walls, roofs, trunks, crowns]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
  return { houses: houses.length, trees: trees.length };
}

/** Distance from a point to the middle of a Road's lanes. */
function distanceToRoad(road: NetRoad, x: number, z: number): number {
  const halfWidth = (road.lanes * road.laneWidth) / 2;
  const ax = road.startX + road.rightX * halfWidth;
  const az = road.startZ + road.rightZ * halfWidth;
  const t = Math.max(0, Math.min(road.length, (x - ax) * road.dirX + (z - az) * road.dirZ));
  return Math.hypot(x - (ax + road.dirX * t), z - (az + road.dirZ * t));
}
