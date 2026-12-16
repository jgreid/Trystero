// The rules in prose (src/games/rulesText.ts), which left `GameDef` in 4.6:
// every shipped game has its text at every table size it plays, a sized game
// says what its size changes, and a def that is not a shipped game has none.
// What the type cannot say: the text is prose, not a stub.

import { describe, expect, it } from 'vitest';
import { atSeats, seatChoices } from '../src/core/types.js';
import { ALL_GAMES, hearts, mutedHorn, ohHell, wizard } from '../src/games/index.js';
import { rulesText } from '../src/games/rulesText.js';

describe('rules text', () => {
  it('every game has its rules at every table size it plays', () => {
    for (const def of ALL_GAMES) {
      for (const n of seatChoices(def)) {
        const text = rulesText(atSeats(def, n));
        expect(text.length, `${def.id} at ${n}`).toBeGreaterThan(150);
        expect(text, `${def.id} at ${n}`).not.toMatch(/undefined|\[object|NaN/);
      }
    }
  });

  it('a game that plays at several sizes says what the size changes', () => {
    expect(rulesText(atSeats(hearts, 5))).toContain('Five play with 50 cards');
    expect(rulesText(atSeats(hearts, 5))).toContain('3♣ leads');
    expect(rulesText(hearts)).toContain('2♣ leads');
    expect(rulesText(atSeats(ohHell, 6))).toContain('eight cards');
    expect(rulesText(wizard)).toContain('Fifteen rounds');
    expect(rulesText(atSeats(wizard, 6))).toContain('Ten rounds');
    expect(rulesText(atSeats(mutedHorn, 3))).toContain('dead letter');
    expect(rulesText(mutedHorn)).not.toContain('dead letter');
  });

  it('a def that is not a shipped game has no text, whatever its id', () => {
    expect(rulesText({ ...hearts, id: 'toString' })).toBe('');
    expect(rulesText({ ...hearts, id: 'notAGame' })).toBe('');
  });
});
