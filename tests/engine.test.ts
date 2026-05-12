import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { SeatIndex } from '../src/core/types.js';
import { playHand } from './fixtures.js';

const SEATS = [0, 1, 2, 3] as const;

describe('engine: hand completion', () => {
  for (const def of [sloppySeconds, whist, ohHell, hearts, wizard]) {
    it(`${def.id}: completes with random bot, all cards consumed`, () => {
      const state = playHand(def, randomBot, 42);
      expect(state.phase.kind).toBe('scoring');
      for (const seat of SEATS) {
        expect(state.hands[seat]).toHaveLength(0);
      }
      const totalWonCards = state.wonCards.reduce((s, h) => s + h.length, 0);
      expect(totalWonCards).toBe(def.handSize(1) * 4);
    });

    it(`${def.id}: completes with tactician bot`, () => {
      const state = playHand(def, tacticianBot, 7);
      expect(state.phase.kind).toBe('scoring');
    });
  }
});

describe('engine: scoring invariants', () => {
  it('Whist hand scores sum to handSize', () => {
    const state = playHand(whist, randomBot, 1);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    const total = state.phase.result.handScores.reduce((s, x) => s + x, 0);
    expect(total).toBe(whist.handSize(1));
  });

  it('Hearts hand scores sum to 26 (or 78 on a moon)', () => {
    const state = playHand(hearts, randomBot, 9);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    const total = state.phase.result.handScores.reduce((s, x) => s + x, 0);
    expect(total === 26 || total === 78).toBe(true);
  });

  it('Oh Hell scores are all multiples of 10 (or 0)', () => {
    const state = playHand(ohHell, randomBot, 5);
    if (state.phase.kind !== 'scoring') throw new Error('not scored');
    for (const s of state.phase.result.handScores) {
      expect(s % 10).toBe(0);
    }
  });
});

describe('engine: match accumulation', () => {
  it('finalizeHand rolls hand scores into cumulative scores', () => {
    const state = playHand(whist, randomBot, 123);
    const match = finalizeHand(whist, state, makeMatch(whist));
    expect(match.cumulativeScores.reduce((a, b) => a + b, 0)).toBe(whist.handSize(1));
  });
});

describe('engine: rejects illegal moves', () => {
  it('rejects out-of-turn play', () => {
    const rng = mulberry32(1);
    const state = dealHand(whist, makeMatch(whist), rng);
    expect(state.phase.kind).toBe('playing');
    if (state.phase.kind !== 'playing') return;
    const wrongSeat = ((state.phase.currentPlayer + 1) % 4) as SeatIndex;
    const card = state.hands[wrongSeat][0]!;
    expect(() =>
      applyMove(whist, state, { kind: 'play', seat: wrongSeat, card }),
    ).toThrow(/out of turn/);
  });

  it('rejects bidding when not in bidding phase', () => {
    const rng = mulberry32(1);
    const state = dealHand(whist, makeMatch(whist), rng);
    expect(() =>
      applyMove(whist, state, { kind: 'bid', seat: 0 as SeatIndex, bid: 3 }),
    ).toThrow(/not bidding/);
  });
});

