// Hearts. 13 cards each. No trump. Before each hand (except every 4th), all
// players simultaneously pass 3 cards in rotation: left, right, across, hold.
// Holder of 2♣ leads first trick. Hearts can't be led until broken, and no point
// cards (hearts or Q♠) may be played on the first trick. Each heart = 1 point,
// Q♠ = 13. Shoot the moon: take all 26 → opponents each get 26, or 26 comes off
// the shooter's own score when adding would end the match against them
// (modules/scoring.ts heartsMoonChoice). First to 100 LOSES — lowest score wins.
// House rule: the jack of diamonds is worth −10 (Omnibus Hearts).

import type { GameDef, HandPhase, PassDirection, PassingProtocol, SeatCount } from '../core/types.js';
import { STANDARD_52, type DeckConfig } from '../modules/deck.js';
import {
  intersectLegalMoves,
  mustFollowLead,
  mustLeadTwoOfClubsFirstTrick,
  cannotLeadHeartsUntilBroken,
  noPointsOnFirstTrick,
} from '../modules/legalMoves.js';
import { holderOfTwoOfClubs } from '../modules/firstLeader.js';
import { composeScoring, heartsMoonChoice, heartsPoints, HEARTS_JACK_BONUS, HEARTS_JACK_OF_DIAMONDS, HEARTS_MOON } from '../modules/scoring.js';
import { freshPlayingPhase } from './phases.js';

/**
 * The pass goes round in a cycle, then a hand is held. Across the table only
 * where somebody sits there: with four or six players.
 */
const passingAt = (n: number): PassingProtocol => {
  const cycle: readonly PassDirection[] = n % 2 === 0 ? ['left', 'right', 'across', 'none'] : ['left', 'right', 'none'];
  return {
    passSize: 3,
    // 1-indexed: L, R, A, hold, L, R, A, hold, ...
    direction: (handNumber) => cycle[(handNumber - 1) % cycle.length]!,
  };
};

/**
 * Low cards leave the pack until it deals out evenly: the 2♦ for three
 * players (17 each), the 2♦ and 2♣ for five (10 each), and both black and red
 * low pairs for six (8 each). No heart and no Q♠ ever leaves.
 */
const OMIT: Readonly<Record<SeatCount, readonly { suit: 'clubs' | 'diamonds'; rank: 2 | 3 }[]>> = {
  3: [{ suit: 'diamonds', rank: 2 }],
  4: [],
  5: [{ suit: 'diamonds', rank: 2 }, { suit: 'clubs', rank: 2 }],
  6: [{ suit: 'diamonds', rank: 2 }, { suit: 'clubs', rank: 2 }, { suit: 'diamonds', rank: 3 }, { suit: 'clubs', rank: 3 }],
};
const DECKS = new Map<SeatCount, DeckConfig>();
const deckAt = (n: SeatCount): DeckConfig => {
  if (n === 4) return STANDARD_52;
  let d = DECKS.get(n);
  if (!d) DECKS.set(n, (d = { ...STANDARD_52, omit: OMIT[n] }));
  return d;
};
const LOW_CLUB: Readonly<Record<SeatCount, string>> = { 3: '2♣', 4: '2♣', 5: '3♣', 6: '4♣' };
const LEFT_OUT: Readonly<Record<SeatCount, string>> = {
  3: 'Three play with 51 cards, 17 each: the 2♦ is left out. ',
  4: '',
  5: 'Five play with 50 cards, 10 each: the 2♦ and 2♣ are left out. ',
  6: 'Six play with 48 cards, 8 each: the twos and threes of clubs and diamonds are left out. ',
};

const SIZES: readonly SeatCount[] = [3, 4, 5, 6];
const built = new Map<SeatCount, GameDef>();
const at = (n: SeatCount): GameDef => {
  let def = built.get(n);
  if (!def) built.set(n, (def = make(n)));
  return def;
};

const passingPhase = (direction: PassDirection): HandPhase => ({
  kind: 'passing',
  pass: { direction, selections: [null, null, null, null] },
});

