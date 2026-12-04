// Deck composition: STANDARD_52, WIZARD_60 and Pinochle-shaped doubled decks;
// hand sorting.
import { describe, expect, it } from 'vitest';
import { buildDeck, sortHand, STANDARD_52, WIZARD_60 } from '../src/modules/deck.js';
import { isSpecialCard, type Card } from '../src/core/types.js';

describe('buildDeck', () => {
  it('STANDARD_52 produces 52 cards, 13 per suit', () => {
    const deck = buildDeck(STANDARD_52);
    expect(deck).toHaveLength(52);
    for (const suit of ['clubs', 'diamonds', 'hearts', 'spades'] as const) {
      expect(deck.filter((c) => c.suit === suit)).toHaveLength(13);
    }
  });

  it('WIZARD_60 produces 60 cards including 4 wizards and 4 jesters', () => {
    const deck = buildDeck(WIZARD_60);
    expect(deck).toHaveLength(60);
    expect(deck.filter((c) => c.suit === 'wizard')).toHaveLength(4);
    expect(deck.filter((c) => c.suit === 'jester')).toHaveLength(4);
    expect(deck.filter((c) => c.suit === 'spades')).toHaveLength(13);
  });

  it('each card has a unique id', () => {
    const deck = buildDeck(WIZARD_60);
    const ids = new Set(deck.map((c) => c.id));
    expect(ids.size).toBe(deck.length);
  });

  it('copies > 1 produces duplicates with distinct ids', () => {
    const deck = buildDeck({ rankRange: [9, 14], copies: 2 });
    expect(deck).toHaveLength(48); // 4 suits × 6 ranks × 2 copies
    const ids = new Set(deck.map((c) => c.id));
    expect(ids.size).toBe(48);
  });

  it('isSpecialCard identifies wizards and jesters only', () => {
    const deck = buildDeck(WIZARD_60);
    const specials = deck.filter(isSpecialCard);
    expect(specials).toHaveLength(8);
    expect(specials.every((c) => c.suit === 'wizard' || c.suit === 'jester')).toBe(true);
  });

  it('sortHand orders jesters first, then suits, then wizards', () => {
    const deck = buildDeck(WIZARD_60);
    const hand = [deck[0]!, deck[55]!, deck[56]!, deck[28]!]; // mix
    const sorted = sortHand(hand);
    expect(sorted[0]?.suit).toBe('jester');
    expect(sorted[sorted.length - 1]?.suit).toBe('wizard');
  });
});

describe('buildDeck caches per config (C10)', () => {
  it('returns the same frozen deck for the same config, a fresh one for another', () => {
    const a = buildDeck(STANDARD_52);
    expect(buildDeck(STANDARD_52)).toBe(a);
    expect(Object.isFrozen(a)).toBe(true);
    expect(() => (a as Card[]).push(a[0]!)).toThrow();
    const copy = { ...STANDARD_52 };
    const b = buildDeck(copy);
    expect(b).not.toBe(a);
    expect(b).toEqual(a);
  });
});
