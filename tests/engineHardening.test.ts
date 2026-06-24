// Hardening regression tests: the engine must not trust client-supplied card
// payloads beyond their `id`. A move names a card by id; the engine looks the
// card up in its own state and uses THAT object, so a forged suit/rank can't
// corrupt trick resolution, and a duplicated id can't inflate the deck.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { hearts, whist } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { InvalidMoveError } from '../src/core/types.js';
import { STANDARD_SUITS } from '../src/core/types.js';
import type { Card, SeatIndex, Suit } from '../src/core/types.js';

const otherSuit = (s: Suit): Suit => STANDARD_SUITS.find((x) => x !== s)!;

describe('engine hardening: play canonicalizes by id', () => {
  it('a forged suit/rank on a real card id is ignored — the engine uses its own card', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(7));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    const real = state.hands[seat][0]!;

    const forged: Card = { suit: otherSuit(real.suit), rank: 99, id: real.id };
    const next = applyMove(whist, state, { kind: 'play', seat, card: forged });

    if (next.phase.kind !== 'playing') throw new Error('expected playing after one card');
    const recorded = next.phase.trick.plays[0]!.card;
    // Stored play + lead suit reflect the REAL card, not the forged payload.
    expect(recorded.suit).toBe(real.suit);
    expect(recorded.rank).toBe(real.rank);
    expect(next.phase.trick.leadSuit).toBe(real.suit);
  });

  it('an unknown card id is still rejected', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(7));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    const ghost: Card = { suit: 'clubs', rank: 2, id: '__not-a-real-card' };
    expect(() => applyMove(whist, state, { kind: 'play', seat, card: ghost })).toThrow(
      InvalidMoveError,
    );
  });
});

describe('engine hardening: passSelect rejects duplicates and canonicalizes', () => {
  it('passing the same card id N times is rejected (no deck inflation)', () => {
    const state = dealHand(hearts, makeMatch(hearts), mulberry32(3));
    if (state.phase.kind !== 'passing') throw new Error('expected passing');
    const seat = 0 as SeatIndex;
    const one = state.hands[seat][0]!;
    expect(() =>
      applyMove(hearts, state, { kind: 'passSelect', seat, cards: [one, one, one] }),
    ).toThrow(InvalidMoveError);
  });

  it('a forged suit on a passed card id is canonicalized to the held card', () => {
    const state = dealHand(hearts, makeMatch(hearts), mulberry32(3));
    if (state.phase.kind !== 'passing') throw new Error('expected passing');
    const seat = 0 as SeatIndex;
    const picks = state.hands[seat].slice(0, 3);
    const forged = picks.map((c) => ({ suit: otherSuit(c.suit), rank: 99, id: c.id }));

    const next = applyMove(hearts, state, { kind: 'passSelect', seat, cards: forged });
    if (next.phase.kind !== 'passing') throw new Error('expected still passing (1 of 4 selected)');
    const stored = next.phase.pass.selections[seat]!;
    expect(stored.map((c) => c.suit)).toEqual(picks.map((c) => c.suit));
    expect(stored.map((c) => c.rank)).toEqual(picks.map((c) => c.rank));
  });

  it('total card count is preserved across a full legal pass swap', () => {
    let state = dealHand(hearts, makeMatch(hearts), mulberry32(11));
    if (state.phase.kind !== 'passing') throw new Error('expected passing');
    for (const seat of [0, 1, 2, 3] as const) {
      if (state.phase.kind !== 'passing') break;
      const picks = state.hands[seat].slice(0, 3);
      state = applyMove(hearts, state, { kind: 'passSelect', seat, cards: picks });
    }
    const total = state.hands.reduce((s, h) => s + h.length, 0);
    const ids = new Set(state.hands.flat().map((c) => c.id));
    expect(total).toBe(52);
    expect(ids.size).toBe(52); // no duplicates introduced
  });
});
