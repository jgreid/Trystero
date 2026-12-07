// Per-seat tallies every table view derives from a HandState (E10: these
// were copied into App, RemoteApp, ReplayViewer and TricksBoard).

import type { HandState, SeatIndex } from '../../core/types.js';
import { passReceiver } from './seatPosition.js';

export type SeatTupleNum = readonly [number, number, number, number];

/** Tricks won per seat, tallied from completed tricks. */
export function tricksWonBySeat(hand: HandState): SeatTupleNum {
  const c: [number, number, number, number] = [0, 0, 0, 0];
  for (const t of hand.completedTricks) c[t.winner]++;
  return c;
}

/** Card counts per seat (public information, present even for hidden hands). */
export function handCountsBySeat(hand: HandState): SeatTupleNum {
  return [hand.hands[0].length, hand.hands[1].length, hand.hands[2].length, hand.hands[3].length];
}

/** Who `viewer`'s pass goes to this hand, by name; '—' outside a pass. */
export function passReceiverName(
  state: HandState,
  names: readonly [string, string, string, string],
  viewer: SeatIndex,
): string {
  if (state.phase.kind !== 'passing') return '—';
  // Seat 3 dealt out of the hand is the empty chair of a three-player table.
  const players = state.seatsInPlay?.[3] === false ? 3 : 4;
  return names[passReceiver(viewer, state.phase.pass.direction, players)];
}
