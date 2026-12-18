// Replay recorder. Subscribes to a hand's state stream and accumulates one
// snapshot per (handNumber, completedTricks.length, trick.plays.length)
// transition. The snapshot stack resets when a NEW deal begins — either the
// hand number bumps, or a redeal lands on the SAME hand number (Restart during
// hand 1, or switching games at hand 1), detected by the deal's progress going
// backwards (see progressOrdinal).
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
  const lastOrdinal = useRef<number>(progressOrdinal(hand));

  useEffect(() => {
    const k = snapshotKey(hand);
    const ord = progressOrdinal(hand);
    const resetTo = (): void => {
      setRecord({ handNumber: hand.handNumber, snapshots: [hand] });
      lastSnapshotKey.current = k;
      lastOrdinal.current = ord;
    };

    if (hand.handNumber !== record.handNumber) {
      // New hand started — reset.
      resetTo();
      return;
    }
    // Same state re-emitted (initial mount, or an inert re-render): dedupe. This
    // runs before the redeal check so mount doesn't spuriously reset.
    if (k === lastSnapshotKey.current) return;
    if (ord <= lastOrdinal.current) {
      // Same hand number, but the deal's progress did not advance — a fresh deal
      // was spliced onto this hand number (Restart during hand 1, or switching
      // games at hand 1). Every in-hand step strictly advances the ordinal, so a
      // non-advance can only be a redeal. Reset instead of appending a
      // rule-impossible mixed sequence.
      resetTo();
      return;
    }
    lastSnapshotKey.current = k;
    lastOrdinal.current = ord;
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
  // Euchre's trump selection likewise: key it on how far the calling has gone.
  if (state.phase.kind === 'trumpSelection') calls = trumpSelectionProgress(state.phase);
  return `${state.phase.kind}|${state.completedTricks.length}|${plays}|${bids}|${passes}|${calls}`;
}

/**
 * A monotonic measure of how far a SINGLE deal has progressed. It strictly
 * increases with every game-relevant step of one deal (each bid/call/pass, each
 * card, each completed trick, and the final transition to scoring) and resets
 * low when a fresh deal begins. The recorder uses "the ordinal did not advance"
 * as the signal for a redeal onto the same hand number.
 *
 * Phase rank dominates (pre-play < playing < scoring) so a fresh deal — which
 * restarts at the pre-play phase, or at playing with zero completed tricks — is
 * always ordered before the tail of the deal that preceded it.
 *
 * Exported so `tests/replay.test.ts` can assert the monotonicity invariant
 * against the real implementation.
 */
/** Calls made so far in Euchre's trump selection: round-1 passes, then +4 for round 2, +1 per pass, +1 once made, +1 awaiting the discard. */
function trumpSelectionProgress(phase: Extract<HandState['phase'], { kind: 'trumpSelection' }>): number {
  const roundBase = phase.round === 2 ? 4 : 0;
  return roundBase + phase.passes.length + (phase.maker !== null ? 1 : 0) + (phase.awaitingDiscard ? 1 : 0);
}

export function progressOrdinal(state: HandState): number {
  const PHASE = 1_000_000;
  switch (state.phase.kind) {
    case 'bidding': {
      let committed = 0;
      for (const b of state.bids) if (b !== null) committed++;
      return committed;
    }
    case 'auction':
      return state.phase.calls.length;
    case 'trumpSelection':
      return trumpSelectionProgress(state.phase);
    case 'passing': {
      let committed = 0;
      for (const sel of state.phase.pass.selections) if (sel !== null) committed++;
      return committed;
    }
    case 'briefing':
      return (state.coop?.tasks.filter((t) => t.owner !== null).length ?? 0) + (state.phase.step === 'signal' ? 100 - state.phase.left : 0);
    case 'playing':
      // A challenge of a sealed bid is a step too: it comes before the lead it was made at.
      return PHASE + state.completedTricks.length * 100 + state.phase.trick.plays.length + (state.challenges?.length ?? 0);
    case 'scoring':
      return 2 * PHASE + state.completedTricks.length * 100;
  }
}
