// What the table says in sound (4.9, the sound set): which sounds a change of
// the hand calls for. Pure, so it can be tested without a speaker; the sounds
// themselves are made in `sounds.ts`, fetched only when sound is on (Settings
// → Visual; off by default).
//
// A sound is here because it tells the player something they would otherwise
// have to look for, never for decoration:
//   card   — a card has landed (someone has played; the table has moved on)
//   ours   — a trick is finished and it is yours, or your side's
//   theirs — a trick is finished and it went against you
//   turn   — the turn has come to you
// One change makes at most one of card / ours / theirs, then `turn` when the
// change leaves the turn with the player (a trick you won ends with both: the
// rise, then the tick, so "yours, and you lead" is two things heard in order).

import type { HandState, SeatIndex } from '../../core/types.js';

export type TableSound = 'card' | 'ours' | 'theirs' | 'turn';

const cardsDown = (h: HandState): number =>
  h.completedTricks.reduce((n, t) => n + t.plays.length, 0) + (h.phase.kind === 'playing' ? h.phase.trick.plays.length : 0);

export interface SoundView {
  readonly viewerSeat: SeatIndex;
  /** The seat whose move it is now; null when it is nobody's. */
  readonly activeSeat: SeatIndex | null;
  readonly partnerships?: readonly (readonly SeatIndex[])[] | undefined;
  /** One side at the table (The Muted Horn): a trick is nobody's gain, so it has no sound of its own. */
  readonly coop?: boolean;
}

/** The sounds, in order, for the table going from `prev` to `next`. `prev` is null when the table is first shown. */
export function tableSounds(prev: HandState | null, next: HandState, view: SoundView): readonly TableSound[] {
  const out: TableSound[] = [];
  // A take-back or a new deal is not a card landing: only a count that grew within one hand.
  if (prev !== null && prev.handNumber === next.handNumber && cardsDown(next) > cardsDown(prev)) {
    const done = next.completedTricks.length > prev.completedTricks.length ? next.completedTricks[next.completedTricks.length - 1] : undefined;
    if (done === undefined || view.coop === true) out.push('card');
    else {
      const side = view.partnerships?.find((p) => p.includes(view.viewerSeat)) ?? [view.viewerSeat];
      out.push(side.includes(done.winner) ? 'ours' : 'theirs');
    }
  }
  if (view.activeSeat === view.viewerSeat && prev !== next) out.push('turn');
  return out;
}
