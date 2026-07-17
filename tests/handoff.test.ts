// Hot-seat handoff state machine.

import { describe, expect, it } from 'vitest';
import {
  activeHumanSeatOf,
  decideHandoff,
  initialViewerSeat,
  type Seats,
} from '../src/ui/data/handoff.js';
import type { HandState, SeatIndex } from '../src/core/types.js';

const SEATS_1H: Seats = ['human', 'tactician', 'tactician', 'tactician'];
const SEATS_2H: Seats = ['human', 'human', 'tactician', 'tactician'];
const SEATS_4H: Seats = ['human', 'human', 'human', 'human'];
const SEATS_0H: Seats = ['tactician', 'tactician', 'tactician', 'tactician'];

const dummyHand = (phase: HandState['phase']): HandState => ({
  handNumber: 1,
  dealer: 0 as SeatIndex,
  hands: [[], [], [], []],
  bids: [null, null, null, null],
  trump: { suit: null, ineligible: null },
  breakStatus: { broken: false } as HandState['breakStatus'],
  wonCards: [[], [], [], []],
  completedTricks: [],
  phase,
});

const playingPhase = (seat: SeatIndex): HandState['phase'] => ({
  kind: 'playing',
  currentPlayer: seat,
  trick: { leadSuit: null, plays: [] },
  tricksPlayed: 0,
});

const biddingPhase = (bidder: SeatIndex): HandState['phase'] => ({
  kind: 'bidding',
  bidder,
  bids: [null, null, null, null],
  hookForbidden: null,
});

const passingPhase = (sels: readonly [boolean, boolean, boolean, boolean]): HandState['phase'] => ({
  kind: 'passing',
  pass: {
    direction: 'left' as const,
    selections: sels.map((b) => (b ? [] : null)) as HandState['phase'] extends { pass: { selections: infer S } } ? S : never,
  },
});

// ─── activeHumanSeatOf ────────────────────────────────────────────────────

describe('activeHumanSeatOf', () => {
  it('returns the bidder if a human', () => {
    expect(activeHumanSeatOf(dummyHand(biddingPhase(0)), SEATS_1H)).toBe(0);
    expect(activeHumanSeatOf(dummyHand(biddingPhase(1)), SEATS_1H)).toBeNull();
  });

  it('returns the current player if a human (playing phase)', () => {
    expect(activeHumanSeatOf(dummyHand(playingPhase(0)), SEATS_1H)).toBe(0);
    expect(activeHumanSeatOf(dummyHand(playingPhase(2)), SEATS_1H)).toBeNull();
  });

  it('returns the first uncommitted human during passing', () => {
    // Seat 0 + 1 are human; 0 has committed, 1 has not → returns 1.
    expect(
      activeHumanSeatOf(dummyHand(passingPhase([true, false, false, false])), SEATS_2H),
    ).toBe(1);
    // Both committed → null.
    expect(
      activeHumanSeatOf(dummyHand(passingPhase([true, true, false, false])), SEATS_2H),
    ).toBeNull();
  });

  it('returns null during scoring', () => {
    expect(
      activeHumanSeatOf(
        dummyHand({
          kind: 'scoring',
          result: { handScores: [0, 0, 0, 0], breakdown: null },
        } as unknown as HandState['phase']),
        SEATS_1H,
      ),
    ).toBeNull();
  });
});

// ─── initialViewerSeat ────────────────────────────────────────────────────

describe('initialViewerSeat', () => {
  it('pins a lone human to their own seat, wherever it is', () => {
    expect(initialViewerSeat(SEATS_1H)).toBe(0);
    expect(initialViewerSeat(['tactician', 'tactician', 'human', 'tactician'])).toBe(2);
  });

  it('never starts on a bot seat in hot-seat: uses the first human', () => {
    // Regression: seat 0 is a bot, seats 1 & 2 are human. Initializing to 0
    // would render the bot's hand face-up until the first handoff overlay.
    expect(initialViewerSeat(['tactician', 'human', 'human', 'tactician'])).toBe(1);
    // First human already at seat 0 → unchanged.
    expect(initialViewerSeat(SEATS_2H)).toBe(0);
    expect(initialViewerSeat(SEATS_4H)).toBe(0);
  });

  it('keeps seat 0 for all-bot observation (nothing to hide)', () => {
    expect(initialViewerSeat(SEATS_0H)).toBe(0);
  });
});

