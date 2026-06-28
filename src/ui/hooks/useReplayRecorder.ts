// Replay recorder. Subscribes to a hand's state stream and accumulates one
// snapshot per (handNumber, completedTricks.length, trick.plays.length)
// transition. When the hand starts over (handNumber bumps), the snapshot
// stack resets.
//
// This is the piggyback on the engine's JSON-roundtrippability — every
// snapshot is a structural clone of the HandState, so the ReplayViewer can
// render trick-by-trick without re-running applyMove.

import { useEffect, useRef, useState } from 'react';
import type { HandState } from '../../core/types.js';

export interface ReplayRecord {
  readonly handNumber: number;
  readonly snapshots: readonly HandState[];
}

export function useReplayRecorder(hand: HandState): ReplayRecord {
  const [record, setRecord] = useState<ReplayRecord>({
    handNumber: hand.handNumber,
    snapshots: [hand],
  });
  const lastSnapshotKey = useRef<string>(snapshotKey(hand));

  useEffect(() => {
    if (hand.handNumber !== record.handNumber) {
      // New hand started — reset.
      setRecord({ handNumber: hand.handNumber, snapshots: [hand] });
      lastSnapshotKey.current = snapshotKey(hand);
      return;
    }
    const k = snapshotKey(hand);
    if (k === lastSnapshotKey.current) return;
    lastSnapshotKey.current = k;
    setRecord((r) => ({
      handNumber: r.handNumber,
      snapshots: [...r.snapshots, hand],
    }));
  }, [hand, record.handNumber]);

  return record;
}

/**
 * Stable string key per HandState — counts completed tricks, plays in the
 * current trick, bid count, and pass-selection count. Two snapshots with the
 * same key are functionally identical for replay purposes.
 *
 * Exported so `tests/replay.test.ts` can verify uniqueness invariants against
 * the actual implementation rather than a re-derived copy.
 */
export function snapshotKey(state: HandState): string {
  let plays = 0;
  if (state.phase.kind === 'playing') plays = state.phase.trick.plays.length;
  let bids = 0;
  for (const b of state.bids) if (b !== null) bids++;
  let passes = 0;
  if (state.phase.kind === 'passing') {
    for (const sel of state.phase.pass.selections) if (sel !== null) passes++;
  }
  // Bridge's auction has no per-seat `bids` and no trick, so it would otherwise
  // collapse to a single snapshot — key it on the call count instead.
  let calls = 0;
  if (state.phase.kind === 'auction') calls = state.phase.calls.length;
  return `${state.phase.kind}|${state.completedTricks.length}|${plays}|${bids}|${passes}|${calls}`;
}
