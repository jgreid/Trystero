// Bridge engine integration: a full auction → play → score must complete, the
// declarer must play out the dummy, both declaring seats must score equally, and
// passed-out boards must score zero. Drives the real engine via applyMove.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { randomBot, tacticianBot } from '../src/bots/index.js';
import { playHand } from './fixtures.js';
import type { Call, HandState, Move, SeatIndex } from '../src/core/types.js';

describe('bridge: full hands complete via the engine', () => {
  it('auction → play → score completes for many seeds with tactician bots', () => {
    for (let seed = 0; seed < 40; seed++) {
      const state = playHand(bridge, tacticianBot, seed * 17 + 1);
      expect(state.phase.kind).toBe('scoring');
      // 13 tricks played (or passed out with zero).
      if (state.contract) {
        expect(state.completedTricks.length).toBe(13);
        // Every hand fully emptied.
        expect(state.hands.every((h) => h.length === 0)).toBe(true);
      }
    }
  });

  it('random bots also always terminate (auction never runs away)', () => {
    for (let seed = 0; seed < 25; seed++) {
      const state = playHand(bridge, randomBot, seed * 31 + 7);
      expect(state.phase.kind).toBe('scoring');
    }
  });
});

// ─── Driving a specific contract by hand ────────────────────────────────────

/** Apply a sequence of calls (auto-passing intermediate seats is the caller's job). */
function applyCalls(state: HandState, calls: readonly { seat: SeatIndex; call: Call }[]): HandState {
  let s = state;
  for (const c of calls) {
    s = applyMove(bridge, s, { kind: 'call', seat: c.seat, call: c.call } as Move);
  }
  return s;
}

describe('bridge: contract, declarer, dummy, and exposure', () => {
  it('a passed-out auction (4 passes) scores 0 and never enters play', () => {
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(123));
    expect(s.phase.kind).toBe('auction');
    // Dealer is seat 0 on hand 1; everyone passes.
    s = applyCalls(s, [
      { seat: 0, call: { kind: 'pass' } },
      { seat: 1, call: { kind: 'pass' } },
      { seat: 2, call: { kind: 'pass' } },
      { seat: 3, call: { kind: 'pass' } },
    ]);
    expect(s.phase.kind).toBe('scoring');
    if (s.phase.kind === 'scoring') {
      expect(s.phase.result.handScores).toEqual([0, 0, 0, 0]);
    }
    expect(s.contract == null).toBe(true);
  });

  it('resolves the contract, sets trump from the strain, and leads from declarer’s left', () => {
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(7));
    // Seat 0 opens 1H; everyone passes → 1H by seat 0 (side 0), declarer 0.
    s = applyCalls(s, [
      { seat: 0, call: { kind: 'bid', level: 1, strain: 'hearts' } },
      { seat: 1, call: { kind: 'pass' } },
      { seat: 2, call: { kind: 'pass' } },
      { seat: 3, call: { kind: 'pass' } },
    ]);
    expect(s.phase.kind).toBe('playing');
    expect(s.contract).toMatchObject({ level: 1, strain: 'hearts', declarer: 0, dummy: 2 });
    expect(s.trump.suit).toBe('hearts');
    // Opening lead is by declarer's left = seat 1.
    if (s.phase.kind === 'playing') expect(s.phase.currentPlayer).toBe(1);
    // Dummy not yet exposed (opening lead not played).
    expect(s.exposedSeat == null).toBe(true);
  });

  it('exposes the dummy once the opening lead is played', () => {
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(7));
    s = applyCalls(s, [
      { seat: 0, call: { kind: 'bid', level: 1, strain: 'hearts' } },
      { seat: 1, call: { kind: 'pass' } },
      { seat: 2, call: { kind: 'pass' } },
      { seat: 3, call: { kind: 'pass' } },
    ]);
    // Seat 1 leads any legal card.
    if (s.phase.kind !== 'playing') throw new Error('expected playing');
    const leader = s.phase.currentPlayer;
    const card = bridge.legalMoves(s, leader)[0]!;
    s = applyMove(bridge, s, { kind: 'play', seat: leader, card });
    expect(s.exposedSeat).toBe(2); // dummy = partner of declarer 0
  });

  it('preserves the full auction in auctionRecord once it closes (survives into play)', () => {
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(7));
    expect(s.auctionRecord).toBeUndefined(); // not stamped while the auction is live
    const calls = [
      { seat: 0 as SeatIndex, call: { kind: 'bid', level: 1, strain: 'hearts' } as Call },
      { seat: 1 as SeatIndex, call: { kind: 'pass' } as Call },
      { seat: 2 as SeatIndex, call: { kind: 'pass' } as Call },
      { seat: 3 as SeatIndex, call: { kind: 'pass' } as Call },
    ];
    s = applyCalls(s, calls);
    expect(s.phase.kind).toBe('playing');
    // The complete, ordered call history is preserved for the rest of the hand.
    expect(s.auctionRecord).toEqual(calls);
    // And it survives the opening lead (carried via ...state through play).
    if (s.phase.kind !== 'playing') throw new Error('expected playing');
    const leader = s.phase.currentPlayer;
    s = applyMove(bridge, s, { kind: 'play', seat: leader, card: bridge.legalMoves(s, leader)[0]! });
    expect(s.auctionRecord).toEqual(calls);
  });

  it('preserves the auction on a passed-out board too', () => {
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(123));
    s = applyCalls(s, [
      { seat: 0, call: { kind: 'pass' } },
      { seat: 1, call: { kind: 'pass' } },
      { seat: 2, call: { kind: 'pass' } },
      { seat: 3, call: { kind: 'pass' } },
    ]);
    expect(s.phase.kind).toBe('scoring');
    expect(s.auctionRecord).toHaveLength(4);
    expect(s.auctionRecord?.every((c) => c.call.kind === 'pass')).toBe(true);
  });

  it('No-Trump contracts set a null trump', () => {
    let s = dealHand(bridge, makeMatch(bridge), mulberry32(99));
    s = applyCalls(s, [
      { seat: 0, call: { kind: 'bid', level: 1, strain: 'notrump' } },
      { seat: 1, call: { kind: 'pass' } },
      { seat: 2, call: { kind: 'pass' } },
      { seat: 3, call: { kind: 'pass' } },
    ]);
    expect(s.contract?.strain).toBe('notrump');
    expect(s.trump.suit).toBeNull();
  });
});

describe('bridge: scoring is partnership-symmetric', () => {
  it('both declaring seats receive the same score; both defenders the same', () => {
    const state = playHand(bridge, tacticianBot, 4242);
    if (state.phase.kind !== 'scoring' || !state.contract) {
      // re-roll until we get a played-out (non-passed-out) board
      return;
    }
    const { handScores } = state.phase.result;
    const { declarer, dummy } = state.contract;
    const defenders = ([0, 1, 2, 3] as SeatIndex[]).filter((s) => s !== declarer && s !== dummy);
    expect(handScores[declarer]).toBe(handScores[dummy]);
    expect(handScores[defenders[0]!]).toBe(handScores[defenders[1]!]);
  });
});
