// Stage 6 strength check: the Forecaster (which reasons over determinizations —
// now with the dummy seated as KNOWN and a per-side contract reward) should
// clearly outscore Random at Bridge, head to head. This exercises the whole
// improvement: sane bidding + declarer/defender play that uses the exposed
// dummy instead of a randomly-redistributed fantasy of it.

import { describe, expect, it } from 'vitest';
import { forecasterBot, randomBot } from '../src/bots/index.js';
import { bridge } from '../src/games/index.js';
import { playHand } from './fixtures.js';

describe('bridge bot strength: Forecaster outscores Random head-to-head', () => {
  it('the Forecaster partnership (0,2) accumulates more than Random (1,3) over many boards', () => {
    const bots = [forecasterBot, randomBot, forecasterBot, randomBot];
    let forecasterTotal = 0;
    let randomTotal = 0;
    const HANDS = 24;
    for (let i = 0; i < HANDS; i++) {
      const state = playHand(bridge, bots, i * 97 + 5);
      if (state.phase.kind !== 'scoring') throw new Error('hand did not terminate');
      const hs = state.phase.result.handScores;
      // Partners share the same per-board value; seat 0 = Forecaster side, seat 1 = Random side.
      forecasterTotal += hs[0];
      randomTotal += hs[1];
    }
    // Both sides only ever gain points (made contracts / defensive sets), so the
    // stronger side simply accumulates more. Forecaster should win comfortably.
    expect(forecasterTotal).toBeGreaterThan(randomTotal);
  }, 120_000);
});
