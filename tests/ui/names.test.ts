// The bot name pool (src/ui/data/names.ts): every name is distinct, one word
// and short enough for a seat label; the original 44 still lead the list, so a
// table saved in a browser keeps its regulars; and the pickers give distinct
// names for every seed and every room.

import { describe, expect, it } from 'vitest';
import { PYNCHON_NAMES, botNamesFor, namesForTable, pickRandomBotNames } from '../../src/ui/data/names.js';
import { mulberry32 } from '../../src/modules/prng.js';

describe('the bot name pool', () => {
  it('holds distinct one-word names no longer than the longest original', () => {
    expect(new Set(PYNCHON_NAMES).size).toBe(PYNCHON_NAMES.length);
    expect(new Set(PYNCHON_NAMES.map((n) => n.toLowerCase())).size).toBe(PYNCHON_NAMES.length);
    for (const name of PYNCHON_NAMES) {
      expect(name, name).toMatch(/^\p{Lu}[\p{L}-]*$/u);
      expect(name.length, name).toBeLessThanOrEqual('Tchitcherine'.length);
    }
  });

  it('keeps the original 44 first, in their order', () => {
    expect(PYNCHON_NAMES.length).toBeGreaterThan(500);
    expect(PYNCHON_NAMES.slice(0, 7)).toEqual(['Slothrop', 'Pirate', 'Geli', 'Säure', 'Profane', 'Genghis', 'Yashmeen']);
    expect(PYNCHON_NAMES[43]).toBe('Etzel');
    // A saved four from the original list brings the same extras as before.
    expect(namesForTable(['Slothrop', 'Pirate', 'Geli', 'Säure'], 6).slice(4)).toEqual(['Profane', 'Genghis']);
  });

  it('leaves out names that read as a card or a call', () => {
    const taken = new Set<string>(PYNCHON_NAMES);
    for (const word of ['Ace', 'Deuce', 'King', 'Queen', 'Jack', 'Pass', 'Trump', 'Dummy']) expect(taken.has(word), word).toBe(false);
  });

  it('picks four distinct names for every seed, and reaches the new names', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 400; seed++) {
      const rng = mulberry32(seed);
      const four = pickRandomBotNames(() => rng.next());
      expect(new Set(four).size).toBe(4);
      for (const n of four) seen.add(n);
    }
    expect(seen.size).toBeGreaterThan(300);
  });

  it('gives a room the same six distinct names every time', () => {
    for (const room of ['room-a', 'room-b', 'whist/friday']) {
      const six = botNamesFor(room) as readonly string[];
      expect(six).toHaveLength(6);
      expect(new Set(six).size).toBe(6);
      expect(botNamesFor(room)).toEqual(six);
    }
  });
});
