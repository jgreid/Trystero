// Remote-mode view-model helpers.
//
// The existing presentational table (Table, HandFan, BidPicker, PassPicker,
// scoreboards) is server-state-shaped and reused verbatim in remote mode. But
// a few of its inputs aren't carried by the wire protocol — the projected
// PlayerView has no display names, no per-seat strategy ids, and no notion of
// "whose turn relative to me". These pure helpers synthesize those inputs from
// what the wire DOES give us (our seat + the reconstructed HandState), so the
// React layer stays a thin composition and the non-trivial logic is unit-test
// -able without a DOM.

import type { HandState, SeatIndex } from '../../core/types.js';
import { controllerOf } from '../../core/types.js';
import type { SeatNames } from '../../wire/types.js';

export type SeatTupleStr = readonly [string, string, string, string];

/**
 * Display names for the four seats from our perspective: our own seat is
 * "You"; another seat is the name its player gave (`seatNames` on every push,
 * R23) or a neutral "Seat N" label (1-based) when there is none — a bot, an
 * empty seat, an unnamed human. A spectator (seat === null) sees all four by
 * name or label.
 */
export function remoteSeatNames(seat: SeatIndex | null, names: SeatNames | null = null): SeatTupleStr {
  const label = (i: SeatIndex): string => {
    if (i === seat) return 'You';
    const name = names?.[i];
    return name !== null && name !== undefined && name !== '' ? name : `Seat ${i + 1}`;
  };
  return [label(0), label(1), label(2), label(3)];
}

/**
 * Per-seat strategy ids for the Table's `seats` prop. Our seat is 'human' —
 * the TrickArea keys its is-human-turn highlight off `seats[viewerSeat] ===
 * 'human'`. Opponents get a 'remote' sentinel that is deliberately absent
 * from STRATEGY_META, so no bot short-label is drawn: the wire protocol does
 * not say WHICH bot drives a seat. Whether a seat is bot-driven, away or
 * connected is public (`presence` on every push) and is drawn by the seat
 * panel's presence chip instead.
 */
export function remoteSeatStrategies(seat: SeatIndex | null): SeatTupleStr {
  const id = (i: SeatIndex): string => (i === seat ? 'human' : 'remote');
  return [id(0), id(1), id(2), id(3)];
}

/** What, if anything, the seated viewer may do in the current phase. */
export interface RemoteActionState {
  /** Our seat is the one the engine is waiting on, in an actionable phase. */
  readonly isOurTurn: boolean;
  readonly isBidding: boolean;
  readonly isAuction: boolean;
  /** Euchre: our seat is to order up / name / discard now. */
  readonly isTrumpSelection: boolean;
  readonly isPassing: boolean;
  readonly isPlaying: boolean;
}

const NO_ACTION: RemoteActionState = {
  isOurTurn: false,
  isBidding: false,
  isAuction: false,
  isTrumpSelection: false,
  isPassing: false,
  isPlaying: false,
};

/**
 * Resolve which action widget (if any) the viewer can drive right now.
 *
 * Spectators (seat === null) and the pre-deal / scoring phases yield no
 * action. Passing is simultaneous — every seat that hasn't committed is "on
 * the clock" independently — so `isPassing` keys off our own uncommitted
 * selection rather than a single active seat. Bidding and playing key off the
 * engine's single active seat (`bidder` / `currentPlayer`).
 */
export function remoteActionState(
  hand: HandState | null,
  seat: SeatIndex | null,
): RemoteActionState {
  if (hand === null || seat === null) return NO_ACTION;
  const phase = hand.phase;
  switch (phase.kind) {
    case 'bidding': {
      const ours = phase.bidder === seat;
      return { isOurTurn: ours, isBidding: ours, isAuction: false, isTrumpSelection: false, isPassing: false, isPlaying: false };
    }
    case 'auction': {
      const ours = phase.toCall === seat;
      return { isOurTurn: ours, isBidding: false, isAuction: ours, isTrumpSelection: false, isPassing: false, isPlaying: false };
    }
    case 'trumpSelection': {
      const ours = phase.toAct === seat;
      return { isOurTurn: ours, isBidding: false, isAuction: false, isTrumpSelection: ours, isPassing: false, isPlaying: false };
    }
    case 'passing': {
      const ours = phase.pass.selections[seat] === null;
      return { isOurTurn: ours, isBidding: false, isAuction: false, isTrumpSelection: false, isPassing: ours, isPlaying: false };
    }
    case 'playing': {
      const cp = phase.currentPlayer;
      // Bridge: the declarer controls (and plays) the dummy's turn.
      const controller = controllerOf(hand, cp);
      const ours = controller === seat;
      return { isOurTurn: ours, isBidding: false, isAuction: false, isTrumpSelection: false, isPassing: false, isPlaying: ours };
    }
    case 'scoring':
      return NO_ACTION;
  }
}
