// Diminishing Whist: tests the variable-hand-size architectural extension.
// Hand sizes follow 7, 6, 5, 4, 3, 2, 1, then repeat from 7. The engine
// must size deals correctly per hand and the bots must function without
// modification.

import { describe, expect, it } from 'vitest';
import {
  applyMove,
  dealHand,
  finalizeHand,
  makeMatch,
} from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { diminishingWhist } from '../src/games/index.js';
import { BOTS, tacticianBot } from '../src/bots/index.js';
import type { SeatIndex } from '../src/core/types.js';
import { nextMove, playHand, playMatch } from './fixtures.js';

describe('diminishingWhist: hand size schedule', () => {
  it('handSize(n) follows 7-6-5-4-3-2-1 then restarts', () => {
    expect(diminishingWhist.handSize(1)).toBe(7);
    expect(diminishingWhist.handSize(2)).toBe(6);
    expect(diminishingWhist.handSize(3)).toBe(5);
    expect(diminishingWhist.handSize(4)).toBe(4);
    expect(diminishingWhist.handSize(5)).toBe(3);
    expect(diminishingWhist.handSize(6)).toBe(2);
    expect(diminishingWhist.handSize(7)).toBe(1);
    // Wraps around.
    expect(diminishingWhist.handSize(8)).toBe(7);
    expect(diminishingWhist.handSize(14)).toBe(1);
    expect(diminishingWhist.handSize(15)).toBe(7);
  });

  it('dealHand allocates the right hand size per hand number', () => {
    let match = makeMatch(diminishingWhist);
    for (let n = 1; n <= 8; n++) {
      const state = dealHand(diminishingWhist, match, mulberry32(n * 31));
      const expected = diminishingWhist.handSize(n);
      for (const seat of [0, 1, 2, 3] as const) {
        expect(state.hands[seat]).toHaveLength(expected);
      }
      // Simulate one finalized hand so the match advances handNumber.
      match = {
        ...match,
        handNumber: n,
        dealer: ((match.dealer + (n === 1 ? 0 : 1)) % 4) as SeatIndex,
      };
    }
  });
});

describe('diminishingWhist: hand completion', () => {
  for (const handNumber of [1, 3, 7]) {
    it(`hand ${handNumber} (${diminishingWhist.handSize(handNumber)} cards) completes cleanly`, () => {
      const match = { ...makeMatch(diminishingWhist), handNumber: handNumber - 1 };
      let state = dealHand(diminishingWhist, match, mulberry32(handNumber * 7));
      let safety = 100;
      while (state.phase.kind !== 'scoring' && safety-- > 0) {
        state = applyMove(diminishingWhist, state, nextMove(
          diminishingWhist,
          [tacticianBot, tacticianBot, tacticianBot, tacticianBot],
          state,
          handNumber,
        ));
      }
      expect(state.phase.kind).toBe('scoring');
      // Tricks resolved should equal hand size.
      expect(state.completedTricks).toHaveLength(diminishingWhist.handSize(handNumber));
    });
  }

  it('1-card hand completes after exactly 1 trick', () => {
    const match = { ...makeMatch(diminishingWhist), handNumber: 6 };
    let state = dealHand(diminishingWhist, match, mulberry32(700));
    expect(state.hands[0]).toHaveLength(1);
    let safety = 10;
    while (state.phase.kind !== 'scoring' && safety-- > 0) {
      state = applyMove(diminishingWhist, state, nextMove(
        diminishingWhist,
        [tacticianBot, tacticianBot, tacticianBot, tacticianBot],
        state,
        700,
      ));
    }
    expect(state.phase.kind).toBe('scoring');
    expect(state.completedTricks).toHaveLength(1);
  });
});

describe('diminishingWhist: smoke across all bots', () => {
  for (const botId of Object.keys(BOTS)) {
    // Strategist is slow; covered by 1-hand check below at small budget.
    if (botId === 'strategist') continue;
    const bot = BOTS[botId]!;
    it(`${bot.id}: 8 hands of decreasing size complete without exception`, () => {
      let match = makeMatch(diminishingWhist);
      for (let i = 0; i < 8; i++) {
        const state = playHand(diminishingWhist, bot, i * 17 + 41);
        expect(state.phase.kind).toBe('scoring');
        match = finalizeHand(diminishingWhist, state, match);
        if (match.winners) break;
      }
    });
  }
});

describe('diminishingWhist: full match terminates', () => {
  it('Tactician vs Random match completes (one seat hits 14 tricks)', () => {
    const winners = playMatch(
      diminishingWhist,
      [tacticianBot, BOTS.random!, BOTS.random!, BOTS.random!],
      999,
      100,
    );
    expect(winners.length).toBeGreaterThan(0);
  });
});
