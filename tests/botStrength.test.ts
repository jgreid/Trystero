// Bot-strength regression. Tactician should beat Random by a clear margin
// in every game. This is the cheapest possible "did the bot regress?" check;
// the full empirical ladder (Strategist vs Tactician, etc.) lives in a
// future phase once those bots are ported.
//
// Stats: 4-seat win-share. Tactician sits in seat 0 vs. Random in seats 1-3.
// Uniform-random expectation is 25%. Tactician should clear ~32% in Whist,
// ~37% in SS, and ~25-30% in trickier games (Oh Hell / Wizard / Hearts).
//
// Numbers are kept conservative — full v3.0 ladders run 1000 hands per
// scenario; here we run a smaller N for fast CI but enough to pick up gross
// regressions.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { forecasterBot, randomBot, saboteurBot, tacticianBot } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { BotStrategy } from '../src/bots/index.js';
import type { GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';

function nextMove(
  def: GameDef,
  bots: readonly BotStrategy[],
  state: HandState,
  seed: number,
): Move {
  switch (state.phase.kind) {
    case 'bidding': {
      const seat = state.phase.bidder;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: mulberry32(seed + seat) };
      return { kind: 'bid', seat, bid: bot.chooseBid ? bot.chooseBid(ctx) : 0 };
    }
    case 'passing': {
      const next = state.phase.pass.selections.findIndex((s) => s === null);
      const seat = next as SeatIndex;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: mulberry32(seed + 100 + seat) };
      const cards = bot.choosePass
        ? bot.choosePass(ctx)
        : (state.hands[seat] ?? []).slice(0, def.passing?.passSize ?? 0);
      return { kind: 'passSelect', seat, cards };
    }
    case 'playing': {
      const seat = state.phase.currentPlayer;
      const bot = bots[seat]!;
      const ctx = { state, def, seat, rng: mulberry32(seed + 1000 + seat) };
      return { kind: 'play', seat, card: bot.chooseCard(ctx) };
    }
    case 'scoring':
      throw new Error('cannot move in scoring');
  }
}

function playHand(
  def: GameDef,
  bots: readonly BotStrategy[],
  seed: number,
): HandState {
  const rng = mulberry32(seed);
  let state = dealHand(def, makeMatch(def), rng);
  let safety = 1500;
  while (state.phase.kind !== 'scoring' && safety-- > 0) {
    state = applyMove(def, state, nextMove(def, bots, state, seed));
  }
  if (safety <= 0) throw new Error(`playHand: ${def.id} did not terminate`);
  return state;
}

function playMatch(
  def: GameDef,
  bots: readonly BotStrategy[],
  seed: number,
): SeatIndex[] {
  let match = makeMatch(def);
  let handCount = 0;
  const safetyHandLimit = 200;
  while (match.winners === null && handCount < safetyHandLimit) {
    const state = playHand(def, bots, seed + handCount * 7);
    match = finalizeHand(def, state, match);
    handCount++;
  }
  return match.winners ? [...match.winners] : [];
}

/** Run N matches with `seatZero` in seat 0 vs. three `others`. Returns seat-0 win share. */
function winShare(
  def: GameDef,
  seatZero: BotStrategy,
  others: BotStrategy,
  matches: number,
  seed: number,
): number {
  const bots: readonly BotStrategy[] = [seatZero, others, others, others];
  let credit = 0;
  for (let i = 0; i < matches; i++) {
    const winners = playMatch(def, bots, seed + i * 1009);
    if (winners.length === 0) continue;
    if (winners.includes(0 as SeatIndex)) {
      credit += 1 / winners.length;
    }
  }
  return credit / matches;
}

describe('bot strength: Tactician beats Random in every game', () => {
  const MATCHES = 30;
  const MIN_WIN_SHARE = 0.35;

  it.each([
    ['sloppySeconds', sloppySeconds],
    ['whist', whist],
    ['ohHell', ohHell],
    ['hearts', hearts],
    ['wizard', wizard],
  ] as const)('%s: Tactician beats Random', (id, def) => {
    const share = winShare(def, tacticianBot, randomBot, MATCHES, 17);
    console.log(`  ${id}: Tactician win share = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(MIN_WIN_SHARE);
  }, 60_000);
});

describe('bot strength: Saboteur is the floor (vs Tactician opponents)', () => {
  // The "floor" property holds reliably only against capable opponents.
  // v3.0 documents this in PROJECT.md FE-3: against Random, Saboteur in Hearts
  // can accidentally shoot the moon (greedy point-taking → take all 26 →
  // opponents each get 26). We test where the property is well-defined:
  // Saboteur vs 3× Tactician.
  const MATCHES = 20;
  const MAX_WIN_SHARE = 0.18;

  it.each([
    ['sloppySeconds', sloppySeconds],
    ['whist', whist],
    ['hearts', hearts],
  ] as const)('%s: Saboteur loses to Tactician', (id, def) => {
    const share = winShare(def, saboteurBot, tacticianBot, MATCHES, 23);
    console.log(`  ${id}: Saboteur win share vs Tactician = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeLessThan(MAX_WIN_SHARE);
  }, 60_000);
});

describe('bot strength: Forecaster beats Random (validates MC infrastructure)', () => {
  const MATCHES = 5;
  const MIN_WIN_SHARE = 0.35;

  // Whist only — fast game, MC is meaningful (Tactician beats Random handily,
  // so a working Forecaster should too). Confirms determinize + simulator +
  // Forecaster pipeline produces sensible play. Other games' Forecaster
  // strength benchmarks live in the deferred full empirical ladder.
  it('whist: Forecaster beats Random', () => {
    const share = winShare(whist, forecasterBot, randomBot, MATCHES, 29);
    console.log(`  whist: Forecaster win share = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(MIN_WIN_SHARE);
  }, 120_000);
});
