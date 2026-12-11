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
import { roadGeometry } from '../sim/geometry';
import { Rng } from '../sim/rng';
import type { RoadData } from '../sim/scenario';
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
  roads: RoadData[],
  laneWidths: number[],
  seed: number,
  size: number,
  clearAreas: ClearArea[] = [],
) {
  const rng = Rng.stream(seed, 'scenery');
  const houses: { x: number; z: number; w: number; d: number; h: number; heading: number }[] = [];
  const trees: { x: number; z: number; scale: number }[] = [];

  const clearOfRoads = (x: number, z: number, margin: number) =>
    roads.every(
      (road, i) => distanceToRoad(road, laneWidths[i], x, z) > (road.lanes * laneWidths[i]) / 2 + margin,
    );
  const clearOfHouses = (x: number, z: number, margin: number) =>
    houses.every((house) => Math.hypot(house.x - x, house.z - z) > Math.max(house.w, house.d) / 2 + margin);

  roads.forEach((road, roadIndex) => {
    const g = roadGeometry(road);
    const width = road.lanes * laneWidths[roadIndex];
    const residential = road.type === 'residential';
    const spacing = residential ? 13 : 11;
    for (let along = 8; along < g.length - 8; along += spacing + rng.range(-2, 2)) {
      const offset = width + (residential ? 9 : 4);
      const x = road.from[0] + g.dirX * along + g.rightX * offset;
      const z = road.from[1] + g.dirZ * along + g.rightZ * offset;
      if (residential) {
        if (!clearOfRoads(x, z, 6) || !clearOfHouses(x, z, 3)) continue;
        houses.push({
          x,
          z,
          w: rng.range(7, 10),
          d: rng.range(7, 9),
          h: rng.range(4, 7),
          heading: Math.atan2(-g.dirZ, g.dirX),
        });
      } else if (clearOfRoads(x, z, 2)) {
        trees.push({ x, z, scale: rng.range(0.8, 1.2) });
      }
    }
  });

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

function distanceToRoad(road: RoadData, laneWidth: number, x: number, z: number): number {
  const [ax, az] = road.from;
  const [bx, bz] = road.to;
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  // Measure from the middle of the road's lanes, which lie to the right of its line.
  const g = roadGeometry(road);
  const halfWidth = (road.lanes * laneWidth) / 2;
  return Math.hypot(x - (ax + dx * t + g.rightX * halfWidth), z - (az + dz * t + g.rightZ * halfWidth));
}
