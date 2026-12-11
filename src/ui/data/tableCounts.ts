// Per-seat tallies every table view derives from a HandState (E10: these
// were copied into App, RemoteApp, ReplayViewer and TricksBoard).

import type { HandState, SeatIndex } from '../../core/types.js';
import { passReceiver } from './seatPosition.js';

export type SeatTupleNum = readonly [number, number, number, number];

/** Tricks won per seat, tallied from completed tricks. */
export function tricksWonBySeat(hand: HandState): SeatTupleNum {
  const c = hand.hands.map(() => 0);
  for (const t of hand.completedTricks) c[t.winner] = (c[t.winner] ?? 0) + 1;
  return c as unknown as SeatTupleNum;
}

/** Card counts per seat (public information, present even for hidden hands). */
export function handCountsBySeat(hand: HandState): SeatTupleNum {
  return hand.hands.map((h) => h.length) as unknown as SeatTupleNum;
}

/** Who `viewer`'s pass goes to this hand, by name; '—' outside a pass. */
export function passReceiverName(
  state: HandState,
  names: readonly [string, string, string, string],
  viewer: SeatIndex,
): string {
  if (state.phase.kind !== 'passing') return '—';
  // Seat 3 dealt out of the hand is the empty chair of a three-player table.
  const players = state.hands.length > 4 ? (state.hands.length as 5 | 6) : state.seatsInPlay?.[3] === false ? 3 : 4;
  return names[passReceiver(viewer, state.phase.pass.direction, players)];
}
