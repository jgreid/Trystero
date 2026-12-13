// Hearts. 13 cards each. No trump. Before each hand (except every 4th), all
// players simultaneously pass 3 cards in rotation: left, right, across, hold.
// Holder of 2♣ leads first trick. Hearts can't be led until broken, and no point
// cards (hearts or Q♠) may be played on the first trick. Each heart = 1 point,
// Q♠ = 13. Shoot the moon: take all 26 → opponents each get 26, or 26 comes off
// the shooter's own score when adding would end the match against them
// (modules/scoring.ts heartsMoonChoice). First to 100 LOSES — lowest score wins.
// House rule: the jack of diamonds is worth −10 (Omnibus Hearts).

import type { GameDef, HandPhase, HandState, PassDirection, PassingProtocol, RewardStyle, SeatCount, SeatIndex } from '../core/types.js';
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

/** Points apart at which one seat is about e times likelier than another to win the match. */
const STANDING_SPREAD = 15;
/**
 * How far a seat's weight follows its chance of winning (0: every seat alike;
 * 1: the leader is all that counts). The even play, and how far a seat's aim
 * moves it either way.
 */
const LEADER_WEIGHT = 0.5;
const LEADER_WEIGHT_AIM = 0.5;
/** What winning or losing the match on this hand is worth, in points of a hand, at a full swing of the chance. */
const MATCH_END_WORTH = HEARTS_MOON;

/** Each playing seat's rough chance of winning from `totals` (lowest wins): a softmax over the gaps. */
const winChances = (totals: readonly number[], n: number): number[] => {
  const low = Math.min(...totals.slice(0, n));
  const w = totals.slice(0, n).map((t) => Math.exp(-(t - low) / STANDING_SPREAD));
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
};

/**
 * What a scored hand is worth to `seat` for the search bots, on the hand's
 * own 0 to 26 scale (lower is better): the seat's points against the other
 * seats' weighted mean. In an ordinary hand early in a match that ranks plays
 * exactly as the seat's own points do; a moon, made or suffered, is worth what
 * it does to the table (26 to each of the others, where the seat's own points
 * say only "none taken").
 *
 * With the match scores on the hand (`standing`) it is played as a match:
 *  - points are worth more on a seat that is winning the match than on one
 *    that is out of it, so the queen goes to the leader when there is a choice
 *    (how much more is the seat's aim: `style.aim` −1 treats every seat alike,
 *    +1 counts the leader alone);
 *  - a hand that ends the match is worth what the ending does to the seat's
 *    chance: the seat in front wants the hand that puts somebody over, a seat
 *    behind would sooner take a few points than let it end.
 */
export function heartsReward(state: HandState, seat: SeatIndex, n: number, style?: RewardStyle): number {
  if (state.phase.kind !== 'scoring') return 0;
  const hand = state.phase.result.handScores;
  const standing = state.standing;
  const before = standing ? winChances(standing.scores, n) : null;
  const lead = Math.max(0, Math.min(1, LEADER_WEIGHT + LEADER_WEIGHT_AIM * (style?.aim ?? 0)));
  let others = 0;
  for (let s = 0; s < n; s++) {
    if (s === seat) continue;
    // A seat's weight follows its share of the others' chances: 1 on average, so the weights sum to n − 1.
    const share = before ? (before[s]! / (1 - before[seat]!)) * (n - 1) : 1;
    others += (1 - lead + lead * share) * (hand[s] ?? 0);
  }
  let value = ((hand[seat] ?? 0) - others / (n - 1) + HEARTS_MOON) / 2;
  if (standing) {
    const after = standing.scores.slice(0, n).map((t, s) => t + (hand[s] ?? 0));
    if (after.some((t) => t >= standing.target)) {
      const low = Math.min(...after);
      const winners = after.filter((t) => t === low).length;
      const won = after[seat] === low ? 1 / winners : 0;
      value += MATCH_END_WORTH * (winChances(after, n)[seat]! - won);
    }
  }
  return Math.max(0, Math.min(HEARTS_MOON, value));
}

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

  initialHandState: ({ handNumber, scores, targetScore }) => {
    const direction = heartsPassing.direction(handNumber);
    return {
      // The match scores, for the bots: who to hold back, and what ends the match.
      standing: { scores, target: targetScore },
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
    seatReward: (state, seat, style) => heartsReward(state, seat, n, style),
  },

  rulesText:
    `${LEFT_OUT[n]}Avoid points. Each heart = 1, Q♠ = 13. Can't lead hearts until broken (unless hearts is all you hold), and no point cards may be played on the first trick (unless that's all you hold). Player with ${LOW_CLUB[n]} leads first trick. Shoot the moon: take ALL 26 and opponents each get 26 instead; if that would end the match with you behind, 26 comes off your own score instead. First to 100 LOSES. Pass 3 cards in rotation: ${n % 2 === 0 ? 'L, R, A, hold' : 'L, R, hold'}.`,
  };
};

export const hearts: GameDef = at(4);
