// Suit & rank rendering helpers — verbatim port of the Stage 1 artifact's
// constants. Centralized so every UI surface (PlayingCard,
// MiniCard, BidBadge, scoreboard cells) renders glyphs consistently.

import type { Card, Suit } from '../../core/types.js';

export const SUIT_SYM: Readonly<Record<Suit, string>> = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠',
  wizard: '★',
  jester: '✦',
  joker: '★',
};

export const SUIT_NAME: Readonly<Record<Suit, string>> = {
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  clubs: 'Clubs',
  spades: 'Spades',
  wizard: 'Wizard',
  jester: 'Jester',
  joker: 'Joker',
};

export const IS_RED: Readonly<Record<Suit, boolean>> = {
  hearts: true,
  diamonds: true,
  clubs: false,
  spades: false,
  wizard: false,
  jester: false,
  joker: true,
};

// Four-color suit palette. The two-color scheme (IS_RED) leaves ♣ and ♠ sharing
// a single "black" color, and on small controls (the bid panel) they blur into
// each other — hard to tell 2♠ from 2♣ at a glance. The four-color-deck
// convention gives every suit its own hue (clubs green, spades blue). The hues
// resolve from theme variables (--t-suit-*) so they stay legible in both the
// night and light themes; use this where suit legibility matters more than table
// realism, and keep IS_RED for the felt cards themselves.
export const SUIT_COLOR: Readonly<Record<Suit, string>> = {
  hearts: 'var(--t-suit-hearts)',
  diamonds: 'var(--t-suit-diamonds)',
  clubs: 'var(--t-suit-clubs)',
  spades: 'var(--t-suit-spades)',
  wizard: 'var(--t-gold-bright)',
  jester: 'var(--t-gold-bright)',
  joker: 'var(--t-suit-hearts)',
};

const RANK_LETTER: Readonly<Record<number, string>> = {
  14: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
};

export function rankLabel(card: Card): string {
  if (card.suit === 'wizard') return 'W';
  if (card.suit === 'jester') return 'J';
  // A pack with two jokers (Bid Whist) ranks them 16 and 17: little and big.
  if (card.suit === 'joker') return card.rank >= 17 ? 'BJ' : card.rank === 16 ? 'LJ' : 'Jo';
  return RANK_LETTER[card.rank] ?? String(card.rank);
}

/**
 * Match the Stage 1 artifact's sort order: jesters first,
 * then standard suits clubs→diamonds→hearts→spades, then wizards last;
 * within a suit, low rank → high rank.
 */
const SUIT_ORDER: Readonly<Record<Suit, number>> = {
  jester: -1,
  clubs: 0,
  diamonds: 1,
  hearts: 2,
  spades: 3,
  wizard: 4,
  joker: 5,
};

export function sortHandForDisplay(hand: readonly Card[], tenHigh = false, jacksApart = false, trumpSuit: Suit | null = null): Card[] {
  // Pinochle and Skat rank the ten next below the ace (`tenHigh`): it sits there in the hand too.
  const key = (c: Card): number => (tenHigh && c.rank === 10 ? 13.5 : c.rank);
  // Skat's jacks are trumps whatever their suit: they stand together past the suits, ♦ ♥ ♠ ♣ as they rank.
  const apart = (c: Card): boolean => jacksApart && c.rank === 11 && c.suit in JACK_ORDER;
  return [...hand].sort((a, b) => {
    const ja = apart(a);
    const jb = apart(b);
    if (ja !== jb) return ja ? 1 : -1;
    if (ja) return JACK_ORDER[a.suit]! - JACK_ORDER[b.suit]!;
    // With the jacks apart, the trump suit stands next to them: the trumps read as one run.
    const sa = jacksApart && a.suit === trumpSuit ? 4.5 : SUIT_ORDER[a.suit];
    const sb = jacksApart && b.suit === trumpSuit ? 4.5 : SUIT_ORDER[b.suit];
    if (sa !== sb) return sa - sb;
    return key(a) - key(b);
  });
}

const JACK_ORDER: Readonly<Partial<Record<Suit, number>>> = { diamonds: 0, hearts: 1, spades: 2, clubs: 3 };

interface OrderDef { readonly id: string }
interface OrderHand { readonly contract?: { readonly declared?: { readonly game: string } } | null }

/** Skat while the game is not a null: jacks are trumps and the ten is high. */
const skatTrumpOrder = (def: OrderDef, hand?: OrderHand): boolean => def.id === 'skat' && hand?.contract?.declared?.game !== 'null';

/** Does this game rank the ten next below the ace (Pinochle; Skat outside a null game)? The hand is sorted to match. */
export const tenHigh = (def: OrderDef, hand?: OrderHand): boolean => def.id === 'pinochle' || skatTrumpOrder(def, hand);

/** Do the jacks stand apart from their suits (Skat outside a null game)? */
export const jacksApart = (def: OrderDef, hand?: OrderHand): boolean => skatTrumpOrder(def, hand);
