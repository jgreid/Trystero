// Compass-position mapping for seats.
//
// Trystero's canonical orientation: seat 0 is South (the human), seat 1 is West
// (left), seat 2 is North (across), seat 3 is East (right). The dealer rotates
// left each hand; the seat→compass mapping is fixed.

import type { SeatIndex } from '../../core/types.js';

export type SeatPosition = 'south' | 'west' | 'north' | 'east';

export const SEAT_POSITION: readonly [SeatPosition, SeatPosition, SeatPosition, SeatPosition] = [
  'south',
  'west',
  'north',
  'east',
];

export const seatPositionOf = (seat: SeatIndex): SeatPosition => SEAT_POSITION[seat];

/**
 * The receiver-seat for a given passer-seat and direction. Mirrors the engine's
 * internal `receiver()` in `applyMove` so UI hints (arrows, "passes to East")
 * stay consistent with what the engine actually does.
 */
export function passReceiver(
  passer: SeatIndex,
  direction: 'left' | 'right' | 'across' | 'none',
): SeatIndex {
  switch (direction) {
    case 'left':
      return ((passer + 1) % 4) as SeatIndex;
    case 'right':
      return ((passer + 3) % 4) as SeatIndex;
    case 'across':
      return ((passer + 2) % 4) as SeatIndex;
    case 'none':
      return passer;
  }
}
