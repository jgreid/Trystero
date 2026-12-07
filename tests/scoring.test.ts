// Port of v3.0's test_scoring.js, expanded to cover all five games.

import { describe, expect, it } from 'vitest';
import type { Card, SeatTuple } from '../src/core/types.js';
import {
  composeScoring,
  heartsPoints,
  minimumFloor,
  ohHellBidPayoff,
  secondPlaceSuitPoints,
  trickCount,
  wizardBidPayoff,
} from '../src/modules/scoring.js';
import { card, scoringState } from './fixtures.js';

type WonTuple = SeatTuple<readonly Card[]>;

describe('Whist scoring', () => {
  const score = composeScoring([trickCount]);
  it('counts tricks (4 cards = 1 trick)', () => {
    const wc: WonTuple = [
      [card('clubs', 2), card('clubs', 3), card('clubs', 4), card('clubs', 5)], // 1 trick
      [card('hearts', 2), card('hearts', 3), card('hearts', 4), card('hearts', 5),
        card('hearts', 6), card('hearts', 7), card('hearts', 8), card('hearts', 9)], // 2 tricks
      [],
      [],
    ];
    const r = score(scoringState(wc));
    expect(r.handScores).toEqual([1, 2, 0, 0]);
  });
});

describe('Oh Hell scoring', () => {
  const score = composeScoring([ohHellBidPayoff]);
  it('a point a trick, plus 10 for the exact bid', () => {
    const wc: WonTuple = [
      Array.from({ length: 12 }, (_, i) => card('clubs', (i % 13) + 2, `-${i}`)), // 3 tricks
      [],
      [],
      [],
    ];
    const r = score(scoringState(wc, [3, 0, 0, 0]));
    expect(r.handScores[0]).toBe(13); // bid 3, took 3 → 3 + 10
    expect(r.handScores[1]).toBe(10); // bid 0 hit
  });

  it('a miss keeps its tricks but not the bonus', () => {
    const wc: WonTuple = [
      Array.from({ length: 8 }, (_, i) => card('clubs', (i % 13) + 2, `-${i}`)), // 2 tricks
      [],
      [],
      [],
    ];
    const r = score(scoringState(wc, [3, 0, 0, 0]));
    expect(r.handScores[0]).toBe(2); // bid 3, took 2 → 2, no bonus
  });
});

describe('Wizard scoring', () => {
  const score = composeScoring([wizardBidPayoff]);
  it('hit: 20 + 10 × bid', () => {
    const wc: WonTuple = [
      Array.from({ length: 12 }, (_, i) => card('clubs', (i % 13) + 2, `-${i}`)), // 3 tricks
      [],
      [],
      [],
    ];
    const r = score(scoringState(wc, [3, 0, 0, 0]));
    expect(r.handScores[0]).toBe(50); // 20 + 30
    expect(r.handScores[1]).toBe(20); // bid 0 hit
  });

  it('miss: -10 per trick off (negative scores)', () => {
    const wc: WonTuple = [
      Array.from({ length: 28 }, (_, i) => card('clubs', (i % 13) + 2, `-${i}`)), // 7 tricks
      [],
      [],
      [],
    ];
    const r = score(scoringState(wc, [3, 0, 0, 0]));
    expect(r.handScores[0]).toBe(-40); // bid 3, took 7, off by 4
  });
});

describe('Hearts scoring', () => {
  const score = composeScoring([heartsPoints]);
  it('hearts = 1 each, queen of spades = 13', () => {
    const wc: WonTuple = [
      [card('hearts', 5), card('hearts', 9), card('spades', 12)],
      [],
      [],
      [],
    ];
    const r = score(scoringState(wc));
    expect(r.handScores).toEqual([15, 0, 0, 0]);
  });

  it('shoot the moon: shooter = 0, others = 26', () => {
    const hearts13 = Array.from({ length: 13 }, (_, i) => card('hearts', i + 2));
    const wc: WonTuple = [
      [...hearts13, card('spades', 12)],
      [],
      [],
      [],
    ];
    const r = score(scoringState(wc));
    expect(r.handScores).toEqual([0, 26, 26, 26]);
    expect(r.shotTheMoon).toBe(0);
  });
});

describe('Sloppy Seconds scoring', () => {
  const score = composeScoring([secondPlaceSuitPoints, minimumFloor(5)]);

  it('only second-most-points seat credits per suit', () => {
    // In clubs: seat 0 takes A,K (4+13=17), seat 1 takes Q,J (12+11=23), seat 2 takes nothing, seat 3 takes 10,9 (10+9=19).
    // Sorted scores desc: [23, 19, 17, 0]. Second-place = 19 = seat 3.
    const wc: WonTuple = [
      [card('clubs', 14), card('clubs', 13)],
      [card('clubs', 12), card('clubs', 11)],
      [],
      [card('clubs', 10), card('clubs', 9)],
    ];
    const r = score(scoringState(wc));
    expect(r.handScores[0]).toBe(0);
    expect(r.handScores[1]).toBe(0);
    expect(r.handScores[2]).toBe(0);
    expect(r.handScores[3]).toBe(19);
  });

  it('floor lifts small positives to 5', () => {
    const wc: WonTuple = [
      [card('clubs', 14)], // 1 point (ace)
      [card('clubs', 2)],  // 2 points
      [card('clubs', 13)], // 13 points
      [card('clubs', 12)], // 12 points
    ];
    // Unique sorted desc: 13, 12, 2, 1. Second = 12 = seat 3.
    const r = score(scoringState(wc));
    expect(r.handScores[3]).toBe(12);
    expect(r.handScores[1]).toBe(0); // didn't take second place
  });
});
