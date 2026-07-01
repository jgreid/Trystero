// Move validation as a Result type.
//
// The engine's `applyMove` throws InvalidMoveError on invalid input — fine
// for in-process callers, awkward across a network. `validateMove` returns
// either the resulting HandState (apply succeeded) or a structured wire
// error code + message. The server uses this to reply with `ServerError`
// instead of crashing the session.

import type { GameDef, HandState, Move } from '../core/types.js';
import { InvalidMoveError } from '../core/types.js';
import { applyMove } from '../core/engine.js';
import type { WireErrorCode } from './types.js';

export type ValidateResult =
  | { readonly ok: true; readonly state: HandState }
  | { readonly ok: false; readonly code: WireErrorCode; readonly message: string };

export function validateMove(def: GameDef, state: HandState, move: Move): ValidateResult {
  try {
    const next = applyMove(def, state, move);
    return { ok: true, state: next };
  } catch (err: unknown) {
    if (err instanceof InvalidMoveError) {
      return { ok: false, code: classify(err.message), message: err.message };
    }
    // Re-throw anything that's not a validation error — those are real bugs,
    // not protocol-level rejections.
    throw err;
  }
}

function classify(message: string): WireErrorCode {
  if (/out of turn/i.test(message)) return 'not-your-turn';
  // "<kind>: phase is X, not <bidding|auction|passing|playing>" — the action
  // doesn't match the current phase. Classified uniformly for all four move
  // kinds (previously bid/pass/play → not-your-turn but call → illegal-move).
  if (/phase is .+, not (bidding|auction|passing|playing)/i.test(message)) return 'not-your-turn';
  return 'illegal-move';
}
