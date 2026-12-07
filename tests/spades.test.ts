// Spades: partnership-scoring + spades-broken legal rule + smoke.
//
// The architectural assertion this validates is from STAGE2_PLAN's
// "Architectural beliefs being tested" §1: partnerships fit the engine
// without modification. The pieces:
//   - per-team scoring routes to BOTH partner seats via SeatTuple<number>
//   - cumulative match winner check still picks the right partnership
//     because both partners share the same cumulative
//   - existing legal-move composition absorbs cannotLeadSpadesUntilBroken

import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex, SeatTuple } from '../src/core/types.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { spades } from '../src/games/index.js';
import {
  composeScoring,
  spadesNilAdjust,
  spadesPartnerPayoff,
  spadesPartnershipPayoff,
} from '../src/modules/scoring.js';
import {
  cannotLeadSpadesUntilBroken,
  intersectLegalMoves,
  mustFollowLead,
} from '../src/modules/legalMoves.js';
import { card, scoringState, playHand } from './fixtures.js';
import { tacticianBot } from '../src/bots/index.js';

type WonTuple = SeatTuple<readonly Card[]>;

// ─── Pure scoring formula ───────────────────────────────────────────────────

describe('spadesPartnerPayoff', () => {
  it('made bid (exact) credits 10 × bid', () => {
    expect(spadesPartnerPayoff(7, 7)).toBe(70);
    expect(spadesPartnerPayoff(0, 0)).toBe(0);
    expect(spadesPartnerPayoff(13, 13)).toBe(130);
  });

  it('made bid with extras credits 10 × bid + 1 per extra', () => {
    expect(spadesPartnerPayoff(8, 7)).toBe(71);
    expect(spadesPartnerPayoff(10, 7)).toBe(73);
  });

  it('missed bid is −10 × bid', () => {
    expect(spadesPartnerPayoff(6, 7)).toBe(-70);
    expect(spadesPartnerPayoff(0, 13)).toBe(-130);
  });
});

// ─── Partnership scoring stage ──────────────────────────────────────────────

describe('spadesPartnershipPayoff', () => {
  const score = composeScoring([spadesPartnershipPayoff]);

  // Helper: build an SeatTuple of wonCards reflecting (t0, t1, t2, t3) tricks.
  // Each "trick" is 4 placeholder cards for the right .length math.
  const handsByTricks = (
    t0: number,
    t1: number,
    t2: number,
    t3: number,
  ): WonTuple => {
    const make = (n: number): readonly Card[] =>
      Array.from({ length: n * 4 }, (_, i) => card('clubs', (i % 13) + 2, `-${i}`));
    return [make(t0), make(t1), make(t2), make(t3)];
  };

  it('partners (0,2) and (1,3) receive identical team scores', () => {
    const wc = handsByTricks(4, 3, 3, 3);
    const r = score(scoringState(wc, [3, 3, 3, 3]));
    // Team A bid 6 (3+3), took 7 → 60 + 1 extra = 61
    // Team B bid 6 (3+3), took 6 → 60 + 0 extras = 60
    expect(r.handScores[0]).toBe(61);
    expect(r.handScores[2]).toBe(61);
    expect(r.handScores[1]).toBe(60);
    expect(r.handScores[3]).toBe(60);
  });

  it('missed team bid penalizes both partners equally', () => {
    const wc = handsByTricks(2, 5, 1, 5);
    // Team A: bid 4+4=8, took 3 → −80
    // Team B: bid 1+1=2, took 10 → 20 + 8 extras = 28
    const r = score(scoringState(wc, [4, 1, 4, 1]));
    expect(r.handScores[0]).toBe(-80);
    expect(r.handScores[2]).toBe(-80);
    expect(r.handScores[1]).toBe(28);
    expect(r.handScores[3]).toBe(28);
  });

  it('breakdown carries teamBid, teamTricks, teamPayoff, partner', () => {
    const wc = handsByTricks(7, 0, 0, 6);
    const r = score(scoringState(wc, [4, 0, 4, 5]));
    const bd0 = r.breakdown[0] as Record<string, unknown>;
    expect(bd0.teamBid).toBe(8);
    expect(bd0.teamTricks).toBe(7);
    expect(bd0.teamPayoff).toBe(-80);
    expect(bd0.partner).toBe(2);
    const bd3 = r.breakdown[3] as Record<string, unknown>;
    expect(bd3.partner).toBe(1);
  });
});

// ─── Nil ────────────────────────────────────────────────────────────────────

describe('spadesNilAdjust', () => {
  it('only a bid of exactly 0 is a nil', () => {
    expect(spadesNilAdjust(1, 0)).toBe(0);
    expect(spadesNilAdjust(null, 0)).toBe(0);
  });
  it('+100 for a made nil, −100 for a broken nil', () => {
    expect(spadesNilAdjust(0, 0)).toBe(100);
    expect(spadesNilAdjust(0, 1)).toBe(-100);
    expect(spadesNilAdjust(0, 5)).toBe(-100);
  });
});

