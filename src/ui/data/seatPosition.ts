// Compass-position mapping for seats.
//
// Trystero's canonical orientation: seat 0 is South (the human), seat 1 is West
// (left), seat 2 is North (across), seat 3 is East (right). The dealer rotates
// left each hand; the seat→compass mapping is fixed.

import type { SeatIndex } from '../../core/types.js';

export type SeatPosition = 'south' | 'west' | 'north' | 'east';

const SEAT_POSITION: readonly [SeatPosition, SeatPosition, SeatPosition, SeatPosition] = [
  'south',
  'west',
  'north',
  'east',
];

/**
 * Position of a seat from the viewer's perspective. With viewer === 0 (the
 * default), seat 0 = south; with viewer === 2, seat 2 = south (rotated for
 * pass-and-play hot-seat).
 */
export const seatPositionOf = (seat: SeatIndex, viewer: SeatIndex = 0, players: 3 | 4 = 4): SeatPosition => {
  if (players === 3) {
    // Three-player table (Ninety-Nine): the viewer at south, the next seat in
    // turn on the left, the one after on the right; north is the empty chair
    // (seat 3), so play still runs clockwise round the felt.
    if (seat === 3 || viewer === 3) return 'north';
    return THREE_POSITION[(seat - viewer + 3) % 3]!;
  }
  const offset = ((seat - viewer + 4) % 4) as 0 | 1 | 2 | 3;
  return SEAT_POSITION[offset];
};

const THREE_POSITION: readonly SeatPosition[] = ['south', 'west', 'east'];

/**
 * The receiver-seat for a given passer-seat and direction. Mirrors the engine's
 * internal `receiver()` in `applyMove` so UI hints (arrows, "passes to East")
 * stay consistent with what the engine actually does.
 */
export function passReceiver(
  passer: SeatIndex,
  direction: 'left' | 'right' | 'across' | 'none' | 'discard',
  players: 3 | 4 = 4,
): SeatIndex {
  switch (direction) {
    // A three-player table (Black Maria) passes round its three seats: the
    // empty fourth chair is stepped over, as the engine does.
    case 'left':
      return ((passer + 1) % players) as SeatIndex;
    case 'right':
      return ((passer + players - 1) % players) as SeatIndex;
    case 'across':
      return ((passer + 2) % 4) as SeatIndex;
    case 'none':
    case 'discard':
      return passer;
  }
}
