// The welcome picker's "coming next" teaser never names a game that has shipped.
import { describe, expect, it } from 'vitest';
import { COMING_NEXT, GAME_CATALOG, GAME_ORDER } from '../../src/ui/data/gameCatalog.js';

describe('gameCatalog', () => {
  it('teases only games that are not in the catalog', () => {
    const shipped = Object.values(GAME_CATALOG).map((c) => c.def.name.toLowerCase());
    for (const name of COMING_NEXT) {
      expect(shipped, `"${name}" has shipped; drop it from COMING_NEXT`).not.toContain(name.toLowerCase());
    }
  });

  it('lists every catalog game on the picker exactly once', () => {
    expect([...GAME_ORDER].sort()).toEqual(Object.keys(GAME_CATALOG).sort());
  });
});
