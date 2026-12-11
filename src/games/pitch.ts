// Pitch (Setback, High-Low-Jack): All Fours with an auction. Four players in
// partnerships (0,2) vs (1,3), six cards each from a full pack. From the
// dealer's left each player in turn passes or bids 2, 3, 4 or Smudge; the
// dealer speaks last, may steal the bid by matching it, and must bid 2 when
// the others have all passed. The high bidder is the pitcher: the suit of the
// card they lead ("pitch") to the first trick is trump for the hand.
//
// Play is follow suit OR trump: a player holding the suit led may trump
// instead, and with none of the suit led may play anything. Four points are
// at stake (modules/pitch.ts): High, Low, Jack and Game. The pitching side
// scores what it won if that covers the bid, else it is set back by the bid;
// the other side always scores what it won. First to 21, but a side can go
// out only on a hand in which it made its own bid.
//
// Rules as on pagat.com's Partnership Pitch page. Not offered: the off-jack
// ("jick"), jokers, the draw, and cutthroat for three.

import type { GameDef, SeatIndex } from '../core/types.js';
import { isStandardSuit } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { followLeadOrTrump, intersectLegalMoves } from '../modules/legalMoves.js';
import { composeScoring } from '../modules/scoring.js';
import {
  DEALER_MUST_OUTBID,
  LOW_TO_HOLDER,
  PITCH_AUCTION,
  PITCH_HAND_SIZE,
  PITCH_PARTNERS,
  PITCH_RANKING,
  PITCH_REWARD_SCALE,
  PITCH_REWARD_SHIFT,
  pitchFinalize,
  pitchScoring,
  pitchSeatReward,
} from '../modules/pitch.js';

export const pitch: GameDef = {
  id: 'pitch',
  name: 'Pitch',
  short: 'Pitch',

  deck: STANDARD_52,
  handSize: () => PITCH_HAND_SIZE,

  phaseSequence: ['auction', 'playing', 'scoring'],
  auction: PITCH_AUCTION,
  partnerships: PITCH_PARTNERS,
  ranking: PITCH_RANKING,

  houseRules: [
    {
      id: LOW_TO_HOLDER,
      label: 'Low goes to whoever was dealt it',
      description:
        'The point for Low goes to the side that was dealt the lowest trump, as in the older game, instead of the side that wins it in a trick. A low trump is then a sure point rather than one to fight over.',
      default: false,
    },
    {
      id: DEALER_MUST_OUTBID,
      label: 'Dealer can’t steal the bid',
      description:
        'The dealer has to bid higher than the last bid, like everyone else, instead of taking the bid by matching it. The dealer still has to bid 2 when everyone passes.',
      default: false,
    },
  ],

  initialHandState: ({ dealer, houseRules, scores, targetScore }) => ({
    trump: { suit: null, ineligible: null },
    breakStatus: {},
    bids: [null, null, null, null],
    phase: {
      kind: 'auction',
      toCall: PITCH_AUCTION.firstCaller({ dealer: dealer as SeatIndex }),
      calls: [],
      standingBid: null,
      doubling: 'none',
      consecutivePasses: 0,
    },
    houseRules,
    // The bots bid by the score: a side at the target must make a bid to go out.
    standing: { scores, target: targetScore },
  }),

  legalMoves: intersectLegalMoves(followLeadOrTrump),

  // The pitch: the first card led names trump for the hand.
  onCardPlayed: (ctx) => ({
    trump:
      ctx.trump.suit === null && isStandardSuit(ctx.card.suit) ? { suit: ctx.card.suit, ineligible: null } : ctx.trump,
    breakStatus: ctx.breakStatus,
  }),

  // The pitcher leads.
  firstLeader: ({ contract, dealer }) => contract?.declarer ?? (((dealer + 1) % 4) as SeatIndex),

  scoring: composeScoring([pitchScoring]),
  finalizeMatch: pitchFinalize,

  defaultTargetScore: 21,
  targetScorePresets: [11, 15, 21],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: PITCH_REWARD_SCALE,
    negativeScoreShift: PITCH_REWARD_SHIFT,
    seatReward: pitchSeatReward,
    tacticianStyle: 'pitch',
    recommended: 'forecaster',
    auctionStyle: 'pitch',
    // The bid is most of the skill, and a point is a quarter of a hand.
    searchCalls: true,
    rewardTieBand: 0.05,
  },

  rulesText:
    'Partnership trick-taker for four, partners sitting opposite, six cards each from a full pack. From the dealer’s left each player in turn passes or bids 2, 3, 4 or Smudge, each bid higher than the last. The dealer speaks last and may steal the bid by matching it; if the other three pass, the dealer must bid 2. The high bidder is the pitcher, and the suit of the first card they lead is trump. If you hold the suit led you must follow suit or play a trump (you may trump even when you could follow); with none of the suit led you may play anything. Four points are at stake: High, to the side dealt the highest trump in play; Low, to the side that wins the lowest trump in play in a trick; Jack, to the side that wins the jack of trumps, if it was dealt; and Game, to the side whose tricks hold more card points (ace 4, king 3, queen 2, jack 1, ten 10; a tie gives it to nobody). The pitching side scores the points it won if they cover its bid; if not it is set back, losing its bid. The other side always scores what it won. Smudge is a bid to win all four points and all six tricks: 5 if made, set back 5 if not. Scores can go below zero. First side to 21 wins, but a side can only go out at the end of a hand in which it made its own bid.',
};
