// Romanian Whist, as pagat.com/exact/romwhist.html gives it for four players
// (in Romania the game is simply "Whist").
//
// 32 cards (ace high down to the seven): eight a player, so the largest hand
// deals the pack out. A match is 24 hands: four of one card each (every
// player deals one), then two, three, up to seven, four hands of eight, and
// back down the same way to four hands of one. The next card of the stock is
// turned for trump; an eight-card hand leaves none to turn and is played
// without trumps. Each player bids the exact number of tricks they will take;
// the dealer bids last and is hooked. Follow suit; a player who cannot must
// trump if they can. Taking exactly your bid scores 5 plus the bid; a miss
// loses a point for every trick over or under.
//
// The match length is a count of hands and names the series: 24 is the full
// game, 15 the short one (one hand of each size: 1 up to 8 and back to 1).
// The house rule "Eights first" is the 8-1-8 order pagat lists as a variant
// that "reduces luck": the big hands open and close the match.

import type { CardRanking, GameDef, BiddingProtocol, MatchShape, SeatIndex } from '../core/types.js';
import { STANDARD_RANKING } from '../core/types.js';
import type { DeckConfig } from '../modules/deck.js';
import { mustFollowLeadOrTrump } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { bidPayoffRange, composeScoring, romanianWhistBidPayoff, romanianWhistPayoff } from '../modules/scoring.js';
import { biddingPhaseFor } from './phases.js';

/** House rule id: the eight-card hands come first and last, the one-card hands in the middle. */
export const ROMANIAN_EIGHTS_FIRST = 'eightsFirst';

/** Ace down to seven: eight cards a player at a table of four. */
const PIQUET_32: DeckConfig = { rankRange: [7, 14] };

const PEAK = 8;
const PLAYERS = 4;
/** The full game: 4 + 6 + 4 + 6 + 4 hands. */
export const ROMANIAN_FULL_HANDS = 24;
/** The short game: one hand of each size, up and back. */
export const ROMANIAN_SHORT_HANDS = 15;

const range = (from: number, to: number): number[] =>
  Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => (from <= to ? from + i : from - i));
const times = (size: number, n: number): number[] => Array.from({ length: n }, () => size);

/** The hand sizes of a series, in order: `repeat` hands at each end size and at the turn. */
function series(repeat: number, eightsFirst: boolean): readonly number[] {
  const [end, turn] = eightsFirst ? [PEAK, 1] : [1, PEAK];
  const out = range(end, turn).slice(1, -1);
  const back = range(turn, end).slice(1, -1);
  return [...times(end, repeat), ...out, ...times(turn, repeat), ...back, ...times(end, repeat)];
}

const SERIES = {
  full: series(PLAYERS, false),
  fullEights: series(PLAYERS, true),
  // One hand at each end, one at the turn: 1, 2, … 8, 7, … 1.
  short: [...range(1, PEAK), ...range(PEAK - 1, 1)],
  shortEights: [...range(PEAK, 1), ...range(2, PEAK)],
} as const;

/** Cards each in hand `handNumber` (1-based) of a match of `hands` hands. A hand past the end repeats the last size. */
export function romanianHandSize(handNumber: number, hands: number, eightsFirst = false): number {
  const sizes =
    hands === ROMANIAN_SHORT_HANDS
      ? eightsFirst ? SERIES.shortEights : SERIES.short
      : eightsFirst ? SERIES.fullEights : SERIES.full;
  const i = Math.min(Math.max(1, handNumber), sizes.length) - 1;
  return sizes[i]!; // i is clamped into the series
}

const handSize = (handNumber: number, shape?: MatchShape): number =>
  romanianHandSize(
    handNumber,
    shape?.targetScore ?? ROMANIAN_FULL_HANDS,
    shape?.houseRules[ROMANIAN_EIGHTS_FIRST] === true,
  );

/** The plain ranking, flagged so card memory knows a discard also shows out of trumps. */
const RANKING: CardRanking = { ...STANDARD_RANKING, mustTrumpWhenVoid: true };

const payoffRange = bidPayoffRange(romanianWhistPayoff, PEAK);

const romanianBidding: BiddingProtocol = {
  firstBidder: ({ dealer }) => (((dealer + 1) % 4) as SeatIndex),
  hookRule: true,
  maxBid: (size) => size,
  payoff: romanianWhistPayoff,
};

export const romanianWhist: GameDef = {
  id: 'romanianWhist',
  name: 'Romanian Whist',
  short: 'RW',

  deck: PIQUET_32,
  handSize,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: romanianBidding,

  houseRules: [
    {
      id: ROMANIAN_EIGHTS_FIRST,
      label: 'Eights first',
      description:
        'The eight-card hands open and close the match and the one-card hands sit in the middle (8, down to 1, back up to 8). A common variant: the big, skilful hands decide the finish instead of the one-card guesses.',
      default: false,
    },
  ],

  initialHandState: ({ deck, dealt, dealer }) => {
    // The next card of the stock is turned for trump. An eight-card hand
    // deals the pack out: nothing to turn, no trumps.
    const flipped = deck[dealt];
    return {
      trump:
        flipped === undefined
          ? { suit: null, ineligible: null }
          : { suit: flipped.suit as 'clubs' | 'diamonds' | 'hearts' | 'spades', ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: biddingPhaseFor(romanianBidding.firstBidder({ dealer })),
    };
  },

  ranking: RANKING,
  legalMoves: mustFollowLeadOrTrump,
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([romanianWhistBidPayoff]),

  matchLength: 'hands',
  defaultTargetScore: ROMANIAN_FULL_HANDS,
  targetScorePresets: [ROMANIAN_SHORT_HANDS, ROMANIAN_FULL_HANDS],
  describeMatchLength: ({ targetScore, houseRules }) => {
    const eights = houseRules[ROMANIAN_EIGHTS_FIRST] === true;
    if (targetScore === ROMANIAN_SHORT_HANDS) {
      return eights ? '15 hands: 8 cards each, down to 1, and back up to 8' : '15 hands: 1 card each, up to 8, and back down to 1';
    }
    return eights
      ? '24 hands: four of 8 cards, down to four of 1, and back up to four of 8'
      : '24 hands: four of 1 card, up to four of 8, and back down to four of 1';
  },
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: payoffRange.max - payoffRange.min,
    negativeScoreShift: -payoffRange.min,
    // The Tactician's trick-taking style already stops at its bid in a
    // bidding game; the dedicated exact-bid style measured no better here
    // (hit rate 53.0% vs 54.1% over 200 matches, 35% vs 42% on eight-card hands).
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

  rulesText:
    '32 cards: ace high down to the seven. Twenty-four hands: four hands of one card each, then two, three, up to seven, four hands of eight, and back down the same way to four hands of one. After the deal the next card is turned up: its suit is trump. An eight-card hand uses the whole pack, so it has no trump. In turn, starting left of the dealer, each player bids exactly how many tricks they will take. The hook: the dealer bids last and may not make the bids add up to the number of tricks, so someone must miss. Follow suit if you can; if you cannot, you must play a trump if you have one. Take exactly your bid and you score 5 plus the bid. Miss and you lose 1 point for every trick over or under. The highest total after the last hand wins.',
};
