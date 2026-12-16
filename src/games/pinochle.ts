// Pinochle: the four-player, single-deck partnership game. 48 cards (two each
// of the ace, ten, king, queen, jack and nine in every suit, ranking in that
// order), twelve each, partnerships (0,2) vs (1,3). An auction in numbers
// only, from 250 in tens; a pass is final and the dealer is stuck at 250 when
// the others pass. The winner names trumps, the partner passes four cards
// across and gets four back, and all four players lay down their meld
// (modules/pinochle.ts): runs, marriages, pinochle, arounds.
//
// Play is strict: follow suit, head the trick when you can, trump when you
// cannot follow. Aces, tens and kings count ten each to the side that wins
// them, the last trick ten more: 250 a hand. The bidders need meld plus trick
// points to reach the bid or they lose it; the defenders keep their meld only
// if they take a point. To 1500, and the bidding side goes out first.
//
// Rules as on pagat.com's Pinochle page. Not offered: "pass with help",
// throwing in a hand that could still make, double-deck and three-handed play.

import type { GameDef, SeatIndex } from '../core/types.js';
import { mustFollowTrumpAndHead } from '../modules/legalMoves.js';
import { composeScoring } from '../modules/scoring.js';
import {
  CLASSIC_COUNT,
  MODERN_PLAY,
  NO_PASSING,
  PINOCHLE_48,
  PINOCHLE_AUCTION,
  PINOCHLE_HAND_SIZE,
  PINOCHLE_PARTNERS,
  PINOCHLE_PASSING,
  PINOCHLE_RANKING,
  PINOCHLE_REWARD_SCALE,
  PINOCHLE_REWARD_SHIFT,
  notOnTheBoard,
  pinochleFinalize,
  pinochleMeld,
  pinochleScoring,
  pinochleSeatReward,
} from '../modules/pinochle.js';

export const pinochle: GameDef = {
  id: 'pinochle',
  name: 'Pinochle',
  short: 'Pinochle',

  deck: PINOCHLE_48,
  handSize: () => PINOCHLE_HAND_SIZE,

  phaseSequence: ['auction', 'trumpSelection', 'passing', 'playing', 'scoring'],
  auction: PINOCHLE_AUCTION,
  passing: PINOCHLE_PASSING,
  partnerships: PINOCHLE_PARTNERS,
  ranking: PINOCHLE_RANKING,

  houseRules: [
    {
      id: NO_PASSING,
      label: 'No passing',
      description:
        'The bidder and partner do not exchange cards: everyone melds and plays the twelve they were dealt. Bids run lower, and a bid is a judgement of your own hand alone.',
      default: false,
    },
    {
      id: MODERN_PLAY,
      label: 'Only trumps must be beaten',
      description:
        'You must still follow suit and trump when you cannot, but you need not beat the cards already played unless trumps were led. Gives the defenders room to hold a high card back.',
      default: false,
    },
    {
      id: CLASSIC_COUNT,
      label: 'Count aces 11, tens 10, kings 4',
      description:
        'The older count: ace 11, ten 10, king 4, queen 3, jack 2, and ten for the last trick. Still 250 a hand, but queens and jacks are worth winning and an ace is worth more than a king.',
      default: false,
    },
  ],

  initialHandState: ({ dealer, houseRules, scores, targetScore }) => ({
    trump: { suit: null, ineligible: null },
    breakStatus: {},
    bids: [null, null, null, null],
    phase: {
      kind: 'auction',
      toCall: PINOCHLE_AUCTION.firstCaller({ dealer: dealer as SeatIndex }),
      calls: [],
      standingBid: null,
      doubling: 'none',
      consecutivePasses: 0,
    },
    houseRules,
    // The match scores, for the bots: the bidding side goes out first.
    standing: { scores, target: targetScore },
  }),

  meld: pinochleMeld,
  settledBeforePlay: notOnTheBoard,

  legalMoves: mustFollowTrumpAndHead(PINOCHLE_RANKING, (state) =>
    state.houseRules?.[MODERN_PLAY] === true ? 'trumpOnly' : 'always',
  ),

  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),

  // The bidder leads.
  firstLeader: ({ contract, dealer }) => contract?.declarer ?? (((dealer + 1) % 4) as SeatIndex),

  scoring: composeScoring([pinochleScoring]),
  finalizeMatch: pinochleFinalize,

  defaultTargetScore: 1500,
  targetScorePresets: [1000, 1500, 2500],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: PINOCHLE_REWARD_SCALE,
    negativeScoreShift: PINOCHLE_REWARD_SHIFT,
    seatReward: pinochleSeatReward,
    tacticianStyle: 'pinochle',
    recommended: 'forecaster',
    auctionStyle: 'pinochle',
    // The novice passes or bids the least it may: a random 900 would end the match.
    randomBidsLow: true,
  },

};
