import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { simulateToScoring } from '../src/modules/simulator.js';
import { mulberry32 } from '../src/modules/prng.js';
import { tacticianBot, randomBot } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import type { GameDef } from '../src/core/types.js';

function policiesForBot(def: GameDef, bot: typeof tacticianBot, seed: number) {
  return {
    play: (state: import('../src/core/types.js').HandState, seat: import('../src/core/types.js').SeatIndex) =>
      bot.chooseCard({ state, def, seat, rng: mulberry32(seed + seat * 7) }),
    bid: (state: import('../src/core/types.js').HandState, seat: import('../src/core/types.js').SeatIndex) =>
      bot.chooseBid!({ state, def, seat, rng: mulberry32(seed + seat * 11) }),
    pass: (state: import('../src/core/types.js').HandState, seat: import('../src/core/types.js').SeatIndex) =>
      bot.choosePass!({ state, def, seat, rng: mulberry32(seed + seat * 13) }),
  };
}

describe('simulator: reaches scoring from initial state', () => {
  for (const def of [sloppySeconds, whist, ohHell, hearts, wizard]) {
    it(`${def.id}: tactician policy plays to scoring`, () => {
      const rng = mulberry32(31);
      const state = dealHand(def, makeMatch(def), rng);
      const final = simulateToScoring(def, state, policiesForBot(def, tacticianBot, 31));
      expect(final.phase.kind).toBe('scoring');
    });

    it(`${def.id}: total tricks resolved = handSize`, () => {
      const rng = mulberry32(57);
      const state = dealHand(def, makeMatch(def), rng);
      const final = simulateToScoring(def, state, policiesForBot(def, randomBot, 57));
      expect(final.completedTricks).toHaveLength(def.handSize(1));
    });

    it(`${def.id}: all cards consumed`, () => {
      const rng = mulberry32(83);
      const state = dealHand(def, makeMatch(def), rng);
      const final = simulateToScoring(def, state, policiesForBot(def, tacticianBot, 83));
      for (const seat of [0, 1, 2, 3] as const) {
        expect(final.hands[seat]).toHaveLength(0);
      }
    });
  }
});

describe('simulator: stops at scoring even if called again', () => {
  it('idempotent at scoring phase', () => {
    const rng = mulberry32(7);
    const state = dealHand(whist, makeMatch(whist), rng);
    const final = simulateToScoring(whist, state, policiesForBot(whist, tacticianBot, 7));
    expect(final.phase.kind).toBe('scoring');
    const again = simulateToScoring(whist, final, policiesForBot(whist, tacticianBot, 7));
    expect(again).toBe(final);
  });
});
