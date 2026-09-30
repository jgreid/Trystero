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
//   - **Partner-aware Tactician (ROADMAP 5).** 'trickMaximize' with the
//     partner-trust gate (Spades declares `partnerships`), team-aware bidding
//     and nil, covering partner's nil and ducking bags once the contract is
//     made (bots/partnership.ts). The search bots' reward (spadesSeatReward)
//     charges each bag this hand its expected sandbag cost, so Forecaster and
//     Strategist stop hunting overtricks; it is still hand-local (the match's
//     running bag count is not visible to a bot), and bidding is per-seat.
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
  spadesSeatReward,
  spadesSandbagFinalize,
  SPADES_NIL_BONUS,
  SPADES_PARTNERS,
} from '../modules/scoring.js';
import { biddingPhaseFor } from './phases.js';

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

export const spades: GameDef = {
  id: 'spades',
  name: 'Spades',
  short: 'SP',

  deck: STANDARD_52,
  handSize: () => HAND_SIZE,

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
    // Spades becomes "broken" the moment a spade is played to any trick —
    // discarded off-suit or led (a spade may only be led once broken or when
    // it's all that remains). Mirrors heartsBroken in Hearts.
    if (
      !ctx.breakStatus.spadesBroken &&
      ctx.card.suit === 'spades'
    ) {
      return {
        trump: ctx.trump,
        breakStatus: { ...ctx.breakStatus, spadesBroken: true },
      };
    }
    return { trump: ctx.trump, breakStatus: ctx.breakStatus };
  },

  firstLeader: leftOfDealer,

  // Fixed partnerships (0,2) vs (1,3). Declared so partnership-aware consumers
  // (the tournament harness's winnersOf) credit both partners on a team win
  // instead of falling into the free-for-all branch, which — because partners
  // share the top score — reported every Spades hand as a tie.
  partnerships: SPADES_PARTNERS,

  scoring: composeScoring([spadesPartnershipPayoff]),
  // Sandbags: 10 accumulated overtricks cost the team 100 points (cross-hand
  // state lives in MatchState.aux, threaded by the engine's finalizeMatch seam).
  finalizeMatch: spadesSandbagFinalize,

  defaultTargetScore: 500,
  targetScorePresets: [200, 500, 1000],
  lowScoreWins: false,

  botHints: {
    // Range of the search bots' per-seat reward (spadesSeatReward: the team
    // payoff with each bag this hand charged its expected sandbag cost of 10;
    // only 13 tricks exist, so a team bid above 13 can never be made):
    //   max: contract bid 13, all 13 made → 130, plus a partner nil made (+100)
    //        → 230 ceiling (no bags).
    //   min: contract bid 26 (both partners bid 13), took 0 → −260, or a
    //        failed nil (−100) with 13 bags (−130 charged, +13 scored) → −217;
    //        the floor is −260.
    // Span = max − min = 230 − (−260) = 490; shift = −min = 260 (UCB1 non-neg).
    mctsRewardScale: 490,
    negativeScoreShift: 260,
    seatReward: spadesSeatReward,
    // trickMaximize: each seat tries to take its own bid, and — because
    // `partnerships` is declared — the Tactician plays for the team: it
    // trusts a trick its partner holds, covers a partner's nil, bids with the
    // pair's total in mind and ducks bags once the contract is made
    // (ROADMAP 5, bots/partnership.ts).
    tacticianStyle: 'trickMaximize',
  },

  rulesText:
    'Partnership trick-taker. Seats (0,2) vs (1,3). Spades is fixed trump. Each player bids 0..13. Team payoff: made = 10 × teamBid + extras; missed = −10 × teamBid. Bid 0 for nil: +100 to the team if you take no tricks, −100 if you take any; tricks the nil bidder wins never count toward the team contract, only as bags. Spades may not be led until broken. Sandbags: every 10 accumulated overtricks cost the team 100 points. First team to 500 wins.',
};
