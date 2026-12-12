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
      trips: [{ id: 'lost', vehicle: 'personal', from: 'nowhere', to: 'w1-p1.ba', departAt: 0 }],
    };
    expect(() => parseScenario(broken)).toThrow(/unknown road/);
  });

  it('rejects a Road between unknown nodes', () => {
    const broken = {
      ...showcaseScenario,
      map: {
        ...showcaseScenario.map,
        roads: [{ id: 'r', type: 'residential', from: 'a', to: 'b', lanes: 1 }],
      },
      trips: [],
    };
    expect(() => parseScenario(broken)).toThrow(/unknown node/);
  });

  it('rejects an unsupported version', () => {
    expect(() => parseScenario({ ...showcaseScenario, version: 1 })).toThrow();
    expect(() => parseScenario({ ...showcaseScenario, version: 99 })).toThrow();
  });
});
