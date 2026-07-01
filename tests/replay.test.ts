// Replay snapshot-key invariant.
//
// The replay recorder dedupes consecutive snapshots by a stable key derived
// from `(phase.kind, completedTricks.length, plays.length, bids count,
// passes count)`. The key must change between distinct game-relevant states
// so each meaningful step lands in the snapshot stream.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { whist, hearts } from '../src/games/index.js';
import { tacticianBot } from '../src/bots/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import type { HandState, SeatIndex } from '../src/core/types.js';
import { snapshotKey } from '../src/ui/hooks/useReplayRecorder.js';

function playOneMove(def: typeof whist, state: HandState, rng: ReturnType<typeof mulberry32>): HandState {
  if (state.phase.kind === 'bidding') {
    const seat = state.phase.bidder;
    const bid = tacticianBot.chooseBid!({ state, def, seat, rng });
    return applyMove(def, state, { kind: 'bid', seat, bid });
  }
  if (state.phase.kind === 'passing') {
    const next = state.phase.pass.selections.findIndex((s) => s === null) as SeatIndex;
    const cards = tacticianBot.choosePass!({ state, def, seat: next, rng });
    return applyMove(def, state, { kind: 'passSelect', seat: next, cards });
  }
  if (state.phase.kind === 'playing') {
    const seat = state.phase.currentPlayer;
    const card = tacticianBot.chooseCard({ state, def, seat, rng });
    return applyMove(def, state, { kind: 'play', seat, card });
  }
  throw new Error('done');
}

describe('replay: snapshot key', () => {
  it('changes on every move in a Whist hand', () => {
    const rng = mulberry32(42);
    let state = dealHand(whist, makeMatch(whist, { targetScore: 30 }), rng);
    const keys = new Set<string>();
    keys.add(snapshotKey(state));
    const sequence: string[] = [snapshotKey(state)];
    while (state.phase.kind !== 'scoring') {
      state = playOneMove(whist, state, rng);
      const k = snapshotKey(state);
      sequence.push(k);
      keys.add(k);
    }
    // Each consecutive pair should differ — no double-snapshots.
    for (let i = 1; i < sequence.length; i++) {
      expect(sequence[i]).not.toBe(sequence[i - 1]);
    }
  });

  it('keys are unique across the full hand', () => {
    const rng = mulberry32(11);
    let state = dealHand(whist, makeMatch(whist, { targetScore: 30 }), rng);
    const keys = new Set<string>();
    keys.add(snapshotKey(state));
    while (state.phase.kind !== 'scoring') {
      state = playOneMove(whist, state, rng);
      const k = snapshotKey(state);
      expect(keys.has(k)).toBe(false);
      keys.add(k);
    }
  });

  it('Hearts passing phase yields one new key per commit', () => {
    const rng = mulberry32(7);
    let state = dealHand(hearts, makeMatch(hearts, { targetScore: 100 }), rng);
    // Hearts hand 1 always opens in the passing phase (pass direction is a
    // deterministic function of handNumber, not the seed). Assert it loudly so
    // a future change to the pass schedule fails here instead of silently
    // turning this into a zero-assertion no-op.
    expect(state.phase.kind).toBe('passing');
    const beforeKeys = new Set<string>();
    beforeKeys.add(snapshotKey(state));
    while (state.phase.kind === 'passing') {
      state = playOneMove(hearts, state, rng);
      beforeKeys.add(snapshotKey(state));
    }
    // 4 passes → at least 4 distinct keys observed across the passing phase.
    expect(beforeKeys.size).toBeGreaterThanOrEqual(4);
  });
});
