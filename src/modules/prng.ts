// Seedable pseudo-random number generator (mulberry32).
//
// Why seedable: tests must be deterministic, and Monte Carlo bots need to be
// reproducible when investigating regressions. Math.random() is banned in core.

import type { PRNG } from '../core/types.js';

/**
 * A PRNG whose entire state is one 32-bit word that can be read back.
 * `mulberry32(rng.state())` continues the exact sequence `rng` would have
 * produced — the seam a server uses to persist and resume its deal stream
 * (a resumed room must deal the cards it WOULD have dealt, never re-deal
 * ones players already saw).
 */
export interface SeedablePRNG extends PRNG {
  /** The current state word. Feed it to `mulberry32` to resume the stream. */
  state(): number;
}

export function mulberry32(seed: number): SeedablePRNG {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    nextInt(n: number) {
      return Math.floor(this.next() * n);
    },
    state() {
      return state;
    },
  };
}

/** Whether `rng` exposes its state word (every `mulberry32` does). */
export function isSeedablePrng(rng: PRNG): rng is SeedablePRNG {
  return typeof (rng as Partial<SeedablePRNG>).state === 'function';
}

/** Fisher-Yates shuffle using the given PRNG. Returns a new array. */
export function shuffle<T>(arr: readonly T[], rng: PRNG): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng.nextInt(i + 1);
    const ai = a[i] as T;
    const aj = a[j] as T;
    a[i] = aj;
    a[j] = ai;
  }
  return a;
}

/** PRNG seeded from Math.random — for non-test code paths. */
export function unseededPrng(): SeedablePRNG {
  return mulberry32(Math.floor(Math.random() * 2 ** 31));
}
