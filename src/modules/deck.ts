// Declarative deck composition.
//
// A deck is built from a config (suits + rank range + optional specials + copies),
// not from a switch on game id. New deck shapes (Euchre's 9–A, Pinochle's double
// deck) drop in by adding fields, not by editing the engine.

import type { Card, StandardSuit, Suit } from '../core/types.js';
import { STANDARD_SUITS } from '../core/types.js';

export interface SpecialCardConfig {
  readonly suit: Extract<Suit, 'wizard' | 'jester' | 'joker' | 'horn'>;
  readonly rank: number;
  readonly count: number;
}

export interface DeckConfig {
  /** Suits to include (defaults to the four standard suits). */
  readonly suits?: readonly Suit[];
  /** Inclusive rank range, e.g. [2, 14] for standard, [9, 14] for Euchre. */
  readonly rankRange: readonly [number, number];
  /** Special cards on top of the rank range (Wizard's wizards/jesters). */
  readonly specials?: readonly SpecialCardConfig[];
  /** Copies of the standard cards (1 for most games, 2 for Pinochle). Defaults to 1. */
  readonly copies?: number;
  /** Standard cards outside the rank range (Five Hundred's red fours). Ids as usual: `${suit}-${rank}`. */
  readonly extras?: readonly { readonly suit: StandardSuit; readonly rank: number }[];
  /** Standard cards inside the rank range that the game leaves out (Black Maria's 2♣). */
  readonly omit?: readonly { readonly suit: StandardSuit; readonly rank: number }[];
}

/**
 * Decks already built, per config object (C10, P10): a game's `def.deck` is one
 * constant, and `determinize` rebuilt it for every sample of every rollout.
 * The cached array is frozen, so a caller that tried to mutate a shared deck
 * would throw rather than corrupt everyone else's.
 */
const builtDecks = new WeakMap<DeckConfig, readonly Card[]>();

export function buildDeck(config: DeckConfig): readonly Card[] {
  const cached = builtDecks.get(config);
  if (cached !== undefined) return cached;
  const deck = Object.freeze(buildDeckUncached(config));
  builtDecks.set(config, deck);
  return deck;
}

function buildDeckUncached(config: DeckConfig): Card[] {
  const suits = config.suits ?? STANDARD_SUITS;
  const [low, high] = config.rankRange;
  const copies = config.copies ?? 1;
  const cards: Card[] = [];

  for (let copy = 0; copy < copies; copy++) {
    const suffix = copies > 1 ? `-c${copy}` : '';
    for (const suit of suits) {
      for (let rank = low; rank <= high; rank++) {
        if (config.omit?.some((o) => o.suit === suit && o.rank === rank)) continue;
        cards.push({ suit, rank, id: `${suit}-${rank}${suffix}` });
      }
    }
  }

  for (const extra of config.extras ?? []) {
    cards.push({ suit: extra.suit, rank: extra.rank, id: `${extra.suit}-${extra.rank}` });
  }

  // Ids count per special suit, across specs, so two specs of one suit (Bid
  // Whist's little and big joker, ranks 15 and 16) get distinct ids.
  const made = new Map<Suit, number>();
  for (const spec of config.specials ?? []) {
    for (let i = 1; i <= spec.count; i++) {
      const n = (made.get(spec.suit) ?? 0) + 1;
      made.set(spec.suit, n);
      cards.push({ suit: spec.suit, rank: spec.rank, id: `${spec.suit}-${n}` });
    }
  }

  return cards;
}

/** Sort hand for display: jesters first, standard suits, then wizards, the joker and the Horns. */
export function sortHand(hand: readonly Card[]): Card[] {
  const order: Record<Suit, number> = {
    jester: -1, clubs: 0, diamonds: 1, hearts: 2, spades: 3, wizard: 4, joker: 5, horn: 6,
  };
  return [...hand].sort((a, b) => {
    if (order[a.suit] !== order[b.suit]) return order[a.suit] - order[b.suit];
    return a.rank - b.rank;
  });
}

// ─── Preset configs ─────────────────────────────────────────────────────────

export const STANDARD_52: DeckConfig = { rankRange: [2, 14] };

/**
 * The Muted Horn: Ace (1, low) to 9 in each suit, and four Horns ranked 1 to
 * 4, a fifth suit that is always trump. Forty cards.
 */
export const MUTED_HORN_40: DeckConfig = {
  rankRange: [1, 9],
  specials: [1, 2, 3, 4].map((rank) => ({ suit: 'horn' as const, rank, count: 1 })),
};

export const WIZARD_60: DeckConfig = {
  rankRange: [2, 14],
  specials: [
    { suit: 'wizard', rank: 15, count: 4 },
    { suit: 'jester', rank: 0, count: 4 },
  ],
};
