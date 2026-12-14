// Skat: Germany's national card game, for three, by the International Skat
// Order (the rules the German and international associations unified on
// 1 January 1999). 32 cards (seven to ace), ten each and two face down as the
// skat. The players bid numbers: each is the least value of the game its
// bidder is prepared to play. The high bidder becomes the declarer and plays
// alone against the other two. The declarer may pick the skat up and discard
// two cards, or play "hand" without it; then announces the game: one of the
// four suits as trumps, grand (only the four jacks are trumps) or null (no
// trumps, and the declarer must lose every trick).
//
// In a suit game or a grand the jacks are the top trumps (clubs, spades,
// hearts, diamonds) and the ten ranks next under the ace. The declarer needs
// 61 of the 120 card points (ace 11, ten 10, king 4, queen 3, jack 2), the
// skat's included. A game's value is its base (diamonds 9, hearts 10, spades
// 11, clubs 12, grand 24) times one for the game, one for each matador, and
// one each for hand, schneider, schwarz and whatever was announced
// (modules/skat.ts). A null is worth a fixed 23, 35 (hand), 46 (ouvert) or 59.
// The declarer scores the value of a game won and loses twice the value of a
// game lost; a game that comes to less than the bid is lost.
//
// The table has four chairs; this def uses three (`seatCount: 3`), as
// Ninety-Nine and Black Maria do, so seat 3 is never dealt in. The dealer is
// rearhand, the seat on the dealer's left is forehand (bid to first, and
// always the leader), the next is middlehand (who opens the bidding).
//
// House rules (local play; remote rooms play the defaults):
//   - `ramsch`: a hand all three pass is played out with no declarer, jacks
//     as trumps, and whoever takes the most card points loses them.
//   - `tournamentScoring`: the Fabian-Seeger table: 50 more for a game won,
//     50 less for one lost, and 40 to each defender when the declarer loses.
//
//   - `kontra`: before the first lead a defender may double the hand's score
//     (Kontra) and the declarer double it again (Re).
//
// Not here: Bock rounds, and
// conceding or claiming before the last trick. A hand is played out unless a
// trick has already lost it beyond recall (`skatSettled`).

import type { GameDef } from '../core/types.js';
import { mustFollowLeadWith } from '../modules/legalMoves.js';
import { composeScoring } from '../modules/scoring.js';
import {
  skatCardPoints,
  KONTRA,
  RAMSCH,
  SKAT_32,
  SKAT_AUCTION,
  SKAT_HAND_SIZE,
  SKAT_NULL_RANKING,
  SKAT_RANKING,
  SKAT_REWARD_SCALE,
  SKAT_REWARD_SHIFT,
  SKAT_SIZE,
  TOURNAMENT_SCORING,
  forehandOf,
  skatRankingFor,
  skatScoring,
  skatSettled,
  skatUndertaking,
  skatSeatReward,
} from '../modules/skat.js';

const follow = mustFollowLeadWith(SKAT_RANKING);
const followNull = mustFollowLeadWith(SKAT_NULL_RANKING);