// ─── decideHandoff ────────────────────────────────────────────────────────

describe('decideHandoff', () => {
  it('does nothing when there is no active human', () => {
    expect(
      decideHandoff({ activeHuman: null, viewer: 0, handoffTarget: null, seats: SEATS_1H }),
    ).toEqual({ viewer: null, handoffTarget: undefined });
  });

  it('does nothing when all seats are bots', () => {
    expect(
      decideHandoff({ activeHuman: 1, viewer: 0, handoffTarget: null, seats: SEATS_0H }),
    ).toEqual({ viewer: null, handoffTarget: undefined });
  });

  it('pins viewer to the only human (single-human case)', () => {
    // human is at seat 0, viewer is at seat 2 — should rotate viewer to 0.
    expect(
      decideHandoff({ activeHuman: 0, viewer: 2, handoffTarget: null, seats: SEATS_1H }),
    ).toEqual({ viewer: 0, handoffTarget: undefined });
  });

  it('does nothing if single human already on the viewer seat', () => {
    expect(
      decideHandoff({ activeHuman: 0, viewer: 0, handoffTarget: null, seats: SEATS_1H }),
    ).toEqual({ viewer: null, handoffTarget: undefined });
  });

  it('pins a lone human at a NON-zero seat even during a bot turn (no card leak)', () => {
    // Regression: with the human seated away from seat 0, a bot turn makes
    // activeHuman null. The single-human pin must still fire (it now runs before
    // the activeHuman===null early return) so the viewer moves off seat 0 — else
    // the human would read seat 0's (a bot's) hand face-up until their own turn.
    const SEATS_1H_AT_2: Seats = ['tactician', 'tactician', 'human', 'tactician'];
    expect(
      decideHandoff({ activeHuman: null, viewer: 0, handoffTarget: null, seats: SEATS_1H_AT_2 }),
    ).toEqual({ viewer: 2, handoffTarget: undefined });
  });

  it('leaves a correctly-pinned lone human untouched during bot turns', () => {
    const SEATS_1H_AT_2: Seats = ['tactician', 'tactician', 'human', 'tactician'];
    expect(
      decideHandoff({ activeHuman: null, viewer: 2, handoffTarget: null, seats: SEATS_1H_AT_2 }),
    ).toEqual({ viewer: null, handoffTarget: undefined });
  });

  it('opens a handoff overlay when active human ≠ viewer (multi-human, no pending)', () => {
    expect(
      decideHandoff({ activeHuman: 1, viewer: 0, handoffTarget: null, seats: SEATS_2H }),
    ).toEqual({ viewer: null, handoffTarget: 1 });
  });

  it('does nothing if a handoff is already pending', () => {
    expect(
      decideHandoff({ activeHuman: 1, viewer: 0, handoffTarget: 1, seats: SEATS_2H }),
    ).toEqual({ viewer: null, handoffTarget: undefined });
  });

  it('does nothing if active human matches viewer (multi-human, in-turn)', () => {
    expect(
      decideHandoff({ activeHuman: 0, viewer: 0, handoffTarget: null, seats: SEATS_2H }),
    ).toEqual({ viewer: null, handoffTarget: undefined });
  });

  it('four-human game: each new active seat triggers a handoff', () => {
    // Start at viewer=0, seat 1 becomes active.
    let d = decideHandoff({ activeHuman: 1, viewer: 0, handoffTarget: null, seats: SEATS_4H });
    expect(d.handoffTarget).toBe(1);
    // User dismisses handoff: viewer ← 1, handoffTarget ← null.
    // Now seat 2 becomes active.
    d = decideHandoff({ activeHuman: 2, viewer: 1, handoffTarget: null, seats: SEATS_4H });
    expect(d.handoffTarget).toBe(2);
    // Seat 3 active, but viewer hasn't moved — handoff to 3 opens.
    d = decideHandoff({ activeHuman: 3, viewer: 2, handoffTarget: null, seats: SEATS_4H });
    expect(d.handoffTarget).toBe(3);
  });
});
