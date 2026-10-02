// Bower rankings (Euchre; later 500 / Pitch): the jack of trump is the right
// bower and the highest trump, the jack of the same colour is the left bower,
// counts as a trump for following and winning, and ranks just below the right.
// A `CardRanking` for `GameDef.ranking` (ROADMAP 6).

import type { Card, CardRanking, StandardSuit, Suit } from '../core/types.js';

const JACK = 11;
export const RIGHT_BOWER_VALUE = 100;
export const LEFT_BOWER_VALUE = 99;

/** The other suit of the same colour (hearts ↔ diamonds, clubs ↔ spades). */
export const SAME_COLOUR: Readonly<Record<StandardSuit, StandardSuit>> = {
  clubs: 'spades',
  spades: 'clubs',
  hearts: 'diamonds',
  diamonds: 'hearts',
};

const sameColourOf = (trump: Suit): Suit | null =>
  trump === 'clubs' || trump === 'spades' || trump === 'hearts' || trump === 'diamonds' ? SAME_COLOUR[trump] : null;

export const isRightBower = (card: Card, trump: Suit | null): boolean =>
  trump !== null && card.rank === JACK && card.suit === trump;

export const isLeftBower = (card: Card, trump: Suit | null): boolean =>
  trump !== null && card.rank === JACK && card.suit === sameColourOf(trump);

/**
 * The bower ranking. With no trump named yet (Euchre's trump selection) every
 * card is its printed self, so the ranking is safe to consult at any time.
 */
export const BOWER_RANKING: CardRanking = Object.freeze({
  effectiveSuit: (card: Card, trump: Suit | null): Suit => (isLeftBower(card, trump) ? trump! : card.suit),
  rankValue: (card: Card, trump: Suit | null): number =>
    isRightBower(card, trump) ? RIGHT_BOWER_VALUE : isLeftBower(card, trump) ? LEFT_BOWER_VALUE : card.rank,
});

/** How many cards of `hand` would be trumps if `suit` were trump (bowers included). */
export function trumpCountIf(hand: readonly Card[], suit: StandardSuit): number {
  return hand.filter((c) => BOWER_RANKING.effectiveSuit(c, suit) === suit).length;
}
