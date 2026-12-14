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
  horn: '⌁',
};

export const SUIT_NAME: Readonly<Record<Suit, string>> = {
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  clubs: 'Clubs',
  spades: 'Spades',
  wizard: 'Wizard',
  jester: 'Jester',
  joker: 'Joker',
  horn: 'Horns',
};

export const IS_RED: Readonly<Record<Suit, boolean>> = {
  hearts: true,
  diamonds: true,
  clubs: false,
  spades: false,
  wizard: false,
  jester: false,
  joker: true,
  horn: false,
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
  horn: 'var(--t-gold-bright)',
};

const RANK_LETTER: Readonly<Record<number, string>> = {
  14: 'A',
  // The Muted Horn's Ace is the 1, and low.
  1: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
};

export function rankLabel(card: Card): string {
  if (card.suit === 'wizard') return 'W';
  if (card.suit === 'jester') return 'J';
  // A pack with two jokers (Bid Whist) ranks them 16 and 17: little and big.
  if (card.suit === 'joker') return card.rank >= 17 ? 'BJ' : card.rank === 16 ? 'LJ' : 'Jo';
  if (card.suit === 'horn') return ['I', 'II', 'III', 'IV'][card.rank - 1] ?? String(card.rank);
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
  horn: 6,
};

export function sortHandForDisplay(hand: readonly Card[], tenHigh = false): Card[] {
  // Pinochle ranks the ten next below the ace (`tenHigh`): it sits there in the hand too.
  const key = (c: Card): number => (tenHigh && c.rank === 10 ? 13.5 : c.rank);
  return [...hand].sort((a, b) => {
    const sa = SUIT_ORDER[a.suit];
    const sb = SUIT_ORDER[b.suit];
    if (sa !== sb) return sa - sb;
    return key(a) - key(b);
  });
}

/** Does this game rank the ten next below the ace (Pinochle)? The hand is sorted to match. */
export const tenHigh = (def: { readonly id: string }): boolean => def.id === 'pinochle';
