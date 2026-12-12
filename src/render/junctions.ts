import type { NetNode, Network } from '../sim/network';

/**
 * The paved outline of an Intersection: the cut ends of its Roads joined by rounded kerb corners.
 * Pure maths on the network (no WebGL), so tests can check that every Movement stays on it.
 */

const CORNER_PIECES = 10;

interface Edge {
  x: number;
  z: number;
  /** Unit direction along the Road, pointing away from the Intersection. */
  outX: number;
  outZ: number;
  angle: number;
}

/** Outline points in order around the node; the last connects back to the first. */
export function junctionOutline(network: Network, node: NetNode): [number, number][] {
  const edges: Edge[] = [];
  const add = (x: number, z: number, outX: number, outZ: number) => {
    if (edges.some((e) => Math.hypot(e.x - x, e.z - z) < 0.05)) return;
    edges.push({ x, z, outX, outZ, angle: Math.atan2(z - node.z, x - node.x) });
  };
  for (const r of node.incoming) {
    const road = network.roads[r];
    const width = road.lanes * road.laneWidth;
    add(road.endX, road.endZ, -road.dirX, -road.dirZ);
    add(road.endX + road.rightX * width, road.endZ + road.rightZ * width, -road.dirX, -road.dirZ);
  }
  for (const r of node.outgoing) {
    const road = network.roads[r];
    const width = road.lanes * road.laneWidth;
    add(road.startX, road.startZ, road.dirX, road.dirZ);
    add(road.startX + road.rightX * width, road.startZ + road.rightZ * width, road.dirX, road.dirZ);
  }
  edges.sort((a, b) => a.angle - b.angle);

  const outline: [number, number][] = [];
  edges.forEach((a, i) => {
    const b = edges[(i + 1) % edges.length];
    outline.push([a.x, a.z]);
    // Points on the same Road end (one cut line) join straight; neighbouring arms get a kerb corner.
    const sameArm = a.outX * b.outX + a.outZ * b.outZ > 0.99;
    if (sameArm) return;
    const corner = intersect(a, b);
    if (!corner) return; // Kerbs in line (the through side of a T-junction): a straight edge.
    for (let k = 1; k < CORNER_PIECES; k++) {
      const t = k / CORNER_PIECES;
      const u = 1 - t;
      outline.push([
        u * u * a.x + 2 * u * t * corner[0] + t * t * b.x,
        u * u * a.z + 2 * u * t * corner[1] + t * t * b.z,
      ]);
    }
  });
  return outline;
}

/** Where the two kerb lines meet, on the Intersection side of both cut lines; null if they do not. */
function intersect(a: Edge, b: Edge): [number, number] | null {
  const denominator = a.outX * b.outZ - a.outZ * b.outX;
  if (Math.abs(denominator) < 0.05) return null;
  const s = ((b.x - a.x) * b.outZ - (b.z - a.z) * b.outX) / denominator;
  const t = ((b.x - a.x) * a.outZ - (b.z - a.z) * a.outX) / denominator;
  if (s > 0.01 || t > 0.01) return null;
  return [a.x + a.outX * s, a.z + a.outZ * s];
}

/** Whether a point lies inside a closed outline (even-odd rule). */
export function insideOutline(outline: [number, number][], x: number, z: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, zi] = outline[i];
    const [xj, zj] = outline[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** Shortest distance from a point to the outline's edges. */
export function distanceToOutline(outline: [number, number][], x: number, z: number): number {
  let best = Infinity;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, az] = outline[j];
    const [bx, bz] = outline[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}
