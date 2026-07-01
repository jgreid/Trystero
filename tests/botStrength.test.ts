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
import { scoreLeadShare, winShare } from './fixtures.js';

describe('bot strength: Tactician beats Random in every game', () => {
  const MATCHES = 30;
  // The terminating games use match-win share against the 0.25 four-bot
  // fair-share baseline. Thresholds sit well above it so the assertion actually
  // distinguishes "beats" from "ties/loses".
  const CONFIG: Record<string, { minWinShare: number; seed: number }> = {
    sloppySeconds: { minWinShare: 0.35, seed: 17 },
    whist:         { minWinShare: 0.35, seed: 17 },
    ohHell:        { minWinShare: 0.35, seed: 17 },
    hearts:        { minWinShare: 0.35, seed: 17 },
  };

  it.each([
    ['sloppySeconds', sloppySeconds],
    ['whist', whist],
    ['ohHell', ohHell],
    ['hearts', hearts],
  ] as const)('%s: Tactician beats Random', (id, def) => {
    const { minWinShare, seed } = CONFIG[id]!;
    const share = winShare(def, tacticianBot, randomBot, MATCHES, seed);
    console.log(`  ${id}: Tactician win share = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(minWinShare);
  }, 60_000);

  // Wizard's first-to-200 target is rarely reached — its miss penalty (−10 per
  // trick off) drives every seat negative, so most matches hit the hand cap
  // undecided. Match-win share is therefore meaningless (the old 0.08 threshold
  // sat far below the 0.25 fair-share baseline and passed even when Tactician
  // was WORSE than Random). Judge Wizard on the decisive signal instead: seat 0
  // Tactician's cumulative score should lead the three Random opponents in the
  // large majority of matches.
  it('wizard: Tactician out-scores Random', () => {
    const { share, decided } = scoreLeadShare(wizard, tacticianBot, randomBot, MATCHES, 99);
    console.log(`  wizard: Tactician score-lead share = ${(share * 100).toFixed(1)}% (${decided}/${MATCHES} matches reached target)`);
    // Far above the 0.25 baseline; Tactician dominates on cumulative score.
    expect(share).toBeGreaterThan(0.6);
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
