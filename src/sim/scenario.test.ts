import { describe, expect, it } from 'vitest';
import { showcaseScenario } from '../scenarios/showcase';
import { parseScenario } from './scenario';

describe('parseScenario', () => {
  it('accepts the Showcase map', () => {
    expect(() => parseScenario(showcaseScenario)).not.toThrow();
  });

  it('rejects a Trip on an unknown road', () => {
    const broken = {
      ...showcaseScenario,
      trips: [{ id: 'lost', vehicleType: 'car', road: 'nowhere', departAt: 0 }],
    };
    expect(() => parseScenario(broken)).toThrow(/unknown road/);
  });

  it('rejects an unsupported version', () => {
    expect(() => parseScenario({ ...showcaseScenario, version: 2 })).toThrow();
  });
});
