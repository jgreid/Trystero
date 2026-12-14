// Hot-seat handoff state machine.
//
// Extracted from `App.tsx` so it can be unit-tested without rendering React.
// The component reads (hand, settings, viewerSeat, handoffTarget) state and
// derives:
//   - activeHumanSeat: which seat (if any) is currently waiting on a human
//   - decideHandoff: where should `viewer` and `handoffTarget` move to next
//
// Both are pure. The component owns the React state; this module owns the
// decision.

import type { HandState, SeatIndex } from '../../core/types.js';
import { controllerOf } from '../../core/types.js';
import type { SeatStrategyId } from './persistence.js';

export type Seats = readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];

/**
 * Which seat needs human input right now? Null if no human is on deck
 * (bot turn, scoring screen, match over).
 */
export function activeHumanSeatOf(hand: HandState, seats: Seats): SeatIndex | null {
  if (hand.phase.kind === 'bidding') {
    const s = hand.phase.bidder;
    return seats[s] === 'human' ? s : null;
  }
  if (hand.phase.kind === 'auction') {
    const s = hand.phase.toCall;
    return seats[s] === 'human' ? s : null;
  }
  if (hand.phase.kind === 'trumpSelection' || hand.phase.kind === 'briefing') {
    const s = hand.phase.toAct;
    return seats[s] === 'human' ? s : null;
  }
  if (hand.phase.kind === 'playing') {
    const cp = hand.phase.currentPlayer;
    // Bridge: the declarer controls (and plays) the dummy's turn, so the human
    // on the clock is the declarer, not the dummy seat.
    const controller = controllerOf(hand, cp);
    return seats[controller] === 'human' ? controller : null;
  }
  if (hand.phase.kind === 'passing') {
    for (const i of hand.hands.keys() as IterableIterator<SeatIndex>) {
      if (seats[i] === 'human' && hand.phase.pass.selections[i] === null) {
        return i;
      }
    }
    return null;
  }
  return null;
}

/**
 * The seat the table should render from at mount, before the handoff state
 * machine has run. Must never be a bot seat — that seat's hand renders face-up
 * in the HandFan and the table draws from its perspective. Returns the first
 * human seat, or seat 0 when every seat is a bot (observation mode has nothing
 * to hide). In hot-seat (2+ humans) the handoff state machine takes over from
 * this seat and rotates to the active human.
 */
export function initialViewerSeat(seats: Seats): SeatIndex {
  const firstHuman = seats.findIndex((s) => s === 'human');
  return firstHuman === -1 ? 0 : (firstHuman as SeatIndex);
}

export interface HandoffInput {
  readonly activeHuman: SeatIndex | null;
  readonly viewer: SeatIndex;
  readonly handoffTarget: SeatIndex | null;
  readonly seats: Seats;
}

export interface HandoffDecision {
  /** Next viewer seat (null = keep current). */
  readonly viewer: SeatIndex | null;
  /** Next handoff target (null = no handoff needed; undefined = unchanged). */
  readonly handoffTarget: SeatIndex | null | undefined;
}

/**
 * Decide what `viewer` and `handoffTarget` should become given the current
 * active human and seat layout.
 *
 * Rules:
 *   - No active human → no change.
 *   - 0 humans → no change.
 *   - 1 human → viewer pins to that seat (no handoff overlay; the device is
 *     already pointed at the right player).
 *   - 2+ humans, active human is the current viewer → no change.
 *   - 2+ humans, active human is NOT the current viewer, no pending handoff
 *     → open a handoff overlay for the active human.
 *   - 2+ humans, handoff already pending → no change (the user must dismiss
 *     the overlay first).
 */
export function decideHandoff(input: HandoffInput): HandoffDecision {
  const { activeHuman, viewer, handoffTarget, seats } = input;
  const humanCount = seats.filter((s) => s === 'human').length;
  // Single human: always view from THEIR seat, even during bot turns. This must
  // run BEFORE the `activeHuman === null` early return below — that return fires
  // on every bot turn, and without pinning first, a lone human seated anywhere
  // but seat 0 (a fully supported config: BotsTab lets any seat be human) keeps
  // viewing seat 0 (a bot opponent) with its cards face-up until their own first
  // turn. There is no HandoffOverlay in single-human mode to hide it.
  if (humanCount === 1) {
    const onlyHuman = seats.findIndex((s) => s === 'human') as SeatIndex | -1;
    if (onlyHuman !== -1 && onlyHuman !== viewer) {
      return { viewer: onlyHuman, handoffTarget: undefined };
    }
    return { viewer: null, handoffTarget: undefined };
  }
  if (activeHuman === null) {
    return { viewer: null, handoffTarget: undefined };
  }
  if (humanCount === 0) {
    return { viewer: null, handoffTarget: undefined };
  }
  // 2+ humans
  if (activeHuman === viewer) {
    return { viewer: null, handoffTarget: undefined };
  }
  if (handoffTarget === null) {
    return { viewer: null, handoffTarget: activeHuman };
  }
  return { viewer: null, handoffTarget: undefined };
}

/**
 * True when the table has at least one human seat and every human seat is out
 * of play (an elimination game such as Knockout Whist marks a knocked-out seat
 * in `hand.seatsInPlay`). Such a player has nothing left to decide, so the UI
 * offers to play the rest of the match out at once.
 */
export function humansAllOut(hand: HandState, seats: Seats): boolean {
  const inPlay = hand.seatsInPlay;
  if (inPlay === undefined) return false;
  let humans = 0;
  for (const s of seats.keys() as IterableIterator<SeatIndex>) {
    if (seats[s] !== 'human') continue;
    humans++;
    if (inPlay[s]) return false;
  }
  return humans > 0;
}
