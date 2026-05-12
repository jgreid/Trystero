// Per-card scoring used by SS Tactician and SS Saboteur.
//
// The v3.0 saboteurChoose duplicated ~50 lines of chooseLead/chooseFollow.
// Here both bots consume the same named scorer; Tactician picks argmax,
// Saboteur picks argmin. Memory-aware terms are gated by a `mem` parameter
// so the Saboteur can opt out (v3.0's Saboteur used base scoring only).

import type { Card, HandState, SeatIndex, Suit } from '../core/types.js';
import { cardPoints, isStandardSuit, STANDARD_SUITS } from '../core/types.js';
import type { TableMemory } from './memory.js';
import { voidCount } from './memory.js';
import { wouldWin } from './trickWinner.js';

const pointsTakenInSuit = (wonCards: readonly Card[], suit: Suit): number =>
  wonCards.filter((c) => c.suit === suit).reduce((s, c) => s + cardPoints(c.rank), 0);

const rankBehindInSuit = (state: HandState, seat: SeatIndex, suit: Suit): number => {
  const mine = pointsTakenInSuit(state.wonCards[seat] ?? [], suit);
  let ahead = 0;
  for (let i = 0 as SeatIndex; i < 4; i = ((i + 1) as SeatIndex)) {
    if (i === seat) continue;
    if (pointsTakenInSuit(state.wonCards[i] ?? [], suit) > mine) ahead++;
  }
  return ahead;
};

export interface SsScoreContext {
  readonly state: HandState;
  readonly seat: SeatIndex;
  readonly trumpSuit: Suit | null;
  readonly mem?: TableMemory;
}

/** Score a candidate lead. Higher = better for Tactician. */
export function ssLeadScore(card: Card, ctx: SsScoreContext): number {
  const { state, seat, trumpSuit, mem } = ctx;
  let s = 0;
  const myRank = rankBehindInSuit(state, seat, card.suit);
  const myPts = pointsTakenInSuit(state.wonCards[seat] ?? [], card.suit);
  if (myRank === 0 && myPts > 0) s -= 50;
  if (myRank >= 2) s += 5;
  s -= card.rank * 0.8;
  if (trumpSuit === card.suit) s -= 15;
  const suitCount = (state.hands[seat] ?? []).filter((c) => c.suit === card.suit).length;
  s += suitCount * 0.5;

  if (mem && isStandardSuit(card.suit)) {
    const voids = voidCount(mem, card.suit, seat);
    if (myRank >= 2) s += voids * 3;
    else if (myRank === 0) s -= voids * 2;
    const myTrumpCount = trumpSuit
      ? (state.hands[seat] ?? []).filter((c) => c.suit === trumpSuit).length
      : 0;
    const trumpsElsewhere = Math.max(0, mem.trumpRemaining - myTrumpCount);
    if (trumpsElsewhere === 0 && trumpSuit && card.suit !== trumpSuit) {
      s += card.rank * 0.4;
    }
    if (mem.remainingPointsBySuit[card.suit] < 20) s -= 2;
  }
  return s;
}

/** Score a candidate follow. Higher = better for Tactician. */
export function ssFollowScore(card: Card, ctx: SsScoreContext): number {
  const { state, seat, trumpSuit, mem } = ctx;
  if (state.phase.kind !== 'playing') return 0;
  const trick = state.phase.trick;
  const lead = trick.leadSuit;
  if (!lead) return 0;

  const trickValue = trick.plays.reduce((s: number, p) => s + cardPoints(p.card.rank), 0);
  const myRankInLead = rankBehindInSuit(state, seat, lead);
  const myPtsInLead = pointsTakenInSuit(state.wonCards[seat] ?? [], lead);
  const legalSample = state.hands[seat] ?? [];
  const canFollow = legalSample.some((c) => c.suit === lead);
  const wins = wouldWin(card, trick, trumpSuit);

  let s = 0;
  if (canFollow && card.suit === lead) {
    if (myRankInLead === 0 && myPtsInLead > 0) {
      if (wins) s -= 30;
      s -= card.rank * 1.5;
    } else if (myRankInLead >= 2) {
      if (wins) s += 25 + trickValue * 0.5;
      else s -= card.rank * 0.5;
    } else {
      if (wins && trickValue >= 8) s += 10;
      s -= Math.abs(card.rank - 7);
    }
  } else {
    // Off-suit (void in lead) or playing a non-follower deliberately.
    if (trumpSuit && card.suit === trumpSuit) {
      if (myRankInLead >= 2 && trickValue >= 8) s += 30 + trickValue * 0.3;
      else s -= 25 - card.rank * 0.5;
    } else {
      const dRank = rankBehindInSuit(state, seat, card.suit);
      const dPts = pointsTakenInSuit(state.wonCards[seat] ?? [], card.suit);
      if (dRank === 0 && dPts > 0) s += 15 + card.rank * 0.7;
      else s -= card.rank * 0.5;
    }
  }

  if (mem) {
    if (!canFollow && card.suit !== trumpSuit && isStandardSuit(card.suit)) {
      const voids = voidCount(mem, card.suit, seat);
      if (voids >= 2) s += card.rank * 0.3;
    }
    if (wins && trumpSuit && card.suit === trumpSuit) {
      const myTrumpCount = (state.hands[seat] ?? []).filter((c) => c.suit === trumpSuit).length;
      const trumpsElsewhere = Math.max(0, mem.trumpRemaining - myTrumpCount);
      if (trumpsElsewhere === 0 && myRankInLead >= 2) s += 8;
    }
  }
  return s;
}

/** Pick argmax (Tactician) or argmin (Saboteur) of a scorer over legal cards. */
export function argByScore(
  cards: readonly Card[],
  scorer: (card: Card) => number,
  mode: 'max' | 'min',
): Card {
  if (cards.length === 0) throw new Error('argByScore: empty');
  let best = cards[0]!;
  let bestScore = scorer(best);
  for (let i = 1; i < cards.length; i++) {
    const c = cards[i]!;
    const s = scorer(c);
    if (mode === 'max' ? s > bestScore : s < bestScore) {
      bestScore = s;
      best = c;
    }
  }
  return best;
}

export { STANDARD_SUITS };
