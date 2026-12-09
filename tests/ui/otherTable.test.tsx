// Duplicate Bridge (IMPs) in the local loop: useMatch plays each deal at the other
// table (ReferenceRunner; in jsdom there is no Worker, so it runs in-thread),
// holds the hand-end on `otherTablePending` until that result is in, then
// re-scores the board against it (the whole field of nine tables). Also otherTableStrategies: who sits in a
// human's seat at the other table.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useMatch } from '../../src/ui/hooks/useMatch.js';
import { otherTableStrategies } from '../../src/ui/data/referenceRunner.js';
import { BOT_SPEED_MS } from '../../src/ui/data/names.js';
import { bridgeImps } from '../../src/games/index.js';

afterEach(() => {
  vi.useRealTimers();
});

describe('otherTableStrategies', () => {
  it('fills a human seat with partner’s bot, else a neighbour’s, else the Tactician', () => {
    expect(otherTableStrategies(['human', 'random', 'specialist', 'saboteur'])).toEqual([
      'specialist', 'random', 'specialist', 'saboteur',
    ]);
    expect(otherTableStrategies(['human', 'random', 'human', 'saboteur'])).toEqual([
      'random', 'random', 'saboteur', 'saboteur',
    ]);
    expect(otherTableStrategies(['human', 'human', 'human', 'human'])).toEqual([
      'tactician', 'tactician', 'tactician', 'tactician',
    ]);
  });
});

describe('useMatch: the other table', () => {
  it('re-scores a finished board against the other table and then releases the hand-end', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() =>
      useMatch({
        def: bridgeImps,
        seats: ['tactician', 'tactician', 'tactician', 'tactician'],
        seed: 21,
        botSpeed: 'fast',
        pauseOnHandEnd: true,
      }),
    );
    for (let i = 0; i < 400 && result.current.hand.phase.kind !== 'scoring'; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(BOT_SPEED_MS.fast + 1_400);
      });
    }
    // Let the other table's promise settle and the re-score effect run.
    for (let i = 0; i < 20 && result.current.hand.reference === undefined; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
    }
    const hand = result.current.hand;
    expect(hand.phase.kind).toBe('scoring');
    expect(hand.reference).toBeDefined();
    expect(result.current.otherTablePending).toBe(false);
    // The whole field came back from the runner, not just the head table.
    expect(hand.reference?.field).toHaveLength(bridgeImps.referenceTable!.fieldSize!);
    if (hand.phase.kind !== 'scoring') return;
    for (const bd of hand.phase.result.breakdown) {
      expect((bd as { comparedWith?: string }).comparedWith).toBe('field');
    }
  }, 60_000);
});
