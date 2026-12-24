// Compass-position mapping for seats.
//
// Trystero's canonical orientation: seat 0 is South (the human), seat 1 is West
// (left), seat 2 is North (across), seat 3 is East (right). The dealer rotates
// left each hand; the seat→compass mapping is fixed.

import type { SeatIndex } from '../../core/types.js';

export type SeatPosition = 'south' | 'west' | 'north' | 'east' | 'northwest' | 'northeast';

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
export const seatPositionOf = (seat: SeatIndex, viewer: SeatIndex = 0, players: 3 | 4 | 5 | 6 = 4): SeatPosition => {
  if (players === 3) {
    // Three-player table (Ninety-Nine): the viewer at south, the next seat in
    // turn on the left, the one after on the right; north is the empty chair
    // (seat 3), so play still runs clockwise round the felt.
    if (seat === 3 || viewer === 3) return 'north';
    return THREE_POSITION[(seat - viewer + 3) % 3]!;
  }
  if (players > 4) return WIDE_POSITION[players]![(seat - viewer + players) % players]!;
  const offset = ((seat - viewer + 4) % 4) as 0 | 1 | 2 | 3;
  return SEAT_POSITION[offset];
};

/** Five and six round the table, clockwise from the viewer: the far side seats two or three. */
const WIDE_POSITION: Readonly<Record<number, readonly SeatPosition[]>> = {
  5: ['south', 'west', 'northwest', 'northeast', 'east'],
  6: ['south', 'west', 'northwest', 'north', 'northeast', 'east'],
};

/**
 * The other seats round the table from the viewer, by where they sit: the
 * next in turn on the left, the last on the right, the rest along the far side.
 */
export function seatsAround(viewer: SeatIndex, players: 3 | 4 | 5 | 6): { readonly west: SeatIndex; readonly east: SeatIndex; readonly far: readonly SeatIndex[] } {
  const others = Array.from({ length: players - 1 }, (_, k) => ((viewer + 1 + k) % players) as SeatIndex);
  return { west: others[0]!, east: others[others.length - 1]!, far: others.slice(1, -1) };
}

const THREE_POSITION: readonly SeatPosition[] = ['south', 'west', 'east'];

/**
 * The receiver-seat for a given passer-seat and direction. Mirrors the engine's
 * internal `receiver()` in `applyMove` so UI hints (arrows, "passes to East")
 * stay consistent with what the engine actually does.
 */
export function passReceiver(
  passer: SeatIndex,
  direction: 'left' | 'right' | 'across' | 'none' | 'discard' | 'hide',
  players: 3 | 4 | 5 | 6 = 4,
): SeatIndex {
  switch (direction) {
    // A three-player table (Black Maria) passes round its three seats: the
    // empty fourth chair is stepped over, as the engine does.
    case 'left':
      return ((passer + 1) % players) as SeatIndex;
    case 'right':
      return ((passer + players - 1) % players) as SeatIndex;
    case 'across':
      return ((passer + (players === 6 ? 3 : 2)) % (players === 6 ? 6 : 4)) as SeatIndex;
    case 'none':
    case 'hide':
    case 'discard':
      return passer;
  }
}