const make = (n: SeatCount): GameDef => {
  const heartsPassing = passingAt(n);
  return {
  id: 'hearts',
  name: 'Hearts',
  short: 'Hearts',

  deck: deckAt(n),
  handSize: () => Math.floor(52 / n),
  ...(n !== 4 ? { seatCount: n } : {}),
  seatOptions: SIZES,
  forSeats: at,

  phaseSequence: ['passing', 'playing', 'scoring'],
  passing: heartsPassing,

  initialHandState: ({ handNumber }) => {
    const direction = heartsPassing.direction(handNumber);
    return {
      trump: { suit: null, ineligible: null },
      breakStatus: { heartsBroken: false },
      bids: [null, null, null, null],
      phase: direction === 'none' ? freshPlayingPhase : passingPhase(direction),
    };
  },

  legalMoves: intersectLegalMoves(
    mustLeadTwoOfClubsFirstTrick,
    mustFollowLead,
    cannotLeadHeartsUntilBroken,
    noPointsOnFirstTrick,
  ),

  onCardPlayed: (ctx) => {
    // Hearts becomes "broken" the moment a heart is played to any trick —
    // whether discarded off-suit or led (a heart may only be led once hearts are
    // already broken or the hand is hearts-only, and either way that play breaks
    // them, so subsequent seats are no longer barred from leading hearts).
    if (
      !ctx.breakStatus.heartsBroken &&
      ctx.card.suit === 'hearts'
    ) {
      return {
        trump: ctx.trump,
        breakStatus: { ...ctx.breakStatus, heartsBroken: true },
      };
    }
    return { trump: ctx.trump, breakStatus: ctx.breakStatus };
  },

  firstLeader: holderOfTwoOfClubs,

  scoring: composeScoring([heartsPoints]),
  finalizeMatch: heartsMoonChoice,

  houseRules: [
    {
      id: HEARTS_JACK_OF_DIAMONDS,
      label: 'Jack of diamonds −10',
      description:
        'Omnibus Hearts: whoever takes the J♦ in a trick scores 10 points less for the hand. A moon is still the 13 hearts and the Q♠.',
      default: false,
    },
  ],

  defaultTargetScore: 100,
  targetScorePresets: [50, 100, 200],
  lowScoreWins: true,

  botHints: {
    // Hearts max points = 13 hearts + 13 (Q♠) = 26. lowScoreWins inverts:
    // reward = 26 − points_taken.
    mctsRewardScale: 26,
    negativeScoreShift: 0,
    tacticianStyle: 'pointAvoidance',
    recommended: 'forecaster',
    takeAllPays: () => true,
    cardBonus: (card, state) =>
      state.houseRules?.[HEARTS_JACK_OF_DIAMONDS] === true && card.suit === 'diamonds' && card.rank === 11 ? -HEARTS_JACK_BONUS : 0,
    // The search bots value a hand by the seat's points against the other
    // seats' mean, on the same 0 to 26 scale (lower is better). In an
    // ordinary hand that ranks plays exactly as the seat's own points do; a
    // moon, made or suffered, is worth what it does to the table: 26 to each
    // of the others, where the seat's own points say only "none taken".
    seatReward: (state, seat) => {
      if (state.phase.kind !== 'scoring') return 0;
      const scores = state.phase.result.handScores;
      const others = scores.filter((_, s) => s !== seat && s < n);
      const mean = others.reduce<number>((t, x) => t + x, 0) / others.length;
      return ((scores[seat] ?? 0) - mean + HEARTS_MOON) / 2;
    },
  },

  rulesText:
    `${LEFT_OUT[n]}Avoid points. Each heart = 1, Q♠ = 13. Can't lead hearts until broken (unless hearts is all you hold), and no point cards may be played on the first trick (unless that's all you hold). Player with ${LOW_CLUB[n]} leads first trick. Shoot the moon: take ALL 26 and opponents each get 26 instead; if that would end the match with you behind, 26 comes off your own score instead. First to 100 LOSES. Pass 3 cards in rotation: ${n % 2 === 0 ? 'L, R, A, hold' : 'L, R, hold'}.`,
  };
};

export const hearts: GameDef = at(4);
