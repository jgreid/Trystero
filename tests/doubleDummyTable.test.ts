// The double-dummy transposition table is allocated on the first solve, at the
// right size, and the Strategist reaches the Bridge play engine through a lazy
// import (V3_HARDENING_PLAN C2 / K6). Each case imports fresh module instances
// (`vi.resetModules`) so "before the first solve" and "before the load" are
// real states, not leftovers from an earlier test in this file.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { STANDARD_SUITS, type Card, type StandardSuit } from '../src/core/types.js';

const card = (s: StandardSuit, r: number): Card => ({ suit: s, rank: r, id: `${s}-${r}` });

/** A deterministic 4-card-per-hand layout: seat k holds four ranks of suit k. */
function smallLayout(): Card[][] {
  return STANDARD_SUITS.map((s, seat) => [
    ...[2, 3, 4, 5].map((r) => card(s, r + seat * 2)),
  ]);
}

afterEach(() => {
  vi.resetModules();
});

describe('doubleDummy: lazy, right-sized transposition table', () => {
  it('holds no table memory until the first solve, then 4 MB (2^18 entries)', async () => {
    vi.resetModules();
    const before = process.memoryUsage().arrayBuffers;
    const dd = await import('../src/modules/doubleDummy.js');
    // Importing the module allocates nothing sizeable (the Zobrist words are 4 KB).
    expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(1024 * 1024);
    expect(dd.ddTableBytes()).toBe(0);
    const pos = dd.ddPositionFromCards(smallLayout(), null, [], 0);
    dd.ddBestMoves(pos);
    expect(dd.ddTableBytes()).toBe(4 * 4 * (1 << dd.DEFAULT_TT_BITS));
    expect(dd.ddTableBytes()).toBe(4 * 1024 * 1024);
  });

  it('setDDTableBits resizes from the next solve and does not change results', async () => {
    vi.resetModules();
    const dd = await import('../src/modules/doubleDummy.js');
    const pos = dd.ddPositionFromCards(smallLayout(), 'hearts', [], 1);
    const atDefault = dd.ddMoveValues(pos);
    dd.setDDTableBits(20);
    expect(dd.ddTableBytes()).toBe(0); // dropped, re-allocated lazily
    const atTwenty = dd.ddMoveValues(pos);
    expect(dd.ddTableBytes()).toBe(16 * 1024 * 1024);
    expect(atTwenty).toEqual(atDefault);
    dd.setDDTableBits(10);
    expect(dd.ddMoveValues(pos)).toEqual(atDefault);
    expect(() => dd.setDDTableBits(4)).toThrow(/8\.\.24/);
    expect(() => dd.setDDTableBits(18.5)).toThrow();
  });
});

describe('strategist: the Bridge play engine is loaded lazily', () => {
  it('importing the bot registry does not load bridgePlay / the solver', async () => {
    vi.resetModules();
    await import('../src/bots/index.js');
    const loader = await import('../src/bots/bridgePlayLoader.js');
    expect(loader.bridgePlayIfLoaded()).toBeNull();
    const dd = await import('../src/modules/doubleDummy.js');
    expect(dd.ddTableBytes()).toBe(0);
  });

  it('prepare() is a no-op off Bridge, a promise on Bridge until loaded, then null', async () => {
    vi.resetModules();
    const { strategistBot } = await import('../src/bots/index.js');
    const { bridge, whist } = await import('../src/games/index.js');
    expect(strategistBot.prepare?.(whist)).toBeNull();
    const loading = strategistBot.prepare?.(bridge);
    expect(loading).toBeInstanceOf(Promise);
    await loading;
    expect(strategistBot.prepare?.(bridge)).toBeNull();
  });

  it('before the load a Bridge card is the Tactician\'s (legal); after it, the PIMC path runs', async () => {
    vi.resetModules();
    const { strategistBot, tacticianBot } = await import('../src/bots/index.js');
    const { prepareBots } = await import('../src/bots/types.js');
    const { bridge } = await import('../src/games/index.js');
    const { applyMove, dealHand, makeMatch } = await import('../src/core/engine.js');
    const { mulberry32 } = await import('../src/modules/prng.js');
    // Deal, then 1NT by the opener and three passes, to reach the opening lead.
    let state = dealHand(bridge, makeMatch(bridge), mulberry32(3));
    if (state.phase.kind !== 'auction') throw new Error('expected auction');
    state = applyMove(bridge, state, {
      kind: 'call',
      seat: state.phase.toCall,
      call: { kind: 'bid', level: 1, strain: 'notrump' },
    });
    while (state.phase.kind === 'auction') {
      state = applyMove(bridge, state, { kind: 'call', seat: state.phase.toCall, call: { kind: 'pass' } });
    }
    if (state.phase.kind !== 'playing') throw new Error('expected play');
    const seat = state.phase.currentPlayer;
    const ctx = { state, def: bridge, seat, rng: mulberry32(9) };
    const early = strategistBot.chooseCard(ctx);
    expect(early).toEqual(tacticianBot.chooseCard({ ...ctx, rng: mulberry32(9) }));
    expect(bridge.legalMoves(state, seat).some((c) => c.id === early.id)).toBe(true);
    // No search behind this card, and the reasoning says so (the table's
    // diagnostics count it: ui/data/botRunner.ts bridgeEngineSummary).
    expect(strategistBot.lastReasoning.get(seat)).toMatchObject({ engine: 'rules', candidates: [], chosen: early.id });
    // The fallback kicked the load off; prepareBots waits for it.
    await prepareBots([strategistBot], bridge);
    const late = strategistBot.chooseCard({ ...ctx, rng: mulberry32(9) });
    // The PIMC path records its reasoning (the fallback path clears it).
    expect(strategistBot.lastReasoning.get(seat)?.chosen).toBe(late.id);
  });
});
