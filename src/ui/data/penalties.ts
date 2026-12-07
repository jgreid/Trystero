// The penalty cards of a point-avoidance game, for the table's words and
// boards: Hearts' hearts and Q\u2660, or a game's own table (`botHints.cardPenalty`,
// Black Maria's A\u2660 K\u2660 Q\u2660). Pure, public facts only (cards won and played).

import type { Card, GameDef, HandState, SeatIndex } from '../../core/types.js';
import { rankLabel } from './cardLabels.js';

/** What `card` costs whoever takes it this hand. */
export function penaltyOf(def: GameDef, hand: HandState, card: Card): number {
  if (def.botHints.cardPenalty) return def.botHints.cardPenalty(card, hand);
  if (card.suit === 'hearts') return 1;
  return card.suit === 'spades' && card.rank === 12 ? 13 : 0;
}

const SPADE_RANKS = [14, 13, 12] as const;
const spade = (rank: number): Card => ({ suit: 'spades', rank, id: `spades-${rank}` });

/** The spades that cost points this hand, highest first, as labels ("A\u2660"). */
export function penaltySpades(def: GameDef, hand: HandState): readonly { readonly rank: number; readonly label: string; readonly cost: number }[] {
  return SPADE_RANKS.map((rank) => ({ rank, label: `${rankLabel(spade(rank))}\u2660`, cost: penaltyOf(def, hand, spade(rank)) })).filter(
    (s) => s.cost > 0,
  );
}

export interface PenaltyStats {
  readonly hearts: number;
  /** Labels of the penalty spades this seat has taken, highest first. */
  readonly spades: readonly string[];
  readonly points: number;
}

export function penaltyStats(def: GameDef, hand: HandState, seat: SeatIndex): PenaltyStats {
  const won = hand.wonCards[seat] ?? [];
  const spades = penaltySpades(def, hand)
    .filter((s) => won.some((c) => c.suit === 'spades' && c.rank === s.rank))
    .map((s) => s.label);
  return {
    hearts: won.filter((c) => c.suit === 'hearts').length,
    spades,
    points: won.reduce((n, c) => n + penaltyOf(def, hand, c), 0),
  };
}

/** Penalty spades nobody has taken yet, highest first. */
export function penaltySpadesOut(def: GameDef, hand: HandState): readonly string[] {
  const taken = (rank: number): boolean => hand.wonCards.some((w) => w.some((c) => c.suit === 'spades' && c.rank === rank));
  return penaltySpades(def, hand)
    .filter((s) => !taken(s.rank))
    .map((s) => s.label);
}
