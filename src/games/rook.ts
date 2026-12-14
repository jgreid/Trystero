// Rook: Parker Brothers' 1906 game, in its tournament form ("Kentucky
// Discard"). 41 cards: the 5 to the 14 in four colours and the Rook Bird;
// nine each and five face down as the nest; partnerships (0,2) vs (1,3). An
// auction in numbers only, 70 to 120 in fives, where a pass is final and the
// dealer is stuck at 70 when the others pass (modules/rook.ts). The winner
// takes the nest, lays any five cards away, and then names the trump colour.
//
// The player on the dealer's left leads. Follow the colour led if you can;
// the bird is the highest trump and may be played to any trick. Fives count
// 5, tens and fourteens 10, the bird 20: 120 in the pack. Counters laid away
// in the nest go to whoever wins the last trick. The bidders score what they
// take when it reaches the bid and lose the bid when it does not; the other
// side always scores what it takes. To 300.
//
// The four colours are the engine's four suits (red hearts, yellow diamonds,
// green clubs, black spades); only the UI and the text seat print them as
// colours (ui/data/cardLabels.ts).
//
// Not here: the redeal a player with no counters may ask for (`applyMove`
// has no PRNG), the game with the 1s (Kentucky Rook: 45 cards, 180 points,
// to 500) and Call Partner, which need a deck chosen by house rule.

import type { GameDef, SeatIndex } from '../core/types.js';
import { mustFollowLeadWith } from '../modules/legalMoves.js';
import { composeScoring } from '../modules/scoring.js';
import {
  NEST_SIZE,
  ROOK_41,
  ROOK_AUCTION,
  ROOK_COLOUR,
  ROOK_FOLLOWS,
  ROOK_HAND_SIZE,
  ROOK_LOW,
  ROOK_PARTNERS,
  ROOK_REWARD_SCALE,
  ROOK_REWARD_SHIFT,
  rookRankingFor,
  rookScoring,
  rookSeatReward,
} from '../modules/rook.js';

export const rook: GameDef = {
  id: 'rook',
  name: 'Rook',
  short: 'Rook',

  deck: ROOK_41,
  handSize: () => ROOK_HAND_SIZE,

  phaseSequence: ['auction', 'trumpSelection', 'playing', 'scoring'],
  auction: ROOK_AUCTION,
  partnerships: ROOK_PARTNERS,
  rankingFor: rookRankingFor,
  suitNames: ROOK_COLOUR,

  houseRules: [
    {
      id: ROOK_LOW,
      label: 'The Rook is the lowest trump',
      description:
        'The Rook ranks under the 5 of trumps instead of over the 14. It is still worth 20, so it is a card to be caught rather than a sure trick, and it needs protecting.',
      default: false,
    },
    {
      id: ROOK_FOLLOWS,
      label: 'The Rook follows like any trump',
      description:
        'The Rook may not be played while you hold the colour led. Normally it may be played to any trick.',
      default: false,
    },
  ],

  // The five cards left after the deal are the nest: server-only, and after
  // the bidder's exchange the five laid away.
  initialHandState: ({ deck, dealer, dealt, houseRules, scores, targetScore }) => {
    const kitty = deck.slice(dealt, dealt + NEST_SIZE);
    if (kitty.length !== NEST_SIZE) throw new Error('rook: no nest');
    return {
      trump: { suit: null, ineligible: null },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: {
        kind: 'auction',
        toCall: ROOK_AUCTION.firstCaller({ dealer: dealer as SeatIndex }),
        calls: [],
        standingBid: null,
        doubling: 'none',
        consecutivePasses: 0,
      },
      kitty,
      houseRules,
      // The match scores, for the bots: a bid that goes out, or one that must not fail.
      standing: { scores, target: targetScore },
    };
  },

  // Follow the colour led; the bird follows trumps, and (unless the house
  // rule binds it) may be played to any trick.
  legalMoves: (state, seat) => mustFollowLeadWith(rookRankingFor(state))(state, seat),

  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),

  // The player on the dealer's left leads, whoever won the bid.
  firstLeader: ({ dealer }) => (((dealer + 1) % 4) as SeatIndex),

  scoring: composeScoring([rookScoring]),

  defaultTargetScore: 300,
  targetScorePresets: [200, 300, 500],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: ROOK_REWARD_SCALE,
    negativeScoreShift: ROOK_REWARD_SHIFT,
    seatReward: rookSeatReward,
    tacticianStyle: 'rook',
    recommended: 'forecaster',
    auctionStyle: 'rook',
    // The novice passes or bids the least it may: a random 120 is a hand thrown away.
    randomBidsLow: true,
  },

  rulesText:
    'Partnership trick-taker for four, partners sitting opposite, with 41 Rook cards: the 5 to the 14 in red, yellow, green and black, and the Rook Bird. The 14 is the highest card of a colour and the 5 the lowest. Nine cards each; five go face down as the nest. From the dealer’s left each player in turn passes or bids a number, from 70 to 120 in fives: the points their side will take. Once you pass you are out of the bidding, and if the first three pass the dealer has the bid at 70. The high bidder picks up the nest, lays any five cards face down in its place, and then names the trump colour. The player on the dealer’s left leads. Follow the colour led if you can; with none of it play anything. The highest trump wins the trick, or the highest card of the colour led if there is no trump. The Rook Bird is the highest trump. It may be played to any trick, even when you could follow; if it is led the others must play trumps, and if trumps are led and it is your only trump you must play it. Each 5 taken in tricks counts 5, each 10 and each 14 counts 10, and the Rook Bird 20, making 120 in a hand. The five cards laid away go to the side that wins the last trick, counters and all. If the bidding side takes at least its bid it scores everything it took; if not it scores nothing for the hand and loses its bid. The other side always scores what it took. Scores can go below zero. The first side to 300 wins; if both get there on the same hand, the higher score wins.',
};
