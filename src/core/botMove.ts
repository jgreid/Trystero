// Bot-move safety net for the real match drivers.
//
// A bot policy produces a candidate Move. Nothing in the engine forces that
// move to be legal — `applyMove` throws `InvalidMoveError` on an illegal one.
// The two REAL drivers (the local `useMatch` hook and the wire `LocalClient`)
// used to react to that throw by doing nothing: `useMatch` caught it and left
// the state unchanged, `LocalClient` sent it and ignored the server's `error`.
// Either way the seat never advances and the whole match wedges — silently.
//
// This module is that missing safety net: re-validate a bot's candidate and, if
// it doesn't apply, substitute a GUARANTEED-legal fallback so play continues.
//
// Why re-validating against a reconstructed PlayerView (LocalClient's case) is
// exact: a seat's OWN move is never legal-or-not because of an opponent's hidden
// cards — legality reads only that seat's hand, the current trick, and public
// state, all of which the reconstruction preserves verbatim for the acting seat.
// So `applyMove` here can only reject a genuinely illegal move; it never
// false-positives on the projection's placeholder opponent hands.
//
// No shipped bot currently emits an illegal move (every bid path is hook-safe,
// every card path filters to `def.legalMoves`), so in practice this never fires.
// It exists so a future or third-party bot with a bug degrades to legal play
// instead of freezing the table.

import type { GameDef, HandState, Move, SeatIndex } from './types.js';
import { fallbackBid } from './types.js';
import { applyMove } from './engine.js';

/**
 * A guaranteed-legal move for whatever phase `state` is in, for `seat`:
 *   - bidding:  the shared hook-aware fallback bid (0, or 1 when 0 is forbidden)
 *   - auction:  a pass (always a legal call)
 *   - passing:  the first `passSize` cards of the seat's hand (owned, right count)
 *   - playing:  the first card `def.legalMoves` allows (legal by construction)
 *   - scoring:  null (no move is expected)
 *
 * Returns null only when no move can exist (scoring, or an empty legal set —
 * which the engine never produces for a seat on turn).
 */
export function fallbackMove(def: GameDef, state: HandState, seat: SeatIndex): Move | null {
  switch (state.phase.kind) {
    case 'bidding':
      return { kind: 'bid', seat, bid: fallbackBid(state.phase.hookForbidden) };
    case 'auction':
      return { kind: 'call', seat, call: { kind: 'pass' } };
    case 'passing': {
      const size = def.passing?.passSize ?? 0;
      const cards = (state.hands[seat] ?? []).slice(0, size);
      return { kind: 'passSelect', seat, cards };
    }
    case 'playing': {
      const legal = def.legalMoves(state, seat);
      const card = legal[0] ?? state.hands[seat]?.[0];
      return card ? { kind: 'play', seat, card } : null;
    }
    case 'scoring':
      return null;
  }
}

/** What happened to a candidate bot move — reported to the optional `onIllegal` sink. */
export type IllegalMoveReport = (candidate: Move, fallback: Move | null, err: unknown) => void;

/**
 * Return the candidate move if it applies cleanly, otherwise a guaranteed-legal
 * fallback (or null if none exists). For drivers that submit a move elsewhere
 * (e.g. `LocalClient` sends it over the wire) rather than applying it locally.
 */
export function legalizeBotMove(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  candidate: Move,
  onIllegal?: IllegalMoveReport,
): Move | null {
  try {
    applyMove(def, state, candidate);
    return candidate;
  } catch (err) {
    const fb = fallbackMove(def, state, seat);
    onIllegal?.(candidate, fb, err);
    return fb;
  }
}

/**
 * Apply a bot's candidate move, substituting a legal fallback if it's illegal.
 * Returns the move actually applied and the resulting state, or null if neither
 * the candidate nor a fallback could be applied (e.g. a terminal phase). For the
 * local driver, which applies moves itself. `onIllegal` fires only when the
 * candidate is rejected, so callers can warn without spamming the happy path.
 */
export function applyBotMoveWithFallback(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  candidate: Move,
  onIllegal?: IllegalMoveReport,
): { move: Move; next: HandState } | null {
  try {
    return { move: candidate, next: applyMove(def, state, candidate) };
  } catch (err) {
    const fb = fallbackMove(def, state, seat);
    onIllegal?.(candidate, fb, err);
    if (!fb) return null;
    try {
      return { move: fb, next: applyMove(def, state, fb) };
    } catch {
      return null;
    }
  }
}
