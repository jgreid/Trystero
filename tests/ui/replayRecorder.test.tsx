// useReplayRecorder: the snapshot stack must RESET when a new deal begins, even
// when the new deal lands on the same hand number — a Restart during hand 1, or
// switching games at hand 1. Without the reset the recorder splices a partial
// deal onto the next, producing a rule-impossible mixed replay sequence.

import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import './setup.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { whist, hearts } from '../../src/games/index.js';
import { tacticianBot } from '../../src/bots/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { GameDef, HandState, SeatIndex } from '../../src/core/types.js';
import { useReplayRecorder } from '../../src/ui/hooks/useReplayRecorder.js';

function step(def: GameDef, state: HandState, rng: ReturnType<typeof mulberry32>): HandState {
  if (state.phase.kind === 'passing') {
    const seat = state.phase.pass.selections.findIndex((s) => s === null) as SeatIndex;
    const cards = tacticianBot.choosePass!({ state, def, seat, rng });
    return applyMove(def, state, { kind: 'passSelect', seat, cards });
  }
  if (state.phase.kind === 'playing') {
    const seat = state.phase.currentPlayer;
    const card = tacticianBot.chooseCard({ state, def, seat, rng });
    return applyMove(def, state, { kind: 'play', seat, card });
  }
  throw new Error(`unexpected phase ${state.phase.kind}`);
}

/** A short sequence of consecutive HandStates for a hand. */
function sequence(def: GameDef, seed: number, steps: number, target: number): HandState[] {
  const rng = mulberry32(seed);
  let s = dealHand(def, makeMatch(def, { targetScore: target }), rng);
  const seq = [s];
  for (let i = 0; i < steps && s.phase.kind !== 'scoring'; i++) {
    s = step(def, s, rng);
    seq.push(s);
  }
  return seq;
}

describe('useReplayRecorder: accumulation', () => {
  it('appends one snapshot per distinct state within a hand', () => {
    const seq = sequence(whist, 1, 5, 30);
    const { result, rerender } = renderHook(({ hand }) => useReplayRecorder(hand), {
      initialProps: { hand: seq[0]! },
    });
    expect(result.current.snapshots).toHaveLength(1);
    for (let i = 1; i < seq.length; i++) {
      rerender({ hand: seq[i]! });
      expect(result.current.snapshots).toHaveLength(i + 1);
    }
  });
});

describe('useReplayRecorder: redeal resets the stack', () => {
  it('resets on a fresh deal at the SAME hand number (Restart during hand 1)', () => {
    const seq = sequence(whist, 2, 6, 30);
    const { result, rerender } = renderHook(({ hand }) => useReplayRecorder(hand), {
      initialProps: { hand: seq[0]! },
    });
    for (let i = 1; i < seq.length; i++) rerender({ hand: seq[i]! });
    expect(result.current.snapshots.length).toBeGreaterThan(1);

    // Restart: a brand-new deal, still hand number 1.
    const redeal = dealHand(whist, makeMatch(whist, { targetScore: 30 }), mulberry32(9999));
    expect(redeal.handNumber).toBe(seq[0]!.handNumber);
    rerender({ hand: redeal });

    expect(result.current.snapshots).toHaveLength(1);
    expect(result.current.snapshots[0]).toBe(redeal);
  });

  it('resets when switching games at hand 1 (same hand number, different game)', () => {
    const seq = sequence(whist, 3, 5, 30);
    const { result, rerender } = renderHook(({ hand }) => useReplayRecorder(hand), {
      initialProps: { hand: seq[0]! },
    });
    for (let i = 1; i < seq.length; i++) rerender({ hand: seq[i]! });
    expect(result.current.snapshots.length).toBeGreaterThan(1);

    // Switch to Hearts, still hand 1 (opens in the passing phase).
    const heartsDeal = dealHand(hearts, makeMatch(hearts, { targetScore: 100 }), mulberry32(5));
    expect(heartsDeal.handNumber).toBe(seq[0]!.handNumber);
    expect(heartsDeal.phase.kind).toBe('passing');
    rerender({ hand: heartsDeal });

    expect(result.current.snapshots).toHaveLength(1);
    expect(result.current.snapshots[0]).toBe(heartsDeal);
  });

  it('still resets on a normal hand-number bump', () => {
    const seq = sequence(whist, 4, 4, 30);
    const { result, rerender } = renderHook(({ hand }) => useReplayRecorder(hand), {
      initialProps: { hand: seq[0]! },
    });
    for (let i = 1; i < seq.length; i++) rerender({ hand: seq[i]! });

    const nextHand: HandState = { ...seq[0]!, handNumber: seq[0]!.handNumber + 1 };
    rerender({ hand: nextHand });
    expect(result.current.snapshots).toHaveLength(1);
    expect(result.current.handNumber).toBe(nextHand.handNumber);
  });
});
