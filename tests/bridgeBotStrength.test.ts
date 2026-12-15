// Stage 6 strength check: the Forecaster (which reasons over determinizations —
// now with the dummy seated as KNOWN and a per-side contract reward) should
// clearly outscore Random at Bridge, head to head. This exercises the whole
// improvement: sane bidding + declarer/defender play that uses the exposed
// dummy instead of a randomly-redistributed fantasy of it.
//
// What this test is: a FIXED-SEED DETERMINISM CHECK, not a statistical
// estimate. Each board is a pure function of its seed, so the assertion
// re-plays one fixed 24-board sample. The margin is deliberately real
// (V3 hardening F4): the Forecaster side must score at least 1.2× the Random
// side in total AND win the large majority of boards, so a PRNG-order change
// that re-deals the sample cannot flip it on a hair. The weekly bench is the
// statistical gate.
//
// Observed on the current sample: Forecaster 8 800, Random 0 (every board
// goes to the Forecaster side). Random's bidding climbs to hopeless
// contracts (mostly 7-level) that it then declares and goes down in, so
// the points come from the Forecaster side defending; the per-board check
// below keeps that from degenerating into "8 800 > 0".

import { describe, expect, it } from 'vitest';
import { forecasterBot, randomBot } from '../src/bots/index.js';
import { bridge } from '../src/games/index.js';
import { budget, playHand } from './fixtures.js';

describe('bridge bot strength: Forecaster outscores Random head-to-head', () => {
  it('the Forecaster partnership (0,2) accumulates more than Random (1,3) over many boards', () => {
    const bots = [forecasterBot, randomBot, forecasterBot, randomBot];
    let forecasterTotal = 0;
    let randomTotal = 0;
    let forecasterBoards = 0;
    const HANDS = 24;
    for (let i = 0; i < HANDS; i++) {
      const state = playHand(bridge, bots, i * 97 + 5);
      if (state.phase.kind !== 'scoring') throw new Error('hand did not terminate');
      const hs = state.phase.result.handScores;
      // Partners share the same per-board value; seat 0 = Forecaster side, seat 1 = Random side.
      forecasterTotal += hs[0];
      randomTotal += hs[1];
      if (hs[0] > hs[1]) forecasterBoards++;
    }
    console.log(
      `  bridge: Forecaster ${forecasterTotal} vs Random ${randomTotal} over ${HANDS} boards; ` +
        `Forecaster side won ${forecasterBoards}/${HANDS}`,
    );
    // Both sides only ever gain points (made contracts / defensive sets), so the
    // stronger side simply accumulates more. Forecaster should win comfortably:
    // ≥ 1.2× the Random side's points, and a non-empty total so the ratio is not
    // satisfied vacuously by two zeros.
    expect(forecasterTotal).toBeGreaterThan(0);
    expect(forecasterTotal).toBeGreaterThanOrEqual(1.2 * randomTotal);
    // And board by board: at least 5 of every 6 boards (observed 24/24).
    expect(forecasterBoards).toBeGreaterThanOrEqual(Math.ceil((5 / 6) * HANDS));
  }, budget(60_000)); // ~6 s locally; 60 s is ≥ 9×.
});
