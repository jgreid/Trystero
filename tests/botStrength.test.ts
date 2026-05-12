// Bot-strength regression. Cheap "did the bot regress?" checks; the full
// empirical ladder (Strategist vs Tactician, etc.) lives outside the CI test
// suite — see STAGE2_PLAN.md.

import { describe, expect, it } from 'vitest';
import { forecasterBot, randomBot, saboteurBot, tacticianBot } from '../src/bots/index.js';
import {
  hearts,
  ohHell,
  sloppySeconds,
  whist,
  wizard,
} from '../src/games/index.js';
import { winShare } from './fixtures.js';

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

  // Whist only — fast game, MC is meaningful. Confirms determinize + simulator
  // + Forecaster pipeline produces sensible play. Other games' Forecaster
  // strength benchmarks live in the deferred full empirical ladder.
  it('whist: Forecaster beats Random', () => {
    const share = winShare(whist, forecasterBot, randomBot, MATCHES, 29);
    console.log(`  whist: Forecaster win share = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(MIN_WIN_SHARE);
  }, 120_000);
});
