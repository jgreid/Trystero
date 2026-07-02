// Tournament harness: abort + replay snapshot key invariants.

import { describe, expect, it } from 'vitest';
import {
  cumulativeKey,
  runTournamentChunked,
  runTournamentSync,
  statsFor,
  type HandResult,
} from '../src/ui/data/tournament.js';
import { whist, bridgeImps } from '../src/games/index.js';

const seats = ['tactician', 'random', 'random', 'random'] as const;

describe('tournament: sync run', () => {
  it('returns N results with valid winner shape', () => {
    const results = runTournamentSync({ def: whist, seats, target: 5, seed: 7 });
    expect(results).toHaveLength(5);
    for (const r of results) {
      expect(r.scores).toHaveLength(4);
      expect(r.winner === null || (r.winner >= 0 && r.winner <= 3)).toBe(true);
    }
  });

  it('runs a new game (Bridge IMPs) through the tournament harness', () => {
    const results = runTournamentSync({ def: bridgeImps, seats, target: 5, seed: 11 });
    expect(results).toHaveLength(5);
    for (const r of results) {
      expect(r.scores).toHaveLength(4);
      expect(r.winner === null || (r.winner >= 0 && r.winner <= 3)).toBe(true);
    }
  });

  it('is deterministic given the same seed', () => {
    const a = runTournamentSync({ def: whist, seats, target: 4, seed: 42 });
    const b = runTournamentSync({ def: whist, seats, target: 4, seed: 42 });
    expect(a).toEqual(b);
  });
});

describe('tournament: chunked run', () => {
  it('resolves with target results when not aborted', async () => {
    const progress: number[] = [];
    const handle = runTournamentChunked(
      { def: whist, seats, target: 50, seed: 1 },
      (completed) => progress.push(completed),
      10,
    );
    const results = await handle.done;
    expect(results).toHaveLength(50);
    expect(progress.at(-1)).toBe(50);
  });

  it('abort() resolves the promise with partial results', async () => {
    let handleRef: { abort(): void } | null = null;
    const handle = runTournamentChunked(
      { def: whist, seats, target: 200, seed: 1 },
      () => {
        // Abort once the handle exists and at least one chunk has reported.
        handleRef?.abort();
      },
      10,
    );
    handleRef = handle;
    const results = await handle.done;
    // Should be at least the first chunk (10) but less than the full 200.
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThan(200);
  });

  it('aborting after completion is a no-op', async () => {
    const handle = runTournamentChunked(
      { def: whist, seats, target: 5, seed: 1 },
      () => undefined,
      10,
    );
    const results = await handle.done;
    handle.abort(); // late abort, must not throw or alter results
    expect(results).toHaveLength(5);
  });
});

describe('tournament: stats', () => {
  it('reports valid win shares whose sum + ties equals N', () => {
    const results: readonly HandResult[] = runTournamentSync({
      def: whist,
      seats,
      target: 20,
      seed: 99,
    });
    const stats = statsFor(results, false);
    const winSum = stats.wins[0] + stats.wins[1] + stats.wins[2] + stats.wins[3];
    expect(winSum + stats.tiedHands).toBe(20);
  });

  it('computes the true median (averages the two central values for even N)', () => {
    // Regression: an even number of hands previously returned the upper-middle
    // element (10) instead of the average of the two central values (5).
    const h = (n: number, s: readonly [number, number, number, number]): HandResult => ({
      handNumber: n,
      scores: s,
      winner: null,
      winners: [],
    });
    const history: HandResult[] = [
      h(1, [0, 3, 0, 0]),
      h(2, [0, 3, 0, 0]),
      h(3, [10, 3, 0, 0]),
      h(4, [10, 3, 0, 0]),
    ];
    const stats = statsFor(history, false);
    // seat 0 scores [0,0,10,10] → median 5 (even N averages the two central).
    expect(stats.medians[0]).toBe(5);
    // seat 1 scores [3,3,3,3] → median 3 (sanity: constant series).
    expect(stats.medians[1]).toBe(3);
  });
});

describe('tournament: cumulativeKey', () => {
  it('is stable across same inputs', () => {
    expect(cumulativeKey('whist', ['a', 'b', 'c', 'd'])).toBe(
      cumulativeKey('whist', ['a', 'b', 'c', 'd']),
    );
  });
  it('distinguishes different game ids or seats', () => {
    const a = cumulativeKey('whist', ['a', 'b', 'c', 'd']);
    const b = cumulativeKey('hearts', ['a', 'b', 'c', 'd']);
    const c = cumulativeKey('whist', ['a', 'b', 'c', 'e']);
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
  });
});
