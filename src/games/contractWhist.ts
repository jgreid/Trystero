// Contract Whist: the British game of the Oh Hell family, as Peter Arnold's
// Chambers Card Games gives it (the rules en.wikipedia.org/wiki/Oh_hell
// follows) and as it is commonly played under the names Contract Whist and
// Nomination Whist.
//
// Thirteen hands: seven cards each, down one a hand to a single card, then
// back up to seven. The next card of the stock is turned for trump. Everyone
// bids ("nominates") the exact tricks they will take; the dealer bids last
// and may not make the bids add up to the tricks in the hand. A point a
// trick, plus 10 for taking exactly the bid; highest total after the last
// hand wins.
//
// Two table rules that are at least as common in Britain are house rules:
// trumps in a fixed rotation (hearts, clubs, diamonds, spades) instead of a
// turned card, and exact-only scoring (10 + the bid, nothing for a miss).
//
// The match length is a count of hands: 13 is the full game, 7 the first
// half (seven cards down to one).

import type { GameDef, BiddingProtocol, HouseRules, MatchShape, SeatIndex, Suit } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { OH_HELL_EXACT_BONUS, bidPayoffStage, composeScoring, exactOnlyPayoff, ohHellPayoff } from '../modules/scoring.js';
import { biddingPhaseFor } from './phases.js';

/** House rule id: trumps go hearts, clubs, diamonds, spades from hand to hand; no card is turned. */
export const CONTRACT_TRUMP_ROTATION = 'trumpRotation';
/** House rule id: 10 + the bid for an exact bid, nothing otherwise. */
export const CONTRACT_EXACT_ONLY = 'exactOnly';

const PEAK = 7;
/** The full game: 7 down to 1 and back up. */
export const CONTRACT_FULL_HANDS = 13;
/** The short game: 7 down to 1. */
export const CONTRACT_SHORT_HANDS = 7;

/** The trump suits in rotation, hand by hand. */
export const TRUMP_ROTATION: readonly Suit[] = ['hearts', 'clubs', 'diamonds', 'spades'];

/** Cards each in hand `handNumber` (1-based): 7 down to 1, then (in the full game) back up. */
export function contractHandSize(handNumber: number, hands: number): number {
  const last = hands === CONTRACT_SHORT_HANDS ? CONTRACT_SHORT_HANDS : CONTRACT_FULL_HANDS;
  const n = Math.min(Math.max(1, handNumber), last);
  return n <= PEAK ? PEAK - n + 1 : n - PEAK + 1;
}

const handSize = (handNumber: number, shape?: MatchShape): number =>
  contractHandSize(handNumber, shape?.targetScore ?? CONTRACT_FULL_HANDS);

/** A point a trick plus 10 for the exact bid; under "exact only", 10 + the bid or nothing. */
const contractPayoff = (tricks: number, bid: number, houseRules?: HouseRules): number =>
  houseRules?.[CONTRACT_EXACT_ONLY] === true ? exactOnlyPayoff(tricks, bid) : ohHellPayoff(tricks, bid);

const contractBidding: BiddingProtocol = {
  firstBidder: ({ dealer }) => (((dealer + 1) % 4) as SeatIndex),
  hookRule: true,
  maxBid: (size) => size,
  payoff: contractPayoff,
};

export const contractWhist: GameDef = {
  id: 'contractWhist',
  name: 'Contract Whist',
  short: 'CW',

  deck: STANDARD_52,
  handSize,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: contractBidding,

  houseRules: [
    {
      id: CONTRACT_TRUMP_ROTATION,
      label: 'Trumps in rotation',
      description:
        'No card is turned: trumps are hearts on the first hand, then clubs, diamonds, spades, and round again. Everyone knows the trump suit of every hand before it is dealt.',
      default: false,
    },
    {
      id: CONTRACT_EXACT_ONLY,
      label: 'Only exact bids score',
      description:
        'Taking exactly your bid scores 10 plus the bid; anything else scores nothing. Tricks are worth nothing on their own, so a wrecked bid cannot be salvaged.',
      default: false,
    },
  ],

  initialHandState: ({ deck, dealt, dealer, handNumber, houseRules }) => {
    const phase = biddingPhaseFor(contractBidding.firstBidder({ dealer }));
    const bids = [null, null, null, null] as const;
    if (houseRules[CONTRACT_TRUMP_ROTATION] === true) {
      const suit = TRUMP_ROTATION[(Math.max(1, handNumber) - 1) % TRUMP_ROTATION.length]!; // index is in range
      return { trump: { suit, ineligible: null }, breakStatus: {}, bids, phase };
    }
    // Top of the undealt stock turned for trump (seven cards each never deals the pack out).
    const flipped = deck[dealt];
    if (!flipped) throw new Error('contractWhist: not enough cards for trump flip');
    return { trump: { suit: flipped.suit, ineligible: null, flippedCard: flipped }, breakStatus: {}, bids, phase };
  },

  legalMoves: mustFollowLead,
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([bidPayoffStage(contractPayoff)]),

  matchLength: 'hands',
  defaultTargetScore: CONTRACT_FULL_HANDS,
  targetScorePresets: [CONTRACT_SHORT_HANDS, CONTRACT_FULL_HANDS],
  describeMatchLength: ({ targetScore }) =>
    targetScore === CONTRACT_SHORT_HANDS
      ? '7 hands: 7 cards each, down to 1'
      : '13 hands: 7 cards each, down to 1, and back up to 7',
  lowScoreWins: false,

  botHints: {
    // The most a hand can pay: every trick of a seven-card hand, bid exactly.
    mctsRewardScale: PEAK + OH_HELL_EXACT_BONUS,
    negativeScoreShift: 0,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

  rulesText:
    'Thirteen hands: seven cards each, then six, down to one, then back up to seven. After the deal the next card is turned up: its suit is trump. In turn, starting left of the dealer, each player bids exactly how many tricks they will take. The dealer bids last and may not make the bids add up to the number of tricks, so someone must miss. Follow suit if you can. You score 1 point for every trick you take, and 10 more if you took exactly what you bid. The highest total after the last hand wins.',
};
