// Bot-strength regression. Cheap "did the bot regress?" checks; the full
// empirical ladder (Strategist vs Tactician, etc.) lives outside the CI test
// suite — see docs/history/STAGE2_PLAN.md and `npm run bench`.
//
// Shares on these seeds as of 2026-12-04 (match-win share unless noted; the
// bar each test asserts is lower, set under every seed measured):
//   SS Tactician vs 3×Random 37% · Whist 77% · Oh Hell 47% · Hearts 100% ·
//   Wizard score-lead share ≥ 60% · Diminishing Whist 43% (bar 35%)
//   Saboteur vs 3×Tactician: SS 15% · Whist 0% · Hearts 10%
//   Whist Forecaster vs 3×Random 53% (bar 35%)
//   Spades Tactician pair vs Random pair 100% (bar 80%) · partner-aware vs
//   legacy pair 66% combined (bar 58%) · Euchre Tactician pair vs Random 90%
//   (bar 80%)
// Each test also prints its share when it runs.
//
// What these tests are: FIXED-SEED DETERMINISM CHECKS, not statistical
// estimates. Every match is a pure function of its seed (mulberry32 streams,
// no Math.random), so each assertion re-plays one fixed sample and checks a
// threshold against it. Two consequences:
//   - a pass does not measure strength to any confidence; the weekly bench
//     (`npm run bench -- 500 --seeds=3 --strict --strategist=full`) is the
//     statistical gate;
//   - any change in PRNG consumption order (an extra draw in a bot, a
//     reordered deal) shifts every trajectory at once, so each threshold is
//     set with a real margin between it and both the fair-share baseline
//     (0.25 of four seats) and the value the current sample produces — a
//     re-shuffled sample of the same strength should still clear it.

import { describe, expect, it } from 'vitest';
import { forecasterBot, randomBot, saboteurBot, tacticianBot } from '../src/bots/index.js';
import { makeTactician } from '../src/bots/tactician.js';
import {
  diminishingWhist,
  euchre,
  hearts,
  ohHell,
  sloppySeconds,
  spades,
  cutthroatWhist,
  wizard,
} from '../src/games/index.js';
import { scoreLeadShare, teamWinShare, winShare } from './fixtures.js';

// v8 instrumentation about doubles these runs: the budgets below scale with it, as vitest.config.ts's do.
const SCALE = process.argv.includes('--coverage') ? 2 : 1;

