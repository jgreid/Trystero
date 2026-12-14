// Pure layout helpers for the Bridge auction ledger (who-bid-what).
//
// Kept free of JSX so the call→grid mapping can be unit-tested without
// rendering React. The component (AuctionLedger.tsx) reads these and paints
// the cells; everything order/format-related lives here.

import type { Call, Misere, SeatedCall, SeatIndex, Strain } from '../../core/types.js';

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

/** A bid's name: 7♥, 3NT, or Five Hundred's "Misère" and "Open misère". */
export function bidName(bid: { readonly level: number; readonly strain: Strain; readonly misere?: Misere | undefined }): string {
  if (bid.misere === 'closed') return 'Misère';
  if (bid.misere === 'open') return 'Open misère';
  return `${bid.level}${STRAIN_GLYPH[bid.strain]}`;
}
/** How a game prints its bids (`AuctionProtocol.bidLabel`), when it is not level and strain. */
export type BidLabel = (call: Extract<Call, { kind: 'bid' }>) => string;

/** Render a single call as a compact label (1♥, Pass, X, XX) plus a red flag. */
export function callLabel(call: Call, bidLabel?: BidLabel): CallLabel {
  switch (call.kind) {
    case 'bid':
      if (call.misere) return { text: bidName(call), red: false, kind: 'bid' };
      if (bidLabel) return { text: bidLabel(call), red: false, kind: 'bid' };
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
 * dealer-first columns, as call indices: each call sits in its seat's column,
 * and a call whose column is not right of the previous one starts a new row.
 * In Bridge every seat calls in turn from the dealer, so call `i` lands at
 * row `i / 4`, column `i % 4`; Five Hundred opens left of the dealer and skips
 * seats that have passed, which leaves gaps. Cells nobody called in are null.
 */
export function auctionGrid(calls: readonly SeatedCall[], dealer: SeatIndex): readonly (readonly (number | null)[])[] {
  const rows: (number | null)[][] = [];
  let lastCol = -1;
  calls.forEach((c, i) => {
    const col = columnOf(c.seat, dealer);
    if (rows.length === 0 || col <= lastCol) rows.push([null, null, null, null]);
    rows[rows.length - 1]![col] = i;
    lastCol = col;
  });
  return rows;
}

/** A seat's column in the dealer-first grid. */
export const columnOf = (seat: SeatIndex, dealer: SeatIndex): number => (seat - dealer + 4) % 4;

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

/** Grid coordinates (row, col) of call `index` in `auctionGrid`. */
export function cellOf(calls: readonly SeatedCall[], dealer: SeatIndex, index: number): { readonly row: number; readonly col: number } {
  const grid = auctionGrid(calls, dealer);
  for (let row = 0; row < grid.length; row++) {
    const col = grid[row]!.indexOf(index);
    if (col >= 0) return { row, col };
  }
  return { row: -1, col: -1 };
}

/** Does call `i` answer the bid before it at the same number (Skat's "hold")? */
export const isHoldCall = (calls: readonly { readonly call: Call }[], i: number): boolean => {
  const c = calls[i]!.call;
  if (c.kind !== 'bid' || c.misere) return false;
  for (let k = i - 1; k >= 0; k--) {
    const p = calls[k]!.call;
    if (p.kind === 'bid') return !p.misere && p.level === c.level && p.strain === c.strain;
  }
  return false;
};
