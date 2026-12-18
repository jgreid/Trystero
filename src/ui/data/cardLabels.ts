// Suit & rank rendering helpers — verbatim port of the Stage 1 artifact's
// constants. Centralized so every UI surface (PlayingCard,
// MiniCard, BidBadge, scoreboard cells) renders glyphs consistently.

import type { Card, Suit } from '../../core/types.js';
import { ROOK_COLOUR } from '../../modules/rook.js';

/**
 * Which pack is on the table. Rook's cards are numbers in four colours and a
 * bird, not hearts and spades: the engine deals them as the four suits and a
 * joker (modules/rook.ts), and every label below prints them as a Rook player
 * knows them while `face` is 'rook'.
 *
 * It is module state rather than an argument because some forty call sites
 * ask this file for a suit's glyph, name or colour with nothing but the suit
 * in hand. Each app sets it while rendering, before any card is drawn
 * (`setPack`), and only one table is ever on screen.
 */
export type PackFace = 'french' | 'rook';
let face: PackFace = 'french';

export const packFaceOf = (def: { readonly id: string }): PackFace => (def.id === 'rook' ? 'rook' : 'french');
export const packFace = (): PackFace => face;
/** Call while rendering the screen that owns the table (and in tests, to put the French pack back). */
export function setPack(def: { readonly id: string } | null): void {
  face = def ? packFaceOf(def) : 'french';
}

/** One table per suit, French and Rook: `pick` reads the one in force each time it is asked. */
function byFace<T>(french: Readonly<Record<Suit, T>>, rook: Partial<Readonly<Record<Suit, T>>>): Readonly<Record<Suit, T>> {
  const out = {} as Record<Suit, T>;
  for (const suit of Object.keys(french) as Suit[]) {
    Object.defineProperty(out, suit, { enumerable: true, get: () => (face === 'rook' ? rook[suit] ?? french[suit] : french[suit]) });
  }
  return out;
}

/** A suit's mark beside a rank: "7♣"; at Rook the colour's initial, "14R". */
export const SUIT_SYM: Readonly<Record<Suit, string>> = byFace(
  { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠', wizard: '★', jester: '✦', joker: '★', horn: '⌁' },
  { hearts: 'R', diamonds: 'Y', clubs: 'G', spades: 'B', joker: '' },
);

/** A suit named inside a sentence: its glyph ("Must follow ♣"), or at Rook the colour's word ("Must follow green"). */
export const suitWord = (suit: Suit): string => (face === 'rook' ? SUIT_NAME[suit].toLowerCase() : SUIT_SYM[suit]);

export const SUIT_NAME: Readonly<Record<Suit, string>> = byFace(
  { hearts: 'Hearts', diamonds: 'Diamonds', clubs: 'Clubs', spades: 'Spades', wizard: 'Demon', jester: 'Jester', joker: 'Joker', horn: 'Horns' },
  { ...ROOK_COLOUR, joker: 'Rook' },
);

export const IS_RED: Readonly<Record<Suit, boolean>> = byFace(
  { hearts: true, diamonds: true, clubs: false, spades: false, wizard: false, jester: false, joker: true, horn: false },
  { diamonds: false, joker: false },
);

/**
 * The ink of a card's face, on its cream ground: red and black, or with the
 * four-colour pack (Settings → Visual, `<html data-deck="four">`) clubs green
 * and diamonds blue. The two are variables that `applyComfort` (persistence.ts) sets on <html>, so the
 * setting repaints every card with no render.
 */
export function cardInk(suit: Suit): string {
  if (suit === 'clubs') return 'var(--t-ink-clubs, #111)';
  if (suit === 'diamonds') return 'var(--t-ink-diamonds, #c8102e)';
  return IS_RED[suit] ? '#c8102e' : '#111';
}

// Four-color suit palette. The two-color scheme (IS_RED) leaves ♣ and ♠ sharing
// a single "black" color, and on small controls (the bid panel) they blur into
// each other — hard to tell 2♠ from 2♣ at a glance. The four-color-deck
// convention gives every suit its own hue (clubs green, spades blue). The hues
// resolve from theme variables (--t-suit-*) so they stay legible in both the
// night and light themes; use this where suit legibility matters more than table
// realism, and keep IS_RED for the felt cards themselves.
export const SUIT_COLOR: Readonly<Record<Suit, string>> = byFace(
  {
    hearts: 'var(--t-suit-hearts)',
    diamonds: 'var(--t-suit-diamonds)',
    clubs: 'var(--t-suit-clubs)',
    spades: 'var(--t-suit-spades)',
    wizard: 'var(--t-gold-bright)',
    jester: 'var(--t-gold-bright)',
    joker: 'var(--t-suit-hearts)',
    horn: 'var(--t-gold-bright)',
  },
  // Red, yellow, green and black on whatever the look's ground is.
  { diamonds: 'var(--t-gold-bright)', spades: 'var(--t-text)', joker: 'var(--t-text)' },
);

/** A Rook card's ink on its own cream face: the four colours as printed. */
export const ROOK_INK: Readonly<Record<Suit, string>> = {
  hearts: '#c8102e', diamonds: '#c79a00', clubs: '#1b7a3a', spades: '#111', wizard: '#111', jester: '#111', joker: '#111', horn: '#111',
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
  if (card.suit === 'wizard') return 'D';
  if (card.suit === 'jester') return 'J';
  if (face === 'rook') return card.suit === 'joker' ? 'Rook' : String(card.rank);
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
