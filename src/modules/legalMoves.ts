// Composable legal-move rules.
//
// Each rule is a pure filter: given the candidate set (initially the player's
// full hand), return a possibly-narrower set. `composeLegalMoves(...rules)`
// chains them left-to-right. A game def picks the rules it needs.
//
// This replaces the v3.0 pattern where each game overrode a monolithic
// `getLegalMoves(state, playerIdx)`. Hearts in particular layered three
// concerns (suit-following, 2♣ first-trick, hearts-not-led-until-broken) into
// one function; here they're three separate one-liners.

import type { Card, HandState, SeatIndex } from '../core/types.js';
import { isSpecialCard } from '../core/types.js';

export type LegalMoveRule = (state: HandState, seat: SeatIndex) => readonly Card[];

const handOf = (state: HandState, seat: SeatIndex): readonly Card[] => {
  const h = state.hands[seat];
  if (!h) throw new Error(`legalMoves: no hand for seat ${seat}`);
  return h;
};

const trickPlaysOrEmpty = (state: HandState) =>
  state.phase.kind === 'playing' ? state.phase.trick.plays : [];

const leadSuitOrNull = (state: HandState) =>
  state.phase.kind === 'playing' ? state.phase.trick.leadSuit : null;

// ─── Atomic rules ───────────────────────────────────────────────────────────

/** Stage entry: start from the player's full hand. */
const allInHand: LegalMoveRule = (state, seat) => handOf(state, seat);

/** Pre-leading and special-led: anything's legal. Otherwise: must follow if able. */
export const mustFollowLead: LegalMoveRule = (state, seat) => {
  const hand = handOf(state, seat);
  const lead = leadSuitOrNull(state);
  if (!lead || lead === 'wizard' || lead === 'jester') return hand;
  const followers = hand.filter((c) => c.suit === lead);
  return followers.length > 0 ? followers : hand;
};

/**
 * Wizard's variant: specials are ALWAYS legal, even when you have followers.
 * Lead follows the first non-special play; until then, anything's legal.
 */
export const mustFollowLeadOrSpecial: LegalMoveRule = (state, seat) => {
  const hand = handOf(state, seat);
  const plays = trickPlaysOrEmpty(state);
  const firstNonSpecial = plays.find((p) => !isSpecialCard(p.card));
  const effLead = firstNonSpecial ? firstNonSpecial.card.suit : null;
  if (!effLead) return hand;
  const followers = hand.filter((c) => c.suit === effLead);
  if (followers.length === 0) return hand;
  return [...followers, ...hand.filter((c) => isSpecialCard(c))];
};

/**
 * Hearts: if this is the first trick of the hand and you hold 2♣, you must lead it.
 * Otherwise this rule is a pass-through.
 */
export const mustLeadTwoOfClubsFirstTrick: LegalMoveRule = (state, seat) => {
  if (state.phase.kind !== 'playing') return handOf(state, seat);
  const isLeading = state.phase.trick.plays.length === 0;
  const isFirstTrick = state.completedTricks.length === 0;
  if (!isLeading || !isFirstTrick) return handOf(state, seat);
  const hand = handOf(state, seat);
  const twoOfClubs = hand.find((c) => c.suit === 'clubs' && c.rank === 2);
  return twoOfClubs ? [twoOfClubs] : hand;
};

/**
 * Hearts: when leading, hearts may not be led until they're broken — unless
 * hearts is all you have left. (Q♠ is not separately restricted by this rule
 * because v3.0 doesn't restrict it; classical Hearts variants do.)
 */
export const cannotLeadHeartsUntilBroken: LegalMoveRule = (state, seat) => {
  if (state.phase.kind !== 'playing') return handOf(state, seat);
  const isLeading = state.phase.trick.plays.length === 0;
  if (!isLeading) return handOf(state, seat);
  if (state.breakStatus.heartsBroken) return handOf(state, seat);
  const hand = handOf(state, seat);
  const nonHearts = hand.filter((c) => c.suit !== 'hearts');
  return nonHearts.length > 0 ? nonHearts : hand;
};

// ─── Composition ────────────────────────────────────────────────────────────

/**
 * Compose rules left-to-right. Each rule narrows the candidate set; the
 * resulting candidate set passes through `mustFollowLead` semantics by default
 * (rules that filter from the full hand re-derive based on `state.hands[seat]`,
 * not on the previous step's output). This is by design: each rule is
 * predicated on a specific game property, not on the prior filter's choices.
 *
 * If a rule needs the prior-step's narrowed set, write the composition by hand.
 */
export function composeLegalMoves(...rules: readonly LegalMoveRule[]): LegalMoveRule {
  if (rules.length === 0) return allInHand;
  return (state, seat) => {
    // The natural composition for stacked filters: intersect by id.
    // First rule produces a set; subsequent rules filter to the intersection.
    const ids = new Set<string>();
    const first = rules[0]!;
    for (const c of first(state, seat)) ids.add(c.id);
    for (let i = 1; i < rules.length; i++) {
      const r = rules[i]!;
      const next = new Set<string>();
      for (const c of r(state, seat)) {
        if (ids.has(c.id)) next.add(c.id);
      }
      ids.clear();
      for (const id of next) ids.add(id);
    }
    return handOf(state, seat).filter((c) => ids.has(c.id));
  };
}
