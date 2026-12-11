// Oh Hell, as pagat.com/exact/ohhell.html gives it for four players.
//
// A match is a series of hands of changing size: ten cards each, then nine,
// down to one, then back up to ten (19 hands). The next card of the stock is
// turned for trump. Each player bids the exact number of tricks they will
// take; the dealer bids last and is hooked (may not make the bids add up to
// the tricks in the hand). Scoring is the most widespread one: a point a
// trick, plus 10 for taking exactly your bid. Highest total after the last
// hand wins.
//
// The match length is a count of hands, and the count names the series:
// an odd count N goes from (N+1)/2 cards down to one and back up (19: ten;
// 13: seven), an even count goes down only (10: ten cards to one). The house
// rule "Seven cards every hand" deals seven throughout, which is how this
// table played Oh Hell until 2026-12-07 (then as a race to 100 points).

import type { GameDef, BiddingProtocol, MatchShape, SeatCount, SeatIndex } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { OH_HELL_EXACT_BONUS, composeScoring, ohHellBidPayoff, ohHellPayoff } from '../modules/scoring.js';
import { biddingPhaseFor } from './phases.js';

/** House rule id: every hand is seven cards. */
export const SEVEN_EVERY_HAND = 'sevenEveryHand';

const FULL_SERIES = 19;
const FIXED_SIZE = 7;
const MAX_HAND = 10;

/** The largest hand of a series of `hands` hands: (N+1)/2 for a down-and-up series, N for a down-only one. */
export const seriesPeak = (hands: number): number => (hands % 2 === 1 ? (hands + 1) / 2 : hands);

/**
 * Cards each in hand `handNumber` of a series of `hands` hands: down from the
 * peak to one, and for an odd count back up again. A hand past the end of the
 * series (never dealt in a real match) repeats the last size.
 */
export function seriesHandSize(handNumber: number, hands: number): number {
  const peak = seriesPeak(hands);
  const n = Math.min(Math.max(1, handNumber), hands);
  return n <= peak ? peak - n + 1 : n - peak + 1;
}

/** The most cards each at a table of `n`: the series' ten, or what the pack allows with one card left to turn. */
const maxHand = (n: number): number => Math.min(MAX_HAND, Math.floor(51 / n));

const handSizeAt =
  (n: number) =>
  (handNumber: number, shape?: MatchShape): number =>
    Math.min(
      maxHand(n),
      shape?.houseRules[SEVEN_EVERY_HAND] === true ? FIXED_SIZE : seriesHandSize(handNumber, shape?.targetScore ?? FULL_SERIES),
    );

const biddingAt = (n: number): BiddingProtocol => ({
  firstBidder: ({ dealer }) => (((dealer + 1) % n) as SeatIndex),
  hookRule: true,
  maxBid: (handSize) => handSize,
  payoff: ohHellPayoff,
});

const SIZES: readonly SeatCount[] = [3, 4, 5, 6];
const built = new Map<SeatCount, GameDef>();
const at = (n: SeatCount): GameDef => {
  let def = built.get(n);
  if (!def) built.set(n, (def = make(n)));
  return def;
};

const make = (n: SeatCount): GameDef => ({
  id: 'ohHell',
  name: 'Oh Hell',
  short: 'OH',

  deck: STANDARD_52,
  handSize: handSizeAt(n),
  ...(n !== 4 ? { seatCount: n } : {}),
  seatOptions: SIZES,
  forSeats: at,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: biddingAt(n),

  houseRules: [
    {
      id: SEVEN_EVERY_HAND,
      label: 'Seven cards every hand',
      description:
        'Every hand deals seven cards instead of a series that shrinks and grows. A quicker, flatter game: the match length is then simply how many hands you play.',
      default: false,
    },
  ],

  initialHandState: ({ deck, dealt, dealer }) => {
    // Top of the undealt stock turned for trump (four players never deal the pack out).
    const flipped = deck[dealt];
    if (!flipped) throw new Error('ohHell: not enough cards for trump flip');
    const firstBidder = ((dealer + 1) % n) as SeatIndex;
    return {
      trump: { suit: flipped.suit, ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: biddingPhaseFor(firstBidder),
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([ohHellBidPayoff]),

  // The match is a fixed series of hands; the number names the series.
  matchLength: 'hands',
  defaultTargetScore: FULL_SERIES,
  targetScorePresets: [10, 13, FULL_SERIES],
  describeMatchLength: ({ targetScore, houseRules }) => {
    if (houseRules[SEVEN_EVERY_HAND] === true) return `${targetScore} hands of seven cards`;
    const peak = Math.min(seriesPeak(targetScore), maxHand(n));
    return targetScore % 2 === 1
      ? `${targetScore} hands: ${peak} cards each, down to 1, and back up to ${peak}`
      : `${targetScore} hands: ${peak} cards each, down to 1`;
  },
  lowScoreWins: false,

  botHints: {
    // The most a hand can pay: every trick of a ten-card hand, bid exactly.
    mctsRewardScale: MAX_HAND + OH_HELL_EXACT_BONUS,
    negativeScoreShift: 0,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

  rulesText:
    (n === 6
      ? 'A series of hands that shrink and grow. With six at the table the pack allows eight cards each, so the hands are eight cards, down to one, then back up to eight.'
      : 'A series of hands that shrink and grow: ten cards each, then nine, down to one, then back up to ten.') +
    ' After the deal the next card is turned up: its suit is trump. In turn, starting left of the dealer, each player bids exactly how many tricks they will take. The hook: the dealer bids last and may not make the bids add up to the number of tricks, so someone must miss. Follow suit if you can. You score 1 point for every trick you take, and 10 more if you took exactly what you bid. The highest total after the last hand wins.',
});

export const ohHell: GameDef = at(4);
