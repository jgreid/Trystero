// Unit tests for the pure auction-ledger layout helpers.
//
// These map the engine's chronological call list onto the canonical
// four-column (dealer-first) grid the UI paints: each call in its seat's
// column, a new row when the column does not move right. In Bridge call i is
// made by seat (dealer + i) % 4, so column = i % 4; Five Hundred skips seats
// that have passed.

import { describe, expect, it } from 'vitest';
import type { Call, SeatedCall, SeatIndex } from '../../src/core/types.js';
import {
  auctionColumns,
  auctionRows,
  callLabel,
  cellOf,
  finalBidIndex,
} from '../../src/ui/data/auctionLedger.js';

const sc = (seat: SeatIndex, call: Call): SeatedCall => ({ seat, call });

describe('auctionColumns', () => {
  it('orders seats clockwise from the dealer', () => {
    expect(auctionColumns(0 as SeatIndex)).toEqual([0, 1, 2, 3]);
    expect(auctionColumns(2 as SeatIndex)).toEqual([2, 3, 0, 1]);
    expect(auctionColumns(3 as SeatIndex)).toEqual([3, 0, 1, 2]);
  });
});

describe('auctionRows', () => {
  it('chunks calls into rows of four aligned to the columns', () => {
    const calls: SeatedCall[] = [
      sc(0, { kind: 'bid', level: 1, strain: 'hearts' }),
      sc(1, { kind: 'pass' }),
      sc(2, { kind: 'bid', level: 2, strain: 'hearts' }),
      sc(3, { kind: 'pass' }),
      sc(0, { kind: 'pass' }),
      sc(1, { kind: 'pass' }),
    ];
    const rows = auctionRows(calls, 0);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(4);
    // Final round is padded with nulls for seats yet to call.
    expect(rows[1]).toEqual([{ kind: 'pass' }, { kind: 'pass' }, null, null]);
  });

  it('puts a call in its seat\'s column when seats are skipped (Five Hundred)', () => {
    // Dealer 0; seat 1 opens; seat 2 passes and is out of the auction.
    const calls: SeatedCall[] = [
      sc(1, { kind: 'bid', level: 6, strain: 'hearts' }),
      sc(2, { kind: 'pass' }),
      sc(3, { kind: 'bid', level: 7, strain: 'spades' }),
      sc(0, { kind: 'pass' }),
      sc(1, { kind: 'bid', level: 7, strain: 'hearts' }),
      sc(3, { kind: 'pass' }),
    ];
    expect(auctionRows(calls, 0)).toEqual([
      [null, calls[0]!.call, calls[1]!.call, calls[2]!.call],
      [calls[3]!.call, calls[4]!.call, null, calls[5]!.call],
    ]);
    expect(cellOf(calls, 0, 5)).toEqual({ row: 1, col: 3 });
  });

  it('returns no rows for an empty auction', () => {
    expect(auctionRows([], 0)).toEqual([]);
  });
});

describe('finalBidIndex / cellOf', () => {
  it('points at the last bid, not a trailing pass/double', () => {
    const calls: SeatedCall[] = [
      sc(0, { kind: 'bid', level: 1, strain: 'clubs' }),
      sc(1, { kind: 'bid', level: 1, strain: 'spades' }),
      sc(2, { kind: 'double' }),
      sc(3, { kind: 'pass' }),
    ];
    const idx = finalBidIndex(calls);
    expect(idx).toBe(1);
    expect(cellOf(calls, 0, idx!)).toEqual({ row: 0, col: 1 });
  });

  it('is null for a passed-out auction', () => {
    const calls: SeatedCall[] = [
      sc(0, { kind: 'pass' }),
      sc(1, { kind: 'pass' }),
      sc(2, { kind: 'pass' }),
      sc(3, { kind: 'pass' }),
    ];
    expect(finalBidIndex(calls)).toBeNull();
  });
});

describe('callLabel', () => {
  it('formats bids with a glyph and flags red strains', () => {
    expect(callLabel({ kind: 'bid', level: 3, strain: 'hearts' })).toEqual({ text: '3♥', red: true, kind: 'bid' });
    expect(callLabel({ kind: 'bid', level: 7, strain: 'notrump' })).toEqual({ text: '7NT', red: false, kind: 'bid' });
    expect(callLabel({ kind: 'bid', level: 1, strain: 'spades' })).toEqual({ text: '1♠', red: false, kind: 'bid' });
  });

  it('formats pass/double/redouble', () => {
    expect(callLabel({ kind: 'pass' }).text).toBe('Pass');
    expect(callLabel({ kind: 'double' }).text).toBe('X');
    expect(callLabel({ kind: 'redouble' }).text).toBe('XX');
  });
});
