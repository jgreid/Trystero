// Trick resolution.
//
// One universal function handles all five games. The wizard/jester checks are
// no-ops for non-Wizard decks (no specials present), so this works correctly
// for SS / Whist / Oh Hell / Hearts and also handles Wizard's edge cases:
//
//   1. First wizard played wins (always — beats trump, beats lead).
//   2. Effective lead = first non-special card's suit. If a special was led,
//      the lead "fixes" on the first real card; until then, no follower can
//      win on lead.
//   3. Highest trump wins if any trumps played.
//   4. Highest card of effective lead wins.
//   5. Edge: all-jesters trick → leader wins by default.

import type { Play, Suit, SeatIndex, ActiveTrick, Card } from '../core/types.js';
import { isSpecialCard } from '../core/types.js';

export function effectiveLeadSuit(plays: readonly Play[], rawLead: Suit | null): Suit | null {
  if (rawLead && rawLead !== 'wizard' && rawLead !== 'jester') return rawLead;
  const firstNonSpecial = plays.find((p) => !isSpecialCard(p.card));
  return firstNonSpecial ? firstNonSpecial.card.suit : null;
}

export function determineWinner(
  plays: readonly Play[],
  rawLead: Suit | null,
  trumpSuit: Suit | null,
): SeatIndex {
  if (plays.length === 0) {
    throw new Error('determineWinner: no plays');
  }

  // 1. First wizard wins outright.
  const firstWizard = plays.find((p) => p.card.suit === 'wizard');
  if (firstWizard) return firstWizard.seat;

  const lead = effectiveLeadSuit(plays, rawLead);

  // 2. Highest trump wins if any trumps in trick.
  if (trumpSuit) {
    const trumps = plays.filter((p) => p.card.suit === trumpSuit);
    if (trumps.length > 0) {
      return trumps.reduce((best, p) => (p.card.rank > best.card.rank ? p : best)).seat;
    }
  }

  // 3. Highest card of effective lead wins.
  if (lead) {
    const ofLead = plays.filter((p) => p.card.suit === lead);
    if (ofLead.length > 0) {
      return ofLead.reduce((best, p) => (p.card.rank > best.card.rank ? p : best)).seat;
    }
  }

  // 4. All-jesters: leader takes the trick.
  const lead0 = plays[0];
  if (!lead0) throw new Error('determineWinner: no plays');
  return lead0.seat;
}

/**
 * Resolve the lead suit after `card` is appended to the current trick.
 * Specials never "fix" the lead — only a non-special card does.
 */
export function nextLeadSuit(currentLead: Suit | null, card: Card): Suit {
  if (currentLead && currentLead !== 'wizard' && currentLead !== 'jester') {
    return currentLead;
  }
  if (isSpecialCard(card)) return currentLead ?? card.suit;
  return card.suit;
}

/** Sentinel-based "would this card win the trick?" — used by heuristic bots. */
export function wouldWin(
  candidate: Card,
  trick: ActiveTrick,
  trumpSuit: Suit | null,
): boolean {
  const SENTINEL = -1 as unknown as SeatIndex;
  const probedPlays: Play[] = [...trick.plays, { seat: SENTINEL, card: candidate }];
  const probedLead = nextLeadSuit(trick.leadSuit, candidate);
  return determineWinner(probedPlays, probedLead, trumpSuit) === SENTINEL;
}
