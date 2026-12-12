import { describe, expect, it } from 'vitest';
import { coreSimPlugin } from '../plugins/core/sim';
import { coreRenderPlugin } from '../plugins/core/render';
import { showcaseScenario } from '../scenarios/showcase';
import { SimRegistry } from './plugin';
import { Simulation } from './simulation';
import { simPlugins } from '../plugins/sim';

describe('Personal vehicles', () => {
  const registry = new SimRegistry().register(coreSimPlugin);

  it('are four body styles, each with a look of the same size', () => {
    const personal = registry.vehicleTypes.filter((type) => type.category === 'personal');
    expect(personal.map((type) => type.id)).toEqual(['hatchback', 'stationwagon', 'mpv', 'coupe']);
    for (const type of personal) {
      const visual = coreRenderPlugin.vehicleVisuals![type.id];
      expect(visual.length).toBe(type.length);
      expect(visual.wheelbase).toBe(type.wheelbase);
    }
  });

  it('are drawn 40/30/20/10 when a Trip asks for a personal vehicle', () => {
    const counts = new Map<string, number>();
    const draws = 1000;
    for (let i = 0; i < draws; i++) {
      const id = registry.vehicleTypes[registry.resolveVehicle('personal', (i + 0.5) / draws)].id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual({ hatchback: 400, stationwagon: 300, mpv: 200, coupe: 100 });
  });

  it('can also be asked for by type', () => {
    expect(registry.vehicleTypes[registry.resolveVehicle('mpv', 0.99)].id).toBe('mpv');
    expect(() => registry.resolveVehicle('truck', 0)).toThrow(/truck/);
  });

  it('come in a mix over the rush hour', () => {
    const simulation = new Simulation(showcaseScenario, { plugins: simPlugins, vehicleCapacity: 256 });
    const { travellers } = simulation.world;
    const seen = new Set<number>();
    for (let i = 0; i < travellers.count; i++) seen.add(travellers.vehicleType[i]);
    expect(seen.size).toBe(4);
  });
});
