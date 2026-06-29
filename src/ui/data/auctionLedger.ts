// Pure layout helpers for the Bridge auction ledger (who-bid-what).
//
// Kept free of JSX so the call→grid mapping can be unit-tested without
// rendering React. The component (AuctionLedger.tsx) reads these and paints
// the cells; everything order/format-related lives here.

import type { Call, SeatedCall, SeatIndex, Strain } from '../../core/types.js';

const STRAIN_GLYPH: Record<Strain, string> = {
  clubs: '♣',
  diamonds: '♦',
  hearts: '♥',
  spades: '♠',
  notrump: 'NT',
};
const RED_STRAINS: ReadonlySet<Strain> = new Set<Strain>(['diamonds', 'hearts']);

export interface CallLabel {
  readonly text: string;
  readonly red: boolean;
  readonly kind: Call['kind'];
}

/** Render a single call as a compact label (1♥, Pass, X, XX) plus a red flag. */
export function callLabel(call: Call): CallLabel {
  switch (call.kind) {
    case 'bid':
      return { text: `${call.level}${STRAIN_GLYPH[call.strain]}`, red: RED_STRAINS.has(call.strain), kind: 'bid' };
    case 'pass':
      return { text: 'Pass', red: false, kind: 'pass' };
    case 'double':
      return { text: 'X', red: false, kind: 'double' };
    case 'redouble':
      return { text: 'XX', red: false, kind: 'redouble' };
  }
}

/** The four seats in calling order, dealer first (the column order of the grid). */
export function auctionColumns(dealer: SeatIndex): readonly SeatIndex[] {
  return [0, 1, 2, 3].map((i) => ((dealer + i) % 4) as SeatIndex);
}

/**
 * Lay the chronological call list out as rows of four aligned to the
 * dealer-first columns. Relies on the auction invariant that call `i` is made
 * by seat `(dealer + i) % 4` — every seat calls in clockwise turn from the
 * dealer — so column index is simply `i % 4`. The final (in-progress) row is
 * padded with `null` for seats that have not yet called this round.
 */
export function auctionRows(calls: readonly SeatedCall[]): readonly (readonly (Call | null)[])[] {
  const rows: (Call | null)[][] = [];
  for (let i = 0; i < calls.length; i++) {
    const r = Math.floor(i / 4);
    if (rows[r] === undefined) rows[r] = [null, null, null, null];
    rows[r]![i % 4] = calls[i]!.call;
  }
  return rows;
}

/**
 * Flat index of the contract-setting (last) bid in the call list, or null if no
 * one bid (a passed-out auction). Used to highlight the winning call.
 */
export function finalBidIndex(calls: readonly SeatedCall[]): number | null {
  let idx: number | null = null;
  calls.forEach((c, i) => {
    if (c.call.kind === 'bid') idx = i;
  });
  return idx;
}

/** Grid coordinates (row, col) for a flat call index. */
export function cellOf(index: number): { readonly row: number; readonly col: number } {
  return { row: Math.floor(index / 4), col: index % 4 };
}
