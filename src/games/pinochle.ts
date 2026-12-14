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

  rulesText:
    'Partnership trick-taker for four, partners sitting opposite, with 48 cards: two each of the ace, ten, king, queen, jack and nine in every suit. Cards rank ace, ten, king, queen, jack, nine: the ten is the second-highest card. Twelve cards each. From the dealer’s left each player in turn passes or bids a number, starting at 250 and rising in tens; once you pass you are out of the bidding. If the first three pass, the dealer has the bid at 250. The high bidder names trumps. The bidder’s partner then passes four cards across the table, and the bidder passes any four back. Everyone now lays down their meld, scores it and picks it up again. With trumps: a run (A 10 K Q J of trumps) 150, or 190 with a second king or queen and 230 with both; two runs 1500; a king and queen of trumps 40; each nine of trumps 10. A king and queen of another suit 20. A pinochle (queen of spades and jack of diamonds) 40, both pinochles 300. An ace of every suit 100, kings 80, queens 60, jacks 40; two of every suit ten times as much. A card may count in one meld of each kind: a run, marriage or nine; a pinochle; an around. The bidder leads. You must follow suit; you must play a card that beats the best card so far in the suit led if you can; with none of the suit led you must play a trump, and beat any trump already played if you can; with neither you may play anything. Of two identical cards the first played wins. Each ace, ten and king taken in tricks counts 10 and the last trick counts 10, making 250 in a hand. If the bidding side’s meld and trick points come to at least its bid it scores them all; if not it scores nothing for the hand and loses its bid. If the bid is more than the bidders’ meld plus 250 the hand is not played: they lose the bid and the other side scores its meld. The other side scores its meld and trick points, but only if it took at least one point in tricks; with none it keeps only its nines of trumps. Scores can go below zero. First side to 1500 wins; if both get there on the same hand, the bidding side wins.',
};
