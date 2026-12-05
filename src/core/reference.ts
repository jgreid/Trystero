// The other table (GameDef.referenceTable): a freshly dealt hand is also
// played out by bots under the def's raw-scoring sibling, and the result is
// stamped on the hand as `reference` for the def's scoring to compare against
// (Bridge teams IMPs). The engine never plays it: whoever dealt the hand
// (useMatch, InProcessServer, the sim runner) supplies the move chooser, so
// the other table plays with that driver's own bots and RNG.
//
// The reference is SERVER-ONLY and never projected (src/wire/view.ts builds
// views field by field): it says who made what, which tells a player how the
// cards lie. Clients see it only through the scored hand's breakdown.

import type { GameDef, HandState, Move, ReferenceResult, ReferenceTableResult } from './types.js';
import { applyMove } from './engine.js';

/** Chooses the next move at the other table (`refDef` is the def it plays under). */
export type ReferenceChooser = (refDef: GameDef, state: HandState) => Move;
export type AsyncReferenceChooser = (refDef: GameDef, state: HandState) => Move | Promise<Move>;

/** More moves than any hand needs (Bridge: 4 × 13 cards + a long auction). */
const MOVE_CAP = 2_000;

function resultOf(def: GameDef, scored: HandState): ReferenceTableResult {
  if (scored.phase.kind !== 'scoring') throw new Error('referenceTable: the other table did not finish');
  const ref = def.referenceTable!;
  return {
    handScores: scored.phase.result.handScores,
    label: ref.describe(scored),
    ...(scored.auctionRecord ? { auction: scored.auctionRecord } : {}),
  };
}

/** Start the other table from the dealt hand: same cards, same dealer, no reference of its own. */
function startOf(dealt: HandState): HandState {
  const { reference: _ignored, ...rest } = dealt;
  return rest;
}

/** The other table's result for `dealt`, played synchronously with `choose`. */
export function playReferenceTable(def: GameDef, dealt: HandState, choose: ReferenceChooser): ReferenceResult {
  const ref = def.referenceTable;
  if (!ref) throw new Error(`playReferenceTable: ${def.id} has no referenceTable`);
  let state = startOf(dealt);
  for (let n = 0; state.phase.kind !== 'scoring'; n++) {
    if (n >= MOVE_CAP) throw new Error('playReferenceTable: the other table did not finish');
    state = applyMove(ref.def, state, choose(ref.def, state));
  }
  return resultOf(def, state);
}

/** As `playReferenceTable`, for a chooser that answers asynchronously (a bot worker). */
export async function playReferenceTableAsync(
  def: GameDef,
  dealt: HandState,
  choose: AsyncReferenceChooser,
): Promise<ReferenceResult> {
  const ref = def.referenceTable;
  if (!ref) throw new Error(`playReferenceTableAsync: ${def.id} has no referenceTable`);
  let state = startOf(dealt);
  for (let n = 0; state.phase.kind !== 'scoring'; n++) {
    if (n >= MOVE_CAP) throw new Error('playReferenceTableAsync: the other table did not finish');
    state = applyMove(ref.def, state, await choose(ref.def, state));
  }
  return resultOf(def, state);
}

/** How many tables a def's field has (`referenceTable.fieldSize`, at least 1). */
export function fieldSizeOf(def: GameDef): number {
  return Math.max(1, Math.floor(def.referenceTable?.fieldSize ?? 1));
}

/**
 * Play the field: `size` other tables, table `k` with `chooserFor(k)`, and
 * gather them into one result (the first table at the top level, every table
 * in `field`). A field of one is exactly `playReferenceTable`, no `field`.
 */
export function playReferenceField(
  def: GameDef,
  dealt: HandState,
  size: number,
  chooserFor: (table: number) => ReferenceChooser,
): ReferenceResult {
  const tables: ReferenceTableResult[] = [];
  for (let k = 0; k < Math.max(1, size); k++) tables.push(playReferenceTable(def, dealt, chooserFor(k)));
  return fieldResult(tables);
}

/** One result from the tables played, the first at the top level. */
export function fieldResult(tables: readonly ReferenceTableResult[]): ReferenceResult {
  const head = tables[0];
  if (head === undefined) throw new Error('fieldResult: no tables');
  return tables.length === 1 ? head : { ...head, field: tables };
}

/**
 * The seed for table `k` of the field: table 0 is `referenceSeed` itself (so
 * a one-table def and the head of a field play exactly as before), the others
 * step away from it by a large odd constant.
 */
export function fieldSeed(dealt: HandState, table: number): number {
  return (referenceSeed(dealt) + Math.imul(table, 0x9e3779b1)) >>> 0;
}

/** `dealt` with the other table's result stamped on it; unchanged for a def without one. */
export function attachReferenceTable(def: GameDef, dealt: HandState, choose: ReferenceChooser): HandState {
  if (!def.referenceTable) return dealt;
  return { ...dealt, reference: playReferenceTable(def, dealt, choose) };
}

/**
 * A seed for the other table's bots, from the deal itself (FNV-1a over the
 * dealt cards and the dealer), so every driver plays the same deal's other
 * table with the same random choices and none consumes its own RNG for it.
 */
export function referenceSeed(dealt: HandState): number {
  let h = 0x811c9dc5;
  const mix = (s: string): void => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  mix(`d${dealt.dealer}`);
  for (const hand of dealt.hands) {
    mix('|');
    for (const c of hand) mix(c.id);
  }
  return h >>> 0;
}

/**
 * Whether `hand` (at any point of play) was dealt as `dealt`: every seat's
 * cards in hand plus the cards it has played are the cards it was dealt.
 * The local driver re-makes a deal from its seed for the other table and
 * checks it here, so a mismatch is refused rather than compared silently.
 */
export function isDealOf(dealt: HandState, hand: HandState): boolean {
  if (dealt.dealer !== hand.dealer || dealt.handNumber !== hand.handNumber) return false;
  const played: string[][] = [[], [], [], []];
  for (const t of hand.completedTricks) for (const p of t.plays) played[p.seat]!.push(p.card.id);
  if (hand.phase.kind === 'playing') for (const p of hand.phase.trick.plays) played[p.seat]!.push(p.card.id);
  for (let s = 0; s < 4; s++) {
    const was = dealt.hands[s as 0]!.map((c) => c.id).sort();
    const now = [...hand.hands[s as 0]!.map((c) => c.id), ...played[s]!].sort();
    if (was.length !== now.length || was.some((id, i) => id !== now[i])) return false;
  }
  return true;
}
