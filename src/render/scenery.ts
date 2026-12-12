import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  LinearMipmapLinearFilter,
  MeshLambertMaterial,
  NearestFilter,
  type Object3D,
  SRGBColorSpace,
} from 'three';
import type { Network, NetRoad } from '../sim/network';
import { Rng } from '../sim/rng';
import {
  facadeQuadGeometry,
  gableEndsGeometry,
  hipRoofGeometry,
  type HouseShape,
  insideFootprint,
  planHouses,
  roofSlopesGeometry,
} from './houses';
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
  const trees: { x: number; z: number; scale: number }[] = [];

  const clearOfRoads = (x: number, z: number, margin: number) =>
    network.roads.every((road) => distanceToRoad(road, x, z) > (road.lanes * road.laneWidth) / 2 + margin) &&
    network.nodes.every((node) => Math.hypot(node.x - x, node.z - z) > node.radius * 1.3 + margin);
  const clearOfAreas = (x: number, z: number, margin: number) =>
    clearAreas.every((area) => Math.hypot(area.x - x, area.z - z) > area.radius + margin);

  const houses = planHouses(
    network,
    seed,
    (x, z, margin) => clearOfRoads(x, z, margin) && clearOfAreas(x, z, margin),
  );
  const clearOfHouses = (x: number, z: number, margin: number) =>
    !houses.footprints.some((footprint) => insideFootprint(footprint, x, z, margin));

  // Trees line the arterial roads.
  for (const road of network.roads) {
    if (road.data.type === 'residential' || road.roundabout !== -1) continue;
    const offset = road.lanes * road.laneWidth + 4;
    for (let along = 6; along < road.length - 6; along += 11 + rng.range(-2, 2)) {
      const x = road.startX + road.dirX * along + road.rightX * offset;
      const z = road.startZ + road.dirZ * along + road.rightZ * offset;
      if (clearOfRoads(x, z, 2) && clearOfHouses(x, z, 2)) trees.push({ x, z, scale: rng.range(0.8, 1.2) });
    }
  }

  for (let i = 0; i < 500; i++) {
    const x = rng.range(-size, size);
    const z = rng.range(-size, size);
    if (clearOfAreas(x, z, 3) && clearOfRoads(x, z, 5) && clearOfHouses(x, z, 3))
      trees.push({ x, z, scale: rng.range(0.7, 1.4) });
  }

  const matrix = new Matrix4();
  const color = new Color();
  const shapes: [HouseShape, BufferGeometry][] = [
    ['box', new BoxGeometry(1, 1, 1).translate(0, 0.5, 0)],
    ['roofSlopes', roofSlopesGeometry()],
    ['gableEnds', gableEndsGeometry()],
    ['hipRoof', hipRoofGeometry()],
    ['window', facadeQuadGeometry()],
    ['panel', facadeQuadGeometry()],
  ];
  const windowTexture = windowPaneTexture();
  const houseMeshes = shapes.map(([shape, geometry]) => {
    const list = houses.instances[shape];
    const material = new MeshLambertMaterial(shape === 'window' ? { map: windowTexture } : {});
    const mesh = new InstancedMesh(geometry, material, Math.max(list.length, 1));
    // Facade quads are flat: they would only add work to the shadow pass.
    mesh.castShadow = shape !== 'window' && shape !== 'panel';
    mesh.count = list.length;
    list.forEach((instance, i) => {
      mesh.setMatrixAt(i, instance.matrix);
      mesh.setColorAt(i, color.setHex(instance.color));
    });
    return mesh;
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

  for (const mesh of [trunks, crowns]) mesh.castShadow = true;
  for (const mesh of [...houseMeshes, trunks, crowns]) {
    mesh.receiveShadow = true;
    parent.add(mesh);
  }
  return { houses: houses.footprints.length, trees: trees.length };
}

/** A 16 × 16 window: white frame and centre post around the glass, tinted per instance. */
function windowPaneTexture(): DataTexture {
  const size = 16;
  const data = new Uint8Array(size * size * 4);
  const frame = new Color(palette.frameWhite);
  const glass = new Color(palette.glass);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const isFrame = x < 2 || y < 2 || x >= size - 2 || y >= size - 2 || x === 7 || x === 8;
      const c = isFrame ? frame : glass;
      data.set([c.r * 255, c.g * 255, c.b * 255, 255], (y * size + x) * 4);
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Distance from a point to the middle of a Road's lanes. */
function distanceToRoad(road: NetRoad, x: number, z: number): number {
  const halfWidth = (road.lanes * road.laneWidth) / 2;
  const ax = road.startX + road.rightX * halfWidth;
  const az = road.startZ + road.rightZ * halfWidth;
  const t = Math.max(0, Math.min(road.length, (x - ax) * road.dirX + (z - az) * road.dirZ));
  return Math.hypot(x - (ax + road.dirX * t), z - (az + road.dirZ * t));
}
