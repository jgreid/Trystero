// Composable legal-move rules.
//
// Each rule is a pure filter: given the game state and seat, return a subset of
// that seat's hand. `intersectLegalMoves(...rules)` runs every rule
// independently against the full hand and keeps the intersection of their
// outputs. A game def picks the rules it needs.
//
// This replaces the Stage 1 artifact's pattern where each game overrode a monolithic
// `getLegalMoves(state, playerIdx)`. Hearts in particular layered three
// concerns (suit-following, 2♣ first-trick, hearts-not-led-until-broken) into
// one function; here they're three separate one-liners.

import type { Card, CardRanking, HeadRule, HandState, SeatIndex } from '../core/types.js';
import { isSpecialCard, STANDARD_RANKING } from '../core/types.js';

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

/**
 * Pre-leading and special-led: anything's legal. Otherwise: must follow if
 * able — "follow" by the ranking's effective suit, so under a bower ranking the
 * left bower follows trump, not its printed suit (ROADMAP 6). A def that
 * supplies a `ranking` composes this with the same one.
 */
export const mustFollowLeadWith =
  (ranking: CardRanking): LegalMoveRule =>
  (state, seat) => {
    const hand = handOf(state, seat);
    const lead = leadSuitOrNull(state);
    // A dead card led (the ranking's `nullSuit`) asks for nothing yet.
    if (!lead || lead === 'wizard' || lead === 'jester' || lead === ranking.nullSuit) return hand;
    const trump = state.trump.suit;
    const followers = hand.filter((c) => ranking.effectiveSuit(c, trump) === lead);
    if (followers.length === 0) return hand;
    // A free card (Rook's bird) may be played beside the suit led.
    const free = ranking.freeCard;
    return free ? hand.filter((c) => ranking.effectiveSuit(c, trump) === lead || free(c, trump)) : followers;
  };

/**
 * Follow suit; a player who cannot must play a trump if they hold one, and
 * only with neither may discard (Romanian Whist, pagat.com/exact/romwhist.html).
 */
export const mustFollowLeadOrTrump: LegalMoveRule = (state, seat) => {
  const hand = handOf(state, seat);
  const lead = leadSuitOrNull(state);
  if (!lead) return hand;
  const followers = hand.filter((c) => c.suit === lead);
  if (followers.length > 0) return followers;
  const trump = state.trump.suit;
  if (trump === null) return hand;
  const trumps = hand.filter((c) => c.suit === trump);
  return trumps.length > 0 ? trumps : hand;
};

/**
 * Pitch: follow suit or trump. A player holding the suit led must play it or
 * a trump (trumping is allowed even when able to follow); with none of the
 * suit led, anything goes. A trump lead must simply be followed.
 */
export const followLeadOrTrump: LegalMoveRule = (state, seat) => {
  const hand = handOf(state, seat);
  const lead = leadSuitOrNull(state);
  if (!lead) return hand;
  if (!hand.some((c) => c.suit === lead)) return hand;
  const trump = state.trump.suit;
  return hand.filter((c) => c.suit === lead || c.suit === trump);
};

/**
 * Pinochle: follow suit; with none of the suit led play a trump; with neither,
 * anything. On top of that a player must head the trick when able:
 *   - following a trump lead, play a trump that beats the best one so far;
 *   - trumping in, beat a trump already played to the trick;
 *   - `head: 'always'` (the older rule) also when following a side suit that
 *     nobody has trumped: play a card that beats the best of the suit so far.
 * A player who cannot beat the trick is still bound to follow, or to trump.
 * Of two identical cards the first played wins, so "beats" is strictly higher.
 */
export const mustFollowTrumpAndHead =
  (ranking: CardRanking, head: (state: HandState) => HeadRule): LegalMoveRule =>
  (state, seat) => {
    const hand = handOf(state, seat);
    const lead = leadSuitOrNull(state);
    if (!lead) return hand;
    const trump = state.trump.suit;
    const suitOf = (c: Card) => ranking.effectiveSuit(c, trump);
    const valueOf = (c: Card) => ranking.rankValue(c, trump);
    const best = (suit: string): number =>
      Math.max(-1, ...trickPlaysOrEmpty(state).filter((p) => suitOf(p.card) === suit).map((p) => valueOf(p.card)));
    const higher = (cards: readonly Card[], than: number): readonly Card[] => {
      const over = cards.filter((c) => valueOf(c) > than);
      return over.length > 0 ? over : cards;
    };
    const followers = hand.filter((c) => suitOf(c) === lead);
    if (followers.length > 0) {
      if (lead === trump) return higher(followers, best(lead));
      // A side suit somebody has trumped cannot be won by following.
      if (head(state) === 'always' && trump !== null && best(trump) < 0) return higher(followers, best(lead));
      return followers;
    }
    if (trump === null) return hand;
    const trumps = hand.filter((c) => suitOf(c) === trump);
    if (trumps.length === 0) return hand;
    return head(state) === 'always' ? higher(trumps, best(trump)) : trumps;
  };

