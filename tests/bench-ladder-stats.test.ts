// Bench gate statistics (bench/ladder-stats.ts): the per-row confidence
// intervals, seed overlap and the pass / fail decision the weekly gate uses.
import { describe, expect, it } from 'vitest';
import { gateDecision, overlappingSeeds, summarize, Z95 } from '../bench/ladder-stats.js';

describe('bench gate statistics (bench/ladder-stats.ts)', () => {
  it('summarize: mean, n−1 sample SD, SE and the 95% interval', () => {
    const s = summarize([1, 0, 1, 0]);
    expect(s.n).toBe(4);
    expect(s.mean).toBe(0.5);
    expect(s.sd).toBeCloseTo(Math.sqrt(1 / 3), 12);
    expect(s.se).toBeCloseTo(Math.sqrt(1 / 3) / 2, 12);
    expect(s.lo).toBeCloseTo(0.5 - Z95 * s.se, 12);
    expect(s.hi).toBeCloseTo(0.5 + Z95 * s.se, 12);
  });

  it('summarize: for 0/1 outcomes the SE matches the binomial SE up to the n/(n−1) factor', () => {
    const n = 1000;
    const samples = Array.from({ length: n }, (_, i) => (i < 300 ? 1 : 0));
    const s = summarize(samples);
    expect(s.mean).toBeCloseTo(0.3, 12);
    expect(s.se).toBeCloseTo(Math.sqrt((0.3 * 0.7) / n) * Math.sqrt(n / (n - 1)), 12);
  });

  it('summarize: degenerate inputs', () => {
    expect(summarize([]).n).toBe(0);
    expect(Number.isNaN(summarize([]).mean)).toBe(true);
    const one = summarize([7]);
    expect(one).toMatchObject({ n: 1, mean: 7, sd: 0, se: 0, lo: 7, hi: 7 });
  });

  it('gateDecision: passes inside the CI and within tolerance of it, fails beyond', () => {
    const s = { n: 100, mean: 30, sd: 10, se: 1, lo: 28, hi: 32 };
    expect(gateDecision(s, 30, 0)).toEqual({ passed: true, outside: 0 });
    expect(gateDecision(s, 28, 0)).toEqual({ passed: true, outside: 0 });
    expect(gateDecision(s, 34.5, 3)).toEqual({ passed: true, outside: 2.5 });
    expect(gateDecision(s, 35.5, 3)).toEqual({ passed: false, outside: 3.5 });
    expect(gateDecision(s, 24.5, 3)).toEqual({ passed: false, outside: 3.5 });
    expect(gateDecision({ ...s, mean: NaN }, 30, 3).passed).toBe(false);
  });

  it('overlappingSeeds: flags base seeds whose per-hand seed ranges intersect', () => {
    expect(overlappingSeeds([17, 10_000_017, 20_000_017], 500)).toEqual([]);
    expect(overlappingSeeds([17, 10_000_017, 20_000_017], 9_000)).toEqual([]);
    expect(overlappingSeeds([17, 1_017], 2)).toEqual([[17, 1_017]]);
    expect(overlappingSeeds([20_017, 17], 100)).toEqual([[17, 20_017]]);
  });
});
