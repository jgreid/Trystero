// Port of the Stage 1 artifact's smoke24.js: each game × each bot × N hands, no exceptions.

import { describe, expect, it } from 'vitest';
import { BOTS, randomBot } from '../src/bots/index.js';
import { ALL_GAMES, whist } from '../src/games/index.js';
import { fieldSizeOf } from '../src/core/reference.js';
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
      // A def with other tables (Duplicate Bridge (IMPs)) plays every hand 1 + fieldSize
      // times. Before the field (2026-12-05) that was two tables a hand, 50 in
      // all; hold the TABLES played at that count, not the hands, so nine extra
      // tables a deal do not make this one config ~5× the slow project's
      // longest file. Every table is still a whole hand played by this bot.
      const tablesPerHand = def.referenceTable ? 1 + fieldSizeOf(def) : 1;
      const hands = def.referenceTable ? Math.ceil((HANDS_PER_CONFIG * 2) / tablesPerHand) : HANDS_PER_CONFIG;
      const what = def.referenceTable ? `${hands} hands (${hands * tablesPerHand} tables)` : `${hands} hands`;
      it(`${def.id} × ${bot.id}: ${what} complete cleanly`, () => {
        for (let i = 0; i < hands; i++) {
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
