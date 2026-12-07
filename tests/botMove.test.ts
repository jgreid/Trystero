// Bot-move safety net (src/core/botMove.ts).
//
// A bot's candidate move is re-validated by the real drivers; an illegal one is
// swapped for a guaranteed-legal fallback so the match can't wedge on that seat.
// These tests pin the fallback's legality per phase and the substitution logic.

import { describe, expect, it } from 'vitest';
import {
  applyBotMoveWithFallback,
  chooseMoveForPhase,
  fallbackMove,
  legalizeBotMove,
} from '../src/core/botMove.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { whist, hearts, ohHell, bridge } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';

function dealt(def: GameDef, seed: number, targetScore: number): HandState {
  return dealHand(def, makeMatch(def, { targetScore }), mulberry32(seed));
}

/** A card id that no real deck ever mints, so `applyMove` rejects it. */
const NOT_IN_HAND: Move = { kind: 'play', seat: 0, card: { suit: 'clubs', rank: 2, id: '__not-in-hand' } };

describe('fallbackMove: always produces a legal move for the phase', () => {
  it('playing → a card the engine accepts', () => {
    const state = dealt(whist, 1, 30);
    expect(state.phase.kind).toBe('playing');
    const seat = state.phase.kind === 'playing' ? state.phase.currentPlayer : (0 as SeatIndex);
    const fb = fallbackMove(whist, state, seat);
    expect(fb).not.toBeNull();
    // The fallback must apply without throwing.
    expect(() => applyMove(whist, state, fb!)).not.toThrow();
  });

  it('bidding → a bid the engine accepts (hook-aware)', () => {
    const state = dealt(ohHell, 2, 50);
    expect(state.phase.kind).toBe('bidding');
    const seat = state.phase.kind === 'bidding' ? state.phase.bidder : (0 as SeatIndex);
    const fb = fallbackMove(ohHell, state, seat);
    expect(fb?.kind).toBe('bid');
    expect(() => applyMove(ohHell, state, fb!)).not.toThrow();
  });

  it('passing → the right number of owned cards', () => {
    const state = dealt(hearts, 3, 100);
    // Hearts hand 1 opens in the passing phase (direction is a function of the
    // hand number, not the seed).
    expect(state.phase.kind).toBe('passing');
    const fb = fallbackMove(hearts, state, 0);
    expect(fb?.kind).toBe('passSelect');
    if (fb?.kind === 'passSelect') {
      expect(fb.cards).toHaveLength(hearts.passing?.passSize ?? 0);
    }
    expect(() => applyMove(hearts, state, fb!)).not.toThrow();
  });

  it('auction → a pass, which is always a legal call', () => {
    const state = dealt(bridge, 4, 500);
    expect(state.phase.kind).toBe('auction');
    const seat = state.phase.kind === 'auction' ? state.phase.toCall : (0 as SeatIndex);
    const fb = fallbackMove(bridge, state, seat);
    expect(fb).toEqual({ kind: 'call', seat, call: { kind: 'pass' } });
    expect(() => applyMove(bridge, state, fb!)).not.toThrow();
  });

  it('scoring → null (no move expected)', () => {
    const state = dealt(whist, 1, 30);
    const scoring: HandState = {
      ...state,
      phase: {
        kind: 'scoring',
        result: {
          handScores: [0, 0, 0, 0],
          raw: [0, 0, 0, 0],
          floored: [false, false, false, false],
          breakdown: [{}, {}, {}, {}],
        },
      },
    };
    expect(fallbackMove(whist, scoring, 0)).toBeNull();
  });
});

