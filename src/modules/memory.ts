// Table memory — shared "what has been seen" inference layer.
//
// Pure function over a HandState. Cheap (O(handSize × 4)). Callable freely.
// Used by every memory-aware bot and by determinization for IS-MCTS.
//
// Void inference: if seat S played a card not of leadSuit when leadSuit was
// led, S is permanently void in leadSuit. Strongest inference standard
// trick-taking rules permit.
//
// Special-card handling (post-artifact bug B19 fix): wizard/jester plays are
// skipped during counting and never imply voids — they're always legal off
// any suit. Wizard/jester suits aren't keys in voids/remainingBySuit (we only
// track the four real suits).
//
// Deck assumption (C7): the starting counts are hard-coded for a full
// 2..14 rank range in each of the four standard suits — 13 cards and a
// 104-point raw-rank sum (FULL_SUIT_POINTS) per suit. Every shipped deck
// satisfies it (STANDARD_52, and WIZARD_60 = STANDARD_52 plus specials, which
// are skipped here). The GameDef is not an input, so a def with a shortened
// deck (a stripped 32-card piquet deck, a Euchre 24) would over-count
// `remainingBySuit` / `remainingPointsBySuit` / `trumpRemaining` until these
// are derived from `def.deck.rankRange` instead.

import type { Card, CardRanking, HandState, SeatIndex, StandardSuit } from '../core/types.js';
import { STANDARD_RANKING, isSpecialCard, isStandardSuit } from '../core/types.js';

export interface TableMemory {
  readonly remainingBySuit: Readonly<Record<StandardSuit, number>>;
  readonly remainingPointsBySuit: Readonly<Record<StandardSuit, number>>;
  readonly trumpRemaining: number;
  readonly trumpSuit: StandardSuit | null;
  readonly voids: readonly Readonly<Record<StandardSuit, boolean>>[];
  readonly tricksWon: readonly number[];
  readonly leadCount: readonly number[];
}

// A raw-RANK sum (2…14, Ace=14), NOT the cardPoints scoring scale — this counter
// tracks how much high-card "weight" remains in each suit for the memory-aware
// bots, so it deliberately uses face rank rather than the scorer's point values.
const FULL_SUIT_POINTS = 2 + 3 + 4 + 5 + 6 + 7 + 8 + 9 + 10 + 11 + 12 + 13 + 14; // 104

const newVoids = (): Record<StandardSuit, boolean> => ({
  clubs: false, diamonds: false, hearts: false, spades: false,
});

/**
 * `ranking` is the def's (Euchre's bowers, Five Hundred's joker): a card
 * implies a void only when its EFFECTIVE suit differs from the suit led, so a
 * left bower or the joker played to a trump lead is following, not showing
 * out. The default ranking is the printed suit.
 */
export function computeTableMemory(state: HandState, ranking: CardRanking = STANDARD_RANKING): TableMemory {
  const remainingBySuit: Record<StandardSuit, number> = { clubs: 13, diamonds: 13, hearts: 13, spades: 13 };
  const remainingPointsBySuit: Record<StandardSuit, number> = {
    clubs: FULL_SUIT_POINTS, diamonds: FULL_SUIT_POINTS,
    hearts: FULL_SUIT_POINTS, spades: FULL_SUIT_POINTS,
  };
  const voids = state.hands.map(() => newVoids());
  const tricksWon = state.hands.map(() => 0);
  const leadCount = state.hands.map(() => 0);

  const trickPlays = state.phase.kind === 'playing' ? state.phase.trick.plays : [];
  const trickLead = state.phase.kind === 'playing' ? state.phase.trick.leadSuit : null;
  const trumpSuit = state.trump.suit;
  // A card off the suit led shows a void in it; where trumping is compulsory,
  // a card that is not a trump either shows a void in trumps too.
  const showOut = (seat: SeatIndex, card: Card, lead: StandardSuit): void => {
    const suit = ranking.effectiveSuit(card, trumpSuit);
    if (suit === lead) return;
    // Where a player may trump while still holding the suit (Pitch), a trump says nothing.
    if (ranking.mayTrumpInstead === true && suit === trumpSuit) return;
    // Nor does a card that may be played to any trick (Rook's bird).
    if (ranking.freeCard?.(card, trumpSuit) === true) return;
    voids[seat]![lead] = true;
    if (ranking.mustTrumpWhenVoid === true && isStandardSuit(trumpSuit) && suit !== trumpSuit) voids[seat]![trumpSuit] = true;
  };
  // A dead card led (Bid Whist's jokers in no trump) was played before the
  // trick had a suit: it shows no void in the suit the next card set.
  const ledDead = (plays: readonly { readonly card: Card }[]): number => {
    if (ranking.nullSuit === undefined) return 0;
    const live = plays.findIndex((p) => ranking.effectiveSuit(p.card, trumpSuit) !== ranking.nullSuit);
    return live < 0 ? plays.length : live;
  };

  for (const t of state.completedTricks) {
    tricksWon[t.winner] = (tricksWon[t.winner] ?? 0) + 1;
    if (t.plays.length > 0) {
      const leadSeat = t.plays[0]!.seat;
      leadCount[leadSeat] = (leadCount[leadSeat] ?? 0) + 1;
    }
    const lead = t.leadSuit;
    const skip = ledDead(t.plays);
    for (const [i, play] of t.plays.entries()) {
      if (isSpecialCard(play.card)) continue;
      if (isStandardSuit(play.card.suit)) {
        remainingBySuit[play.card.suit]--;
        remainingPointsBySuit[play.card.suit] -= play.card.rank;
      }
      if (i >= skip && isStandardSuit(lead)) showOut(play.seat, play.card, lead);
    }
  }

  const skipNow = ledDead(trickPlays);
  for (const [i, play] of trickPlays.entries()) {
    if (isSpecialCard(play.card)) continue;
    if (isStandardSuit(play.card.suit)) {
      remainingBySuit[play.card.suit]--;
      remainingPointsBySuit[play.card.suit] -= play.card.rank;
    }
    if (i >= skipNow && isStandardSuit(trickLead)) showOut(play.seat, play.card, trickLead);
  }

  const trumpStandard = isStandardSuit(trumpSuit) ? trumpSuit : null;
  const trumpRemaining = trumpStandard ? remainingBySuit[trumpStandard] : 0;

  return {
    remainingBySuit,
    remainingPointsBySuit,
    trumpRemaining,
    trumpSuit: trumpStandard,
    voids,
    tricksWon,
    leadCount,
  };
}

/** Convenience: how many seats other than `seat` are void in `suit`. */
export function voidCount(mem: TableMemory, suit: StandardSuit, exceptSeat: SeatIndex): number {
  let count = 0;
  for (let i = 0; i < mem.voids.length; i++) {
    if (i === exceptSeat) continue;
    if (mem.voids[i]?.[suit]) count++;
  }
  return count;
}
