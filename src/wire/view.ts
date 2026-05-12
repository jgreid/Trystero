// Projection: server's authoritative HandState → per-seat PlayerView.
//
// What's hidden from each client:
//   - Other seats' hand contents (replaced by counts via `handSizes`).
//   - During `passing`: the specific cards another seat has selected
//     (replaced by 'awaiting' / 'committed' markers).
//
// What's public (unchanged from server state):
//   - This player's own hand.
//   - completedTricks, current trick plays.
//   - Trump, breakStatus, bids, phase kind.
//   - Per-seat won-card piles (everyone can count what's been won).

import type {
  HandPhase,
  HandState,
  MatchState,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import { mapSeats } from '../core/types.js';
import type {
  MatchView,
  PassSelectionView,
  PlayerView,
  ProjectedPhase,
} from './types.js';

/** Build a PlayerView from a full server-side HandState for `seat`. */
export function projectHandFor(state: HandState, seat: SeatIndex): PlayerView {
  return {
    handNumber: state.handNumber,
    dealer: state.dealer,
    seat,
    hand: state.hands[seat],
    handSizes: mapSeats(state.hands, (h) => h.length),
    wonCards: state.wonCards,
    trump: state.trump,
    breakStatus: state.breakStatus,
    completedTricks: state.completedTricks,
    bids: state.bids,
    phase: projectPhaseFor(state.phase, seat),
  };
}

/** Build the public Match view (every seat sees this the same way). */
export function projectMatch(match: MatchState): MatchView {
  return {
    defId: match.defId,
    targetScore: match.targetScore,
    cumulativeScores: match.cumulativeScores,
    handNumber: match.handNumber,
    dealer: match.dealer,
    winners: match.winners,
  };
}

// ─── Phase projection ───────────────────────────────────────────────────────

function projectPhaseFor(phase: HandPhase, seat: SeatIndex): ProjectedPhase {
  switch (phase.kind) {
    case 'bidding':
      return phase;
    case 'playing':
      return phase;
    case 'scoring':
      return phase;
    case 'passing': {
      const sel = phase.pass.selections;
      const projected: SeatTuple<PassSelectionView> = [
        passSelectionFor(seat, 0 as SeatIndex, sel[0]),
        passSelectionFor(seat, 1 as SeatIndex, sel[1]),
        passSelectionFor(seat, 2 as SeatIndex, sel[2]),
        passSelectionFor(seat, 3 as SeatIndex, sel[3]),
      ];
      return {
        kind: 'passing',
        direction: phase.pass.direction,
        selections: projected,
      };
    }
  }
}

function passSelectionFor(
  viewer: SeatIndex,
  target: SeatIndex,
  sel: readonly import('../core/types.js').Card[] | null,
): PassSelectionView {
  if (viewer === target) {
    return sel === null ? { state: 'awaiting' } : { state: 'visible', cards: sel };
  }
  return sel === null ? { state: 'awaiting' } : { state: 'committed' };
}
