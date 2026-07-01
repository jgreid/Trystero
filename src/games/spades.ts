// Spades. 4-player partnership trick-taker. Seats (0, 2) vs (1, 3).
//
// Spades is fixed trump. Each player bids 0..13 individually; partners'
// bids combine into a team bid. Score per team:
//   - made (team tricks ≥ team bid): 10 × teamBid + extra tricks
//   - missed:                         −10 × teamBid
// Both partners receive the same team score (engine SeatTuple<number>
// holds without modification — see modules/scoring.ts spadesPartnerPayoff).
// Spades may not be led until "broken" by an off-suit play
// (cannotLeadSpadesUntilBroken).
//
// First team to 500 wins. Negative cumulative scores are possible but the
// "winners" check still maximizes per-seat cumulative — partners share the
// same cumulative because they share each per-hand value.
//
// Nil: bidding exactly 0 is a nil contract — +100 to the team if that seat
// takes no tricks, −100 if it takes any (spadesNilAdjust). Blind nil (declared
// sight-unseen for ±200) needs a bid-representation + UI extension; deferred.
//
// Sandbags: 10 accumulated overtricks (bags) cost the team 100 points. The
// running per-team count lives in MatchState.aux, threaded across hands by the
// engine's finalizeMatch seam (spadesSandbagFinalize).
//
// v1 limitations (deliberate scope cut, can grow in follow-ups):
//   - **No partner-aware Tactician.** Falls back to 'trickMaximize'.
//     Each player tries to make their own bid; uncoordinated but valid.
//   - **No bowers** (those are Euchre).
//
// What this validates (the architectural bet from STAGE2_PLAN.md):
//   - "The phase pipeline can absorb partnerships without engine changes."
//     CONFIRMED: scoring writes the same per-team value to both partner
//     seats; cumulative max-seat winner check still picks the winning
//     partnership; UI/bot read of HandState / MatchState is unchanged.

import type {
  BiddingProtocol,
  GameDef,
  HandPhase,
  SeatIndex,
} from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import {
  cannotLeadSpadesUntilBroken,
  intersectLegalMoves,
  mustFollowLead,
} from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import {
  composeScoring,
  spadesPartnerPayoff,
  spadesPartnershipPayoff,
  spadesSandbagFinalize,
  SPADES_NIL_BONUS,
} from '../modules/scoring.js';

const HAND_SIZE = 13;

// First bidder is left of dealer; no hook (partners are encouraged to
// bid honestly; over-bidding is partner's problem too).
const spadesBidding: BiddingProtocol = {
  firstBidder: ({ dealer }) => (((dealer + 1) % 4) as SeatIndex),
  hookRule: false,
  maxBid: () => HAND_SIZE,
  // Per-seat best-effort approximation. Real Spades payoff is a function
  // of partner's bid + total team tricks; the protocol API is per-seat,
  // so this models "this seat made its individual bid in isolation." The
  // Forecaster MC bid optimizer will under-credit good team plays — a
  // partner-aware payoff is a follow-up that requires API extension.
  // A nil bid (0) is scored on the nil contract (±100), NOT the trick formula:
  // spadesPartnerPayoff(tricks, 0) is a positive `tricks`, which would make the
  // optimizer see breaking a nil as a small *gain*.
  payoff: (tricks, bid) =>
    bid === 0 ? (tricks === 0 ? SPADES_NIL_BONUS : -SPADES_NIL_BONUS) : spadesPartnerPayoff(tricks, bid),
};

const biddingPhaseFor = (firstBidder: SeatIndex): HandPhase => ({
  kind: 'bidding',
  bidder: firstBidder,
  bids: [null, null, null, null],
  hookForbidden: null,
});

export const spades: GameDef = {
  id: 'spades',
  name: 'Spades',
  short: 'SP',

  deck: STANDARD_52,
  handSize: () => HAND_SIZE,
  handsPerSeat: 4,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: spadesBidding,

  initialHandState: ({ dealer }) => {
    const firstBidder = spadesBidding.firstBidder({ dealer });
    return {
      // Spades is fixed trump — no flipped indicator.
      trump: { suit: 'spades', ineligible: null },
      breakStatus: { spadesBroken: false },
      bids: [null, null, null, null],
      phase: biddingPhaseFor(firstBidder),
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLead, cannotLeadSpadesUntilBroken),

  onCardPlayed: (ctx) => {
    // Spades becomes "broken" when a spade is played off-suit (i.e., as
    // a follower in a non-spades trick). Mirrors heartsBroken in Hearts.
    if (
      !ctx.breakStatus.spadesBroken &&
      ctx.card.suit === 'spades' &&
      ctx.leadSuit !== 'spades'
    ) {
      return {
        trump: ctx.trump,
        breakStatus: { ...ctx.breakStatus, spadesBroken: true },
        trumpJustSet: false,
      };
    }
    return { trump: ctx.trump, breakStatus: ctx.breakStatus, trumpJustSet: false };
  },

  firstLeader: leftOfDealer,

  scoring: composeScoring([spadesPartnershipPayoff]),
  // Sandbags: 10 accumulated overtricks cost the team 100 points (cross-hand
  // state lives in MatchState.aux, threaded by the engine's finalizeMatch seam).
  finalizeMatch: spadesSandbagFinalize,

  defaultTargetScore: 500,
  targetScorePresets: [200, 500, 1000],
  lowScoreWins: false,

  botHints: {
    // Range of per-seat per-hand team payoff (only 13 tricks exist, so a team
    // bid above 13 can never be made):
    //   max: contract bid 13, all 13 made → 130, plus a partner nil made (+100)
    //        → 230 ceiling.
    //   min: contract bid 26 (both partners bid 13), took 0 → −260 floor.
    // Span = max − min = 230 − (−260) = 490; shift = −min = 260 (UCB1 non-neg).
    mctsRewardScale: 490,
    negativeScoreShift: 260,
    // Partner-aware would be ideal; trickMaximize works because each
    // seat tries to take its own bid (partial credit for the team).
    tacticianStyle: 'trickMaximize',
  },

  rulesText:
    'Partnership trick-taker. Seats (0,2) vs (1,3). Spades is fixed trump. Each player bids 0..13. Team payoff: made = 10 × teamBid + extras; missed = −10 × teamBid. Bid 0 for nil: +100 to the team if you take no tricks, −100 if you take any. Spades may not be led until broken. Sandbags: every 10 accumulated overtricks cost the team 100 points. First team to 500 wins.',
};
