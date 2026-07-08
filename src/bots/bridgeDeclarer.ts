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
import { STANDARD_SUITS } from '../core/types.js';
import { computeTableMemory } from '../modules/memory.js';

const countSuit = (hand: readonly Card[], suit: StandardSuit): number =>
  hand.filter((c) => c.suit === suit).length;

/** True if this hand has a side-suit void/singleton it can ruff with a trump. */
function hasRuffValue(hand: readonly Card[], trump: StandardSuit): boolean {
  const trumps = countSuit(hand, trump);
  if (trumps === 0) return false;
  for (const s of STANDARD_SUITS) {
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
  _seat: SeatIndex,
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

const RANKS_HONOR_KQ = new Set([13, 12]);

/**
 * Notrump hold-up. When a defender attacks a suit in which our side has a single
 * ace stopper, ducking early rounds severs the defenders' communication in that
 * suit (the classic "rule of seven": duck 7 − (our combined length) times). The
 * greedy trick-maximiser instead grabs the ace on the first round, handing the
 * defenders a running suit once they regain the lead.
 *
 * Called when the declarer/dummy seat is FOLLOWING a defender's lead. Returns the
 * card to duck with, or null to defer to the trick-maximiser (which will win).
 * Reads only public info plus the declarer's own two hands.
 */
export function chooseDeclarerFollow(
  state: HandState,
  _seat: SeatIndex,
  legal: readonly Card[],
  _partnerships: Partnerships,
): Card | null {
  const contract = state.contract;
  if (!contract || contract.strain !== 'notrump') return null;
  if (state.phase.kind !== 'playing') return null;
  const trick = state.phase.trick;
  if (trick.plays.length === 0) return null; // we are leading, not following
  const led = trick.leadSuit;
  if (led === null || led === 'wizard' || led === 'jester') return null;
  const suit = led as StandardSuit;

  // Only hold up against a DEFENSIVE attack (a defender led the suit).
  const leader = trick.plays[0]!.seat;
  if (leader === contract.declarer || leader === contract.dummy) return null;

  // I must be following the suit, hold the ace (the stopper), and have a low card
  // to duck with (a stiff ace can't be held up).
  const myInSuit = legal.filter((c) => c.suit === suit);
  if (!myInSuit.some((c) => c.rank === 14)) return null;
  const low = myInSuit.filter((c) => c.rank !== 14).sort((a, b) => a.rank - b.rank)[0];
  if (!low) return null;

  // Single stopper only: no King or Queen in the combined holding (with a second
  // high card there's a stopper to spare, or partner may already be winning).
  const declS = (state.hands[contract.declarer] ?? []).filter((c) => c.suit === suit);
  const dummyS = (state.hands[contract.dummy] ?? []).filter((c) => c.suit === suit);
  const combined = [...declS, ...dummyS];
  if (combined.some((c) => RANKS_HONOR_KQ.has(c.rank))) return null;

  // Rule of seven counts from the ORIGINAL combined length. Using the current
  // (depleted) holding is a ratchet: each defender-led round removes ~2
  // combined cards while roundsPlayed grows by 1, so `7 - combined` recedes
  // faster than the round counter advances and the ace is never taken
  // voluntarily. Reconstruct the original length from the cards declarer and
  // dummy have already contributed to this suit (completed tricks plus any
  // play by our side earlier in the current trick).
  const ourSidePlayed = (plays: readonly { seat: SeatIndex; card: Card }[]): number =>
    plays.filter(
      (p) =>
        p.card.suit === suit &&
        (p.seat === contract.declarer || p.seat === contract.dummy),
    ).length;
  const alreadyPlayed =
    state.completedTricks.reduce((n, t) => n + ourSidePlayed(t.plays), 0) +
    ourSidePlayed(trick.plays);
  const holdUp = Math.max(0, 7 - (combined.length + alreadyPlayed)); // rule of seven
  // Count only rounds the DEFENDERS led — a round declarer led itself doesn't
  // advance the communication cut and must not consume a hold-up.
  const roundsPlayed = state.completedTricks.filter((t) => {
    const ldr = t.plays[0]?.seat;
    return t.leadSuit === suit && ldr !== undefined && ldr !== contract.declarer && ldr !== contract.dummy;
  }).length;
  if (roundsPlayed >= holdUp) return null; // time to take the ace — win normally

  return low; // duck
}
