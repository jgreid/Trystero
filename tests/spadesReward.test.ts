// The Spades search-bot reward charges each bag its expected sandbag cost
// (ROADMAP 5), so Forecaster / Strategist stop valuing an overtrick at +1.

import { describe, expect, it } from 'vitest';
import { spades } from '../src/games/index.js';
import { terminalReward } from '../src/bots/reward.js';
import { SPADES_BAG_PENALTY, SPADES_BAG_THRESHOLD, spadesHandBags, spadesSeatReward } from '../src/modules/scoring.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { forecasterBot } from '../src/bots/index.js';
import { playHand } from './fixtures.js';

const S = (n: number): SeatIndex => n as SeatIndex;
const perBag = SPADES_BAG_PENALTY / SPADES_BAG_THRESHOLD;

describe('spadesSeatReward', () => {
  it('is the hand score minus 10 per bag of the seat\'s team, and 0 before scoring', () => {
    const dealt = dealHand(spades, makeMatch(spades), mulberry32(2));
    expect(spadesSeatReward(dealt, S(0))).toBe(0);
    const s: HandState = playHand(spades, forecasterBot, 3);
    if (s.phase.kind !== 'scoring') throw new Error('expected scoring');
    const bags = spadesHandBags(s);
    for (const seat of [0, 1, 2, 3] as const) {
      const team = seat % 2 === 0 ? 0 : 1;
      expect(spadesSeatReward(s, seat)).toBe(s.phase.result.handScores[seat] - perBag * bags[team]);
    }
    expect(perBag).toBe(10);
  });

  it('feeds terminalReward: a bag is worth −9 net to its team, and the reward stays in [0, scale]', () => {
    const scale = spades.botHints.mctsRewardScale;
    let sawBags = false;
    for (let seed = 1; seed <= 6; seed++) {
      const s = playHand(spades, forecasterBot, seed);
      if (s.phase.kind !== 'scoring') throw new Error('expected scoring');
      const bags = spadesHandBags(s);
      for (const seat of [0, 1, 2, 3] as const) {
        const r = terminalReward(spades, s, seat);
        expect(r).toBeGreaterThanOrEqual(0);
        expect(r).toBeLessThanOrEqual(scale);
        const team = seat % 2 === 0 ? 0 : 1;
        expect(r).toBe(s.phase.result.handScores[seat] - perBag * bags[team] + spades.botHints.negativeScoreShift);
        if (bags[team] > 0) sawBags = true;
      }
    }
    expect(sawBags).toBe(true);
  });
});
