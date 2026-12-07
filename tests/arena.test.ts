// The Bot Arena (src/sim/arena.ts): relative scoring, the duplicate pairing
// (a bot against itself is exactly zero), verdicts in both directions,
// partnership seatings and determinism.
import { describe, expect, it } from 'vitest';
import { randomBot, saboteurBot, tacticianBot } from '../src/bots/index.js';
import { euchre, hearts, spades, cutthroatWhist } from '../src/games/index.js';
import { relativeScore, renderArena, runArena } from '../src/sim/arena.js';
import { scoringState } from './fixtures.js';
import type { GameDef, HandState, SeatTuple } from '../src/core/types.js';

const withScores = (scores: SeatTuple<number>): HandState => {
  const s = scoringState([[], [], [], []]);
  if (s.phase.kind !== 'scoring') throw new Error('unreachable');
  return { ...s, phase: { ...s.phase, result: { ...s.phase.result, handScores: scores } } };
};
const plain = (def: GameDef): GameDef => {
  const { seatReward: _ignored, ...botHints } = def.botHints;
  return { ...def, botHints };
};

describe('relativeScore', () => {
  it('is my score minus the opponents’ average, in reward-scale units', () => {
    const def = plain(cutthroatWhist);
    const scale = Math.max(1, def.botHints.mctsRewardScale);
    expect(relativeScore(def, withScores([4, 1, 1, 1]), 0)).toBeCloseTo(3 / scale);
    expect(relativeScore(def, withScores([4, 1, 1, 1]), 1)).toBeCloseTo((1 - 2) / scale);
  });

  it('is negated for a low-score game, so higher is still better', () => {
    const def = plain(hearts);
    expect(def.lowScoreWins).toBe(true);
    expect(relativeScore(def, withScores([0, 10, 8, 8]), 0)).toBeGreaterThan(0);
    expect(relativeScore(def, withScores([26, 0, 0, 0]), 0)).toBeLessThan(0);
  });

  it('leaves the partner out of the opponents in a partnership game', () => {
    const def = plain(spades);
    expect(def.partnerships).toBeTruthy();
    const scale = Math.max(1, def.botHints.mctsRewardScale);
    // Partner's score (seat 2) must not count against seat 0.
    expect(relativeScore(def, withScores([50, 10, 999, 30]), 0)).toBeCloseTo((50 - 20) / scale);
  });
});

describe('runArena', () => {
  it('scores a bot against itself as exactly zero: the pairing cancels everything', () => {
    const r = runArena(cutthroatWhist, tacticianBot, tacticianBot, { maxDeals: 50, seed: 3 });
    expect(r.score.mean).toBe(0);
    expect(r.score.se).toBe(0);
    expect(r.winShare.mean).toBe(0);
    expect(r.verdict).toBe('no-difference');
    expect(r.deals).toBe(50);
  });

  it('says revert for a clearly worse candidate and keep for a clearly better one', () => {
    const worse = runArena(hearts, saboteurBot, tacticianBot, { seed: 2 });
    expect(worse.verdict).toBe('revert');
    expect(worse.score.mean).toBeLessThan(0);
    const better = runArena(cutthroatWhist, tacticianBot, randomBot, { seed: 2 });
    expect(better.verdict).toBe('keep');
    expect(better.deals).toBeLessThan(1000);
    expect(renderArena(better)).toMatch(/KEEP/);
  });

  it('seats a partnership candidate as a pair: two seatings per deal', () => {
    const r = runArena(euchre, randomBot, tacticianBot, { seed: 4 });
    expect(r.seatingsPerDeal).toBe(2);
    expect(r.score.n).toBe(r.deals * 2);
    expect(r.verdict).toBe('revert');
  });

  it('is deterministic for a seed', () => {
    const run = () => {
      const { wallMs: _w, ...rest } = runArena(spades, randomBot, tacticianBot, { maxDeals: 50, minDeals: 50, seed: 9 });
      return rest;
    };
    expect(run()).toEqual(run());
  });
});
