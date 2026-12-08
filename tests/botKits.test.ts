// Bot kits (src/bots/botKits.ts): each game's bidder loads only when a game
// that needs it is played. The test setup installs every kit
// (tests/setupBotKits.ts), so the lazy path is exercised here in a fresh
// module graph (vi.resetModules): which kits a def asks for, `prepare`, the
// legal fallbacks a bot plays while a kit loads, and that once loaded the bots
// play exactly what the statically imported kit plays.

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';
import type { GameDef, HandState, Move } from '../src/core/types.js';
import { actorOf } from '../src/sim/runner.js';
import { validateMove } from '../src/wire/validate.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bidWhist, bridge, fiveHundred, hearts, ninetyNine, euchre, ohHell, pitch } from '../src/games/index.js';
import { botKitsFor } from '../src/bots/botKits.js';
import { tacticianBot as preloadedTactician } from '../src/bots/tactician.js';
import type { BotStrategy } from '../src/bots/types.js';
import type * as BotKitsModule from '../src/bots/botKits.js';
import type * as BotsModule from '../src/bots/index.js';

type Fresh = {
  readonly kits: typeof BotKitsModule;
  readonly bots: typeof BotsModule;
};

async function freshGraph(): Promise<Fresh> {
  vi.resetModules();
  const kits = await import('../src/bots/botKits.js');
  const bots = await import('../src/bots/index.js');
  return { kits, bots };
}

/** Play one hand with `bot` in every seat; every move must validate. */
function playHand(def: GameDef, bot: BotStrategy, seed: number): number {
  const rng = mulberry32(seed);
  let state: HandState = dealHand(def, makeMatch(def), rng);
  let moves = 0;
  while (state.phase.kind !== 'scoring' && moves < 400) {
    const { seat } = actorOf(state);
    const move: Move | null = chooseMoveForPhase(bot, { state, def, seat, rng });
    if (move === null) break;
    const verdict = validateMove(def, state, move);
    expect(verdict.ok, `${def.id}: ${JSON.stringify(move)} in ${state.phase.kind}`).toBe(true);
    state = applyMove(def, state, move);
    moves++;
  }
  expect(state.phase.kind).toBe('scoring');
  return moves;
}

describe('botKitsFor: read from the def, never the id', () => {
  it('names each game its kits', () => {
    expect(botKitsFor(bridge)).toEqual(['bridgeBidding']);
    expect(botKitsFor(fiveHundred)).toEqual(['fiveHundred']);
    expect(botKitsFor(ninetyNine)).toEqual(['bidByDiscard']);
    expect(botKitsFor(pitch)).toEqual(['pitch']);
    expect(botKitsFor(bidWhist)).toEqual(['bidWhist']);
    for (const def of [hearts, euchre, ohHell]) expect(botKitsFor(def)).toEqual([]);
  });
});

describe('a fresh module graph: kits load on prepare', () => {
  let fresh: Fresh;
  beforeEach(async () => {
    fresh = await freshGraph();
  });

  it('nothing is loaded until asked; prepare is null for a game that needs no kit', () => {
    for (const name of fresh.kits.BOT_KIT_NAMES) expect(fresh.kits.botKitIfLoaded(name)).toBeNull();
    expect(fresh.bots.tacticianBot.prepare?.(hearts)).toBeNull();
    expect(fresh.bots.forecasterBot.prepare?.(euchre)).toBeNull();
  });

  it('prepare loads only the kits the game needs, then is null', async () => {
    const loading = fresh.bots.tacticianBot.prepare?.(fiveHundred);
    expect(loading).toBeInstanceOf(Promise);
    await loading;
    expect(fresh.kits.botKitIfLoaded('fiveHundred')).not.toBeNull();
    expect(fresh.kits.botKitIfLoaded('bridgeBidding')).toBeNull();
    expect(fresh.bots.tacticianBot.prepare?.(fiveHundred)).toBeNull();
  });

  it('the Strategist prepares its kit alongside the Bridge card play', async () => {
    await fresh.bots.strategistBot.prepare?.(ninetyNine);
    expect(fresh.kits.botKitIfLoaded('bidByDiscard')).not.toBeNull();
    expect(fresh.bots.strategistBot.prepare?.(ninetyNine)).toBeNull();
  });

  it.each([
    ['bridge', bridge],
    ['fiveHundred', fiveHundred],
    ['ninetyNine', ninetyNine],
    ['pitch', pitch],
    ['bidWhist', bidWhist],
  ] as const)('%s: before its kit is in, every bot move is still legal', (_, def) => {
    for (const bot of [fresh.bots.tacticianBot, fresh.bots.forecasterBot, fresh.bots.specialistBot]) {
      expect(playHand(def, bot, 11)).toBeGreaterThan(0);
    }
  });

  it.each([
    ['bridge', bridge],
    ['fiveHundred', fiveHundred],
    ['ninetyNine', ninetyNine],
    ['pitch', pitch],
    ['bidWhist', bidWhist],
  ] as const)('%s: once prepared, the Tactician plays what the preloaded one plays', async (_, def) => {
    await fresh.bots.tacticianBot.prepare?.(def);
    for (const seed of [3, 5, 8]) {
      const a = mulberry32(seed);
      const b = mulberry32(seed);
      let state: HandState = dealHand(def, makeMatch(def), mulberry32(seed + 100));
      for (let i = 0; i < 60 && state.phase.kind !== 'scoring'; i++) {
        const { seat } = actorOf(state);
        const lazy = chooseMoveForPhase(fresh.bots.tacticianBot, { state, def, seat, rng: a });
        const eager = chooseMoveForPhase(preloadedTactician, { state, def, seat, rng: b });
        expect(lazy).toEqual(eager);
        if (lazy === null) break;
        state = applyMove(def, state, lazy);
      }
    }
  });
});
