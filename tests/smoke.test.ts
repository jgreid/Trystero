// Port of v3.0's smoke24.js: each game × each bot × N hands, no exceptions.
// Vitest version of the same idea, deterministic via seeded PRNG.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { randomBot, tacticianBot, BOTS } from '../src/bots/index.js';
import { ALL_GAMES, whist } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { BotStrategy } from '../src/bots/index.js';
import type { GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';

const HANDS_PER_CONFIG = 25;

function nextMove(def: GameDef, bot: BotStrategy, state: HandState, seed: number): Move {
  switch (state.phase.kind) {
    case 'bidding': {
      const seat = state.phase.bidder;
      const ctx = { state, def, seat, rng: mulberry32(seed + seat) };
      return { kind: 'bid', seat, bid: bot.chooseBid ? bot.chooseBid(ctx) : 0 };
    }
    case 'passing': {
      const next = state.phase.pass.selections.findIndex((s) => s === null);
      const seat = next as SeatIndex;
      const ctx = { state, def, seat, rng: mulberry32(seed + 100 + seat) };
      const cards = bot.choosePass
        ? bot.choosePass(ctx)
        : (state.hands[seat] ?? []).slice(0, def.passing?.passSize ?? 0);
      return { kind: 'passSelect', seat, cards };
    }
    case 'playing': {
      const seat = state.phase.currentPlayer;
      const ctx = { state, def, seat, rng: mulberry32(seed + 1000 + seat) };
      return { kind: 'play', seat, card: bot.chooseCard(ctx) };
    }
    case 'scoring':
      throw new Error('cannot move in scoring');
  }
}

function playHand(def: GameDef, bot: BotStrategy, seed: number): HandState {
  const rng = mulberry32(seed);
  let state = dealHand(def, makeMatch(def), rng);
  let safety = 1000;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    state = applyMove(def, state, nextMove(def, bot, state, seed));
  }
  if (safety <= 0) throw new Error(`smoke: ${def.id} did not terminate`);
  return state;
}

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
  // Pick the lowest-target game (Whist, target 30) for runtime — should
  // terminate in well under 100 hands with random play.
  it('Whist match with random bots terminates', () => {
    let match = makeMatch(whist);
    let handCount = 0;
    while (match.winners === null && handCount < 200) {
      const rng = mulberry32(handCount * 17 + 1);
      let state = dealHand(whist, match, rng);
      while (state.phase.kind !== 'scoring') {
        state = applyMove(whist, state, nextMove(whist, randomBot, state, handCount));
      }
      match = finalizeHand(whist, state, match);
      handCount++;
    }
    expect(match.winners).not.toBeNull();
    expect(handCount).toBeLessThan(200);
  });
});
