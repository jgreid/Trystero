// Bid Whist: partnership whist with an auction, two jokers and a kitty.
// 54 cards, twelve each and six face down; partnerships (0,2) vs (1,3). One
// round of bidding from the dealer's left: a number of books over six (3 to
// 7) played uptown (high cards win), downtown (low cards win, the ace still
// on top) or at no trump, each bid outranking the last; the dealer must bid
// when the others pass (modules/bidWhist.ts). The winner names the trump
// suit, or after a no-trump bid the direction (the engine's naming step),
// takes the kitty and discards six: those are its side's first book. With a
// trump suit the big and little joker are the two highest trumps; at no
// trump they are dead cards.
//
// The bidding side scores its books over six when it makes its bid and loses
// the bid when it does not; no trump counts double; the defenders score
// nothing. First side to 7 wins, and a side driven to −7 loses.

import type { GameDef, SeatIndex } from '../core/types.js';
import { mustFollowLeadWith } from '../modules/legalMoves.js';
import { composeScoring } from '../modules/scoring.js';
import {
  BID_WHIST_54,
  BID_WHIST_AUCTION,
  BID_WHIST_HAND_SIZE,
  BID_WHIST_KITTY,
  BID_WHIST_PARTNERS,
  BID_WHIST_REWARD_SCALE,
  BID_WHIST_REWARD_SHIFT,
  DEFENDERS_SCORE,
  DOWNTOWN_OUTRANKS,
  DOWNTOWN_RANKING,
  MINIMUM_FOUR,
  UPTOWN_RANKING,
  bidWhistFinalize,
  bidWhistRankingFor,
  bidWhistScoring,
  bidWhistSeatReward,
} from '../modules/bidWhist.js';

const followUp = mustFollowLeadWith(UPTOWN_RANKING);
const followDown = mustFollowLeadWith(DOWNTOWN_RANKING);

export const bidWhist: GameDef = {
  id: 'bidWhist',
  name: 'Bid Whist',
  short: 'Bid Whist',

  deck: BID_WHIST_54,
  handSize: () => BID_WHIST_HAND_SIZE,

  phaseSequence: ['auction', 'trumpSelection', 'playing', 'scoring'],
  auction: BID_WHIST_AUCTION,
  partnerships: BID_WHIST_PARTNERS,
  rankingFor: bidWhistRankingFor,

  houseRules: [
    {
      id: MINIMUM_FOUR,
      label: 'No bids of three',
      description:
        'The lowest bid is four, and a dealer left to bid must bid at least four. Hands are fought harder and are set more often.',
      default: false,
    },
    {
      id: DOWNTOWN_OUTRANKS,
      label: 'Downtown beats uptown',
      description:
        'At the same number a downtown bid outranks an uptown one, so 4 downtown can be bid over 4 uptown. Normally the two are equal and you need a higher number or no trump.',
      default: false,
    },
    {
      id: DEFENDERS_SCORE,
      label: 'Defenders score their books',
      description:
        'The side that did not win the bid scores a point for each book it takes over six (double at no trump), instead of nothing.',
      default: false,
    },
  ],

  // The six cards left after the deal are the kitty: server-only until the
  // bidder takes them.
  initialHandState: ({ deck, dealer, dealt, houseRules, scores, targetScore }) => {
    const kitty = deck.slice(dealt, dealt + BID_WHIST_KITTY);
    if (kitty.length !== BID_WHIST_KITTY) throw new Error('bidWhist: no kitty');
    return {
      trump: { suit: null, ineligible: null },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: {
        kind: 'auction',
        toCall: BID_WHIST_AUCTION.firstCaller({ dealer: dealer as SeatIndex }),
        calls: [],
        standingBid: null,
        doubling: 'none',
        consecutivePasses: 0,
      },
      kitty,
      houseRules,
      standing: { scores, target: targetScore },
    };
  },

  // Follow suit by the hand's ranking: a joker follows trumps, and at no
  // trump follows nothing (it may be played only when void, or led).
  legalMoves: (state, seat) => (state.contract?.direction === 'down' ? followDown : followUp)(state, seat),

  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),

  // The bidder leads.
  firstLeader: ({ contract, dealer }) => contract?.declarer ?? (((dealer + 1) % 4) as SeatIndex),

  scoring: composeScoring([bidWhistScoring]),
  finalizeMatch: bidWhistFinalize,

  defaultTargetScore: 7,
  targetScorePresets: [7, 11, 21],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: BID_WHIST_REWARD_SCALE,
    negativeScoreShift: BID_WHIST_REWARD_SHIFT,
    seatReward: bidWhistSeatReward,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
    auctionStyle: 'bidWhist',
    // The novice bids at random, but only the least it may: a random 7 no trump would end the match.
    randomBidsLow: true,
  },

};
