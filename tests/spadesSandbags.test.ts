// Spades sandbags: the cross-hand bag accumulator (engine finalizeMatch seam)
// and its −100-per-10 penalty.

import { describe, expect, it } from 'vitest';
import { finalizeHand, makeMatch } from '../src/core/engine.js';
import { spades, whist } from '../src/games/index.js';
import {
  spadesHandBags,
  spadesSandbagFinalize,
  SPADES_BAG_PENALTY,
} from '../src/modules/scoring.js';
import type { Card, MatchAux, SeatTuple } from '../src/core/types.js';
import { card, scoringState } from './fixtures.js';

type WonTuple = SeatTuple<readonly Card[]>;
const handsByTricks = (t: readonly [number, number, number, number]): WonTuple => {
  const make = (n: number): readonly Card[] =>
    Array.from({ length: n * 4 }, (_, i) => card('clubs', (i % 13) + 2, `-${i}`));
  return [make(t[0]), make(t[1]), make(t[2]), make(t[3])];
};
/** A scoring-phase Spades hand with the given bids and per-seat tricks. */
const spadesHand = (
  bids: readonly [number, number, number, number],
  tricks: readonly [number, number, number, number],
) => scoringState(handsByTricks(tricks), [...bids]);

const bagsOf = (aux: MatchAux | undefined) => (aux as { bags?: readonly number[] }).bags;

describe('spadesHandBags: per-team overtricks', () => {
  it('counts overtricks only for a made team (set teams contribute 0)', () => {
    // team0 (0,2) bid 4 took 8 → 4 bags; team1 (1,3) bid 6 took 5 → set, 0 bags.
    const bags = spadesHandBags(spadesHand([2, 3, 2, 3], [4, 3, 4, 2]));
    expect(bags).toEqual([4, 0]);
  });
  it('a failed nil’s tricks become team bags', () => {
    // team0: seat0 nil took 2, seat2 bid 3 took 4 → teamBid 3, teamTricks 6 → 3 bags.
    const bags = spadesHandBags(spadesHand([0, 4, 3, 0], [2, 5, 4, 2]));
    expect(bags[0]).toBe(3);
  });
});

describe('spadesSandbagFinalize: accumulate + penalize', () => {
  const run = (aux: MatchAux | undefined, bids: [number, number, number, number], tricks: [number, number, number, number]) =>
    spadesSandbagFinalize({ aux, hand: spadesHand(bids, tricks), handScores: [0, 0, 0, 0], cumulative: [0, 0, 0, 0], targetScore: 500 });

  it('accumulates bags without penalty below the threshold', () => {
    const out = run(undefined, [2, 3, 2, 3], [4, 3, 4, 2]); // team0 +4 bags
    expect(bagsOf(out.aux)).toEqual([4, 0]);
    expect(out.scoreDelta).toBeUndefined();
  });

  it('crossing 10 bags costs the team 100 and keeps the remainder', () => {
    const out = run({ bags: [8, 1] }, [2, 3, 2, 3], [4, 3, 4, 2]); // team0 8+4=12
    expect(bagsOf(out.aux)).toEqual([2, 1]);
    // team0 = seats 0,2 each −100; team1 untouched.
    expect(out.scoreDelta).toEqual([-SPADES_BAG_PENALTY, 0, -SPADES_BAG_PENALTY, 0]);
  });

  it('multiple crossings in one hand stack (−200 for 20+ bags)', () => {
    // team0 takes all 13 on a 0 bid → 13 bags; prev 9 → 22 → two penalties, remainder 2.
    const out = run({ bags: [9, 0] }, [0, 1, 0, 1], [7, 0, 6, 0]);
    expect(bagsOf(out.aux)).toEqual([2, 0]);
    expect(out.scoreDelta?.[0]).toBe(-2 * SPADES_BAG_PENALTY);
    expect(out.scoreDelta?.[2]).toBe(-2 * SPADES_BAG_PENALTY);
  });
});

describe('finalizeHand threads the accumulator + applies the penalty', () => {
  it('carries bags across hands and docks 100 on the hand that crosses 10', () => {
    const hand = () => spadesHand([2, 3, 2, 3], [4, 3, 4, 2]); // team0 +4 bags, handScores 0
    let match = makeMatch(spades);
    match = finalizeHand(spades, hand(), match);
    expect(bagsOf(match.aux)).toEqual([4, 0]);
    expect(match.cumulativeScores).toEqual([0, 0, 0, 0]); // no penalty yet

    match = finalizeHand(spades, hand(), match); // 8 bags
    match = finalizeHand(spades, hand(), match); // 12 → −100, remainder 2
    expect(bagsOf(match.aux)).toEqual([2, 0]);
    expect(match.cumulativeScores[0]).toBe(-SPADES_BAG_PENALTY);
    expect(match.cumulativeScores[2]).toBe(-SPADES_BAG_PENALTY);
    expect(match.cumulativeScores[1]).toBe(0);
    expect(match.cumulativeScores[3]).toBe(0);
  });

  it('leaves games without a finalizeMatch hook byte-identical (no aux key)', () => {
    const m = finalizeHand(whist, scoringState(handsByTricks([4, 3, 3, 3])), makeMatch(whist));
    expect('aux' in m).toBe(false);
  });
});