describe('applyBotMoveWithFallback', () => {
  it('applies a legal candidate unchanged', () => {
    const state = dealt(whist, 5, 30);
    const seat = state.phase.kind === 'playing' ? state.phase.currentPlayer : (0 as SeatIndex);
    const card = whist.legalMoves(state, seat)[0]!;
    const candidate: Move = { kind: 'play', seat, card };
    let fired = false;
    const applied = applyBotMoveWithFallback(whist, state, seat, candidate, () => {
      fired = true;
    });
    expect(fired).toBe(false);
    expect(applied?.move).toEqual(candidate);
    expect(applied?.next).toEqual(applyMove(whist, state, candidate));
  });

  it('substitutes a legal fallback for an illegal candidate and reports it', () => {
    const state = dealt(whist, 6, 30);
    const seat = state.phase.kind === 'playing' ? state.phase.currentPlayer : (0 as SeatIndex);
    const illegal: Move = { ...NOT_IN_HAND, seat };
    let report: { candidate: Move; fallback: Move | null } | null = null;
    const applied = applyBotMoveWithFallback(whist, state, seat, illegal, (candidate, fallback) => {
      report = { candidate, fallback };
    });
    // The fallback was applied and advanced the state.
    expect(applied).not.toBeNull();
    expect(applied?.move).not.toEqual(illegal);
    expect(applied?.next.phase.kind).toBeDefined();
    // …and the illegal move was reported.
    expect(report).not.toBeNull();
    expect(report!.candidate).toEqual(illegal);
    expect(report!.fallback).toEqual(applied?.move);
  });

  it('returns null when no move can be produced (scoring phase)', () => {
    const state = dealt(whist, 7, 30);
    const scoring: HandState = {
      ...state,
      phase: {
        kind: 'scoring',
        result: {
          handScores: [0, 0, 0, 0],
          raw: [0, 0, 0, 0],
          floored: [false, false, false, false],
          breakdown: [{}, {}, {}, {}],
        },
      },
    };
    // A stray candidate against a terminal phase yields no applied move.
    expect(applyBotMoveWithFallback(whist, scoring, 0, { ...NOT_IN_HAND })).toBeNull();
  });
});

describe('legalizeBotMove', () => {
  it('returns a legal candidate as-is', () => {
    const state = dealt(whist, 8, 30);
    const seat = state.phase.kind === 'playing' ? state.phase.currentPlayer : (0 as SeatIndex);
    const card = whist.legalMoves(state, seat)[0]!;
    const candidate: Move = { kind: 'play', seat, card };
    expect(legalizeBotMove(whist, state, seat, candidate)).toEqual(candidate);
  });

  it('returns a legal fallback for an illegal candidate', () => {
    const state = dealt(whist, 9, 30);
    const seat = state.phase.kind === 'playing' ? state.phase.currentPlayer : (0 as SeatIndex);
    const illegal: Move = { ...NOT_IN_HAND, seat };
    const safe = legalizeBotMove(whist, state, seat, illegal);
    expect(safe).not.toBeNull();
    expect(safe).not.toEqual(illegal);
    expect(() => applyMove(whist, state, safe!)).not.toThrow();
  });
});

describe('chooseMoveForPhase: the one driver (C4)', () => {
  const bidless = { id: 'bidless', chooseCard: () => { throw new Error('unused'); } };

  it('a bot without chooseBid bids the hook-aware fallback, never a bare 0', () => {
    // Oh Hell hand 1: seat 0 deals and bids last on ten cards. Seat 1 bids 10,
    // seats 2 and 3 bid 0, so the hook forbids the dealer's 0.
    let state = dealt(ohHell, 1, 50);
    for (const bid of [10, 0, 0]) {
      if (state.phase.kind !== 'bidding') throw new Error('expected bidding');
      state = applyMove(ohHell, state, { kind: 'bid', seat: state.phase.bidder, bid });
    }
    expect(state.phase.kind === 'bidding' && state.phase.bidder).toBe(0);
    expect(state.phase.kind === 'bidding' && state.phase.hookForbidden).toBe(0);
    const move = chooseMoveForPhase(bidless, { state, def: ohHell, seat: 0, rng: mulberry32(1) });
    expect(move).toEqual({ kind: 'bid', seat: 0, bid: 1 });
    expect(() => applyMove(ohHell, state, move!)).not.toThrow();
  });

  it('a bot without choosePass passes its first cards; without chooseCall, a random legal call', () => {
    const passing = dealt(hearts, 2, 100);
    const pass = chooseMoveForPhase(bidless, { state: passing, def: hearts, seat: 0, rng: mulberry32(1) });
    expect(pass).toEqual({ kind: 'passSelect', seat: 0, cards: passing.hands[0].slice(0, 3) });
    const auction = dealt(bridge, 3, 500);
    if (auction.phase.kind !== 'auction') throw new Error('expected auction');
    const seat = auction.phase.toCall;
    const call = chooseMoveForPhase(bidless, { state: auction, def: bridge, seat, rng: mulberry32(5) });
    expect(call?.kind).toBe('call');
    expect(() => applyMove(bridge, auction, call!)).not.toThrow();
  });

  it('scoring has no move', () => {
    const state = dealt(whist, 1, 30);
    expect(chooseMoveForPhase(bidless, { state: { ...state, phase: { kind: 'scoring' } } as unknown as HandState, def: whist, seat: 0, rng: mulberry32(1) })).toBeNull();
  });
});
