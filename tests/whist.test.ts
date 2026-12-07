// Whist as the classic partnership game (canonical-rules review, 2026-12-07)
// and Cutthroat Whist, the every-player game it replaced as the default:
// odd-trick scoring to both partners, the book of six, game at 7 with the
// 5 and 10 presets, partners winning together, the search bots' reward, and
// Cutthroat Whist still scoring a point a trick to 30.

import { describe, expect, it } from 'vitest';
import type { Card, SeatIndex, SeatTuple } from '../src/core/types.js';
import { finalizeHand, makeMatch } from '../src/core/engine.js';
import { cutthroatWhist, whist } from '../src/games/index.js';
import { WHIST_BOOK, whistSeatReward } from '../src/modules/scoring.js';
import { tacticianBot, randomBot } from '../src/bots/index.js';
import { card, playHand, playMatchResult, scoringState } from './fixtures.js';

/** A scoring state where seat i has won `n[i]` tricks. */
function withTricks(n: SeatTuple<number>) {
  let k = 0;
  const won = n.map((t) => Array.from({ length: t * 4 }, () => card('clubs', 2, `-${k++}`))) as unknown as SeatTuple<readonly Card[]>;
  return scoringState(won);
}

/** The same, with Whist's own scoring result in the phase, as `finalizeHand` reads it. */
function scored(n: SeatTuple<number>, handNumber: number) {
  const s = withTricks(n);
  return { ...s, handNumber, phase: { kind: 'scoring' as const, result: whist.scoring(s) } };
}

describe('whist: odd tricks', () => {
  it('pays the side with more than six a point a trick over six, to both partners', () => {
    const r = whist.scoring(withTricks([5, 2, 4, 2]));
    expect(r.handScores).toEqual([3, 0, 3, 0]);
    expect(r.breakdown[0]).toMatchObject({ tricks: 5, teamTricks: 9, points: 3, partner: 2 });
    expect(r.breakdown[1]).toMatchObject({ tricks: 2, teamTricks: 4, points: 0, partner: 3 });
  });

  it('a grand slam is seven; seven tricks is one', () => {
    expect(whist.scoring(withTricks([0, 6, 0, 7])).handScores).toEqual([0, 7, 0, 7]);
    expect(whist.scoring(withTricks([4, 3, 3, 3])).handScores).toEqual([1, 0, 1, 0]);
    expect(WHIST_BOOK).toBe(6);
  });

  it('exactly one side scores in every played hand, and partners score alike', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const s = playHand(whist, tacticianBot, seed);
      if (s.phase.kind !== 'scoring') throw new Error('hand did not finish');
      const h = s.phase.result.handScores;
      expect(h[0]).toBe(h[2]);
      expect(h[1]).toBe(h[3]);
      expect(Math.min(h[0], h[1])).toBe(0);
      expect(Math.max(h[0], h[1])).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('whist: the match', () => {
  it('is a partnership game to 7, with 5 and 10 on offer', () => {
    expect(whist.partnerships).toEqual([[0, 2], [1, 3]]);
    expect(whist.defaultTargetScore).toBe(7);
    expect(whist.targetScorePresets).toEqual([5, 7, 10]);
    expect(whist.targetScorePresets).toContain(whist.defaultTargetScore);
  });

  it('ends when a side reaches the target, and both partners win', () => {
    let match = makeMatch(whist);
    match = finalizeHand(whist, scored([5, 2, 5, 1], 1), match);
    expect(match.winners).toBeNull();
    expect(match.cumulativeScores).toEqual([4, 0, 4, 0]);
    match = finalizeHand(whist, scored([5, 2, 4, 2], 2), match);
    expect(match.winners).toEqual([0, 2]);
  });

  it('bot matches finish with a partnership as the winner', () => {
    for (const seed of [3, 11]) {
      const r = playMatchResult(whist, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], seed);
      expect([...r.winners].sort()).toSatisfy((w: number[]) => String(w) === '0,2' || String(w) === '1,3');
    }
  });
});

describe('whist: the search bots’ reward', () => {
  it('is the side’s tricks, so a losing side still has something to play for', () => {
    const s = withTricks([1, 5, 2, 5]);
    expect(whistSeatReward(s, 0 as SeatIndex)).toBe(3);
    expect(whistSeatReward(s, 2 as SeatIndex)).toBe(3);
    expect(whistSeatReward(s, 3 as SeatIndex)).toBe(10);
    expect(whist.botHints.seatReward).toBe(whistSeatReward);
  });
});

describe('cutthroat whist', () => {
  it('has no partners and scores a point a trick, first to 30', () => {
    expect(cutthroatWhist.partnerships).toBeUndefined();
    expect(cutthroatWhist.defaultTargetScore).toBe(30);
    expect(cutthroatWhist.scoring(withTricks([5, 2, 4, 2])).handScores).toEqual([5, 2, 4, 2]);
    const s = playHand(cutthroatWhist, randomBot, 9);
    if (s.phase.kind !== 'scoring') throw new Error('hand did not finish');
    expect(s.phase.result.handScores.reduce((a, b) => a + b, 0)).toBe(13);
  });
});
