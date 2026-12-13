// Hearts played as a match (games/hearts.ts `heartsReward`): what a scored
// hand is worth to the search bots once the hand carries the match scores.
// Covers: no scores means the plain margin; the same points hurt more on the
// seat that is winning; a seat behind would sooner the match went on, and the
// seat in front would sooner it ended; and the deal stamps the scores.

import { describe, expect, it } from 'vitest';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { hearts } from '../src/games/index.js';
import { heartsReward } from '../src/games/hearts.js';
import { mulberry32 } from '../src/modules/prng.js';

/** A scored hand: `hand` points taken, `scores` in the match before it (target 100). */
const scored = (hand: readonly number[], scores?: readonly number[]): HandState =>
  ({
    phase: { kind: 'scoring', result: { handScores: hand } },
    ...(scores ? { standing: { scores, target: 100 } } : {}),
  }) as unknown as HandState;
const worth = (hand: readonly number[], scores: readonly number[] | undefined, seat: number): number =>
  heartsReward(scored(hand, scores), seat as SeatIndex, 4);

describe('Hearts: a hand valued as part of a match', () => {
  it('without the match scores, and at a level table, it is the seat against the others\' mean', () => {
    expect(worth([4, 13, 5, 4], undefined, 0)).toBeCloseTo((4 - 22 / 3 + 26) / 2);
    expect(worth([4, 13, 5, 4], [30, 30, 30, 30], 0)).toBeCloseTo(worth([4, 13, 5, 4], undefined, 0));
  });

  it('the queen is better on the seat that is winning than on the one that is out of it', () => {
    const scores = [50, 20, 80, 50]; // seat 1 leads, seat 2 trails
    const onLeader = worth([0, 13, 0, 13], scores, 0);
    const onTrailer = worth([0, 0, 13, 13], scores, 0);
    expect(onLeader).toBeLessThan(onTrailer); // lower is better
  });

  it('how much the leader counts is the seat\'s aim: none at −1, more at +1', () => {
    const scores = [50, 20, 80, 50];
    const gap = (aim: number): number =>
      heartsReward(scored([0, 0, 13, 13], scores), 0 as SeatIndex, 4, { aim }) - heartsReward(scored([0, 13, 0, 13], scores), 0 as SeatIndex, 4, { aim });
    expect(gap(-1)).toBeCloseTo(0);
    expect(gap(1)).toBeGreaterThan(gap(0));
    expect(gap(0)).toBeGreaterThan(0);
  });

  it('a seat behind would take a few points to keep the match going', () => {
    const scores = [40, 30, 95, 55]; // seat 2 goes out on 5 more; seat 1 would win
    const ends = worth([0, 0, 13, 13], scores, 0);
    const goesOn = worth([4, 0, 4, 18], scores, 0);
    expect(goesOn).toBeLessThan(ends);
    // Far enough behind, it is not worth the points: the match is all but lost either way.
    const far = [80, 30, 95, 55];
    expect(worth([0, 0, 13, 13], far, 0)).toBeLessThan(worth([9, 0, 4, 13], far, 0));
  });

  it('the seat in front wants the hand that ends it', () => {
    const scores = [60, 30, 95, 55];
    const ends = worth([0, 4, 13, 9], scores, 1);
    const goesOn = worth([0, 4, 4, 18], scores, 1);
    expect(ends).toBeLessThan(goesOn);
  });

  it('stays on the hand\'s 0 to 26 scale', () => {
    for (const hand of [[26, 0, 0, 0], [0, 26, 26, 26], [0, 0, 13, 13]]) {
      for (let seat = 0; seat < 4; seat++) {
        const v = worth(hand, [99, 0, 99, 40], seat);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(26);
      }
    }
  });

  it('every deal carries the match scores and the target', () => {
    const match = { ...makeMatch(hearts, { targetScore: 100 }), cumulativeScores: [12, 40, 7, 19] as const };
    const state = dealHand(hearts, match as ReturnType<typeof makeMatch>, mulberry32(5));
    expect(state.standing).toEqual({ scores: [12, 40, 7, 19], target: 100 });
  });
});
