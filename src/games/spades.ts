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
// takes no tricks, −100 if it takes any (spadesNilAdjust).
//
// Blind nil (canonical-rules pass 2026-12-07; house rule `blindNil`, off by
// default: pagat.com gives it as "some players allow", and with the two-card
// exchange the bots make it 62% of the time, which is a strong catch-up rule
// rather than a long shot): a side at least 100 behind when the hand is dealt may bid nil
// before looking at its cards, for ±200. The deal marks those seats
// (`HandState.blind.open`); such a seat sees no cards until it bids blind or
// looks, and looking is a move, so a remote client cannot peek first. After
// the bidding a blind nil bidder and its partner swap two cards (a passing
// phase that only those two seats take part in; both choose at once, which
// is a simplification of "nil bidder passes, partner answers").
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
  BlindBidState,
  Card,
  DealContext,
  GameDef,
  HandState,
  PassingProtocol,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import { SEATS } from '../core/types.js';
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

/** House rule (off by default): blind nil for a side at least 100 behind. */
export const SPADES_BLIND_NIL = 'blindNil';
/** A side this far behind when the hand is dealt may bid blind nil. */
export const BLIND_NIL_DEFICIT = 100;
/** Cards a blind nil bidder and its partner swap. */
export const BLIND_NIL_EXCHANGE = 2;

/** Who is offered a blind nil this hand: both seats of a side at least 100 behind. */
function blindOffer(ctx: DealContext): BlindBidState | undefined {
  if (ctx.houseRules[SPADES_BLIND_NIL] !== true) return undefined;
  const behind = SEATS.map((s) => {
    const mine = ctx.scores[s];
    const theirs = ctx.scores[((s + 1) % 4) as SeatIndex];
    return Math.max(0, theirs - mine);
  }) as unknown as SeatTuple<number>;
  if (!behind.some((b) => b >= BLIND_NIL_DEFICIT)) return undefined;
  return {
    open: [behind[0] >= BLIND_NIL_DEFICIT, behind[1] >= BLIND_NIL_DEFICIT, behind[2] >= BLIND_NIL_DEFICIT, behind[3] >= BLIND_NIL_DEFICIT],
    declared: [false, false, false, false],
    behind,
  };
}

/** The seats in the blind nil exchange: every blind nil bidder and its partner. */
const exchangers = (state: HandState): SeatTuple<boolean> => {
  const d = state.blind?.declared ?? [false, false, false, false];
  return [d[0] || d[2], d[1] || d[3], d[0] || d[2], d[1] || d[3]];
};

const spadeFirstHigh = (a: Card, b: Card): number =>
  Number(b.suit === 'spades') - Number(a.suit === 'spades') || b.rank - a.rank;

const spadesExchange: PassingProtocol = {
  passSize: BLIND_NIL_EXCHANGE,
  direction: (_handNumber, state) => (state && exchangers(state).some(Boolean) ? 'across' : 'none'),
  passers: exchangers,
  // The nil bidder sheds what is likeliest to win a trick: its highest
  // spades, then its highest cards. The partner gives its lowest cards,
  // keeping its spades to cover with.
  suggest: (state, seat) => {
    const hand = [...state.hands[seat]];
    if (state.blind?.declared[seat]) return hand.sort(spadeFirstHigh).slice(0, BLIND_NIL_EXCHANGE);
    return hand
      .sort((a, b) => Number(a.suit === 'spades') - Number(b.suit === 'spades') || a.rank - b.rank)
      .slice(0, BLIND_NIL_EXCHANGE);
  },
};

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
  // A blind bid is a nil.
  blind: { bid: 0 },
};

export const spades: GameDef = {
  id: 'spades',
  name: 'Spades',
  short: 'SP',

  deck: STANDARD_52,
  handSize: () => HAND_SIZE,

  // The passing phase is the blind nil exchange: `direction` is 'none', and
  // the hand goes straight to play, unless someone bid blind.
  phaseSequence: ['bidding', 'passing', 'playing', 'scoring'],
  bidding: spadesBidding,
  passing: spadesExchange,

  houseRules: [
    {
      id: SPADES_BLIND_NIL,
      label: 'Blind nil',
      description:
        'A side at least 100 points behind may bid nil before looking at its cards: +200 if the bidder takes no tricks, −200 if they take any. The bidder and their partner then swap two cards.',
      default: false,
    },
  ],

  initialHandState: (ctx) => {
    const { dealer } = ctx;
    const firstBidder = spadesBidding.firstBidder({ dealer });
    const blind = blindOffer(ctx);
    return {
      ...(blind ? { blind } : {}),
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
    // A blind nil (±200) can fall outside this range; it is rare, and the
    // search only loses a little exploration balance on those hands.
    mctsRewardScale: 490,
    negativeScoreShift: 260,
    seatReward: spadesSeatReward,
    // A bot bids blind nil only as a long shot: when its side is this far
    // behind. (Measured, 2026-12-07: see lab/bot-experiments.md.)
    blindBidWhenBehind: 200,
    // trickMaximize: each seat tries to take its own bid, and — because
    // `partnerships` is declared — the Tactician plays for the team: it
    // trusts a trick its partner holds, covers a partner's nil, bids with the
    // pair's total in mind and ducks bags once the contract is made
    // (ROADMAP 5, bots/partnership.ts).
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

  rulesText:
    'Partnership trick-taker: you and the player opposite against the other two. Spades are always trump. Each player bids 0 to 13 tricks and partners’ bids are added together. Make the total and your side scores 10 for each trick bid plus 1 for each extra; miss it and lose 10 for each trick bid. Bid 0 for nil: +100 to the team if you take no tricks, −100 if you take any; tricks the nil bidder wins never count toward the team contract, only as bags. Blind nil (a house rule, off unless the table turns it on): when your side is at least 100 behind you may bid nil before looking at your cards, for +200 or −200, and you then swap two cards with your partner. Spades may not be led until broken. Sandbags: every 10 accumulated overtricks cost the team 100 points. First team to 500 wins.',
};
