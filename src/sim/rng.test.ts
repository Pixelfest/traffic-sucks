import { describe, expect, it } from 'vitest';
import { Rng } from './rng';

describe('Rng', () => {
  it('repeats the same numbers for the same seed and key', () => {
    const a = Rng.stream(42, 'traveller:1');
    const b = Rng.stream(42, 'traveller:1');
    expect(Array.from({ length: 5 }, () => a.next())).toEqual(Array.from({ length: 5 }, () => b.next()));
  });

  it('gives different keys and seeds different streams', () => {
    expect(Rng.stream(42, 'a').next()).not.toBe(Rng.stream(42, 'b').next());
    expect(Rng.stream(42, 'a').next()).not.toBe(Rng.stream(43, 'a').next());
  });

  it('stays within range', () => {
    const rng = new Rng(7);
    for (let i = 0; i < 1000; i++) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});
