import { BoxGeometry, ExtrudeGeometry, Shape, Vector2, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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

/** A lamp box: centre and size in metres, in the body's frame. */
export interface Lamp {
  x: number;
  y: number;
  z: number;
  length: number;
  height: number;
  width: number;
}

const LAMP_DEPTH = 0.06;
const INDICATOR_WIDTH = 0.16;
const BRAKE_WIDTH = 0.3;

/**
 * Where the lamps go, as on European cars: indicators at the outer corners front and rear, a brake
 * light right inside each rear indicator, and a third brake light as a short line at the top of the
 * back. Indicators are listed for the right side (+z); the left side mirrors them.
 */
export function lampLayout(visual: VehicleVisual): { indicators: Lamp[]; brakeLights: Lamp[] } {
  const rear = -visual.length / 2 - LAMP_DEPTH / 2 + 0.02;
  const front = visual.length / 2 + LAMP_DEPTH / 2 - 0.02;
  const y = visual.height * 0.42;
  const outer = visual.width / 2 - INDICATOR_WIDTH / 2;
  const indicator = (x: number): Lamp => ({
    x,
    y,
    z: outer,
    length: LAMP_DEPTH,
    height: 0.16,
    width: INDICATOR_WIDTH,
  });
  const brakeZ = visual.width / 2 - INDICATOR_WIDTH - BRAKE_WIDTH / 2;
  const brake = (z: number): Lamp => ({
    x: rear,
    y,
    z,
    length: LAMP_DEPTH,
    height: 0.16,
    width: BRAKE_WIDTH,
  });
  // The top of the back is where the roof ends at the rear.
  const roofEnd = profilePoints(visual)
    .filter(([, up]) => up >= visual.height - 1e-6)
    .reduce((a, b) => (b[0] < a[0] ? b : a));
  const high: Lamp = {
    x: roofEnd[0] - 0.02,
    y: visual.height - 0.05,
    z: 0,
    length: LAMP_DEPTH,
    height: 0.05,
    width: visual.width * 0.3,
  };
  return {
    indicators: [indicator(front), indicator(rear)],
    brakeLights: [brake(brakeZ), brake(-brakeZ), high],
  };
}

/** The brake lights as one geometry, so each braking Vehicle costs one instance. */
export function brakeLightGeometry(visual: VehicleVisual): BufferGeometry {
  return mergeGeometries(
    lampLayout(visual).brakeLights.map((lamp) =>
      new BoxGeometry(lamp.length, lamp.height, lamp.width).translate(lamp.x, lamp.y, lamp.z),
    ),
  );
}
