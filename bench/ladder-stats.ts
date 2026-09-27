// Pure statistics for the empirical-ladder gate (bench/empirical-ladder.ts).
//
// Kept separate from the runner so the decision rule is unit-tested
// (tests/bench-ladder-stats.test.ts) without playing a single hand.
//
// The statistic: every row produces one number per independent hand/board
// (a win-share row: the seat-0 bot's credit for that hand, 1, 1/k on a k-way
// tie, or 0; the Bridge row: that board's net points). Hands are independent
// (each has its own deal seed), so the pooled sample over all seeds is an iid
// sample and the mean's standard error is s/√n with s the sample standard
// deviation (n−1 denominator). For a 0/1 outcome s²·(n−1)/n is exactly the
// binomial p(1−p); using the sample variance instead also covers the tie
// credits and the unbounded Bridge points. The 95 % interval is the normal
// approximation mean ± 1.96·SE, which is sound at the pooled sizes the gate
// runs (≥ ~1000 per row); at a tiny smoke N it is only indicative.
//
// We deliberately do NOT use the seed-to-seed spread: with three seeds it has
// two degrees of freedom (t₀.₉₇₅ = 4.30), so the interval would be both very
// wide and itself very noisy. The seeds are there to widen the deal sample and
// to make "one unlucky seed" visible in the per-seed column, not to be the unit
// of replication.

/** Two-sided 95 % normal quantile. */
export const Z95 = 1.959963984540054;

export interface SampleSummary {
  /** Pooled sample count. */
  readonly n: number;
  readonly mean: number;
  /** Sample standard deviation (n−1 denominator; 0 when n < 2). */
  readonly sd: number;
  /** Standard error of the mean: sd / √n. */
  readonly se: number;
  /** 95 % confidence interval for the mean: mean ± Z95·se. */
  readonly lo: number;
  readonly hi: number;
}

export function summarize(samples: readonly number[]): SampleSummary {
  const n = samples.length;
  if (n === 0) return { n: 0, mean: NaN, sd: NaN, se: NaN, lo: NaN, hi: NaN };
  let sum = 0;
  for (const x of samples) sum += x;
  const mean = sum / n;
  let ss = 0;
  for (const x of samples) ss += (x - mean) ** 2;
  const sd = n > 1 ? Math.sqrt(ss / (n - 1)) : 0;
  const se = sd / Math.sqrt(n);
  return { n, mean, sd, se, lo: mean - Z95 * se, hi: mean + Z95 * se };
}

export interface GateDecision {
  readonly passed: boolean;
  /**
   * How far the baseline lies outside the confidence interval (0 when it is
   * inside; always ≥ 0). The row fails when this exceeds the tolerance.
   */
  readonly outside: number;
}

/**
 * The gate rule: pass unless the recorded baseline lies outside the 95 %
 * interval of the observed mean by MORE than `tolerance` (same units as the
 * samples). Equivalently, fail iff baseline < lo − tol or baseline > hi + tol.
 */
export function gateDecision(summary: SampleSummary, baseline: number, tolerance: number): GateDecision {
  if (!Number.isFinite(summary.mean)) return { passed: false, outside: Infinity };
  const outside = baseline < summary.lo ? summary.lo - baseline : baseline > summary.hi ? baseline - summary.hi : 0;
  return { passed: outside <= tolerance, outside };
}

/**
 * The per-hand deal seeds a (baseSeed, N) run consumes are baseSeed + i·1009
 * for i < N, and the per-hand bot streams reach +1003 past each. Returns the
 * pairs of base seeds whose ranges intersect — two such seeds would replay
 * some of the same deals and the pooled hands would not be independent.
 */
export function overlappingSeeds(seeds: readonly number[], n: number): [number, number][] {
  const span = (n - 1) * 1009 + 1003;
  const out: [number, number][] = [];
  const sorted = [...seeds].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (sorted[j]! - sorted[i]! <= span) out.push([sorted[i]!, sorted[j]!]);
    }
  }
  return out;
}
