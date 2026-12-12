import { describe, expect, it } from 'vitest';
import { crossroads } from '../../../scenarios/fixtures';
import { Simulation, TICK_RATE } from '../../../sim/simulation';
import { simPlugins } from '../../sim';

/** Drives one car from the west arm to `to` and records its axles every tick. */
function drive(to: string) {
  // A coupe, by type id: its wheelbase is 2.7 m.
  const trips = [{ id: 'car', vehicle: 'coupe', from: 'west.ab', to: `${to}.ba`, departAt: 0 }];
  const simulation = new Simulation(crossroads(trips), { plugins: simPlugins, vehicleCapacity: 8 });
  const { vehicles } = simulation.world;
  const samples: { fx: number; fz: number; rx: number; rz: number; steer: number }[] = [];
  for (let tick = 0; tick < 60 * TICK_RATE && simulation.world.arrivals.length === 0; tick++) {
    simulation.step();
    if (!vehicles.alive[0]) continue;
    samples.push({
      fx: vehicles.frontX[0],
      fz: vehicles.frontZ[0],
      rx: vehicles.rearX[0],
      rz: vehicles.rearZ[0],
      steer: vehicles.steer[0],
    });
  }
  return samples;
}

describe('vehicle body', () => {
  it('keeps the axles one wheelbase apart', () => {
    for (const s of drive('north')) expect(Math.hypot(s.fx - s.rx, s.fz - s.rz)).toBeCloseTo(2.7, 6);
  });

  it('steers left for a left turn, right for a right turn, and straightens out afterwards', () => {
    // From the west heading east, north is a left turn and south a right turn.
    const left = drive('north');
    const right = drive('south');
    expect(Math.max(...left.map((s) => s.steer))).toBeGreaterThan(0.15);
    expect(Math.min(...right.map((s) => s.steer))).toBeLessThan(-0.15);
    expect(Math.abs(left.at(-1)!.steer)).toBeLessThan(0.01);
    expect(Math.abs(right.at(-1)!.steer)).toBeLessThan(0.01);
  });

  it('lets the rear wheels cut inside the curve the front wheels follow', () => {
    // A right turn bends around the corner at south-west of the centre; the rear axle passes closer.
    const samples = drive('south');
    const corner = { x: -8, z: 8 };
    const closest = (key: 'f' | 'r') =>
      Math.min(...samples.map((s) => Math.hypot(s[`${key}x`] - corner.x, s[`${key}z`] - corner.z)));
    expect(closest('r')).toBeLessThan(closest('f'));
  });
});
