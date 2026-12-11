import type { RenderPlugin } from '../../../render/plugin';
import { palette } from '../../../render/palette';

export const coreRenderPlugin: RenderPlugin = {
  id: 'core',
  roadVisuals: {
    residential: { color: palette.asphaltLight, markingColor: palette.marking },
    arterial: { color: palette.asphalt, markingColor: palette.marking },
  },
  vehicleVisuals: {
    car: {
      length: 4.4,
      width: 1.8,
      height: 1.35,
      wheelbase: 2.7,
      wheelRadius: 0.33,
      colors: [0xe86a5c, 0x5b8fd6, 0xf2c14e, 0x7cc58f, 0xf4f4f4, 0x9b7fd1, 0x3d4250],
    },
  },
};