/** `mustFollowLeadWith(STANDARD_RANKING)`: follow the printed suit. */
export const mustFollowLead: LegalMoveRule = mustFollowLeadWith(STANDARD_RANKING);

/**
 * Wizard's variant: specials are ALWAYS legal, even when you have followers.
 * Lead follows the first non-special play; until then, anything's legal.
 *
 * A LED wizard is special: it imposes no suit-following obligation for the whole
 * trick (official Wizard rule — the wizard wins and everyone may play anything),
 * so the full hand stays legal. Only a led JESTER lets the first subsequent
 * non-special card fix the suit to follow.
 */
export const mustFollowLeadOrSpecial: LegalMoveRule = (state, seat) => {
  const hand = handOf(state, seat);
  const plays = trickPlaysOrEmpty(state);
  if (plays[0]?.card.suit === 'wizard') return hand;
  const firstNonSpecial = plays.find((p) => !isSpecialCard(p.card));
  const effLead = firstNonSpecial ? firstNonSpecial.card.suit : null;
  if (!effLead) return hand;
  if (!hand.some((c) => c.suit === effLead)) return hand;
  // In hand order, like every rule (intersectLegalMoves returns a lone rule
  // as is): the followers and the specials, which may always be played.
  return hand.filter((c) => c.suit === effLead || isSpecialCard(c));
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
  // The opening leader holds the lowest club in the pack (the 2♣, or the next
  // one up at a table that plays without it), so it is the lowest club here.
  const clubs = hand.filter((c) => c.suit === 'clubs');
  const lowest = clubs.reduce<Card | undefined>((a, c) => (a === undefined || c.rank < a.rank ? c : a), undefined);
  return lowest ? [lowest] : hand;
};

/** A Hearts point card: any heart, or the Q♠ (spades rank 12). */
const isHeartsPoint = (c: Card): boolean =>
  c.suit === 'hearts' || (c.suit === 'spades' && c.rank === 12);

/**
 * Hearts: on the first trick you may not play a point card (a heart or the Q♠) —
 * not as a discard when void in the led suit, nor (vacuously) as the lead. The
 * sole exception is a hand of nothing but point cards, where the full hand is
 * legal. A state-conditional subset of the full hand, so it composes via
 * `intersectLegalMoves` alongside the other Hearts rules. The intersection can
 * never be emptied: trick one is always led with the 2♣ (a non-point), so a
 * club-holding follower keeps their clubs and a void follower keeps their
 * non-points (or, failing that, falls back to the full hand here).
 */
export const noPointsOnFirstTrick: LegalMoveRule = (state, seat) => {
  if (state.phase.kind !== 'playing') return handOf(state, seat);
  if (state.completedTricks.length !== 0) return handOf(state, seat);
  const hand = handOf(state, seat);
  const nonPoints = hand.filter((c) => !isHeartsPoint(c));
  return nonPoints.length > 0 ? nonPoints : hand;
};

/**
 * Hearts: when leading, hearts may not be led until they're broken — unless
 * hearts is all you have left. (Q♠ is not separately restricted by this rule
 * because the Stage 1 artifact doesn't restrict it; classical Hearts variants do.)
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

/**
 * Spades: when leading, spades may not be led until they're broken — unless
 * spades is all you have left. Structurally identical to
 * cannotLeadHeartsUntilBroken.
 */
export const cannotLeadSpadesUntilBroken: LegalMoveRule = (state, seat) => {
  if (state.phase.kind !== 'playing') return handOf(state, seat);
  const isLeading = state.phase.trick.plays.length === 0;
  if (!isLeading) return handOf(state, seat);
  if (state.breakStatus.spadesBroken) return handOf(state, seat);
  const hand = handOf(state, seat);
  const nonSpades = hand.filter((c) => c.suit !== 'spades');
  return nonSpades.length > 0 ? nonSpades : hand;
};

// ─── Composition ────────────────────────────────────────────────────────────

/**
 * Intersect a set of rules. Each rule is run independently against the full
 * hand, and the result is the *intersection* of all the rules' outputs (cards
 * present in every rule's accepted set).
 *
 * IMPORTANT — this is NOT left-to-right composition. Each rule is predicated
 * on game state (e.g. "is leading?", "is hearts broken?"), not on the prior
 * rule's output. Adding a rule that unconditionally narrows from the full
 * hand will work correctly. Adding a rule that *requires* a particular prior
 * narrowing will not — write the composition by hand in that case.
 *
 * Existing usage:
 *   - Hearts: intersectLegalMoves(must2C, mustFollow, cantLeadHearts,
 *     noPointsOnFirstTrick). All four are state-conditional and produce subsets
 *     of the full hand, so intersection is correct.
 */
export function intersectLegalMoves(...rules: readonly LegalMoveRule[]): LegalMoveRule {
  if (rules.length === 0) return allInHand;
  // One rule: intersecting it with the hand is the rule itself — every rule
  // returns a subset of the hand, in hand order, and callers never mutate the
  // result — so skip the two Sets it would build per call inside every
  // rollout (C10, P10).
  if (rules.length === 1) return rules[0]!;
  return (state, seat) => {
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
