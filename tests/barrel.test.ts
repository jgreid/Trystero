// The public entry point (src/index.ts) must re-export every game in the
// registry by name — otherwise `import { spades } from 'trystero'` is undefined
// even though the game exists. This guards against the barrel drifting behind
// the registry as games are added.

import { describe, expect, it } from 'vitest';
import * as pkg from '../src/index.js';
import { GAMES } from '../src/games/index.js';

describe('package barrel (src/index.ts)', () => {
  it('re-exports every registry game as a named export', () => {
    for (const id of Object.keys(GAMES)) {
      expect(pkg[id as keyof typeof pkg], `missing named export: ${id}`).toBeDefined();
    }
  });

  it('the named game export is the same object as the registry entry', () => {
    for (const [id, def] of Object.entries(GAMES)) {
      expect(pkg[id as keyof typeof pkg]).toBe(def);
    }
  });
});
