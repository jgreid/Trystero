// Table explanations for the 3.1 redesign's densities ("explain on the table, not in a
// manual"). Pure, game-agnostic: everything is read from the GameDef's own
// answers (legalMoves, ranking) and the hand state, never from a game id.
//
//   dimReason   — why some of the viewer's cards are dimmed right now
//                 ("Must follow ♥", "Hearts aren't broken yet", ...).
//   winningSeat — whose card is winning the trick in progress (Learn).

import { rankingOf } from '../../core/types.js';
import type { Card, GameDef, HandState, SeatIndex, Suit } from '../../core/types.js';
import { isSpecialCard } from '../../core/types.js';
import { determineWinner, effectiveLeadSuit } from '../../modules/trickWinner.js';
import { SUIT_NAME, SUIT_SYM } from './cardLabels.js';

/** A point card under the usual "no points on the first trick" rule. */
const isPointCard = (c: Card): boolean => c.suit === 'hearts' || (c.suit === 'spades' && c.rank === 12);

/**
 * Why some of `seat`'s cards can't be played now, in a few words; null when
 * every card is playable or it isn't `seat`'s card to play.
 */
export function dimReason(def: GameDef, hand: HandState, seat: SeatIndex): string | null {
  if (hand.phase.kind !== 'playing' || hand.phase.currentPlayer !== seat) return null;
  const cards = hand.hands[seat];
  const legal = def.legalMoves(hand, seat);
  if (legal.length === 0 || legal.length >= cards.length) return null;
  const legalIds = new Set(legal.map((c) => c.id));
  const illegal = cards.filter((c) => !legalIds.has(c.id));
  const ranking = rankingOf(def, hand);
  const trump = hand.trump.suit;
  const suitOf = (c: Card): Suit => ranking.effectiveSuit(c, trump);
  const trick = hand.phase.trick;

  if (trick.plays.length > 0) {
    const lead = effectiveLeadSuit(trick.plays, trick.leadSuit, ranking, trump);
    const legalReal = legal.filter((c) => !isSpecialCard(c));
    if (lead !== null && legalReal.length > 0 && legalReal.every((c) => suitOf(c) === lead)) {
      const anySpecial = legal.some(isSpecialCard);
      // Some cards of the suit led are barred too: the trick must be headed (Pinochle).
      if (legalReal.length < cards.filter((c) => !isSpecialCard(c) && suitOf(c) === lead).length) return `Must follow ${SUIT_SYM[lead]} and beat the trick`;
      return `Must follow ${SUIT_SYM[lead]}${anySpecial ? ' (or play a wizard or jester)' : ''}`;
    }
    // Out of the suit led and held to trumps (Pinochle, Romanian Whist), perhaps to a higher one.
    if (lead !== null && trump !== null && lead !== trump && legal.every((c) => suitOf(c) === trump) && illegal.some((c) => suitOf(c) !== trump)) {
      return illegal.some((c) => suitOf(c) === trump) ? `No ${SUIT_SYM[lead]}: you must beat the trump played` : `No ${SUIT_SYM[lead]}: you must trump`;
    }
    if (hand.completedTricks.length === 0 && illegal.some(isPointCard)) return 'No points on the first trick';
    return "Some cards can't be played now";
  }

  // Leading: a suit held back until it is broken.
  const held = new Set(illegal.map(suitOf));
  if (held.size === 1) {
    const suit = [...held][0]!;
    if (suit === trump) return `Trump (${SUIT_SYM[suit]}) isn't broken yet`;
    return `${SUIT_NAME[suit]} aren't broken yet`;
  }
  if (hand.completedTricks.length === 0) return 'The first lead is set by the rules';
  return "Some cards can't be led now";
}

/** The seat whose card is winning the trick in progress; null with no card played. */
export function winningSeat(def: GameDef, hand: HandState): SeatIndex | null {
  if (hand.phase.kind !== 'playing') return null;
  const { plays, leadSuit } = hand.phase.trick;
  if (plays.length === 0) return null;
  return determineWinner(plays, leadSuit, hand.trump.suit, rankingOf(def, hand));
}
