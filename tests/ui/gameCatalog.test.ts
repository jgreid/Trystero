// The game catalog: every registered game has an entry and a picker slot, and
// the "coming next" teaser never names a game that has shipped.
import { describe, expect, it } from 'vitest';
import { COMING_NEXT, GAME_CATALOG, GAME_ORDER, NOT_AT_THE_TABLE_YET } from '../../src/ui/data/gameCatalog.js';
import { ALL_GAMES } from '../../src/games/index.js';

describe('gameCatalog', () => {
  it('teases only games that are not in the catalog', () => {
    const shipped = Object.values(GAME_CATALOG).map((c) => c.def.name.toLowerCase());
    for (const name of COMING_NEXT) {
      expect(shipped, `"${name}" has shipped; drop it from COMING_NEXT`).not.toContain(name.toLowerCase());
    }
  });

  it('has an entry for every registered game, so a new game reaches the picker', () => {
    expect(Object.keys(GAME_CATALOG).sort()).toEqual(ALL_GAMES.map((d) => d.id).sort());
  });

  it('lists every catalog game on the picker exactly once, but for those the table cannot seat yet', () => {
    expect([...GAME_ORDER, ...NOT_AT_THE_TABLE_YET].sort()).toEqual(Object.keys(GAME_CATALOG).sort());
  });
});
