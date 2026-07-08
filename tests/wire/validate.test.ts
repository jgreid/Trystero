// validateMove: structured rejection vs throw.

import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { ohHell, whist } from '../../src/games/index.js';
import { validateMove } from '../../src/wire/validate.js';
import type { SeatIndex } from '../../src/core/types.js';

describe('validateMove: ok path', () => {
  it('returns new state on legal play', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(1));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    const card = state.hands[seat][0]!;
    const result = validateMove(whist, state, { kind: 'play', seat, card });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.state).not.toBe(state);
      expect(result.state.hands[seat]).not.toContain(card);
    }
  });
});

describe('validateMove: rejection codes', () => {
  it('not-your-turn on out-of-order play', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(2));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const wrongSeat = ((state.phase.currentPlayer + 1) % 4) as SeatIndex;
    const card = state.hands[wrongSeat][0]!;
    const result = validateMove(whist, state, { kind: 'play', seat: wrongSeat, card });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('not-your-turn');
  });

  it('not-your-turn when bidding in non-bidding phase', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(3));
    const result = validateMove(whist, state, { kind: 'bid', seat: 0 as SeatIndex, bid: 3 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('not-your-turn');
  });

  it('illegal-move on bid outside range', () => {
    const state = dealHand(ohHell, makeMatch(ohHell), mulberry32(4));
    if (state.phase.kind !== 'bidding') throw new Error('expected bidding');
    const result = validateMove(ohHell, state, {
      kind: 'bid',
      seat: state.phase.bidder,
      bid: 99,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('illegal-move');
  });
});

describe('validateMove: classification is not steered by client-supplied ids', () => {
  // Regression: classify() used unanchored regexes over the error message,
  // but the client-supplied card id is interpolated into "play: <id> is not
  // legal" — a crafted id containing "out of turn" flipped the code from
  // 'illegal-move' to 'not-your-turn'.
  it('illegal-move for a forged id containing "out of turn"', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(5));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    const result = validateMove(whist, state, {
      kind: 'play',
      seat,
      card: { suit: 'clubs', rank: 2, id: 'totally out of turn' },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('illegal-move');
  });

  it('illegal-move for a forged id mimicking the wrong-phase message', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(6));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    const result = validateMove(whist, state, {
      kind: 'play',
      seat,
      card: { suit: 'clubs', rank: 2, id: 'z phase is x, not playing' },
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe('illegal-move');
  });
});
