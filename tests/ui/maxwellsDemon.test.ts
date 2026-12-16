// Maxwell's Demon is the game the code calls `wizard` (the name "Wizard" is
// its publisher's trademark). What a player reads must say Maxwell's Demon
// and Demons: the game's name and rules text at every table size, its
// catalog concepts and tagline, the guided hand, the coach, the card labels
// and the text seat. The id and the suit on the wire must NOT change: saved
// matches, records and remote tables are keyed by them.
import { describe, expect, it } from 'vitest';
import { GAMES } from '../../src/games/index.js';
import { wizard } from '../../src/games/wizard.js';
import { rulesText } from '../../src/games/rulesText.js';
import { GAME_CATALOG } from '../../src/ui/data/gameCatalog.js';
import { GAME_COPY } from '../../src/ui/data/gameCopy.js';
import { LESSONS } from '../../src/ui/data/lessons.js';
import { cardText } from '../../src/sim/textSeat.js';
import { atSeats, type Card, type GameDef } from '../../src/core/types.js';

const demon: Card = { id: 'W1', suit: 'wizard', rank: 15 };

describe("Maxwell's Demon", () => {
  it('keeps the id and the suit that saved matches and the wire are keyed by', () => {
    expect(wizard.id).toBe('wizard');
    expect((GAMES as Record<string, GameDef>)['wizard']).toBe(wizard);
    expect(demon.suit).toBe('wizard');
  });

  it('is named so, with rules that speak of Demons, at every table size', () => {
    for (const n of [3, 4, 5, 6]) {
      const def = atSeats(wizard, n);
      expect(def.name).toBe('Maxwell’s Demon');
      expect(rulesText(def)).toContain('four Demons and four Jesters');
      expect(rulesText(def)).not.toMatch(/wizard/i);
    }
  });

  it('says Demon wherever the player is told about the game or the card', () => {
    const entry = GAME_CATALOG['wizard']!;
    const lesson = LESSONS['wizard']!;
    const told = [entry.tagline, ...GAME_COPY['wizard'].concepts.map((c) => c.text), JSON.stringify(lesson), cardText(demon)].join('\n');
    expect(told).toMatch(/Demon/);
    expect(told).not.toMatch(/wizard/i);
  });
});