describe('spadesPartnershipPayoff: nil', () => {
  const score = composeScoring([spadesPartnershipPayoff]);
  const handsByTricks = (t0: number, t1: number, t2: number, t3: number): WonTuple => {
    const make = (n: number): readonly Card[] =>
      Array.from({ length: n * 4 }, (_, i) => card('clubs', (i % 13) + 2, `-${i}`));
    return [make(t0), make(t1), make(t2), make(t3)];
  };

  it('a made nil adds +100 on top of the partner’s contract', () => {
    // Team A: seat 0 nil (bid 0, took 0), seat 2 bid 4 took 4. Team B fills out.
    const wc = handsByTricks(0, 5, 4, 4);
    const r = score(scoringState(wc, [0, 5, 4, 4]));
    // base: teamBid 4, teamTricks 4 → made 40; +100 nil = 140.
    expect(r.handScores[0]).toBe(140);
    expect(r.handScores[2]).toBe(140);
    const bd0 = r.breakdown[0] as Record<string, unknown>;
    expect(bd0.nil).toBe(true);
    expect(bd0.nilBonus).toBe(100);
    expect(bd0.teamBase).toBe(40);
  });

  it('a broken nil subtracts 100; its tricks still count as team bags', () => {
    // Team A: seat 0 nil but took 2, seat 2 bid 4 took 4. teamTricks 6, teamBid 4.
    const wc = handsByTricks(2, 4, 4, 3);
    const r = score(scoringState(wc, [0, 4, 4, 3]));
    // base: teamBid 4, teamTricks 6 → made 40 + 2 bags = 42; −100 nil = −58.
    expect(r.handScores[0]).toBe(-58);
    expect(r.handScores[2]).toBe(-58);
    const bd0 = r.breakdown[0] as Record<string, unknown>;
    expect(bd0.nil).toBe(true);
    expect(bd0.nilBonus).toBe(-100);
  });

  it('a non-nil hand is unaffected (no bid of 0)', () => {
    const wc = handsByTricks(4, 3, 3, 3);
    const r = score(scoringState(wc, [3, 3, 3, 3]));
    expect(r.handScores[0]).toBe(61); // unchanged from the base-formula test
    const bd0 = r.breakdown[0] as Record<string, unknown>;
    expect(bd0.nil).toBe(false);
    expect(bd0.nilBonus).toBe(0);
  });

  it('a failed nil bidder’s tricks do NOT make the partner’s contract (standard rule)', () => {
    // Team A: seat 0 nil took 2 (failed), seat 2 bid 4 but took only 2. Under the
    // standard rule the contract is seat 2's bid (4), made from seat 2's OWN
    // tricks (2) → SET (−40); nil broken (−100) ⇒ −140. The nil bidder's 2 tricks
    // are bags, not contract-makers. (Pooling them would wrongly read as made 4/4.)
    const wc = handsByTricks(2, 5, 2, 4);
    const r = score(scoringState(wc, [0, 5, 4, 4]));
    expect(r.handScores[0]).toBe(-140);
    expect(r.handScores[2]).toBe(-140);
    const bd0 = r.breakdown[0] as Record<string, unknown>;
    expect(bd0.teamMade).toBe(false);
    expect(bd0.teamBase).toBe(-40);
    expect(bd0.teamBags).toBe(2); // the failed nil's 2 tricks are bags
  });
});

// ─── Spades-broken rule ─────────────────────────────────────────────────────

describe('cannotLeadSpadesUntilBroken', () => {
  const rule = intersectLegalMoves(mustFollowLead, cannotLeadSpadesUntilBroken);

  // Build a minimal "leading, no spade broken yet" HandState fixture.
  const leadingNotBroken = (hand: readonly Card[]): HandState => ({
    handNumber: 1,
    dealer: 0,
    hands: [hand, [], [], []],
    wonCards: [[], [], [], []],
    trump: { suit: 'spades', ineligible: null },
    breakStatus: { spadesBroken: false },
    completedTricks: [],
    bids: [null, null, null, null],
    phase: {
      kind: 'playing',
      trick: { leadSuit: null, plays: [] },
      currentPlayer: 0 as SeatIndex,
      tricksPlayed: 0,
    },
  });

  it('strips spades when leading and not broken (mixed hand)', () => {
    const hand = [card('clubs', 5), card('spades', 10), card('hearts', 7)];
    const legal = rule(leadingNotBroken(hand), 0);
    expect(legal.map((c) => c.suit)).toEqual(['clubs', 'hearts']);
  });

  it('allows spades when leading and not broken IF spades is all you have', () => {
    const hand = [card('spades', 4), card('spades', 11)];
    const legal = rule(leadingNotBroken(hand), 0);
    expect(legal).toEqual(hand);
  });

  it('allows spades when leading and BROKEN', () => {
    const state = leadingNotBroken([card('clubs', 5), card('spades', 10)]);
    const broken: HandState = {
      ...state,
      breakStatus: { spadesBroken: true },
    };
    const legal = rule(broken, 0);
    expect(legal.map((c) => c.suit).sort()).toEqual(['clubs', 'spades']);
  });
});

