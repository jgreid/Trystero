// Hardening regression tests: the engine must not trust client-supplied card
// payloads beyond their `id`. A move names a card by id; the engine looks the
// card up in its own state and uses THAT object, so a forged suit/rank can't
// corrupt trick resolution, and a duplicated id can't inflate the deck.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { ALL_GAMES, hearts, ohHell, whist } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { InvalidMoveError, fallbackBid } from '../src/core/types.js';
import { STANDARD_SUITS } from '../src/core/types.js';
import type { Card, GameDef, MatchState, SeatIndex, Suit } from '../src/core/types.js';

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

// ─── Bidding hardening: whole-number bids + hook-aware driver fallback ──────

describe('engine hardening: bids must be whole trick counts', () => {
  const ohHellBidState = () => {
    const s = dealHand(ohHell, makeMatch(ohHell), mulberry32(3));
    if (s.phase.kind !== 'bidding') throw new Error('expected bidding');
    return s;
  };

  it('rejects a fractional bid (only the wire schema caught this before)', () => {
    const s = ohHellBidState();
    if (s.phase.kind !== 'bidding') throw new Error('expected bidding');
    const seat = s.phase.bidder;
    expect(() => applyMove(ohHell, s, { kind: 'bid', seat, bid: 1.5 })).toThrow(InvalidMoveError);
  });

  it('rejects a NaN bid', () => {
    const s = ohHellBidState();
    if (s.phase.kind !== 'bidding') throw new Error('expected bidding');
    const seat = s.phase.bidder;
    expect(() => applyMove(ohHell, s, { kind: 'bid', seat, bid: NaN })).toThrow(InvalidMoveError);
  });

  it('still accepts an ordinary whole-number bid', () => {
    const s = ohHellBidState();
    if (s.phase.kind !== 'bidding') throw new Error('expected bidding');
    const seat = s.phase.bidder;
    expect(() => applyMove(ohHell, s, { kind: 'bid', seat, bid: 2 })).not.toThrow();
  });
});

describe('fallbackBid: shared bot-driver default', () => {
  it('defaults to 0, but bids 1 when the hook forbids 0', () => {
    expect(fallbackBid(null)).toBe(0);
    expect(fallbackBid(3)).toBe(0);
    expect(fallbackBid(0)).toBe(1);
  });

  it('is always legal for the Oh Hell dealer even when 0 is hook-forbidden (no wedge)', () => {
    // Drive Oh Hell bidding so the dealer (seat 0; firstBidder is dealer+1 = 1)
    // faces hookForbidden === 0 — the first three bids sum to the hand size (10).
    let s = dealHand(ohHell, makeMatch(ohHell), mulberry32(1));
    for (const bid of [4, 4, 2]) {
      if (s.phase.kind !== 'bidding') throw new Error('expected bidding');
      s = applyMove(ohHell, s, { kind: 'bid', seat: s.phase.bidder, bid });
    }
    if (s.phase.kind !== 'bidding') throw new Error('expected bidding (dealer on the clock)');
    expect(s.phase.bidder).toBe(0); // the dealer
    expect(s.phase.hookForbidden).toBe(0);
    // The shared fallback bids 1 here, which the engine accepts — previously a
    // bare-0 default would have been rejected and wedged the turn.
    const bid = fallbackBid(s.phase.hookForbidden);
    expect(bid).toBe(1);
    const next = applyMove(ohHell, s, { kind: 'bid', seat: s.phase.bidder, bid });
    expect(next.phase.kind).toBe('playing'); // all four bids in → play begins
  });
});

describe('engine hardening: dealHand asserts the hook-rule invariant (C7)', () => {
  // The hook forbids only the DEALER's bid, which is correct only when the
  // dealer bids last, i.e. bidding opens at dealer+1.
  const matchAtHand = (def: GameDef, handNumber: number, dealer: SeatIndex): MatchState => ({
    ...makeMatch(def),
    handNumber,
    dealer,
  });

  it('throws for a hookRule def whose bidding.firstBidder is not dealer+1', () => {
    const bidding = ohHell.bidding!;
    const broken: GameDef = {
      ...ohHell,
      id: 'brokenHookFirstBidder',
      bidding: { ...bidding, firstBidder: ({ dealer }) => dealer },
    };
    expect(() => dealHand(broken, makeMatch(broken), mulberry32(1))).toThrow(
      /brokenHookFirstBidder has hookRule but bidding\.firstBidder is seat 0 for dealer 0.*dealer\+1 \(seat 1\)/,
    );
  });

  it('throws for a hookRule def whose initialHandState opens bidding at the wrong seat', () => {
    const broken: GameDef = {
      ...ohHell,
      id: 'brokenHookInitial',
      initialHandState: (ctx) => {
        const init = ohHell.initialHandState(ctx);
        return { ...init, phase: { kind: 'bidding', bidder: ((ctx.dealer + 2) % 4) as SeatIndex, bids: [null, null, null, null], hookForbidden: null } };
      },
    };
    // Dealer 1 (second hand): bidding wrongly opens at seat 3 instead of seat 2.
    expect(() => dealHand(broken, matchAtHand(broken, 1, 0), mulberry32(2))).toThrow(
      /brokenHookInitial has hookRule but its initial bidding phase opens with seat 3 for dealer 1/,
    );
  });

  it('does not fire for the same wrong first bidder when hookRule is off', () => {
    const bidding = ohHell.bidding!;
    const noHook: GameDef = {
      ...ohHell,
      id: 'noHookAnyFirstBidder',
      bidding: { ...bidding, hookRule: false, firstBidder: ({ dealer }) => dealer },
    };
    expect(() => dealHand(noHook, makeMatch(noHook), mulberry32(1))).not.toThrow();
  });

  it('never fires for any shipped game, across seeds and every dealer seat', () => {
    for (const def of ALL_GAMES) {
      for (let seed = 1; seed <= 5; seed++) {
        for (let h = 0; h < 4; h++) {
          const prevDealer = ((h + 3) % 4) as SeatIndex;
          const state = dealHand(def, matchAtHand(def, h, prevDealer), mulberry32(seed * 31 + h));
          if (def.bidding?.hookRule && state.phase.kind === 'bidding') {
            expect(state.phase.bidder).toBe((state.dealer + 1) % 4);
          }
        }
      }
    }
  });
});
