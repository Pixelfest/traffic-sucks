import type { RenderPlugin, VehicleVisual } from '../../../render/plugin';
import { palette } from '../../../render/palette';

const carColors = [0xe86a5c, 0x5b8fd6, 0xf2c14e, 0x7cc58f, 0xf4f4f4, 0x9b7fd1, 0x3d4250];
const WHEEL_RADIUS = 0.32;

/** A Personal vehicle's look: plain body shapes, no windows, sized to match the simulation. */
function personal(visual: Omit<VehicleVisual, 'wheelRadius' | 'colors'>): VehicleVisual {
  return { ...visual, wheelRadius: WHEEL_RADIUS, colors: carColors };
}

export const coreRenderPlugin: RenderPlugin = {
  id: 'core',
  roadVisuals: {
    residential: { color: palette.asphalt, markingColor: palette.marking },
    arterial: { color: palette.asphalt, markingColor: palette.marking },
  },
  vehicleVisuals: {
    // Short, with a steep tailgate.
    hatchback: personal({
      length: 4.0,
      width: 1.75,
      height: 1.48,
      wheelbase: 2.55,
      profile: [
        [0, 0.15],
        [1, 0.15],
        [1, 0.45],
        [0.8, 0.55],
        [0.58, 1],
        [0.07, 1],
        [0, 0.78],
      ],
    }),
    // A long roof running all the way back.
    stationwagon: personal({
      length: 4.7,
      width: 1.82,
      height: 1.5,
      wheelbase: 2.8,
      profile: [
        [0, 0.15],
        [1, 0.15],
        [1, 0.43],
        [0.78, 0.53],
        [0.6, 1],
        [0.03, 1],
        [0, 0.88],
      ],
    }),
    // Tall, with a short nose.
    mpv: personal({
      length: 4.6,
      width: 1.85,
      height: 1.72,
      wheelbase: 2.8,
      profile: [
        [0, 0.13],
        [1, 0.13],
        [1, 0.42],
        [0.88, 0.52],
        [0.7, 1],
        [0.04, 1],
        [0, 0.92],
      ],
    }),
    // Low, with a roof sloping down to the tail.
    coupe: personal({
      length: 4.5,
      width: 1.8,
      height: 1.32,
      wheelbase: 2.7,
      profile: [
        [0, 0.17],
        [1, 0.17],
        [1, 0.45],
        [0.72, 0.55],
        [0.5, 1],
        [0.3, 1],
        [0, 0.58],
      ],
    }),
  },
};
