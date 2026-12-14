// The pack as a player keeps it in their head: every card of the deck, and
// where the viewer knows it to be. Four places, all of them public to the
// viewer: in their own hand, face up on the table (Bridge's dummy, a turned
// card nobody has picked up), already played, or not yet seen. Nothing here
// reads another seat's hidden cards, so the same function serves a local
// table (whose `HandState` holds every hand) and a remote one (whose other
// hands are placeholders).
//
// `knownVoids` is the other thing a player tracks: a seat that failed to
// follow a suit has none left. It is the bots' own inference
// (`computeTableMemory`), read with the game's ranking so a left bower or a
// joker played to a trump lead does not count as showing out.

import type { Card, GameDef, HandState, SeatIndex, StandardSuit, Suit } from '../../core/types.js';
import { STANDARD_SUITS, isStandardSuit, rankingOf } from '../../core/types.js';
import { buildDeck } from '../../modules/deck.js';
import { computeTableMemory } from '../../modules/memory.js';
import { rankLabel } from './cardLabels.js';

export interface PackCell {
  readonly rank: number;
  readonly label: string;
  /** Copies of this card in the pack (two in Pinochle), split by where the viewer knows them to be. */
  readonly mine: number;
  readonly shown: number;
  readonly played: number;
  readonly unseen: number;
}

export interface PackRow {
  readonly suit: Suit;
  /** High card first. */
  readonly cells: readonly PackCell[];
  /** Cards of the suit the viewer has not seen. */
  readonly unseen: number;
}

/** Display order of the rows: the bridge order, then any special cards. */
const ROW_ORDER: readonly Suit[] = ['horn', 'spades', 'hearts', 'diamonds', 'clubs', 'wizard', 'jester', 'joker'];

/** Every card played this hand, the open trick included. */
function playedCards(hand: HandState): Card[] {
  const out: Card[] = [];
  for (const t of hand.completedTricks) for (const p of t.plays) out.push(p.card);
  if (hand.phase.kind === 'playing') for (const p of hand.phase.trick.plays) out.push(p.card);
  return out;
}

/**
 * The pack map for the viewer, or null when it would say nothing useful: no
 * card play yet, or a hand so short (Oh Hell's one-card deal) that most of the
 * pack was never dealt and "not seen" tells nobody where a card is.
 */
export function packMap(def: GameDef, hand: HandState, viewerSeat: SeatIndex, tenHigh = false): readonly PackRow[] | null {
  if (hand.phase.kind !== 'playing' && hand.phase.kind !== 'scoring') return null;
  const deck = buildDeck(def.deck);
  const played = playedCards(hand);
  const dealt = played.length + hand.hands.reduce((n, h) => n + h.length, 0);
  if (dealt * 2 < deck.length) return null;

  const where = new Map<string, 'mine' | 'shown' | 'played'>();
  const exposed = hand.exposedSeat ?? null;
  const flipped = hand.trump.flippedCard;
  if (flipped) where.set(flipped.id, 'shown');
  if (exposed !== null && exposed !== viewerSeat) for (const c of hand.hands[exposed]) where.set(c.id, 'shown');
  // A co-operative hand: the card set aside face up, and every postcard another seat has shown.
  for (const c of hand.coop?.aside ?? []) where.set(c.id, 'shown');
  hand.coop?.signals.forEach((list, seat) => { if (seat !== viewerSeat) for (const sig of list) where.set(sig.card.id, 'shown'); });
  if (hand.blind?.open[viewerSeat] !== true) for (const c of hand.hands[viewerSeat]) where.set(c.id, 'mine');
  for (const c of played) where.set(c.id, 'played');
  // The skat the viewer laid away (Skat's declarer): out of play, and they know it.
  if (hand.kittySeenBy === viewerSeat) for (const c of hand.kitty ?? []) where.set(c.id, 'played');

  const key = (c: Card): number => (tenHigh && c.rank === 10 ? 13.5 : c.rank);
  const rows = new Map<Suit, Map<number, { card: Card; mine: number; shown: number; played: number; unseen: number }>>();
  for (const c of deck) {
    let row = rows.get(c.suit);
    if (!row) rows.set(c.suit, (row = new Map()));
    let cell = row.get(c.rank);
    if (!cell) row.set(c.rank, (cell = { card: c, mine: 0, shown: 0, played: 0, unseen: 0 }));
    cell[where.get(c.id) ?? 'unseen']++;
  }
  return ROW_ORDER.filter((s) => rows.has(s)).map((suit) => {
    const cells = [...rows.get(suit)!.values()]
      .sort((a, b) => key(b.card) - key(a.card))
      .map(({ card, ...counts }) => ({ rank: card.rank, label: rankLabel(card), ...counts }));
    return { suit, cells, unseen: cells.reduce((n, c) => n + c.unseen, 0) };
  });
}

/** The suits each seat has shown out of, in display order. A seat whose cards are face up is left out: its hand says it. */
export function knownVoids(def: GameDef, hand: HandState): readonly (readonly StandardSuit[])[] {
  const mem = computeTableMemory(hand, rankingOf(def, hand));
  const order = ROW_ORDER.filter(isStandardSuit).filter((s) => STANDARD_SUITS.includes(s));
  return mem.voids.map((v, seat) => (hand.exposedSeat === seat ? [] : order.filter((s) => v[s])));
}
