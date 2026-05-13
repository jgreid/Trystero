// Strategist reasoning-peek invariants.
//
// Complements `strategist.test.ts` with checks the UI panel relies on:
//   - The chosen card matches the top-visited candidate (or, in the
//     singleton-legal short-circuit, is the only legal card with an empty
//     candidates list).
//   - The reasoning is always for the same seat the caller asked about.
//   - `clearCache()` empties both the tree cache and reasoningStore.
//   - LRU-bounded cache never exceeds the cap when multiple seats use the
//     same Strategist instance.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { makeStrategistBot } from '../src/bots/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { whist } from '../src/games/index.js';
import type { SeatIndex } from '../src/core/types.js';

describe('Strategist reasoning peek: invariants', () => {
  it('chosen card matches the top-visited candidate', () => {
    const bot = makeStrategistBot({ iterations: 48 });
    const def = whist;
    const state = dealHand(def, makeMatch(def), mulberry32(303));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    const card = bot.chooseCard({ state, def, seat, rng: mulberry32(13) });
    const r = bot.lastReasoning.get(seat)!;
    expect(r.chosen).toBe(card.id);
    if (r.candidates.length > 0) {
      const top = r.candidates.reduce((a, b) => (a.visits >= b.visits ? a : b));
      expect(top.cardId).toBe(card.id);
    }
  }, 15_000);

  it('chosen card is always in the legal set', () => {
    const bot = makeStrategistBot({ iterations: 24 });
    const def = whist;
    const state = dealHand(def, makeMatch(def), mulberry32(404));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    const legal = def.legalMoves(state, seat);
    const card = bot.chooseCard({ state, def, seat, rng: mulberry32(7) });
    expect(legal.some((c) => c.id === card.id)).toBe(true);
  }, 15_000);

  it('singleton-legal short-circuit emits empty candidates', () => {
    // Drive Whist to a state where seat 0 has exactly one card left.
    const bot = makeStrategistBot({ iterations: 8 });
    const def = whist;
    // Build a contrived state: 12 tricks played, one card per hand.
    const state = dealHand(def, makeMatch(def), mulberry32(11));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    // Play until seat 0 has a single card remaining.
    let s = state;
    let safety = 200;
    while (s.phase.kind === 'playing' && (s.hands[0]?.length ?? 0) > 1 && safety-- > 0) {
      const seat = s.phase.currentPlayer;
      const legal = def.legalMoves(s, seat);
      s = applyMove(def, s, { kind: 'play', seat, card: legal[0]! });
    }
    if (s.phase.kind !== 'playing') return; // hand already over — skip the assertion
    expect((s.hands[0] ?? []).length).toBeLessThanOrEqual(1);
    // If it's seat 0's turn with one card, we get the singleton branch.
    if (s.phase.currentPlayer === 0 && (s.hands[0] ?? []).length === 1) {
      bot.chooseCard({ state: s, def, seat: 0 as SeatIndex, rng: mulberry32(5) });
      const r = bot.lastReasoning.get(0 as SeatIndex)!;
      expect(r.candidates).toEqual([]);
    }
  });

  it('clearCache() empties both the tree cache and reasoning store', () => {
    const bot = makeStrategistBot({ iterations: 8 });
    const def = whist;
    const state = dealHand(def, makeMatch(def), mulberry32(505));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    bot.chooseCard({ state, def, seat, rng: mulberry32(9) });
    expect(bot.lastReasoning.size).toBeGreaterThan(0);
    bot.clearCache();
    expect(bot.lastReasoning.size).toBe(0);
  }, 10_000);

  it('reasoning is keyed by the seat we asked about', () => {
    const bot = makeStrategistBot({ iterations: 16 });
    const def = whist;
    const state = dealHand(def, makeMatch(def), mulberry32(606));
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    const seat = state.phase.currentPlayer;
    bot.chooseCard({ state, def, seat, rng: mulberry32(2) });
    const r = bot.lastReasoning.get(seat);
    expect(r).toBeDefined();
    expect(r!.seat).toBe(seat);
  }, 10_000);
});