export const skat: GameDef = {
  id: 'skat',
  name: 'Skat',
  short: 'Skat',

  deck: SKAT_32,
  handSize: () => SKAT_HAND_SIZE,
  seatCount: 3,

  houseRules: [
    {
      id: RAMSCH,
      label: 'Ramsch when all pass',
      description:
        'A hand nobody bids on is played anyway: no declarer, the jacks are the only trumps, and everyone tries to take as few card points as possible. Whoever takes the most loses that many (double if somebody took no trick); the skat goes with the last trick. Take every trick and you win 120 instead. Without this rule the hand is thrown in.',
      default: false,
    },
    {
      id: TOURNAMENT_SCORING,
      label: 'Tournament scoring',
      description:
        'The league table (Fabian-Seeger): a declarer who wins scores the game and 50 more; one who loses is down twice the game and 50 more, and each defender scores 40. It rewards playing and winning many games over one big one.',
      default: false,
    },
    {
      id: KONTRA,
      label: 'Kontra and Re',
      description:
        'Before the first card a defender may say Kontra: whatever the hand scores, won or lost, is doubled. The declarer may answer Re and double it again.',
      default: false,
    },
  ],

  phaseSequence: ['auction', 'trumpSelection', 'playing', 'scoring'],
  auction: SKAT_AUCTION,
  rankingFor: skatRankingFor,
  kittyCounts: true,
  // A suit game or a grand is a race to 61 of the 120 card points (90 with schneider announced).
  pointRace: (hand) => {
    const d = hand.contract?.declared;
    const aim = d ? skatUndertaking(d) : null;
    return aim === 'sixtyOne' || aim === 'ninety' ? { points: skatCardPoints, need: aim === 'ninety' ? 90 : 61, total: 120 } : null;
  },

  // The two cards left after the deal are the skat: server-only until the
  // declarer takes them (or, in a hand game, until the hand is scored).
  initialHandState: ({ deck, dealer, dealt, houseRules, scores, targetScore }) => {
    const kitty = deck.slice(dealt, dealt + SKAT_SIZE);
    if (kitty.length !== SKAT_SIZE) throw new Error('skat: no skat');
    return {
      trump: { suit: null, ineligible: null },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: {
        kind: 'auction',
        toCall: SKAT_AUCTION.firstCaller({ dealer }),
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

  // Follow suit by the hand's ranking: in a suit game or a grand a jack
  // follows trumps, not its printed suit; in a null it is an ordinary card.
  legalMoves: (state, seat) => (state.contract?.declared?.game === 'null' ? followNull : follow)(state, seat),

  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),

  // A null that takes a trick, or an announced schwarz that loses one, is over there and then.
  settledInPlay: skatSettled,

  // Forehand leads, whoever declared.
  firstLeader: ({ dealer }) => forehandOf(dealer),

  scoring: composeScoring([skatScoring]),

  // A session is a number of deals, the same number dealt by each player.
  defaultTargetScore: 12,
  matchLength: 'hands',
  targetScorePresets: [6, 9, 12],
  describeMatchLength: ({ targetScore }) => `${targetScore} deals, ${targetScore / 3} dealt by each player. Most points wins.`,
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: SKAT_REWARD_SCALE,
    negativeScoreShift: SKAT_REWARD_SHIFT,
    seatReward: skatSeatReward,
    tacticianStyle: 'skat',
    recommended: 'forecaster',
    auctionStyle: 'skat',
    randomBidsLow: true,
  },

  rulesText:
    'Three players, 32 cards (7 to ace), ten each and two face down: the skat. One player, the declarer, plays alone against the other two. Who declares is settled by bidding numbers. Each number is the least value of the game its bidder is willing to play; 18 is the lowest. The player after the dealer’s left-hand neighbour bids first, to that neighbour, who answers each number with “hold” (I would play at that too) or passes; whoever passes is out. The dealer then bids on to the survivor in the same way. The last player in is the declarer, at the last number named. If nobody bids, the dealer’s left-hand neighbour may play at 18 or the hand is thrown in. The declarer may pick up the skat and discard any two cards, or leave it and play “Hand”, then announces the game. In a suit game that suit is trumps; in a Grand only the four jacks are. In both, the jacks are the highest trumps, ranking clubs, spades, hearts, diamonds, and in every suit the ten ranks just below the ace: A 10 K Q 9 8 7. A jack belongs to the trump suit, not the suit printed on it. The dealer’s left-hand neighbour leads; follow suit if you can, otherwise play anything. The cards count: ace 11, ten 10, king 4, queen 3, jack 2, which is 120 in all, and the declarer needs 61, counting the two cards of the skat. Taking 90 is schneider; taking every trick is schwarz. In Null there are no trumps, the cards rank A K Q J 10 9 8 7, and the declarer must lose every trick: the hand stops the moment the declarer takes one. What a game is worth: its base value (diamonds 9, hearts 10, spades 11, clubs 12, Grand 24) times a multiplier. Count the matadors: the top trumps in unbroken sequence from the jack of clubs that the declarer holds (“with”) or lacks (“without”), counting the skat. Add 1 for the game, 1 for Hand, 1 for schneider, 1 for schwarz. A Hand player may also announce schneider (1 more), schwarz (1 more) or play Ouvert, cards face up, undertaking every trick (1 more). Clubs with two matadors is 3 × 12 = 36. Null is worth 23, Null Hand 35, Null Ouvert 46, Null Ouvert Hand 59. A declarer who wins scores the game’s value; one who loses, or whose game turns out worth less than the bid, loses twice the value. The defenders score nothing. After the agreed number of deals the highest score wins.',
};
