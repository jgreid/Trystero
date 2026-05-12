// Seedable pseudo-random number generator (mulberry32).
//
// Why seedable: tests must be deterministic, and Monte Carlo bots need to be
// reproducible when investigating regressions. Math.random() is banned in core.

import type { PRNG } from '../core/types.js';

export function mulberry32(seed: number): PRNG {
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
  };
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
export function unseededPrng(): PRNG {
  return mulberry32(Math.floor(Math.random() * 2 ** 31));
}