// ─── Engine smoke: a full hand completes cleanly with partnership scoring ───

describe('Spades engine smoke', () => {
  it('plays a full 13-trick hand and produces matching partner team scores', () => {
    const bots = [tacticianBot, tacticianBot, tacticianBot, tacticianBot] as const;
    const final = playHand(spades, bots, 1234);
    expect(final.phase.kind).toBe('scoring');
    if (final.phase.kind !== 'scoring') return;
    const s = final.phase.result.handScores;
    // Partnership invariant: 0 == 2 and 1 == 3.
    expect(s[0]).toBe(s[2]);
    expect(s[1]).toBe(s[3]);
    // 13 tricks total split between teams.
    const tricks = (seat: SeatIndex) => Math.floor(final.wonCards[seat].length / 4);
    expect(tricks(0) + tricks(1) + tricks(2) + tricks(3)).toBe(13);
  });

  it('accepts a nil (bid 0) through applyMove and scores it end-to-end', () => {
    let hand = dealHand(spades, makeMatch(spades), mulberry32(2024));
    while (hand.phase.kind === 'bidding') {
      const seat = hand.phase.bidder;
      hand = applyMove(spades, hand, { kind: 'bid', seat, bid: seat === 0 ? 0 : 3 });
    }
    while (hand.phase.kind === 'playing') {
      const seat = hand.phase.currentPlayer;
      const legal = spades.legalMoves(hand, seat);
      hand = applyMove(spades, hand, { kind: 'play', seat, card: legal[0]! });
    }
    expect(hand.phase.kind).toBe('scoring');
    if (hand.phase.kind !== 'scoring') return;
    const bd0 = hand.phase.result.breakdown[0] as { nil?: boolean; nilBonus?: number };
    expect(bd0.nil).toBe(true);
    // Nil succeeds iff seat 0 took no tricks; the ±100 is consistent either way.
    const seat0Tricks = Math.floor(hand.wonCards[0].length / 4);
    expect(bd0.nilBonus).toBe(seat0Tricks === 0 ? 100 : -100);
  });

  it('match-winner check still works for the winning partnership', () => {
    // Synthesize a match where team A is at the target. Both partners
    // share the same cumulative score (because partnership scoring writes
    // identical values), so finalizeHand's "max cumulative" picks the
    // pair as joint winners.
    const def = spades;
    const baseMatch = makeMatch(def);
    let match = baseMatch;
    let hand = dealHand(def, match, mulberry32(99));

    // Drive 6 hands; partners' cumulative will track team progress.
    let safety = 200;
    while (match.winners === null && safety-- > 0) {
      while (hand.phase.kind !== 'scoring' && safety-- > 0) {
        const move = chooseAnyLegal(hand);
        if (move === null) break;
        hand = applyMove(def, hand, move);
      }
      if (hand.phase.kind !== 'scoring') break;
      const next = finalizeHand(def, hand, match);
      // Whether or not we hit the target, partner cumulative invariant must
      // hold after every hand:
      expect(next.cumulativeScores[0]).toBe(next.cumulativeScores[2]);
      expect(next.cumulativeScores[1]).toBe(next.cumulativeScores[3]);
      match = next;
      if (match.winners !== null) break;
      hand = dealHand(def, match, mulberry32(99 + match.handNumber));
    }
    // Eventual termination is not asserted (random play can stalemate
    // around 0); the partnership invariant assertion above is the point.
  });
});

// Pick any legal move in any phase — sufficient for the smoke loop above.
function chooseAnyLegal(state: HandState) {
  if (state.phase.kind === 'bidding') {
    const seat = state.phase.bidder;
    // With the blind nil house rule on, a side far behind is offered one: this loop would look.
    if (state.blind?.open[seat]) return { kind: 'bid' as const, seat, bid: 0, blind: 'look' as const };
    return { kind: 'bid' as const, seat, bid: 3 };
  }
  if (state.phase.kind === 'passing') {
    // Only after a blind nil (the exchange), which this loop never bids.
    return null;
  }
  if (state.phase.kind === 'playing') {
    const seat = state.phase.currentPlayer;
    const legals = spades.legalMoves(state, seat);
    const c = legals[0];
    if (!c) return null;
    return { kind: 'play' as const, seat, card: c };
  }
  return null;
}
