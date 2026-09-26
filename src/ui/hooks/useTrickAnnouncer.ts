// What the screen reader hears as the hand moves on: a trick's winner, and
// each change of phase. Both apps render the result into <LiveAnnouncer>
// (E10: the effect was written out in each).

import { useEffect, useRef, useState } from 'react';
import type { HandState } from '../../core/types.js';

export interface Announcement {
  readonly text: string;
  /** Bumped on every announcement, so a repeat (one seat winning twice) re-announces. */
  readonly seq: number;
}

const PHASE_LINES: Partial<Record<HandState['phase']['kind'], string>> = {
  bidding: 'Bidding phase.',
  auction: 'Auction phase.',
  passing: 'Passing phase.',
  scoring: 'Hand complete.',
};

export function useTrickAnnouncer(hand: HandState, playerNames: readonly [string, string, string, string]): Announcement {
  // Start from the current trick count, so a revived mid-hand snapshot does
  // not announce a trick won long ago.
  const lastTrick = useRef(hand.completedTricks.length);
  const lastPhase = useRef(hand.phase.kind);
  const [announcement, setAnnouncement] = useState<Announcement>({ text: '', seq: 0 });
  useEffect(() => {
    const say = (text: string): void => setAnnouncement((a) => ({ text, seq: a.seq + 1 }));
    const count = hand.completedTricks.length;
    if (count > lastTrick.current) {
      lastTrick.current = count;
      const winner = hand.completedTricks.at(-1)?.winner;
      if (winner !== undefined) say(`${playerNames[winner]} wins the trick.`);
    } else if (count < lastTrick.current) {
      // A new hand restarts the count; the mark is monotonic within a hand only.
      lastTrick.current = count;
    }
    if (hand.phase.kind !== lastPhase.current) {
      lastPhase.current = hand.phase.kind;
      const line = PHASE_LINES[hand.phase.kind];
      if (line !== undefined) say(line);
    }
  }, [hand, playerNames]);
  return announcement;
}
