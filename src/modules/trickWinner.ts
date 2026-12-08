// Trick resolution.
//
// One universal function resolves the winner for every game (currently ten).
// The trump/lead logic is generic; the wizard/jester checks are no-ops for
// non-Wizard decks (no specials present), so it works for every standard-deck
// game (SS / Whist / Oh Hell / Hearts / Spades / Diminishing Whist / Bridge /
// Bridge IMPs) and also handles Wizard's edge cases:
//
//   1. First wizard played wins (always — beats trump, beats lead).
//   2. Effective lead = first non-special card's suit. A led JESTER "fixes" the
//      lead on the first subsequent real card; a led WIZARD imposes no suit at
//      all (followers may play anything and the wizard wins outright).
//   3. Highest trump wins if any trumps played.
//   4. Highest card of effective lead wins.
//   5. Edge: all-jesters trick → leader wins by default.
//
// Every suit and rank read goes through a `CardRanking` (ROADMAP 6): the
// default `STANDARD_RANKING` is the printed suit and rank, so the nine games
// above are unchanged; Euchre supplies one (modules/bowers.ts) whose left bower
// counts as trump and whose bowers outrank the ace.

import type { CardRanking, Play, Suit, SeatIndex, ActiveTrick, Card } from '../core/types.js';
import { isSpecialCard, STANDARD_RANKING } from '../core/types.js';

/** Is `card` in the ranking's dead suit (it never wins and never sets the lead)? */
const isDead = (card: Card, ranking: CardRanking, trumpSuit: Suit | null): boolean =>
  ranking.nullSuit !== undefined && ranking.effectiveSuit(card, trumpSuit) === ranking.nullSuit;

export function effectiveLeadSuit(
  plays: readonly Play[],
  rawLead: Suit | null,
  ranking: CardRanking = STANDARD_RANKING,
  trumpSuit: Suit | null = null,
): Suit | null {
  if (rawLead && rawLead !== 'wizard' && rawLead !== 'jester' && rawLead !== ranking.nullSuit) return rawLead;
  // A LED wizard imposes no suit at all — followers may play anything and the
  // wizard wins outright, so there is never an "effective lead" to follow. Only
  // a led JESTER lets the first subsequent non-special card fix the suit.
  if (rawLead === 'wizard' || plays[0]?.card.suit === 'wizard') return null;
  // A dead card (Bid Whist's jokers in no trump) fixes nothing either.
  const firstNonSpecial = plays.find((p) => !isSpecialCard(p.card) && !isDead(p.card, ranking, trumpSuit));
  return firstNonSpecial ? ranking.effectiveSuit(firstNonSpecial.card, trumpSuit) : null;
}

export function determineWinner(
  plays: readonly Play[],
  rawLead: Suit | null,
  trumpSuit: Suit | null,
  ranking: CardRanking = STANDARD_RANKING,
): SeatIndex {
  if (plays.length === 0) {
    throw new Error('determineWinner: no plays');
  }

  // 1. First wizard wins outright.
  const firstWizard = plays.find((p) => p.card.suit === 'wizard');
  if (firstWizard) return firstWizard.seat;

  const lead = effectiveLeadSuit(plays, rawLead, ranking, trumpSuit);
  const suitOf = (card: Card): Suit => ranking.effectiveSuit(card, trumpSuit);
  const valueOf = (card: Card): number => ranking.rankValue(card, trumpSuit);

  // 2. Highest trump wins if any trumps in trick. With no trump named, a
  // ranking may still have one suit that wins like trump (Five Hundred's
  // joker in no-trumps).
  const winningSuit = trumpSuit ?? ranking.trumpWhenNoTrump ?? null;
  if (winningSuit) {
    const trumps = plays.filter((p) => suitOf(p.card) === winningSuit);
    if (trumps.length > 0) {
      return trumps.reduce((best, p) => (valueOf(p.card) > valueOf(best.card) ? p : best)).seat;
    }
  }

  // 3. Highest card of effective lead wins.
  if (lead) {
    const ofLead = plays.filter((p) => suitOf(p.card) === lead);
    if (ofLead.length > 0) {
      return ofLead.reduce((best, p) => (valueOf(p.card) > valueOf(best.card) ? p : best)).seat;
    }
  }

  // 4. All-jesters: leader takes the trick.
  const lead0 = plays[0];
  if (!lead0) throw new Error('determineWinner: no plays');
  return lead0.seat;
}

/**
 * Resolve the lead suit after `card` is appended to the current trick.
 * Specials never "fix" the lead — only a non-special card does. The lead is
 * the card's EFFECTIVE suit (a led left bower leads trump).
 */
export function nextLeadSuit(
  currentLead: Suit | null,
  card: Card,
  ranking: CardRanking = STANDARD_RANKING,
  trumpSuit: Suit | null = null,
): Suit {
  if (currentLead && currentLead !== 'wizard' && currentLead !== 'jester' && currentLead !== ranking.nullSuit) {
    return currentLead;
  }
  // A led wizard never "fixes": the trick has no suit to follow for its entire
  // life, so the stored lead stays 'wizard'. (This keeps void-inference honest —
  // a follower playing off-suit after a led wizard was under no obligation, so
  // no void can be inferred.) A led jester still fixes on the first real card.
  if (currentLead === 'wizard') return 'wizard';
  if (isSpecialCard(card)) return currentLead ?? card.suit;
  // A dead card led: the lead stays open until a live card is played.
  if (isDead(card, ranking, trumpSuit)) return ranking.nullSuit!;
  return ranking.effectiveSuit(card, trumpSuit);
}

/** Sentinel-based "would this card win the trick?" — used by heuristic bots. */
export function wouldWin(
  candidate: Card,
  trick: ActiveTrick,
  trumpSuit: Suit | null,
  ranking: CardRanking = STANDARD_RANKING,
): boolean {
  const SENTINEL = -1 as unknown as SeatIndex;
  const probedPlays: Play[] = [...trick.plays, { seat: SENTINEL, card: candidate }];
  const probedLead = nextLeadSuit(trick.leadSuit, candidate, ranking, trumpSuit);
  return determineWinner(probedPlays, probedLead, trumpSuit, ranking) === SENTINEL;
}
