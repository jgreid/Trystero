// mulberry32 state capture: `mulberry32(rng.state())` continues the exact
// stream — the seam a persisted server resumes its deal stream on.

import { describe, expect, it } from 'vitest';
import { isSeedablePrng, mulberry32, shuffle } from '../src/modules/prng.js';
import { unseededPrng } from '../src/ui/data/unseededPrng.js';
import type { PRNG } from '../src/core/types.js';

describe('mulberry32: state()', () => {
  it('resuming from state() continues the same sequence', () => {
    const a = mulberry32(12345);
    const drawn = Array.from({ length: 10 }, () => a.next());
    expect(drawn).toHaveLength(10);
    const b = mulberry32(a.state());
    for (let i = 0; i < 100; i++) expect(b.next()).toBe(a.next());
  });

  it('a fresh generator from a seed matches state() taken before any draw', () => {
    const a = mulberry32(7);
    const b = mulberry32(a.state());
    expect(b.next()).toBe(a.next());
  });

  it('shuffles from a resumed stream match the original', () => {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    const a = mulberry32(99);
    shuffle(deck, a); // consume some stream
    const b = mulberry32(a.state());
    expect(shuffle(deck, b)).toEqual(shuffle(deck, a));
  });

  it('isSeedablePrng distinguishes mulberry32 (and unseededPrng) from an opaque PRNG', () => {
    expect(isSeedablePrng(mulberry32(1))).toBe(true);
    expect(isSeedablePrng(unseededPrng())).toBe(true);
    const opaque: PRNG = { next: () => 0.25, nextInt: (n) => Math.floor(0.25 * n) };
    expect(isSeedablePrng(opaque)).toBe(false);
  });
});
