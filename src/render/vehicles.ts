import { ExtrudeGeometry, Shape, Vector2, type BufferGeometry } from 'three';
import type { VehicleVisual } from './plugin';

/**
 * A Vehicle body: its side profile pushed out to its width. Plain shapes without windows; one
 * geometry per Vehicle type, shared by every instance. +x is forward, y = 0 is the road.
 */
export function vehicleBodyGeometry(visual: VehicleVisual): BufferGeometry {
  const outline = profilePoints(visual).map(([x, y]) => new Vector2(x, y));
  return new ExtrudeGeometry(new Shape(outline), { depth: visual.width, bevelEnabled: false }).translate(
    0,
    0,
    -visual.width / 2,
  );
}

/** The side profile in metres: x along the body from its centre, y up from the road. */
export function profilePoints(visual: VehicleVisual): [number, number][] {
  return visual.profile.map(([along, up]) => [(along - 0.5) * visual.length, up * visual.height]);
}
