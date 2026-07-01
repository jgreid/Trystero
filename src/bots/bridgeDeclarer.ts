// Bridge declarer early play — the planning the double-dummy endgame can't do
// because it only sees the last ~7 cards. The single biggest declarer principle
// is trump management: once you have trump control, pull the opponents' trumps
// so they can't ruff your winners. The generic trick-maximiser never leads a
// trump on its own (it leads from the suit with the fewest known voids), so a
// suit-contract declarer used to just… not draw trumps, and solid contracts
// leaked to defensive ruffs.
//
// This adds the one high-value declarer action a rule set can do safely — draw
// trumps when on lead with control — and otherwise defers to the trick-maximiser
// (win cheaply, follow suit, ruff when void) and the endgame solver. It reads
// only public information plus the declarer's own two hands (declarer legitimately
// sees the dummy), so it never peeks at the defenders' cards.

import type { Card, HandState, Partnerships, SeatIndex, StandardSuit } from '../core/types.js';
import { computeTableMemory } from '../modules/memory.js';

const countSuit = (hand: readonly Card[], suit: StandardSuit): number =>
  hand.filter((c) => c.suit === suit).length;

/** True if this hand has a side-suit void/singleton it can ruff with a trump. */
function hasRuffValue(hand: readonly Card[], trump: StandardSuit): boolean {
  const trumps = countSuit(hand, trump);
  if (trumps === 0) return false;
  for (const s of ['clubs', 'diamonds', 'hearts', 'spades'] as StandardSuit[]) {
    if (s === trump) continue;
    if (countSuit(hand, s) <= 1) return true; // a void or singleton wants a ruff
  }
  return false;
}

/**
 * Declarer's lead when on lead in a suit contract (called only for the declarer
 * or dummy seat, on lead). Returns a trump to draw with, or null to defer to the
 * trick-maximiser. `legal` is the full hand (any card is legal on lead).
 */
export function chooseDeclarerLead(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  _partnerships: Partnerships,
): Card | null {
  const contract = state.contract;
  if (!contract || contract.strain === 'notrump') return null;
  const trump = contract.strain as StandardSuit;

  const declHand = state.hands[contract.declarer] ?? [];
  const dummyHand = state.hands[contract.dummy] ?? [];
  const ourTrumps = countSuit(declHand, trump) + countSuit(dummyHand, trump);
  const mem = computeTableMemory(state);
  const oppTrumps = mem.trumpRemaining - ourTrumps; // trumps still out with the defenders

  // Nothing to draw, or we lack clear control (drawing could cost a trump trick).
  if (oppTrumps <= 0 || ourTrumps <= oppTrumps) return null;

  // Ruffing plan: if the SHORT trump hand (the one with fewer trumps — usually
  // dummy) has a side void/singleton, keep its trumps for ruffs rather than
  // drawing from here; defer to the trick-maximiser, which ruffs when void.
  const declTr = countSuit(declHand, trump);
  const dummyTr = countSuit(dummyHand, trump);
  const shortHand = declTr <= dummyTr ? declHand : dummyHand;
  if (hasRuffValue(shortHand, trump)) return null;

  // Draw: lead the highest trump we hold in the hand on lead, forcing out the
  // defenders' honours. If this hand is out of trumps, we can't draw from here.
  const myTrumps = legal.filter((c) => c.suit === trump).sort((a, b) => b.rank - a.rank);
  if (myTrumps.length === 0) return null;
  return myTrumps[0]!;
}
