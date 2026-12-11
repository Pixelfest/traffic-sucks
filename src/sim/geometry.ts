import type { RoadData } from './scenario';

/** Derived geometry of a directed road, shared by the simulation and the renderer. */
export interface RoadGeometry {
  length: number;
  /** Unit vector in the driving direction, on the ground plane (x, z). */
  dirX: number;
  dirZ: number;
  /** Unit vector pointing to the right of the driving direction. */
  rightX: number;
  rightZ: number;
}

export function roadGeometry(road: RoadData): RoadGeometry {
  const dx = road.to[0] - road.from[0];
  const dz = road.to[1] - road.from[1];
  const length = Math.hypot(dx, dz);
  const dirX = dx / length;
  const dirZ = dz / length;
  // Right-hand side seen from above with y up: rotate the direction by -90 degrees.
  return { length, dirX, dirZ, rightX: -dirZ, rightZ: dirX };
}

/** Heading as a rotation about the y axis, for an object whose length runs along +x. */
export function headingOf(dirX: number, dirZ: number): number {
  return Math.atan2(-dirZ, dirX);
}
