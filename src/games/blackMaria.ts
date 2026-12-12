// Black Maria (Hubert Phillips, first printed 1939): the British Hearts for
// three. 51 cards (the 2♣ is left out), seventeen each. Everyone passes three
// cards to the player on their right, the player on the dealer's left leads
// anything they like, and there is no trump and no "breaking" of hearts.
// Every heart taken costs 1; the three top spades are the game: the ace costs
// 7, the king 10 and the queen, Black Maria herself, 13. That is 43 a hand.
// When someone reaches 100 the lowest score wins.
//
// The table has four chairs; this def uses three (`seatCount: 3`), as
// Ninety-Nine does, so seat 3 is never dealt in and a pass steps over it
// (the engine's pass swap skips an empty chair).
//
// House rules (local play; remote rooms play the defaults):
//   - `queenOnly`: only the Q♠ counts among the spades (26 a hand), the
//     American scoring pagat.com lists first for the British game.
//   - `passLeft`: the three cards go to the left instead of the right.
//   - `shootTheMoon`: take every penalty card and the hand's whole total comes
//     off your score instead (Arnold, 1995).
// They are read after the deal (the pass direction at it, the penalty values
// at scoring and by the bots), so the def stamps them on the hand
// (`HandState.houseRules`).

import type { Card, GameDef, HandScoreResult, HandState, HouseRules, SeatTuple } from '../core/types.js';
import { mapSeats, playingSeats } from '../core/types.js';
import type { DeckConfig } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';

/** The standard pack without the 2♣: 51 cards, seventeen each for three. */
export const BLACK_MARIA_51: DeckConfig = { rankRange: [2, 14], omit: [{ suit: 'clubs', rank: 2 }] };

export const BLACK_MARIA_HAND_SIZE = 17;

export const QUEEN_ONLY = 'queenOnly';
export const PASS_LEFT = 'passLeft';
export const SHOOT_THE_MOON = 'shootTheMoon';

const SPADE_PENALTY: Readonly<Record<number, number>> = { 14: 7, 13: 10, 12: 13 };

/** What a card costs whoever takes it, under the hand's rules. */
export function blackMariaPenalty(card: Card, rules: HouseRules | undefined): number {
  if (card.suit === 'hearts') return 1;
  if (card.suit !== 'spades') return 0;
  if (rules?.[QUEEN_ONLY]) return card.rank === 12 ? 13 : 0;
  return SPADE_PENALTY[card.rank] ?? 0;
}

/** Every penalty point in the pack: 43, or 26 when only the queen counts. */
export const blackMariaTotal = (rules: HouseRules | undefined): number => (rules?.[QUEEN_ONLY] ? 26 : 43);

const SEATS3 = playingSeats({ seatCount: 3 });

export function blackMariaPoints(state: HandState): SeatTuple<number> {
  return mapSeats(state.wonCards, (won) => won.reduce((n, c) => n + blackMariaPenalty(c, state.houseRules), 0));
}

function scoring(state: HandState): HandScoreResult {
  const rules = state.houseRules;
  const taken = blackMariaPoints(state);
  const total = blackMariaTotal(rules);
  const shooter = rules?.[SHOOT_THE_MOON] ? SEATS3.find((s) => taken[s] === total) : undefined;
  const scores = mapSeats(taken, (p, seat) => (seat === shooter ? -total : p));
  const breakdown = mapSeats(taken, (p, seat) => {
    if (!SEATS3.includes(seat)) return { emptySeat: true };
    const won = state.wonCards[seat];
    const spade = (rank: number): boolean => won.some((c) => c.suit === 'spades' && c.rank === rank);
    return {
      hearts: won.filter((c) => c.suit === 'hearts').length,
      queen: spade(12),
      king: spade(13) && blackMariaPenalty({ suit: 'spades', rank: 13, id: 'spades-13' }, rules) > 0,
      ace: spade(14) && blackMariaPenalty({ suit: 'spades', rank: 14, id: 'spades-14' }, rules) > 0,
      points: scores[seat],
      taken: p,
      shotTheMoon: seat === shooter,
    };
  });
  return {
    handScores: scores,
    raw: taken,
    floored: [false, false, false, false],
    breakdown,
    ...(shooter !== undefined ? { shotTheMoon: shooter } : {}),
  };
}

export const blackMaria: GameDef = {
  id: 'blackMaria',
  name: 'Black Maria',
  short: 'Maria',

  deck: BLACK_MARIA_51,
  handSize: () => BLACK_MARIA_HAND_SIZE,
  seatCount: 3,

  houseRules: [
    {
      id: QUEEN_ONLY,
      label: 'Only the queen counts',
      description:
        'The ace and king of spades cost nothing: the Q♠ is 13 and each heart 1, 26 a hand, as in American Hearts. A gentler game with one card to fear instead of three.',
      default: false,
    },
    {
      id: PASS_LEFT,
      label: 'Pass to the left',
      description:
        'The three cards go to the player on your left, who plays after you, instead of the player on your right. Some tables prefer it; the books say right.',
      default: false,
    },
    {
      id: SHOOT_THE_MOON,
      label: 'Shooting the moon',
      description:
        'Take every penalty card in one hand, all the hearts and every scoring spade, and the whole total comes off your score instead of going on it.',
      default: false,
    },
  ],

  phaseSequence: ['passing', 'playing', 'scoring'],
  passing: { passSize: 3, direction: () => 'right' },

  initialHandState: ({ hands, houseRules }) => ({
    trump: { suit: null, ineligible: null },
    breakStatus: {},
    bids: [null, null, null, null],
    phase: {
      kind: 'passing',
      pass: {
        direction: houseRules[PASS_LEFT] ? 'left' : 'right',
        // The empty chair has nothing to pass: committed from the start.
        selections: mapSeats(hands, (h) => (h.length > 0 ? null : [])),
      },
    },
    houseRules,
  }),

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring,

  defaultTargetScore: 100,
  targetScorePresets: [50, 100, 150],
  lowScoreWins: true,

  botHints: {
    // The most a hand can cost: every penalty card, 43. (Three players race
    // to stay low and the hand's total is fixed, so a seat's own points are
    // already its standing against the other two.)
    mctsRewardScale: 43,
    negativeScoreShift: 0,
    tacticianStyle: 'pointAvoidance',
    recommended: 'forecaster',
    cardPenalty: (card, state) => blackMariaPenalty(card, state.houseRules),
    takeAllPays: (state) => state.houseRules?.[SHOOT_THE_MOON] === true,
  },

  rulesText:
    'Three players, 51 cards (no 2♣), seventeen each. Before play everyone passes three cards to the player on their right. The player on the dealer’s left leads any card; follow suit if you can, otherwise play anything. There is no trump, and hearts may be led at any time. Highest card of the suit led takes the trick. Each heart you take costs 1 point, the A♠ 7, the K♠ 10 and the Q♠ (Black Maria) 13: 43 points a hand. When someone reaches 100 the lowest score wins.',
};
