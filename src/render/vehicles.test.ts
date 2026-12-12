import { describe, expect, it } from 'vitest';
import { coreRenderPlugin } from '../plugins/core/render';
import { lampLayout } from './vehicles';

describe('lamp layout', () => {
  for (const [id, visual] of Object.entries(coreRenderPlugin.vehicleVisuals!)) {
    it(`puts the indicators outermost and a brake light right inside each (${id})`, () => {
      const { indicators, brakeLights } = lampLayout(visual);
      const [, rearIndicator] = indicators;
      const [right, left, high] = brakeLights;
      // The indicator's outer edge is the body's side.
      expect(rearIndicator.z + rearIndicator.width / 2).toBeCloseTo(visual.width / 2, 6);
      // The brake light touches it on the inside, at the same height, and the other side mirrors it.
      expect(right.z + right.width / 2).toBeCloseTo(rearIndicator.z - rearIndicator.width / 2, 6);
      expect(right.y).toBe(rearIndicator.y);
      expect(left.z).toBeCloseTo(-right.z, 6);
      // The third brake light is a short line in the middle at the top of the back.
      expect(high.z).toBe(0);
      expect(high.y + high.height / 2).toBeLessThanOrEqual(visual.height);
      expect(high.y).toBeGreaterThan(visual.height * 0.9);
      expect(high.height).toBeLessThan(high.width / 5);
    });
  }
});
