// Port of v3.0's smoke24.js: each game × each bot × N hands, no exceptions.

import { describe, expect, it } from 'vitest';
import { BOTS, randomBot } from '../src/bots/index.js';
import { ALL_GAMES, whist } from '../src/games/index.js';
import { playHand, playMatch } from './fixtures.js';

const HANDS_PER_CONFIG = 25;

describe('smoke: every game × every bot × N hands, no exceptions', () => {
  // Strategist is excluded — its default iteration budget makes 4×Strategist
  // smoke take 15+ minutes. Strategist's smoke coverage lives in
  // tests/strategist.test.ts with a tiny iteration budget.
  for (const def of ALL_GAMES) {
    for (const botId of Object.keys(BOTS)) {
      if (botId === 'strategist') continue;
      const bot = BOTS[botId]!;
      it(`${def.id} × ${bot.id}: ${HANDS_PER_CONFIG} hands complete cleanly`, () => {
        for (let i = 0; i < HANDS_PER_CONFIG; i++) {
          const state = playHand(def, bot, i * 31 + def.id.length);
          expect(state.phase.kind).toBe('scoring');
        }
      });
    }
  }
});

describe('smoke: a full match terminates in reasonable hands', () => {
  it('Whist match with random bots terminates', () => {
    const winners = playMatch(whist, [randomBot, randomBot, randomBot, randomBot], 1, 200);
    expect(winners.length).toBeGreaterThan(0);
  });
});