describe('bot strength: Tactician beats Random in every game', () => {
  const MATCHES = 30;
  // The terminating games use match-win share against the 0.25 four-bot
  // fair-share baseline. Thresholds sit well above it so the assertion actually
  // distinguishes "beats" from "ties/loses".
  const CONFIG: Record<string, { minWinShare: number; seed: number }> = {
    sloppySeconds: { minWinShare: 0.35, seed: 17 },
    cutthroatWhist: { minWinShare: 0.35, seed: 17 },
    ohHell:        { minWinShare: 0.35, seed: 17 },
    hearts:        { minWinShare: 0.35, seed: 17 },
  };

  it.each([
    ['sloppySeconds', sloppySeconds],
    ['cutthroatWhist', cutthroatWhist],
    ['ohHell', ohHell],
    ['hearts', hearts],
  ] as const)('%s: Tactician beats Random', (id, def) => {
    const { minWinShare, seed } = CONFIG[id]!;
    const share = winShare(def, tacticianBot, randomBot, MATCHES, seed);
    console.log(`  ${id}: Tactician win share = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(minWinShare);
  }, 60_000 * SCALE);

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
  }, 60_000 * SCALE);
});

describe('bot strength: the two games the ladder used to miss (2026-12-04)', () => {
  // Diminishing Whist and Euchre had no strength check at all, so a bot change
  // could weaken either unnoticed. Measured 2026-12-04 at seeds 17 / 23 / 29 /
  // 31 / 37 over 30 real matches (dealer rotating, the 7→1 cycle dealt in
  // order): Diminishing Whist Tactician vs 3×Random 0.43-0.57 match share (fair
  // share 0.25); Euchre Tactician pair vs Random pair 0.90-1.00 (fair share
  // 0.50). Thresholds sit under every observed value and well above fair share.
  // (Before the shared runner every hand was hand 1, i.e. 7 cards with seat 0
  // left of the dealer, and Diminishing Whist read 0.70-0.90: the edge came
  // from the seat and the long hand, not the cycle the game is about.)
  it('diminishingWhist: Tactician beats Random', () => {
    const share = winShare(diminishingWhist, tacticianBot, randomBot, 30, 17);
    console.log(`  diminishingWhist: Tactician win share = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(0.35);
  }, 60_000 * SCALE);

  it('euchre: a Tactician pair beats a Random pair', () => {
    const share = teamWinShare(euchre, tacticianBot, randomBot, 30, 17);
    console.log(`  euchre: Tactician pair win share vs Random pair = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(0.8);
  }, 60_000 * SCALE);
});

describe('bot strength: the partner-aware Spades Tactician (ROADMAP 5)', () => {
  // A pair of Tacticians (seats 0 and 2) against a pair of the other bot.
  // Seed 23; measured 2026-09-30 at seeds 23 / 29 / 31: pair vs Random pair
  // 1.000 at every seed; the partner-aware pair vs the pre-ROADMAP-5 Tactician
  // pair 0.500-0.625 when seated at (0, 2) and 0.175-0.250 the other way
  // round, i.e. a combined share of 0.64-0.73 against a 0.50 fair share.
  // Thresholds sit under every observed value and well above fair share.
  it('spades: a Tactician pair beats a Random pair', () => {
    const share = teamWinShare(spades, tacticianBot, randomBot, 30, 23);
    console.log(`  spades: Tactician pair win share vs Random pair = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeGreaterThan(0.8);
  }, 120_000 * SCALE);

  it('spades: the partner-aware pair beats the pre-ROADMAP-5 pair, either way round the table', () => {
    const legacy = makeTactician({ partnerAware: false });
    const asNorthSouth = teamWinShare(spades, tacticianBot, legacy, 40, 23);
    const asEastWest = 1 - teamWinShare(spades, legacy, tacticianBot, 40, 23);
    const combined = (asNorthSouth + asEastWest) / 2;
    console.log(`  spades: partner-aware pair vs legacy pair = ${(asNorthSouth * 100).toFixed(1)}% (N-S), ${(asEastWest * 100).toFixed(1)}% (E-W), ${(combined * 100).toFixed(1)}% combined`);
    expect(combined).toBeGreaterThan(0.58);
  }, 180_000 * SCALE);
});

describe('bot strength: Saboteur is the floor (vs Tactician opponents)', () => {
  // The "floor" property holds reliably only against capable opponents.
  // the Stage 1 artifact's PROJECT.md documents this as FE-3: against Random, Saboteur in Hearts
  // can accidentally shoot the moon (greedy point-taking → take all 26 →
  // opponents each get 26). We test where the property is well-defined:
  // Saboteur vs 3× Tactician.
  const MATCHES = 20;
  const MAX_WIN_SHARE = 0.18;

  it.each([
    ['sloppySeconds', sloppySeconds],
    ['cutthroatWhist', cutthroatWhist],
    ['hearts', hearts],
  ] as const)('%s: Saboteur loses to Tactician', (id, def) => {
    const share = winShare(def, saboteurBot, tacticianBot, MATCHES, 23);
    console.log(`  ${id}: Saboteur win share vs Tactician = ${(share * 100).toFixed(1)}%`);
    expect(share).toBeLessThan(MAX_WIN_SHARE);
  }, 60_000 * SCALE);
});

describe('bot strength: Forecaster beats Random (validates MC infrastructure)', () => {
  // 20 matches (V3 hardening F4; was 5, where "≥ 2 of 5" could flip on one
  // re-shuffled match). Since matches are real (2026-12-04: the dealer rotates,
  // src/sim/runner.ts) the Forecaster takes 0.40-0.63 over seeds 29 / 31 / 37 /
  // 41 (10.5/20 on the fixed seed 29); under the old every-hand-is-hand-1
  // matches it took 14/20. The bar is 7/20: under every observed value and
  // clear of the 0.25 fair-share baseline, so a PRNG-order change that re-deals
  // the sample does not flip it unless Forecaster really got weaker.
  const MATCHES = 20;
  const MIN_WIN_SHARE = 0.35;

  // Whist only — fast game, MC is meaningful. Confirms determinize + simulator
  // + Forecaster pipeline produces sensible play. Other games' Forecaster
  // strength benchmarks live in the deferred full empirical ladder.
  // Budget: ~16 s alone, ~25 s beside the other heavy files; 120 s is ≥ 4×.
  it('whist: Forecaster beats Random', () => {
    const share = winShare(cutthroatWhist, forecasterBot, randomBot, MATCHES, 29);
    console.log(`  cutthroatWhist: Forecaster win share = ${(share * 100).toFixed(1)}% over ${MATCHES} matches`);
    expect(share).toBeGreaterThanOrEqual(MIN_WIN_SHARE);
  }, 120_000 * SCALE);
});

describe('bot strength: the expert beats the standard bot (4.0)', () => {
  // Before the Forecaster's card choice was anchored on the Tactician's card
  // (forecaster.ts), a Forecaster pair LOST to a Tactician pair at Euchre:
  // 35.5 % ± 3.8 of 600 matches (bench/match-ab.ts). Anchored: 69.7 % ± 3.7.
  // Measured 2026-12-11 at seeds 17 / 23 / 29 / 31 / 37 over 60 matches, both
  // ways round the table: 0.57-0.87 a side, 0.64-0.72 combined (fair 0.50).
  // The bar sits under every combined value and well clear of fair share.
  it('euchre: a Forecaster pair beats a Tactician pair, either way round the table', () => {
    const asNorthSouth = teamWinShare(euchre, forecasterBot, tacticianBot, 60, 17);
    const asEastWest = 1 - teamWinShare(euchre, tacticianBot, forecasterBot, 60, 17);
    const combined = (asNorthSouth + asEastWest) / 2;
    console.log(`  euchre: Forecaster pair vs Tactician pair = ${(asNorthSouth * 100).toFixed(1)}% (N-S), ${(asEastWest * 100).toFixed(1)}% (E-W)`);
    expect(combined).toBeGreaterThan(0.56);
  }, 120_000 * SCALE);
});
